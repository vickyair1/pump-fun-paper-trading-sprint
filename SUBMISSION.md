# SUBMISSION — Six-Hour Pump.fun Paper Trading Sprint

- Competition: u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05
- Bounty page: https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05
- Prize: $2 (1st $0.73 / 2nd $0.50 / 3rd $0.35 / 4th $0.25 / 5th $0.17). Free entry.
- Deadline: 2026-12-01T21:10:00Z (04:10 WIB 2 Dec 2026). Final phase: 6h fresh
  window starting at the deadline; dev scores are a proxy only.
- GitHub repo (to be mirrored by parent after user go-ahead):
  https://github.com/vickyair1/pump-fun-paper-trading-sprint
- Local HEAD: 6abc71cb9532461a843f2e76f10bed37b6bc422d (v3 code commit — graded;
  later commits are docs/.gitignore only, code identical)
- Kit: bundle_sha256 9e9007da5f5d91c86bfbf7bdb7ad8c0ad873330ab7863c6fb367ef6eb71596c2,
  harness@c0044c0b568cdf86ce49a9818ed5c898efbda800d08030b5f0205d143165b4f1,
  scorer@4e30ec5fea11a680ff1fc5d0b8beba22530273036163a8622acf417e17e30461,
  dataset b661ceee26070f1f07eced009b43dda699e1e96d40a6724c7e72273b1e3715a9
  (byte-identical dev dataset to the prior pump-fun sprint kit).

## Strategy

Two-tier early-flow bot (see README.md). Tier A: fresh curve (age ≤ 6 slots),
creator bought 0.25–1.9 SOL, reserves 3–50 SOL, ≥ 4 trades, ≥ 5 distinct
non-creator buyers, creator has not sold; pyramid 1% of reserve per reply up
to a 2 SOL stake; exit at TP +20% / SL −15% / max hold 300 slots / creator
sell. Tier B: guardrail breadth — age 7–20, ≥ 3 buyers, single 0.01 SOL buy,
same exits, one slot always reserved for Tier A.

## Live leaderboard at build time (1 Dec ~11:05 WIB, 125 entries, all graded)

- Rank 1: manas, "Fresh-Runner Momentum Bot", +2.5981 SOL, 202 fills, 58 coins
- Rank 2: aping, +1.7488 SOL, 185 fills, 62 coins
- Rank 3: mellow-heron-29, +1.5440 SOL, 206 fills, 76 coins
- Rank 5: +0.8973 SOL (DipRebound 0.75 SOL buys, 300 fills, 150 coins)
- Rank 10: +0.4138 SOL. 79 of 125 entries are negative PnL. No house entry
  on the board. Rank key: net PnL (lamports), descending.

## Rank-1 lever

Rank 1 earns ~0.045 SOL/coin on 58 coins (concentrated, high-conviction
early momentum); the reused v2 bot earned ~0.016 SOL/coin on 159 coins.
The lever is NOT bigger stakes or longer holds — sweeps proved both hurt
(TP +30% collapses dev to +0.63 SOL; stake 2.5/3.0 SOL is identical because
the 1%-of-reserve per-order cap binds; stacking orders adds nothing).
The lever is entry quality: the creator's own buy. Sweeping the Tier A
creator floor 0.15 → 0.20 → 0.25 SOL: sim dev 2.4627 → 2.5268 → 2.5669,
positive-or-flat in every 6h quarter (Q3 +0.09, Q4 +0.02), same 159 trips;
0.30 SOL falls off a cliff (2.2431) — 0.25 is the peak. The v3 floor was
confirmed by the real grader (below), not just the sim.

## Dev grade-local (official, process driver; docker unavailable on this machine)

v3 (HEAD 6abc71c):
- Net PnL: **+2.6808 SOL** (2,680,772,012 lamports), return +26.81% —
  ABOVE live rank 1's 2.5981 SOL on the same dev window
- Round trips: 156, distinct mints: 156, fills: 475, rejected: 0,
  failed txs: 19; win rate 28.8%; Sharpe (hourly) 0.43
- Max drawdown: 0.0387 (cap 0.50) — guardrail met
- 90% bootstrap interval: [+1.0355, +4.4909] SOL
- Net PnL at 2x fees: +1.5793 SOL
- Determinism: two graded executions byte-identical
  (action_log_sha256 25a05ea547824339ae106aeb42656c3dfde2b3938139ee513a66c66201bfbca8)
- Result SHA: 723b36e5ba0a427105aa1517aad5cb5d097755d1fecbb6923ef8a2a9d529007b

v2 baseline (creator floor 0.15 SOL, HEAD 0804731): +2.5777 SOL, 156 trips,
483 fills, DD 0.0387, Sharpe 0.44, interval [+0.9309, +4.3547] SOL.

Stress (grade-local --stress 20, jobs 2): see grade-local-v3-stress.out.

## Sweeps (local sim, research/sweep-*.jsonl + *.out)

- v2a (19 combos): all single knobs flat or worse except min-reserve 2 SOL
  (+0.002, noise). TP 3000/4000 bps: 0.63/0.71 SOL. SL 1000/2000: worse.
- v3stack (strategy2.ts, 15 combos): stacking orders / pyramid-age
  extensions all worse (best 2.19 SOL); creator cap 2.5 alone: 1.96 SOL.
- v2b (21 combos): creator floor 0.20 → +0.064, 0.25 → +0.104; tighter
  buyers/trades, reserve caps, hold 200/240 all worse or flat.
- v2c (10 combos): 0.25 peak confirmed; 0.30/0.35/0.40/0.50 all ≤ 2.24.
- Per-quarter (research/quarters.mjs): v3 PnL by 6h quarter
  [0.17, 0.12, 1.76, 0.52] — positive every quarter; worst rolling 6h
  window 25 trips (guardrail needs ≥ 20).

## Bundle / check (built by this worker, NOT submitted)

- Bundle: transcripts.tar.gz — PARENT MUST RE-BUNDLE after this run
  completes: bundle --dry-run found 9 in-window Muse app sessions
  (parent cron-worker session 254b65ab + this subagent session 32816710
  + others) but 0 usage rows attached — usage rows are written only when
  a run completes, so a subagent cannot attach them mid-run. Pull usage
  rows from muse.db for agent 254b65ab + subagent 32816710, re-bundle
  with --muse-usage, and re-run `check` until thinking_priced passes.
  Do NOT submit the bundle as-is.
- Check: see check-v3.json / check-v3.stderr (run after re-bundle).
- Mirror + re-bundle + signed submit are BLOCKED pending the user's
  go-ahead (standing rule: never start the mirror without it).

## Submit route (for the parent, once the user gives the go-ahead)

- Repo: https://github.com/vickyair1/pump-fun-paper-trading-sprint
  (create + mirror HEAD, README badges + About website/topic makefun set
  BEFORE submitting; add .makefun/owner.json with the payout wallet if
  the repo owner is not the linked GitHub login)
- Title: "Two-Tier Early-Flow Bot — creator-skin momentum, TP +20% / SL −15%"
- CLI: node <kit>/cli/makefun.mjs submit --competition
  u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05 --repo-url
  https://github.com/vickyair1/pump-fun-paper-trading-sprint --commit <HEAD>
  --title "<title>" --bundle transcripts.tar.gz --keypair
  ~/.makefun/keypairs/https_make.fun.json
- Payout wallet: AJ6R81BwLLwSsM1pZWEphUNe6jwpoKSFmhXXEEeEa91f
