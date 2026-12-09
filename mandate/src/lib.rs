//! Agent mandates. An owner signs a mandate on chain: one agent key may place orders on one pinned
//! venue, in named markets and sides, until an expiry, capped per order, per day and in total by what
//! the venue reports as FILLED. The mandate's own address is the trader the venue sees, so the agent
//! cannot trade any other way. The owner alone can have the mandate sign any instruction for the pinned
//! venue (`owner_call`: deposit, withdraw, close a position), even after revoking, and `withdraw` returns
//! only the lamports above rent, so the mandate's address stays usable as the venue trader.
//!
//! Each market also carries a price band, in the venue's quote lots per base lot. The average price of
//! what filled must sit inside it, so no order can trade a large size for almost no quote, and the caps
//! on quote bound the size too.
//!
//! What it cannot do: bound loss. Caps bound traded value; the loss bound is whatever the venue holds
//! for the mandate's trader account. The price band and sub-mandates are not in this version.

use solana_program::{
    account_info::AccountInfo, clock::Clock, entrypoint, entrypoint::ProgramResult, instruction::{AccountMeta, Instruction},
    msg, program::{get_return_data, invoke_signed, set_return_data}, program_error::ProgramError, pubkey::Pubkey, rent::Rent,
    system_instruction, system_program, sysvar::Sysvar,
};

entrypoint!(process);

const RECORD: usize = 48; // market, lowest and highest average price
const LEN: usize = 166 + MAX_MARKETS * RECORD;
const MAX_MARKETS: usize = 8;
// the venue's place-market-order instruction: the only thing an agent may send
const PLACE_MARKET_ORDER: [u8; 8] = [0x5a, 0x76, 0xc0, 0xfc, 0xc0, 0x63, 0x27, 0x91];
// positions inside the venue's order accounts
const TRADER: usize = 3;
const MARKET: usize = 8;

// offsets in a mandate
const LIVE: usize = 0;
const OWNER: usize = 1;
const AGENT: usize = 33;
const ID: usize = 65;
const VENUE: usize = 73;
const MAX_ORDER: usize = 105;
const MAX_DAY: usize = 113;
const MAX_TOTAL: usize = 121;
const DAY: usize = 129;
const SPENT_DAY: usize = 137;
const SPENT_TOTAL: usize = 145;
const EXPIRES: usize = 153;
const REVOKED: usize = 161;
const SIDES: usize = 162;
const COUNT: usize = 163;
const BUMP: usize = 164;
const REDUCE: usize = 165;
const MARKETS: usize = 166;

#[repr(u32)]
enum Refused {
    Terms = 1,
    Signer,
    NotThisMandate,
    Expired,
    Revoked,
    Market,
    Side,
    NotAnOrder,
    NoFill,
    OverOrder,
    OverDay,
    OverTotal,
    NotTheVenue,
    Empty,
    Price,
}
impl From<Refused> for ProgramError {
    fn from(r: Refused) -> Self {
        ProgramError::Custom(r as u32)
    }
}

fn u64_at(d: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(d[at..at + 8].try_into().unwrap())
}
fn key_at(d: &[u8], at: usize) -> Pubkey {
    Pubkey::new_from_array(d[at..at + 32].try_into().unwrap())
}
fn put(d: &mut [u8], at: usize, bytes: &[u8]) {
    d[at..at + bytes.len()].copy_from_slice(bytes);
}
fn signer(a: &AccountInfo) -> ProgramResult {
    if a.is_signer { Ok(()) } else { Err(Refused::Signer.into()) }
}

/// The mandate account for these accounts, if it is one of ours and its owner and agent are who it says.
fn load(program: &Pubkey, mandate: &AccountInfo) -> Result<(), ProgramError> {
    if mandate.owner != program || mandate.data_len() != LEN {
        return Err(Refused::NotThisMandate.into());
    }
    let d = mandate.try_borrow_data()?;
    let seeds: &[&[u8]] = &[b"mandate", &d[OWNER..OWNER + 32], &d[AGENT..AGENT + 32], &d[ID..ID + 8], &[d[BUMP]]];
    if d[LIVE] != 1 || Pubkey::create_program_address(seeds, program).map_err(|_| Refused::NotThisMandate)? != *mandate.key {
        return Err(Refused::NotThisMandate.into());
    }
    Ok(())
}

