// Pump.fun Bot Sprint — two-tier early-flow strategy.
//
// Tier A (the money tier): the V10 family validated on this dev window —
// enter a fresh curve (age <= 6 slots) whose creator bought 0.25–1.9 SOL,
// real reserves 3–50 SOL, >= 4 trades, >= 5 distinct non-creator buyers,
// creator has not sold; pyramid 1% of reserve per reply up to a 2 SOL
// stake while the entry window lasts; exit everything at TP +20% of spent,
// SL -15%, max hold 300 slots, or on creator sell. The 1.9 SOL creator cap
// (v2, swept 27 Nov) drops the big-creator coins whose early flow is
// mostly the creator's own exit liquidity: dev +1.75 -> +2.46 SOL.
//
// Tier B (the guardrail tier): the final is only 6h and needs >= 20 coins
// with >= 0.01 SOL round trips. Quiet stretches starve Tier A (dev Q4
// yields only 13 Tier-A trips), and missing the guardrail ranks below
// every entry that meets it. Tier B therefore takes the same early-flow
// shape with a looser buyer filter (>= 3 buyers, wider creator/reserve
// window, age <= 8) but ONE minimum-size buy only (0.01 SOL, the guardrail
// floor — v2, swept 27 Nov: 0.05 SOL bled ~0.3 SOL of Tier A profit for
// no extra trips) and a net-flow floor, purely to bank qualifying round
// trips on coins Tier A skips.
// Tier B only uses a slot when at least one slot is held in reserve for
// Tier A, so breadth never crowds out the money tier.
//
// Deterministic by construction: no clock, no randomness, iteration only
// over insertion-ordered maps fed by the batch stream.

