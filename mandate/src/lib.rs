//! Agent mandates. An owner signs a mandate on chain: one agent key may place orders on one pinned
//! venue, for one of the owner's own venue trader accounts, in named markets and sides, until an
//! expiry, capped per order, per day and in total by what the venue reports as FILLED.
//!
//! The mandate's address is the owner's trader account's delegate (position authority), so the venue
//! sees the mandate sign. A delegate cannot withdraw collateral or move it to another owner, so the
//! collateral stays the owner's: revoking, or taking the delegation away at the venue, ends the agent
//! with nothing stuck. The agent can send only the venue's place-market-order instruction.
//!
//! Each market carries a price band, in the venue's quote lots per base lot. The average price of what
//! filled must sit inside it, so no order can trade a large size for almost no quote.
//!
//! What it cannot do: bound loss or margin use. The agent trades against the owner's WHOLE margin
//! account; the caps and the band bound order size and price, not how much of the account's margin the
//! orders use.

use solana_program::{
    account_info::AccountInfo, clock::Clock, entrypoint, hash::hashv, entrypoint::ProgramResult, instruction::{AccountMeta, Instruction},
    msg, program::{get_return_data, invoke_signed, set_return_data}, program_error::ProgramError, pubkey::Pubkey, rent::Rent,
    system_instruction, system_program, sysvar::Sysvar,
};

entrypoint!(process);

const RECORD: usize = 88; // market, lowest and highest average price, Pyth feed id, quote lots per base lot per dollar
const LEN: usize = 296 + MAX_MARKETS * RECORD;
// the Pyth receiver program that owns the push-oracle price accounts
const PYTH_RECEIVER: Pubkey = solana_program::pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
// the program that keeps each feed's sponsored price account, at an address derived from the feed id
const PYTH_PUSH_ORACLE: Pubkey = solana_program::pubkey!("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");
// an Anchor account tag: sha256("account:PriceUpdateV2")[..8]
const PRICE_UPDATE_V2: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];
const PYTH_MAX_AGE: i64 = 60;
const PYTH_MAX_AHEAD: i64 = 5; // a price stamped later than this is not from the past
const MAX_MARKETS: usize = 8;
// the venue's place-market-order instruction: the only thing an agent may send
const PLACE_MARKET_ORDER: [u8; 8] = [0x5a, 0x76, 0xc0, 0xfc, 0xc0, 0x63, 0x27, 0x91];
// positions inside the venue's order accounts
const TRADER: usize = 3; // the delegate that signs
const TRADER_ACCOUNT: usize = 4; // the owner's account it trades for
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
const TRADER_AT: usize = 166;
const BAND_BPS: usize = 198;
const PARENT: usize = 200;
// a digest of the terms it was made with, and, for a child, the parent's digest at that time: a parent closed and
// made again with other terms is another parent, and its old children stop
const TERMS: usize = 232;
const PARENT_TERMS: usize = 264;
const MARKETS: usize = 296;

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
    WrongAccount,
    Price,
    Oracle,
    OffOracle,
    Parent,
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

/// A Pyth price in dollars times 1e8, only from this feed's own sponsored account (derived from the feed id, so
/// no account the agent can write), holding that feed's id, fully verified, fresh and tight.
fn oracle_price(feed: &AccountInfo, feed_id: &[u8; 32], now: i64) -> Result<u64, ProgramError> {
    let bad = || ProgramError::from(Refused::Oracle);
    if feed.owner != &PYTH_RECEIVER || *feed.key != Pubkey::find_program_address(&[&[0, 0], feed_id], &PYTH_PUSH_ORACLE).0 {
        return Err(bad());
    }
    let d = feed.try_borrow_data()?;
    if d.len() < 134 || d[..8] != PRICE_UPDATE_V2 || d[41..73] != feed_id[..] || d[40] != 1 || i32::from_le_bytes(d[89..93].try_into().unwrap()) != -8 || !(-PYTH_MAX_AHEAD..=PYTH_MAX_AGE).contains(&now.saturating_sub(i64::from_le_bytes(d[93..101].try_into().unwrap()))) {
        return Err(bad());
    }
    let (price, conf) = (i64::from_le_bytes(d[73..81].try_into().unwrap()), u64_at(&d, 81));
    if price <= 0 || conf.checked_mul(100).ok_or_else(bad)? > price as u64 {
        return Err(bad());
    }
    Ok(price as u64)
}

