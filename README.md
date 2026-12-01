# Six-Hour Pump.fun Paper Trading Sprint — Two-Tier Early-Flow Bot

[![competition](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![rank](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/vickyair1/pump-fun-paper-trading-sprint/rank.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![reward](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/vickyair1/pump-fun-paper-trading-sprint/reward.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)

A Solana paper-trading bot for pump.fun memecoins, built for the
[Six-Hour Pump.fun Paper Trading Sprint](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
on make.fun. It trades a replay of fresh pump.fun bonding-curve data
(harness `pumpfun-replay/v2`) and is ranked by net PnL.

## Strategy

Two-tier early-flow bot (`strategy.ts`, deterministic — no clock, no
randomness, iteration only over insertion-ordered maps fed by the batch
stream):

- **Tier A (the money tier):** enter a fresh curve (age ≤ 6 slots) whose
  creator bought 0.25–1.9 SOL, real reserves 3–50 SOL, ≥ 4 trades,
  ≥ 5 distinct non-creator buyers, creator has not sold. Pyramid 1% of
  reserve per reply up to a 2 SOL stake while the entry window lasts.
  Exit everything at TP +20% of spent, SL −15%, max hold 300 slots, or
  on creator sell.
- **Tier B (the guardrail tier):** the final is only 6h and needs ≥ 20
  coins with ≥ 0.01 SOL round trips. Tier B takes the same early-flow
  shape with a looser buyer filter (≥ 3 buyers, age 7–20, creator
  0.1–3.0 SOL, reserves 3–80 SOL) but ONE minimum-size buy only
  (0.01 SOL) and a net-flow floor, purely to bank qualifying round
  trips on coins Tier A skips. Tier B only uses a slot when at least
  one slot is held in reserve for Tier A, so breadth never crowds out
  the money tier.

The 0.25 SOL creator floor (v3) drops small-skin launches whose creator
barely bought in; the 1.9 SOL creator cap (v2) drops big-creator coins
whose early flow is mostly the creator's own exit liquidity.

## Local grade (kit `grade-local`, process driver, dev window)

- **Net PnL: +2.6808 SOL** (+26.81%), 156 round trips, 156 distinct
  mints, 475 fills, win rate 28.8%
- Sharpe (hourly) 0.43, max drawdown 0.0387 (cap 0.50) — guardrails met
- 90% bootstrap interval: [+1.036, +4.491] SOL
- Net PnL at 2x fees: +1.5793 SOL
- Determinism: two graded executions byte-identical
- Baseline v2 (creator floor 0.15 SOL) graded +2.5777 SOL on the same
  kit; the v3 floor adds +0.103 SOL, positive-or-flat in every 6h
  quarter of the dev window.

## Layout

- `main.ts` — entrypoint: runs the strategy via the vendored SDK shim.
- `strategy.ts` — the two-tier early-flow strategy.
- `vendor/agentfun-bot.ts` — the kit's `sdk/ts/makefun-bot.ts`, vendored
  byte for byte.
- `research/` — local sweep tooling (a dependency-free port of the
  kit's replay engine, used only for offline parameter sweeps; the bot
  never imports it) and sweep logs.

## License

MIT — see `LICENSE`.
