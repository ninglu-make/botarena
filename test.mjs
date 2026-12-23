// BotArena engine tests — run: node test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { BOTS, playMatch, playGame, botById, playTournament } = require("./engine.js");

let passed = 0, failed = 0;
function check(name, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log("Determinism");
const m1 = playMatch("balanced", "aggressive", "arena-42");
const m2 = playMatch("balanced", "aggressive", "arena-42");
check("same seed → same totals", JSON.stringify(m1.total) === JSON.stringify(m2.total), JSON.stringify([m1.total, m2.total]));
check("same seed → same log hash", m1.logHash === m2.logHash, `${m1.logHash} vs ${m2.logHash}`);
check("same seed → byte-identical log", m1.log === m2.log);
const m3 = playMatch("balanced", "aggressive", "arena-43");
check("different seed → different log hash", m1.logHash !== m3.logHash);
const g1 = playMatch("gambler", "adaptive", "chaos-7");
const g2 = playMatch("gambler", "adaptive", "chaos-7");
check("random/adaptive bots still deterministic", g1.logHash === g2.logHash);

console.log("Match structure");
check("two games per match", m1.games.length === 2);
check("30 orders per game", m1.games.every((g) => g.events.length === 30));
check("at least 5 bot strategies", BOTS.length >= 5, `got ${BOTS.length}`);
check("all bot ids unique", new Set(BOTS.map((b) => b.id)).size === BOTS.length);

console.log("Seat-swap fairness");
check("game 2 seats are swapped", m1.games[0].seats[0] === m1.games[1].seats[1] && m1.games[0].seats[1] === m1.games[1].seats[0]);
check("both games face identical order stream",
  JSON.stringify(m1.games[0].orders) === JSON.stringify(m1.games[1].orders));
// With identical strategies cloned under two ids, seat tie-break is the only
// edge; swapping seats must exactly mirror the two games' scores.
const cloneA = { ...botById("balanced"), id: "cloneA" };
const cloneB = { ...botById("balanced"), id: "cloneB" };
const cg1 = playGame(cloneA, cloneB, "mirror-1");
const cg2 = playGame(cloneB, cloneA, "mirror-1");
check("identical bots: game2 score mirrors game1 (seat edge cancels)",
  cg1.score.cloneA === cg2.score.cloneB && cg1.score.cloneB === cg2.score.cloneA,
  JSON.stringify([cg1.score, cg2.score]));
check("identical bots: combined match is an exact draw",
  cg1.score.cloneA + cg2.score.cloneA === cg1.score.cloneB + cg2.score.cloneB);

console.log("Scoring rules");
let rulesOk = true;
for (const game of m1.games) {
  for (const e of game.events) {
    if (e.winnerId) {
      const w = e.bids.find((b) => b.botId === e.winnerId);
      if (w.bid > e.order.reserve) rulesOk = false;               // never above reserve
      if (Math.abs(e.profit - (w.bid - w.cost)) > 0.011) rulesOk = false; // profit = bid − cost
      const valid = e.bids.filter((b) => b.bid !== null && b.bid <= e.order.reserve);
      if (valid.some((b) => b.bid < w.bid)) rulesOk = false;      // lowest valid bid wins
    }
  }
}
check("lowest valid bid wins, profit = bid − cost, never above reserve", rulesOk);
check("match total = sum of both games",
  Math.abs(m1.total.balanced - (m1.games[0].score.balanced + m1.games[1].score.balanced)) < 0.011);

console.log("Tournament / leaderboard");
const t1 = playTournament("cup-1");
const t2 = playTournament("cup-1");
check("round-robin covers every pair", t1.matches.length === (BOTS.length * (BOTS.length - 1)) / 2);
check("leaderboard lists every bot, sorted by profit",
  t1.leaderboard.length === BOTS.length && t1.leaderboard.every((r, i, a) => i === 0 || a[i - 1].profit >= r.profit));
check("tournament deterministic", JSON.stringify(t1.leaderboard) === JSON.stringify(t2.leaderboard));
console.log("  leaderboard:", t1.leaderboard.map((r) => `${r.botId} $${r.profit}`).join(" · "));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
