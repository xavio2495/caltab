//! Bonded keeper duties. A keeper accepts a user's pre-signed order and backs it with a bond: if the
//! order is not attempted inside its window, the bond pays the user. The proof is chain state.
//!
//! The keeper signs both when a duty opens and inside the order transaction. Without the first, anyone
//! could open a duty, withhold the order and collect. Without the second, a user could run their own
//! order early and collect. And `land` never fails on timing: a durable-nonce transaction that fails
//! still spends the nonce, so a keeper could otherwise destroy the order early and owe nothing.
//!
//! Two things the program cannot see, and its operator must handle:
//! - A nonce account's authority can be moved away and back without changing its value. While it is away
//!   the order cannot run and anyone may `release` the duty; if nobody does before it is moved back, a
//!   "never sent" claim succeeds. So the keeper's operator watches every bonded nonce account.
//! - If the venue refuses the order inside its window, the transaction fails: the nonce is spent, nothing
//!   is recorded, no payout is owed, and the user has lost the fee.

use solana_program::{
    account_info::AccountInfo, clock::Clock, entrypoint, entrypoint::ProgramResult, hash::hashv,
    instruction::{AccountMeta, Instruction}, program::{get_return_data, invoke, invoke_signed},
    program_error::ProgramError, pubkey::Pubkey, rent::Rent, system_instruction, system_program,
    sysvar::Sysvar,
};

entrypoint!(process);

const POOL_LEN: usize = 96; // keeper, max_payout, fee, max_reserved, reserved, venue
const DUTY_LEN: usize = 209;
const MIN_SLA: i64 = 30;
const MAX_SLA: i64 = 3600;

// duty states
const OPEN: u8 = 1;
const LANDED: u8 = 2;
const LATE: u8 = 3;
const EARLY: u8 = 4;
const CANCELLED: u8 = 5;
const CLAIMED: u8 = 6;
const RELEASED: u8 = 7;

// offsets in a duty
const POOL: usize = 1;
const USER: usize = 33;
const NONCE_ACCOUNT: usize = 65;
const NONCE: usize = 97;
const INSTANT: usize = 129;
const SLA: usize = 137;
const PAYOUT: usize = 145;
const FEE: usize = 153;
const ORDER: usize = 161;
const BASE_LOTS: usize = 193;
const QUOTE_LOTS: usize = 201;

#[repr(u32)]
enum Refused {
    NotKeeper = 1,
    Terms,
    PoolFull,
    State,
    NotTheOrder,
    NotPayable,
    StillHeld,
    Reserved,
    Nonce,
}
impl From<Refused> for ProgramError {
    fn from(r: Refused) -> Self {
        ProgramError::Custom(r as u32)
    }
}

fn u64_at(d: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(d[at..at + 8].try_into().unwrap())
}
fn i64_at(d: &[u8], at: usize) -> i64 {
    u64_at(d, at) as i64
}
fn key_at(d: &[u8], at: usize) -> Pubkey {
    Pubkey::new_from_array(d[at..at + 32].try_into().unwrap())
}
fn put(d: &mut [u8], at: usize, bytes: &[u8]) {
    d[at..at + bytes.len()].copy_from_slice(bytes);
}

fn signer(a: &AccountInfo) -> ProgramResult {
    if a.is_signer { Ok(()) } else { Err(ProgramError::MissingRequiredSignature) }
}
fn owned(a: &AccountInfo, program: &Pubkey, len: usize) -> ProgramResult {
    if a.owner == program && a.data_len() == len { Ok(()) } else { Err(ProgramError::InvalidAccountData) }
}

/// The duty and its pool, checked to belong together.
fn load(program: &Pubkey, duty: &AccountInfo, pool: &AccountInfo) -> Result<(), ProgramError> {
    owned(duty, program, DUTY_LEN)?;
    owned(pool, program, POOL_LEN)?;
    if key_at(&duty.try_borrow_data()?, POOL) != *pool.key {
        return Err(ProgramError::InvalidAccountData);
    }
    Ok(())
}

