//! Testnet stand-in venue. It takes Phoenix's immediate-or-cancel order bytes and accounts, fills the
//! whole size at a posted price when that price is inside the limit, logs the fill and returns Phoenix's
//! 64-byte matching response. Like Phoenix, it fails an order whose minimum fill it cannot meet, and
//! succeeds with nothing when that minimum is zero. It holds no funds.

use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult, msg, program_error::ProgramError,
    program::set_return_data, pubkey::Pubkey,
};

const PLACE_MARKET_ORDER: [u8; 8] = [0x5a, 0x76, 0xc0, 0xfc, 0xc0, 0x63, 0x27, 0x91];
const SET_PRICE: [u8; 8] = *b"setprice";
const MARKET_SIZE: usize = 40; // authority, then price in ticks

entrypoint!(process);

fn process(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let bad = ProgramError::InvalidInstructionData;
    let (tag, rest) = data.split_at_checked(8).ok_or(bad.clone())?;

    if tag == SET_PRICE {
        let [authority, market] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
        let ticks: [u8; 8] = rest.try_into().map_err(|_| bad)?;
        if !authority.is_signer {
            return Err(ProgramError::MissingRequiredSignature);
        }
        if market.owner != program_id || market.data_len() != MARKET_SIZE {
            return Err(ProgramError::InvalidAccountData);
        }
        let mut state = market.try_borrow_mut_data()?;
        // The first writer owns the market; creating and pricing it go in one transaction.
        if state[..32] == [0; 32] {
            if !market.is_signer {
                return Err(ProgramError::MissingRequiredSignature);
            }
            state[..32].copy_from_slice(authority.key.as_ref());
        } else if state[..32] != *authority.key.as_ref() {
            return Err(ProgramError::IllegalOwner);
        }
        state[32..].copy_from_slice(&ticks);
        return Ok(());
    }

    if tag != PLACE_MARKET_ORDER || accounts.len() < 10 {
        return Err(bad);
    }
    let (trader, market) = (&accounts[3], &accounts[8]);
    if !trader.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if market.owner != program_id || market.data_len() != MARKET_SIZE {
        return Err(ProgramError::InvalidAccountData);
    }
    // packet: kind 2 (immediate or cancel), side, Some(limit ticks), base lots
    if rest.len() < 19 || rest[0] != 2 || rest[1] > 1 || rest[2] != 1 {
        return Err(bad);
    }
    let sell = rest[1] == 1;
    let limit = u64::from_le_bytes(rest[3..11].try_into().unwrap());
    let lots = u64::from_le_bytes(rest[11..19].try_into().unwrap());
    let price = u64::from_le_bytes(market.try_borrow_data()?[32..].try_into().unwrap());
    // after the size: an optional quote size, then the minimum base lots that must fill
    let at = match rest.get(19) {
        Some(0) => 20,
        Some(1) => 28,
        _ => return Err(bad),
    };
    let minimum = u64::from_le_bytes(rest.get(at..at + 8).and_then(|b| b.try_into().ok()).ok_or(ProgramError::InvalidInstructionData)?);
    // test hook: a minimum fill of u64::MAX succeeds and leaves no return data, as a venue that answers nothing would
    if minimum == u64::MAX {
        return Ok(());
    }
    let crosses = price != 0 && if sell { price >= limit } else { price <= limit };
    if lots == 0 || (!crosses && minimum > 0) {
        msg!("caltab-nofill price={} limit={}", price, limit);
        return Err(ProgramError::Custom(1));
    }
    let mut response = [0u8; 64];
    if crosses {
        // order id, quote in, base in, quote out, base out, posted. Quote here is lots times ticks.
        let (quote_at, base_at) = if sell { (32, 24) } else { (16, 40) };
        response[quote_at..quote_at + 8].copy_from_slice(&lots.saturating_mul(price).to_le_bytes());
        response[base_at..base_at + 8].copy_from_slice(&lots.to_le_bytes());
        msg!("caltab-fill market={} side={} lots={} ticks={}", market.key, rest[1], lots, price);
    }
    set_return_data(&response);
    Ok(())
}