import { BPS, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/agentfun-bot.ts';

const CURVE_FEE_BPS = 125n;
const sol = (x: number): bigint => BigInt(Math.round(x * 1_000_000_000));

export interface Params {
  // Tier A
  aMaxAgeSlots: number;
  aMinCreatorBuySol: number;
  aMaxCreatorBuySol: number;
  aMinReserveSol: number;
  aMaxReserveSol: number;
  aMinTradesSeen: number;
  aMinBuyers: number;
  aTargetStakeSol: number;
  // Tier B
  bEnabled: boolean;
  bMinAgeSlots: number;
  bMaxAgeSlots: number;
  bMinCreatorBuySol: number;
  bMaxCreatorBuySol: number;
  bMinReserveSol: number;
  bMaxReserveSol: number;
  bMinTradesSeen: number;
  bMinBuyers: number;
  bTargetStakeSol: number;
  bMinNetSol: number;
  bTakeProfitBps: number;
  bStopLossBps: number;
  // Shared
  minBuySol: number;
  takeProfitBps: number;
  stopLossBps: number;
  maxHoldSlots: number;
  maxSlippageBps: number;
}

export const DEFAULT_PARAMS: Params = {
  aMaxAgeSlots: 6,
  aMinCreatorBuySol: 0.25,
  aMaxCreatorBuySol: 1.9,
  aMinReserveSol: 3,
  aMaxReserveSol: 50,
  aMinTradesSeen: 4,
  aMinBuyers: 5,
  aTargetStakeSol: 2.0,
  bEnabled: true,
  bMinAgeSlots: 7,
  bMaxAgeSlots: 20,
  bMinCreatorBuySol: 0.1,
  bMaxCreatorBuySol: 3.0,
  bMinReserveSol: 3,
  bMaxReserveSol: 80,
  bMinTradesSeen: 4,
  bMinBuyers: 3,
  bTargetStakeSol: 0.01,
  bMinNetSol: 0.5,
  bTakeProfitBps: 2_000,
  bStopLossBps: 1_500,
  minBuySol: 0.01,
  takeProfitBps: 2_000,
  stopLossBps: 1_500,
  maxHoldSlots: 300,
  maxSlippageBps: 10_000,
};

interface Tracked {
  createdAt: number;
  creator: Pubkey;
  creatorBuy: bigint;
  creatorSold: boolean;
  tradesSeen: number;
  buyers: Set<Pubkey>;
  netSol: bigint;
  finishedA: boolean;
  finishedB: boolean;
  complete: boolean;
}

interface OpenPosition {
  filledAt: number;
  feesPaid: bigint;
  spent: bigint;
  peakValue: bigint;
  tier: 'A' | 'B';
}

function liquidation(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const gross = (tokens * vq) / (vt + tokens);
  return gross - (gross * CURVE_FEE_BPS + BPS - 1n) / BPS;
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const aMinCreatorBuy = sol(p.aMinCreatorBuySol);
  const aMaxCreatorBuy = sol(p.aMaxCreatorBuySol);
  const aMinReserve = sol(p.aMinReserveSol);
  const aMaxReserve = sol(p.aMaxReserveSol);
  const aTargetStake = sol(p.aTargetStakeSol);
  const bMinCreatorBuy = sol(p.bMinCreatorBuySol);
  const bMaxCreatorBuy = sol(p.bMaxCreatorBuySol);
  const bMinReserve = sol(p.bMinReserveSol);
  const bMaxReserve = sol(p.bMaxReserveSol);
  const bTargetStake = sol(p.bTargetStakeSol);
  const bMinNet = sol(p.bMinNetSol);
  const minBuy = sol(p.minBuySol);
  const takeProfitBps = BigInt(p.takeProfitBps);
  const stopLossBps = BigInt(p.stopLossBps);
  const bTakeProfitBps = BigInt(p.bTakeProfitBps);
  const bStopLossBps = BigInt(p.bStopLossBps);
  const book = new Map<Pubkey, Tracked>();
  const open = new Map<Pubkey, OpenPosition>();
  const exiting = new Set<Pubkey>();
  // Tier a buy was placed under, keyed by mint; set when the order is
  // issued, cleared when the position closes. The fill handler reads it
  // so a Tier B position is never pyramided by the Tier A pass.
  const tiers = new Map<Pubkey, 'A' | 'B'>();

  const pendingSide = (state: BotState, mint: Pubkey, side: 'buy' | 'sell'): boolean => {
    for (const po of state.pending.values()) {
      if (po.order.mint === mint && po.order.side === side) return true;
    }
    return false;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          if (!book.has(e.mint)) {
            book.set(e.mint, { createdAt: e.slot, creator: e.creator, creatorBuy: 0n, creatorSold: false, tradesSeen: 0, buyers: new Set(), netSol: 0n, finishedA: false, finishedB: false, complete: false });
          }
        } else if (e.event === 'TradeEvent') {
          const t = book.get(e.mint);
          if (t !== undefined) {
            t.tradesSeen += 1;
            const amt = BigInt(e.sol_amount);
            if (e.is_buy) {
              t.netSol += amt;
              if (e.user !== t.creator) t.buyers.add(e.user);
              if (e.user === t.creator) t.creatorBuy += amt;
            } else {
              t.netSol -= amt;
              if (e.user === t.creator) t.creatorSold = true;
            }
          }
        } else {
          const t = book.get(e.mint);
          if (t !== undefined) { t.complete = true; t.finishedA = true; t.finishedB = true; }
        }
      }

      const txFee = state.txFeeLamports();
      const replyCap = state.hello.caps.max_orders_per_batch;
      const orders: OrderInput[] = [];
      const reserves = new Map<Pubkey, { vq: bigint; vt: bigint }>();
      for (const m of batch.marks) reserves.set(m.mint, { vq: BigInt(m.virtual_quote_reserves), vt: BigInt(m.virtual_token_reserves) });

      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) { open.delete(f.mint); exiting.delete(f.mint); tiers.delete(f.mint); continue; }
        if (f.side === 'buy' && f.status === 'filled') {
          const o = open.get(f.mint);
          if (o === undefined) open.set(f.mint, { filledAt: f.slot, feesPaid: BigInt(f.tx_fee_lamports), spent: BigInt(f.quote_lamports) + BigInt(f.tx_fee_lamports), peakValue: 0n, tier: tiers.get(f.mint) ?? 'A' });
          else { o.feesPaid += BigInt(f.tx_fee_lamports); o.spent += BigInt(f.quote_lamports) + BigInt(f.tx_fee_lamports); }
        }
        if (f.side === 'sell' && f.status === 'filled') {
          open.delete(f.mint);
          exiting.delete(f.mint);
          tiers.delete(f.mint);
        }
      }
      for (const mint of [...exiting]) if (!pendingSide(state, mint, 'sell')) exiting.delete(mint);
      for (const mint of [...open.keys()]) {
        if (!state.positions.has(mint) && !exiting.has(mint) && !pendingSide(state, mint, 'buy')) { open.delete(mint); tiers.delete(mint); }
      }

      const markOf = (mint: Pubkey) => {
        let mk = reserves.get(mint);
        if (mk === undefined) {
          const cv = state.curves.get(mint);
          if (cv !== undefined) mk = { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves };
        }
        return mk;
      };

      // Exits (both tiers, same rules).
      for (const [mint, pos] of state.positions) {
        if (orders.length >= replyCap) break;
        if (exiting.has(mint)) continue;
        const t = book.get(mint);
        let o = open.get(mint);
        if (o === undefined) {
          o = { filledAt: state.slot, feesPaid: txFee, spent: pos.cost_lamports + txFee, peakValue: 0n, tier: tiers.get(mint) ?? 'A' };
          open.set(mint, o);
        }
        const mk = markOf(mint);
        if (mk === undefined) continue;
        const value = liquidation(pos.token_amount, mk.vq, mk.vt) - txFee;
        if (value > o.peakValue) o.peakValue = value;
        const basis = o.spent;
        const tpBps = o.tier === 'B' ? bTakeProfitBps : takeProfitBps;
        const slBps = o.tier === 'B' ? bStopLossBps : stopLossBps;
        let close = false;
        if (basis > 0n && value * BPS >= basis * (BPS + tpBps)) close = true;
        if (!close && basis > 0n && value * BPS <= basis * (BPS - slBps)) close = true;
        if (!close && state.slot - o.filledAt >= p.maxHoldSlots) close = true;
        if (!close && t !== undefined && t.creatorSold) close = true;
        if (!close) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.maxSlippageBps });
        exiting.add(mint);
        if (t !== undefined) { t.finishedA = true; t.finishedB = true; }
      }

      let free = state.freeCashLamports() - txFee * BigInt(orders.length);
      let committed = state.committedPositionCount();
      const maxOpen = state.hello.caps.max_open_positions;

      // Tier A pass: entries + pyramid adds.
      for (const [mint, t] of book) {
        if (orders.length >= replyCap) break;
        if (t.finishedA || t.complete) continue;
        const age = state.slot - t.createdAt;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (t.creatorSold) { t.finishedA = true; t.finishedB = true; continue; }
        if (age > p.aMaxAgeSlots) { t.finishedA = true; continue; }
        if (curve.real_quote_reserves < aMinReserve || curve.real_quote_reserves > aMaxReserve) continue;
        const o = open.get(mint);
        const isAdd = o !== undefined || state.positions.has(mint) || pendingSide(state, mint, 'buy');
        if (!isAdd) {
          if (committed >= maxOpen) continue;
          if (t.tradesSeen < p.aMinTradesSeen) continue;
          if (t.buyers.size < p.aMinBuyers) continue;
          if (t.creatorBuy < aMinCreatorBuy || t.creatorBuy > aMaxCreatorBuy) continue;
        } else {
          const tier = o?.tier ?? tiers.get(mint) ?? 'A';
          if (tier !== 'A') continue; // Tier B positions never pyramid
          const spent = o?.spent ?? 0n;
          if (spent >= aTargetStake) continue;
        }
        const sizeCap = state.maxBuyLamports(mint);
        let amount: bigint;
        if (!isAdd) amount = aTargetStake < sizeCap ? aTargetStake : sizeCap;
        else {
          const remaining = aTargetStake - (o?.spent ?? 0n);
          amount = remaining < sizeCap ? remaining : sizeCap;
        }
        if (amount < minBuy) continue;
        if (free < amount + txFee) continue;
        orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: p.maxSlippageBps });
        free -= amount + txFee;
        if (!isAdd) { committed += 1; tiers.set(mint, 'A'); }
      }

      // Tier B pass: single small buys only, one slot kept in reserve for Tier A.
      if (p.bEnabled) {
        for (const [mint, t] of book) {
          if (orders.length >= replyCap) break;
          if (t.finishedB || t.complete) continue;
          if (committed >= maxOpen - 1) break;
          const age = state.slot - t.createdAt;
          const curve = state.curves.get(mint);
          if (curve === undefined || curve.complete) continue;
          if (t.creatorSold) { t.finishedA = true; t.finishedB = true; continue; }
          if (age > p.bMaxAgeSlots) { t.finishedB = true; continue; }
          if (age < p.bMinAgeSlots) continue; // Tier A still owns this age band
          if (curve.real_quote_reserves < bMinReserve || curve.real_quote_reserves > bMaxReserve) continue;
          if (open.has(mint) || state.positions.has(mint) || pendingSide(state, mint, 'buy')) continue;
          if (t.tradesSeen < p.bMinTradesSeen) continue;
          if (t.buyers.size < p.bMinBuyers) continue;
          if (t.creatorBuy < bMinCreatorBuy || t.creatorBuy > bMaxCreatorBuy) continue;
          if (t.netSol < bMinNet) continue;
          const sizeCap = state.maxBuyLamports(mint);
          const amount = bTargetStake < sizeCap ? bTargetStake : sizeCap;
          if (amount < minBuy) continue;
          if (free < amount + txFee) continue;
          orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: p.maxSlippageBps });
          free -= amount + txFee;
          committed += 1;
          tiers.set(mint, 'B');
        }
      }
      return orders;
    },
  };
}