fn process(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (tag, rest) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    let now = Clock::get()?.unix_timestamp;
    match tag {
        // create: owner, mandate, system. Data: id, agent, venue, three caps, expiry, sides, markets.
        0 => {
            let [owner, mandate, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            if rest.len() < 106 {
                return Err(ProgramError::InvalidInstructionData);
            }
            let (id, agent, venue) = (&rest[0..8], &rest[8..40], &rest[40..72]);
            let (order, day, total) = (u64_at(rest, 72), u64_at(rest, 80), u64_at(rest, 88));
            let expires = i64::from_le_bytes(rest[96..104].try_into().unwrap());
            let (sides, reduce, markets) = (rest[104], rest[105], &rest[106..]);
            let n = markets.len() / RECORD;
            // an expired or empty mandate, or a cap above the one it sits inside, is a mistake
            if rest.len() != 106 + n * RECORD || (0..n).any(|i| u64_at(markets, i * RECORD + 32) == 0 || u64_at(markets, i * RECORD + 32) > u64_at(markets, i * RECORD + 40)) || n == 0 || n > MAX_MARKETS || sides == 0 || sides > 3 || reduce > 1 || order == 0 || order > day || day > total || expires <= now {
                return Err(Refused::Terms.into());
            }
            let (pda, bump) = Pubkey::find_program_address(&[b"mandate", owner.key.as_ref(), agent, id], program);
            if pda != *mandate.key || mandate.owner != &system_program::ID || mandate.data_len() != 0 {
                return Err(Refused::NotThisMandate.into());
            }
            let need = Rent::get()?.minimum_balance(LEN).saturating_sub(mandate.lamports());
            let seeds: &[&[u8]] = &[b"mandate", owner.key.as_ref(), agent, id, &[bump]];
            if need > 0 {
                invoke_signed(&system_instruction::transfer(owner.key, mandate.key, need), &[owner.clone(), mandate.clone(), system.clone()], &[])?;
            }
            invoke_signed(&system_instruction::allocate(mandate.key, LEN as u64), &[mandate.clone(), system.clone()], &[seeds])?;
            invoke_signed(&system_instruction::assign(mandate.key, program), &[mandate.clone(), system.clone()], &[seeds])?;
            let mut d = mandate.try_borrow_mut_data()?;
            d[LIVE] = 1;
            put(&mut d, OWNER, owner.key.as_ref());
            put(&mut d, AGENT, agent);
            put(&mut d, ID, id);
            put(&mut d, VENUE, venue);
            put(&mut d, MAX_ORDER, &order.to_le_bytes());
            put(&mut d, MAX_DAY, &day.to_le_bytes());
            put(&mut d, MAX_TOTAL, &total.to_le_bytes());
            put(&mut d, EXPIRES, &expires.to_le_bytes());
            d[SIDES] = sides;
            d[REDUCE] = reduce;
            d[COUNT] = n as u8;
            d[BUMP] = bump;
            put(&mut d, MARKETS, markets);
            Ok(())
        }
        // execute: agent, mandate, venue, then the venue's order accounts. Data: the venue's order.
        1 => {
            let [agent, mandate, venue, order_accounts @ ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(agent)?;
            load(program, mandate)?;
            let (side, band) = {
                let d = mandate.try_borrow_data()?;
                if key_at(&d, AGENT) != *agent.key {
                    return Err(Refused::Signer.into());
                }
                if key_at(&d, VENUE) != *venue.key {
                    return Err(Refused::NotTheVenue.into());
                }
                if d[REVOKED] != 0 {
                    return Err(Refused::Revoked.into());
                }
                if now >= i64::from_le_bytes(d[EXPIRES..EXPIRES + 8].try_into().unwrap()) {
                    return Err(Refused::Expired.into());
                }
                // an immediate-or-cancel market order and nothing else: kind 2, side 0 or 1
                if rest.len() < 10 || rest[..8] != PLACE_MARKET_ORDER || rest[8] != 2 || rest[9] > 1 || order_accounts.len() <= MARKET {
                    return Err(Refused::NotAnOrder.into());
                }
                if order_accounts[TRADER].key != mandate.key {
                    return Err(Refused::NotThisMandate.into());
                }
                // reduce-only: the venue enforces the flag, so the order must carry it, in the one packet shape
                // where its place is fixed (a limit price, no quote size, no match limit, no last valid slot)
                if d[REDUCE] == 1 && (rest.len() != 65 || rest[10] != 1 || rest[27] != 0 || rest[46] != 0 || rest[62] != 0 || rest[63] & 0x80 == 0) {
                    return Err(Refused::NotAnOrder.into());
                }
                let market = order_accounts[MARKET].key;
                (rest[9], (0..d[COUNT] as usize).find(|&i| key_at(&d, MARKETS + RECORD * i) == *market).map(|i| (u64_at(&d, MARKETS + RECORD * i + 32), u64_at(&d, MARKETS + RECORD * i + 40))))
            };
            let Some((lowest, highest)) = band else { return Err(Refused::Market.into()) };
            if mandate.try_borrow_data()?[SIDES] & (1 << side) == 0 {
                return Err(Refused::Side.into());
            }
            // only the mandate signs for the venue; the agent's signature is not passed on
            let metas: Vec<AccountMeta> = order_accounts
                .iter()
                .enumerate()
                .map(|(i, a)| AccountMeta { pubkey: *a.key, is_signer: i == TRADER, is_writable: a.is_writable })
                .collect();
            let mut infos = order_accounts.to_vec();
            infos.push(venue.clone());
            let (owner, who, id, bump) = {
                let d = mandate.try_borrow_data()?;
                (key_at(&d, OWNER), key_at(&d, AGENT), <[u8; 8]>::try_from(&d[ID..ID + 8]).unwrap(), [d[BUMP]])
            };
            let seeds: &[&[u8]] = &[b"mandate", owner.as_ref(), who.as_ref(), &id, &bump];
            // an answer left by something earlier in the transaction must not pass for this venue's
            set_return_data(&[]);
            let call = Instruction { program_id: *venue.key, accounts: metas, data: rest.to_vec() };
            invoke_signed(&call, &infos, &[seeds])?;
            // the venue's matching response: order id, quote in, base in, quote out, base out, posted
            let (value, base) = match get_return_data() {
                Some((from, r)) if from == *venue.key && r.len() == 64 => (
                    u64_at(&r, 16).checked_add(u64_at(&r, 32)).ok_or(ProgramError::ArithmeticOverflow)?,
                    u64_at(&r, 24).checked_add(u64_at(&r, 40)).ok_or(ProgramError::ArithmeticOverflow)?,
                ),
                _ => return Err(Refused::NoFill.into()),
            };
            // the average price of what filled, whatever the order asked for
            if (value as u128) < base as u128 * lowest as u128 || value as u128 > base as u128 * highest as u128 {
                return Err(Refused::Price.into());
            }
            let mut d = mandate.try_borrow_mut_data()?;
            if value > u64_at(&d, MAX_ORDER) {
                return Err(Refused::OverOrder.into());
            }
            let today = now / 86400;
            if today != i64::from_le_bytes(d[DAY..DAY + 8].try_into().unwrap()) {
                put(&mut d, DAY, &today.to_le_bytes());
                put(&mut d, SPENT_DAY, &0u64.to_le_bytes());
            }
            let day = u64_at(&d, SPENT_DAY).checked_add(value).ok_or(ProgramError::ArithmeticOverflow)?;
            let total = u64_at(&d, SPENT_TOTAL).checked_add(value).ok_or(ProgramError::ArithmeticOverflow)?;
            if total > u64_at(&d, MAX_TOTAL) {
                return Err(Refused::OverTotal.into());
            }
            if day > u64_at(&d, MAX_DAY) {
                return Err(Refused::OverDay.into());
            }
            put(&mut d, SPENT_DAY, &day.to_le_bytes());
            put(&mut d, SPENT_TOTAL, &total.to_le_bytes());
            msg!("caltab-mandate agent={} value={} day={} total={}", agent.key, value, day, total);
            Ok(())
        }
        // revoke: the owner. It holds from the next transaction on.
        2 => {
            let [owner, mandate] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            load(program, mandate)?;
            let mut d = mandate.try_borrow_mut_data()?;
            if key_at(&d, OWNER) != *owner.key {
                return Err(Refused::Signer.into());
            }
            d[REVOKED] = 1;
            Ok(())
        }
        // withdraw: the owner takes back the lamports above rent. The account stays, so the venue trader stays signable.
        3 => {
            let [owner, mandate] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            load(program, mandate)?;
            if key_at(&mandate.try_borrow_data()?, OWNER) != *owner.key {
                return Err(Refused::Signer.into());
            }
            let extra = mandate.lamports().saturating_sub(Rent::get()?.minimum_balance(LEN));
            if extra == 0 {
                return Err(Refused::Empty.into());
            }
            **mandate.try_borrow_mut_lamports()? -= extra;
            **owner.try_borrow_mut_lamports()? = owner.lamports().checked_add(extra).ok_or(ProgramError::ArithmeticOverflow)?;
            Ok(())
        }
        // owner_call: the owner has the mandate sign one instruction for the pinned venue, whatever it is,
        // and revoked or not: this is how collateral goes in and out and a position is closed.
        4 => {
            let [owner, mandate, venue, venue_accounts @ ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            load(program, mandate)?;
            let (who, agent, id, bump) = {
                let d = mandate.try_borrow_data()?;
                if key_at(&d, OWNER) != *owner.key {
                    return Err(Refused::Signer.into());
                }
                if key_at(&d, VENUE) != *venue.key {
                    return Err(Refused::NotTheVenue.into());
                }
                (key_at(&d, OWNER), key_at(&d, AGENT), <[u8; 8]>::try_from(&d[ID..ID + 8]).unwrap(), [d[BUMP]])
            };
            let metas: Vec<AccountMeta> = venue_accounts.iter().map(|a| AccountMeta { pubkey: *a.key, is_signer: a.key == mandate.key, is_writable: a.is_writable }).collect();
            let mut infos = venue_accounts.to_vec();
            infos.push(venue.clone());
            invoke_signed(&Instruction { program_id: *venue.key, accounts: metas, data: rest.to_vec() }, &infos, &[&[b"mandate", who.as_ref(), agent.as_ref(), &id, &bump]])
        }
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