/// The value a user's nonce account holds, or None if it is no longer that user's initialized nonce.
fn nonce_of(account: &AccountInfo, user: &Pubkey) -> Result<Option<[u8; 32]>, ProgramError> {
    let d = account.try_borrow_data()?;
    // version, state (1 = initialized), authority, value, fee
    let held = account.owner == &system_program::ID && d.len() == 80 && d[4..8] == [1, 0, 0, 0] && key_at(&d, 8) == *user;
    Ok(if held { Some(d[40..72].try_into().unwrap()) } else { None })
}

fn unreserve(pool: &AccountInfo, amount: u64) -> ProgramResult {
    let mut p = pool.try_borrow_mut_data()?;
    let left = u64_at(&p, 56).checked_sub(amount).ok_or(ProgramError::ArithmeticOverflow)?;
    put(&mut p, 56, &left.to_le_bytes());
    Ok(())
}

fn move_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> ProgramResult {
    let less = from.lamports().checked_sub(amount).ok_or(ProgramError::InsufficientFunds)?;
    let more = to.lamports().checked_add(amount).ok_or(ProgramError::ArithmeticOverflow)?;
    **from.try_borrow_mut_lamports()? = less;
    **to.try_borrow_mut_lamports()? = more;
    Ok(())
}

/// Creates a program account at a derived address, even if someone sent it lamports first.
fn create<'a>(payer: &AccountInfo<'a>, new: &AccountInfo<'a>, system: &AccountInfo<'a>, program: &Pubkey, len: usize, seeds: &[&[u8]]) -> ProgramResult {
    if new.owner != &system_program::ID || new.data_len() != 0 {
        return Err(ProgramError::AccountAlreadyInitialized);
    }
    let need = Rent::get()?.minimum_balance(len).saturating_sub(new.lamports());
    if need > 0 {
        invoke(&system_instruction::transfer(payer.key, new.key, need), &[payer.clone(), new.clone(), system.clone()])?;
    }
    invoke_signed(&system_instruction::allocate(new.key, len as u64), &[new.clone(), system.clone()], &[seeds])?;
    invoke_signed(&system_instruction::assign(new.key, program), &[new.clone(), system.clone()], &[seeds])
}