/// Makes a mandate account from create's data. With a parent, the new terms must sit inside the parent's.
fn create_mandate<'a>(program: &Pubkey, owner: &AccountInfo<'a>, mandate: &AccountInfo<'a>, system: &AccountInfo<'a>, rest: &[u8], parent: Option<&AccountInfo<'a>>, now: i64) -> ProgramResult {
    signer(owner)?;
    if rest.len() < 140 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let (id, agent, venue, trader) = (&rest[0..8], &rest[8..40], &rest[40..72], &rest[72..104]);
    let (order, day, total) = (u64_at(rest, 104), u64_at(rest, 112), u64_at(rest, 120));
    let expires = i64::from_le_bytes(rest[128..136].try_into().unwrap());
    let (sides, reduce, bps, markets) = (rest[136], rest[137], u16::from_le_bytes([rest[138], rest[139]]), &rest[140..]);
    let n = markets.len() / RECORD;
    let record = |i: usize| &markets[i * RECORD..(i + 1) * RECORD];
    // an expired or empty mandate, or a cap above the one it sits inside, is a mistake
    if rest.len() != 140 + n * RECORD || bps > 10_000 || (bps > 0 && (0..n).any(|i| record(i)[48..80] == [0; 32] || u64_at(record(i), 80) == 0)) || (0..n).any(|i| u64_at(record(i), 32) == 0 || u64_at(record(i), 32) > u64_at(record(i), 40)) || n == 0 || n > MAX_MARKETS || sides == 0 || sides > 3 || reduce > 1 || order == 0 || order > day || day > total || expires <= now {
        return Err(Refused::Terms.into());
    }
    let mut parent_key = [0u8; 32];
    let mut parent_terms = [0u8; 32];
    if let Some(p) = parent {
        let d = p.try_borrow_data()?;
        // one level only, the same owner, venue and account, still live, and nothing wider
        let narrower = key_at(&d, OWNER) == *owner.key && key_at(&d, PARENT) == Pubkey::default() && d[REVOKED] == 0 && now < i64::from_le_bytes(d[EXPIRES..EXPIRES + 8].try_into().unwrap())
            && *venue == d[VENUE..VENUE + 32] && *trader == d[TRADER_AT..TRADER_AT + 32]
            && order <= u64_at(&d, MAX_ORDER) && day <= u64_at(&d, MAX_DAY) && total <= u64_at(&d, MAX_TOTAL)
            && expires <= i64::from_le_bytes(d[EXPIRES..EXPIRES + 8].try_into().unwrap())
            && sides & !d[SIDES] == 0 && reduce >= d[REDUCE]
            && (0..n).all(|i| {
                let r = record(i);
                (0..d[COUNT] as usize).any(|j| {
                    let q = &d[MARKETS + RECORD * j..MARKETS + RECORD * (j + 1)];
                    let parent_bps = u16::from_le_bytes([d[BAND_BPS], d[BAND_BPS + 1]]);
                    q[..32] == r[..32] && u64_at(r, 32) >= u64_at(q, 32) && u64_at(r, 40) <= u64_at(q, 40)
                        && (parent_bps == 0 || (bps > 0 && bps <= parent_bps && r[48..80] == q[48..80] && r[80..88] == q[80..88]))
                })
            });
        if !narrower {
            return Err(Refused::Parent.into());
        }
        parent_key = p.key.to_bytes();
        parent_terms = d[TERMS..TERMS + 32].try_into().unwrap();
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
    put(&mut d, TRADER_AT, trader);
    put(&mut d, MAX_ORDER, &order.to_le_bytes());
    put(&mut d, MAX_DAY, &day.to_le_bytes());
    put(&mut d, MAX_TOTAL, &total.to_le_bytes());
    put(&mut d, EXPIRES, &expires.to_le_bytes());
    d[SIDES] = sides;
    d[REDUCE] = reduce;
    put(&mut d, BAND_BPS, &bps.to_le_bytes());
    put(&mut d, PARENT, &parent_key);
    put(&mut d, TERMS, &hashv(&[rest]).to_bytes());
    put(&mut d, PARENT_TERMS, &parent_terms);
    d[COUNT] = n as u8;
    d[BUMP] = bump;
    put(&mut d, MARKETS, markets);
    Ok(())
}

