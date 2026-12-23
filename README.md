# 🤖 BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ninglu-make/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ninglu-make/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A replayable duel arena for autonomous bots. Two bot strategies fight sealed-bid
auctions over **30 delivery orders**; every match is two games with **seats
swapped**, and the whole thing is **deterministic** from a seed — replay any
match step by step and verify its event-log hash.

Built for the make.fun bounty *"Build BotArena: a replayable duel arena for
autonomous bots"*.

> Update 2026-12-23: resubmission to verify mobile wallet signing; gameplay unchanged.

## Run it

No build step, no dependencies.

- **Locally:** open `index.html` in a browser (works from `file://`), or
  serve the folder: `python3 -m http.server` then visit `http://localhost:8000`.
- **GitHub Pages:** push this folder to a repo and enable Pages on the branch —
  `index.html` is the entry point.
- **Tests:** `node test.mjs` (Node 18+). Verifies determinism, seat-swap
  fairness, scoring rules, and the tournament leaderboard.

## How a match works

1. **Setup.** Pick two of the six bot strategies and a match seed.
2. **Orders.** Each game deals 30 delivery orders generated from the seed:
   route, distance (1–15 km), weight (0.5–10 kg), urgency, and a customer
   *reserve* — the maximum price they'll pay.
3. **Sealed bids.** Both bots bid blind. Each bot knows its own true
   fulfilment cost (`base cost × fleet efficiency`) and bids according to its
   strategy; it may also pass.
4. **Winning & profit.** The lowest bid at or under the reserve wins the
   order; exact ties go to seat 1. The winner banks `bid − true cost`, so
   overbidding loses auctions and underbidding below cost wins at a loss.
   If both bids exceed the reserve, the order goes unfilled.
5. **Seat-swap fairness.** A match is **two games**: game 2 replays the
   identical order stream with seats exchanged, cancelling the seat-1
   tie-break edge. Match score is combined profit; two identical strategies
   always draw exactly (proven in the tests).
6. **Replay.** Play/pause, step, or scrub through all 30 orders of either
   game, click any event-log line to jump to it, and inspect the canonical
   text log whose hash fingerprints the match.
7. **Leaderboard.** A round-robin tournament: every pair plays a seat-swapped
   match on a seed derived from the tournament seed, ranked by total profit,
   then match wins.

## Bot strategies

| Bot | Efficiency | Strategy |
| --- | --- | --- |
| ⚖️ Balanced Bella | 1.00 | Steady 22% margin on every order |
| 🚀 Aggressive Ace | 0.94 | Thin 6% margin, wins on volume |
| 🛡️ Conservative Cora | 1.05 | Fat 45% margin or nothing |
| 🎯 Sniper Sam | 0.98 | Passes small orders, undercuts on high-value ones |
| 🧠 Adaptive Ada | 1.00 | Learns in-match: margin drops after losses, rises after wins |
| 🎲 Gambler Gus | 1.02 | Seeded-random margins from −5% to +55% |

## Determinism

All randomness — order generation and bot jitter — comes from a seeded PRNG
(xmur3 string hashing + mulberry32). The same seed and bot pairing always
produce a byte-identical canonical event log, in any browser or in Node. The
log is fingerprinted with a cyrb53 hash shown in the UI, so anyone can verify
a replay matches the original match.

## Architecture

```
index.html   page structure: setup, scoreboard, replay, leaderboard, rules
styles.css   dark arena theme, responsive
engine.js    pure game engine — RNG, orders, bot strategies, match &
             tournament logic, canonical log + hash. No DOM, no deps.
             Runs in the browser (window.BotArena) and Node (require).
app.js       UI wiring: controls, replay transport, rendering
main.ts      TypeScript entry point: typed API (Bot, Order, MatchResult, …)
             re-exporting engine.js for judges/tooling. The browser app
             itself needs no build step and loads engine.js directly.
test.mjs     Node test suite for the engine (18 checks)
LICENSE      MIT license
```

The engine/UI split means the exact code that renders the arena is the code
the tests verify — there is no second implementation to drift.