fn process(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (tag, data) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    let now = Clock::get()?.unix_timestamp;
    match tag {
        // init_pool(max_payout, fee, max_reserved)
        0 => {
            let [keeper, pool, system, venue] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(keeper)?;
            if data.len() != 24 {
                return Err(ProgramError::InvalidInstructionData);
            }
            // one pool per venue: orders bonded here can only call that program
            let (address, bump) = Pubkey::find_program_address(&[b"pool", keeper.key.as_ref(), venue.key.as_ref()], program);
            if address != *pool.key {
                return Err(ProgramError::InvalidSeeds);
            }
            create(keeper, pool, system, program, POOL_LEN, &[b"pool", keeper.key.as_ref(), venue.key.as_ref(), &[bump]])?;
            let mut p = pool.try_borrow_mut_data()?;
            put(&mut p, 0, keeper.key.as_ref());
            put(&mut p, 32, data);
            put(&mut p, 64, venue.key.as_ref());
            Ok(())
        }
        // withdraw(amount): only what no open duty has reserved
        1 => {
            let [keeper, pool] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(keeper)?;
            owned(pool, program, POOL_LEN)?;
            let amount = u64::from_le_bytes(data.try_into().map_err(|_| ProgramError::InvalidInstructionData)?);
            let reserved = {
                let p = pool.try_borrow_data()?;
                if key_at(&p, 0) != *keeper.key {
                    return Err(Refused::NotKeeper.into());
                }
                u64_at(&p, 56)
            };
            let free = pool.lamports().saturating_sub(Rent::get()?.minimum_balance(POOL_LEN)).saturating_sub(reserved);
            if amount > free {
                return Err(Refused::Reserved.into());
            }
            move_lamports(pool, keeper, amount)
        }
        // open_duty(instant, sla, payout, order hash): signed by the user and the accepting keeper
        2 => {
            let [user, keeper, pool, duty, nonce_account, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(user)?;
            signer(keeper)?;
            owned(pool, program, POOL_LEN)?;
            if data.len() != 56 {
                return Err(ProgramError::InvalidInstructionData);
            }
            let (instant, sla, payout) = (i64_at(data, 0), i64_at(data, 8), u64_at(data, 16));
            let (max_payout, fee, max_reserved, reserved) = {
                let p = pool.try_borrow_data()?;
                if key_at(&p, 0) != *keeper.key {
                    return Err(Refused::NotKeeper.into());
                }
                (u64_at(&p, 32), u64_at(&p, 40), u64_at(&p, 48), u64_at(&p, 56))
            };
            if instant <= now || !(MIN_SLA..=MAX_SLA).contains(&sla) || payout == 0 || payout > max_payout {
                return Err(Refused::Terms.into());
            }
            let nonce = nonce_of(nonce_account, user.key)?.ok_or(Refused::Nonce)?;
            let reserve = reserved.checked_add(payout).ok_or(ProgramError::ArithmeticOverflow)?;
            invoke(&system_instruction::transfer(user.key, pool.key, fee), &[user.clone(), pool.clone(), system.clone()])?;
            // every reserved payout stays covered by money actually in the pool
            if reserve > max_reserved || reserve > pool.lamports().saturating_sub(Rent::get()?.minimum_balance(POOL_LEN)) {
                return Err(Refused::PoolFull.into());
            }
            let (address, bump) = Pubkey::find_program_address(&[b"duty", nonce_account.key.as_ref(), &nonce], program);
            if address != *duty.key {
                return Err(ProgramError::InvalidSeeds);
            }
            create(user, duty, system, program, DUTY_LEN, &[b"duty", nonce_account.key.as_ref(), &nonce, &[bump]])?;
            put(&mut pool.try_borrow_mut_data()?, 56, &reserve.to_le_bytes());
            let mut d = duty.try_borrow_mut_data()?;
            d[0] = OPEN;
            put(&mut d, POOL, pool.key.as_ref());
            put(&mut d, USER, user.key.as_ref());
            put(&mut d, NONCE_ACCOUNT, nonce_account.key.as_ref());
            put(&mut d, NONCE, &nonce);
            put(&mut d, INSTANT, &data[0..24]);
            put(&mut d, FEE, &fee.to_le_bytes());
            put(&mut d, ORDER, &data[24..56]);
            Ok(())
        }
        // land(venue order data), inside the pre-signed transaction
        3 => {
            let [keeper, user, pool, duty, venue, order_accounts @ ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(keeper)?;
            signer(user)?;
            load(program, duty, pool)?;
            if key_at(&pool.try_borrow_data()?, 0) != *keeper.key {
                return Err(Refused::NotKeeper.into());
            }
            // the pool's venue and nothing else, so no order can call back here or fake a fill record
            if key_at(&pool.try_borrow_data()?, 64) != *venue.key {
                return Err(Refused::NotTheOrder.into());
            }
            let (instant, sla, payout) = {
                let d = duty.try_borrow_data()?;
                if d[0] != OPEN {
                    return Err(Refused::State.into());
                }
                let keys: Vec<u8> = order_accounts.iter().flat_map(|a| a.key.to_bytes()).collect();
                if key_at(&d, USER) != *user.key || hashv(&[venue.key.as_ref(), &keys, data]).to_bytes() != d[ORDER..ORDER + 32] {
                    return Err(Refused::NotTheOrder.into());
                }
                (i64_at(&d, INSTANT), i64_at(&d, SLA), u64_at(&d, PAYOUT))
            };
            // outside the window nothing trades, but the miss is on record
            if now < instant || now > instant.saturating_add(sla) {
                duty.try_borrow_mut_data()?[0] = if now < instant { EARLY } else { LATE };
                return Ok(());
            }
            let metas = order_accounts
                .iter()
                .map(|a| AccountMeta { pubkey: *a.key, is_signer: a.is_signer && a.key != keeper.key, is_writable: a.is_writable })
                .collect();
            let mut infos = order_accounts.to_vec();
            infos.push(venue.clone());
            invoke(&Instruction { program_id: *venue.key, accounts: metas, data: data.to_vec() }, &infos)?;
            let mut d = duty.try_borrow_mut_data()?;
            // the venue's matching response: order id, quote in, base in, quote out, base out, posted
            if let Some((from, r)) = get_return_data() {
                if from == *venue.key && r.len() == 64 {
                    put(&mut d, BASE_LOTS, &u64_at(&r, 24).saturating_add(u64_at(&r, 40)).to_le_bytes());
                    put(&mut d, QUOTE_LOTS, &u64_at(&r, 16).saturating_add(u64_at(&r, 32)).to_le_bytes());
                }
            }
            d[0] = LANDED;
            drop(d);
            unreserve(pool, payout)
        }
        // claim: anyone may send it; the money goes to the duty's user
        4 => {
            let [duty, pool, user, nonce_account] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            load(program, duty, pool)?;
            let payout = {
                let d = duty.try_borrow_data()?;
                if key_at(&d, USER) != *user.key || key_at(&d, NONCE_ACCOUNT) != *nonce_account.key {
                    return Err(ProgramError::InvalidAccountData);
                }
                let never_sent = d[0] == OPEN
                    && now > i64_at(&d, INSTANT).saturating_add(i64_at(&d, SLA))
                    && nonce_of(nonce_account, user.key)? == Some(d[NONCE..NONCE + 32].try_into().unwrap());
                if !(d[0] == EARLY || d[0] == LATE || never_sent) {
                    return Err(Refused::NotPayable.into());
                }
                u64_at(&d, PAYOUT)
            };
            duty.try_borrow_mut_data()?[0] = CLAIMED;
            unreserve(pool, payout)?;
            move_lamports(pool, user, payout)
        }
        // release (anyone) and cancel (the user): give a reservation back when no payout can be owed
        5 | 6 => {
            let (duty, pool, nonce_account, user) = match accounts {
                [duty, pool, nonce_account] if *tag == 5 => (duty, pool, nonce_account, None),
                [duty, pool, nonce_account, user] if *tag == 6 => (duty, pool, nonce_account, Some(user)),
                _ => return Err(ProgramError::NotEnoughAccountKeys),
            };
            load(program, duty, pool)?;
            let payout = {
                let d = duty.try_borrow_data()?;
                if d[0] != OPEN {
                    return Err(Refused::State.into());
                }
                if key_at(&d, NONCE_ACCOUNT) != *nonce_account.key {
                    return Err(ProgramError::InvalidAccountData);
                }
                let held = nonce_of(nonce_account, &key_at(&d, USER))?;
                let spent = held != Some(d[NONCE..NONCE + 32].try_into().unwrap());
                match user {
                    // cancel: the user moved the nonce earlier in this transaction, so the order is dead
                    Some(user) => {
                        signer(user)?;
                        if key_at(&d, USER) != *user.key || !spent {
                            return Err(Refused::StillHeld.into());
                        }
                    }
                    // release: the user took the nonce away, or it was spent and the window is over
                    None => {
                        let over = now > i64_at(&d, INSTANT).saturating_add(i64_at(&d, SLA));
                        if !(held.is_none() || (spent && over)) {
                            return Err(Refused::StillHeld.into());
                        }
                    }
                }
                u64_at(&d, PAYOUT)
            };
            duty.try_borrow_mut_data()?[0] = if *tag == 6 { CANCELLED } else { RELEASED };
            unreserve(pool, payout)
        }
        // close: a finished duty's rent goes back to its user
        7 => {
            let [duty, user] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            owned(duty, program, DUTY_LEN)?;
            {
                let d = duty.try_borrow_data()?;
                if key_at(&d, USER) != *user.key {
                    return Err(ProgramError::InvalidAccountData);
                }
                if !matches!(d[0], LANDED | CLAIMED | CANCELLED | RELEASED) {
                    return Err(Refused::State.into());
                }
            }
            move_lamports(duty, user, duty.lamports())?;
            duty.resize(0)?;
            duty.assign(&system_program::ID);
            Ok(())
        }
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