/// Counts a fill against one mandate's caps: per order, per day (which starts again at each UTC midnight) and in total.
fn count(mandate: &AccountInfo, now: i64, value: u64) -> ProgramResult {
    let mut d = mandate.try_borrow_mut_data()?;
    if value > u64_at(&d, MAX_ORDER) {
        return Err(Refused::OverOrder.into());
    }
    let today = now / 86400;
    let (stored_day, spent_day) = (i64::from_le_bytes(d[DAY..DAY + 8].try_into().unwrap()), u64_at(&d, SPENT_DAY));
    let day = if today != stored_day { 0 } else { spent_day }.checked_add(value).ok_or(ProgramError::ArithmeticOverflow)?;
    let total = u64_at(&d, SPENT_TOTAL).checked_add(value).ok_or(ProgramError::ArithmeticOverflow)?;
    if total > u64_at(&d, MAX_TOTAL) {
        return Err(Refused::OverTotal.into());
    }
    if day > u64_at(&d, MAX_DAY) {
        return Err(Refused::OverDay.into());
    }
    put(&mut d, DAY, &today.to_le_bytes());
    put(&mut d, SPENT_DAY, &day.to_le_bytes());
    put(&mut d, SPENT_TOTAL, &total.to_le_bytes());
    Ok(())
}

/// A mandate that may act now: live, not revoked, not expired.
fn usable(mandate: &AccountInfo, now: i64) -> ProgramResult {
    let d = mandate.try_borrow_data()?;
    if d[REVOKED] != 0 {
        return Err(Refused::Revoked.into());
    }
    if now >= i64::from_le_bytes(d[EXPIRES..EXPIRES + 8].try_into().unwrap()) {
        return Err(Refused::Expired.into());
    }
    Ok(())
}

fn process(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (tag, rest) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    let now = Clock::get()?.unix_timestamp;
    match tag {
        // create: owner, mandate, system. Data: id, agent, venue, trader account, three caps, expiry, sides,
        // reduce-only, oracle bps, then the markets.
        0 => {
            let [owner, mandate, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            create_mandate(program, owner, mandate, system, rest, None, now)
        }
        // sub_mandate: the owner makes a narrower mandate under one of its own, one level deep. Accounts: owner,
        // parent, child, system. Data as for create. Nothing may be wider than the parent: caps, markets and their
        // bands, sides, reduce-only, oracle band, expiry. The child's orders are signed by the parent, which is the
        // venue's delegate, and every fill counts against both.
        4 => {
            let [owner, parent, mandate, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            load(program, parent)?;
            create_mandate(program, owner, mandate, system, rest, Some(parent), now)
        }
        // execute: agent, mandate, venue, then the venue's order accounts. Data: the venue's order.
        1 => {
            let [agent, mandate, parent, venue, feed, order_accounts @ ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(agent)?;
            load(program, mandate)?;
            usable(mandate, now)?;
            // a sub-mandate trades under its parent: the parent is the venue's delegate and must be usable too
            let has_parent = key_at(&mandate.try_borrow_data()?, PARENT) != Pubkey::default();
            if has_parent {
                if *parent.key != key_at(&mandate.try_borrow_data()?, PARENT) {
                    return Err(Refused::Parent.into());
                }
                load(program, parent)?;
                usable(parent, now)?;
                // the parent as it was when this child was made narrower than it
                if parent.try_borrow_data()?[TERMS..TERMS + 32] != mandate.try_borrow_data()?[PARENT_TERMS..PARENT_TERMS + 32] {
                    return Err(Refused::Parent.into());
                }
            }
            let root = if has_parent { parent } else { mandate };
            let (side, band) = {
                let d = mandate.try_borrow_data()?;
                if key_at(&d, AGENT) != *agent.key {
                    return Err(Refused::Signer.into());
                }
                if key_at(&d, VENUE) != *venue.key {
                    return Err(Refused::NotTheVenue.into());
                }
                // an immediate-or-cancel market order and nothing else: kind 2, side 0 or 1
                if rest.len() < 10 || rest[..8] != PLACE_MARKET_ORDER || rest[8] != 2 || rest[9] > 1 || order_accounts.len() <= MARKET {
                    return Err(Refused::NotAnOrder.into());
                }
                if order_accounts[TRADER].key != root.key {
                    return Err(Refused::NotThisMandate.into());
                }
                if *order_accounts[TRADER_ACCOUNT].key != key_at(&d, TRADER_AT) {
                    return Err(Refused::WrongAccount.into());
                }
                // One packet shape only, so nothing else can ride along: 65 bytes, a limit price, no quote size, the
                // venue aborts on a self-trade (else it would cut the owner's own resting orders), no match limit, no
                // last valid slot, no conditional-order bits, and no cancel-existing (else it would cancel them).
                // The reduce-only flag, bit 7 of byte 63, is required when the owner asked for it.
                let flags = rest.get(63).copied().unwrap_or(0);
                if rest.len() != 65 || rest[10] != 1 || rest[27] != 0 || rest[44] != 0 || rest[45] != 0 || rest[62] != 0 || rest[64] != 0 || flags & 0x7f != 0 || (d[REDUCE] == 1 && flags & 0x80 == 0) {
                    return Err(Refused::NotAnOrder.into());
                }
                let market = order_accounts[MARKET].key;
                (rest[9], (0..d[COUNT] as usize).find(|&i| key_at(&d, MARKETS + RECORD * i) == *market).map(|i| (u64_at(&d, MARKETS + RECORD * i + 32), u64_at(&d, MARKETS + RECORD * i + 40), <[u8; 32]>::try_from(&d[MARKETS + RECORD * i + 48..MARKETS + RECORD * i + 80]).unwrap(), u64_at(&d, MARKETS + RECORD * i + 80), u16::from_le_bytes([d[BAND_BPS], d[BAND_BPS + 1]]))))
            };
            let Some((lowest, highest, feed_id, scale, bps)) = band else { return Err(Refused::Market.into()) };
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
                let d = root.try_borrow_data()?;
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
            // an order that filled nothing proves nothing and can have only cut other orders
            if base == 0 {
                return Err(Refused::NoFill.into());
            }
            // the average price of what filled, whatever the order asked for
            if (value as u128) < base as u128 * lowest as u128 || value as u128 > base as u128 * highest as u128 {
                return Err(Refused::Price.into());
            }
            // against the oracle too, when the owner asked: the average price in dollars, from the venue's lots
            if bps > 0 {
                let price = oracle_price(feed, &feed_id, now)?;
                let average = (value as u128 * 100_000_000) / (base as u128 * scale as u128);
                if average.abs_diff(price as u128) * 10_000 > price as u128 * bps as u128 {
                    return Err(Refused::OffOracle.into());
                }
            }
            count(mandate, now, value)?;
            if has_parent {
                count(parent, now, value)?;
            }
            msg!("caltab-mandate agent={} mandate={} value={} base={}", agent.key, mandate.key, value, base);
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
        // close: the owner ends the mandate and takes back its rent. It holds nothing else.
        3 => {
            let [owner, mandate] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
            signer(owner)?;
            load(program, mandate)?;
            if key_at(&mandate.try_borrow_data()?, OWNER) != *owner.key {
                return Err(Refused::Signer.into());
            }
            let held = mandate.lamports();
            **mandate.try_borrow_mut_lamports()? = 0;
            **owner.try_borrow_mut_lamports()? = owner.lamports().checked_add(held).ok_or(ProgramError::ArithmeticOverflow)?;
            mandate.realloc(0, false)?;
            mandate.assign(&system_program::ID);
            Ok(())
        }
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
