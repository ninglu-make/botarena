/*
 * BotArena engine — deterministic duel arena for autonomous bidding bots.
 * Works in the browser (window.BotArena) and in Node (module.exports).
 * No dependencies, no build step.
 */
(function (global) {
  "use strict";

  // ---------- Deterministic RNG ----------
  // xmur3 string hash -> seed, mulberry32 PRNG. Same seed string always
  // produces the same stream, on every platform.
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeRng(seed) {
    const seedFn = xmur3(String(seed));
    return mulberry32(seedFn());
  }

  // ---------- Log hash (cyrb53) ----------
  function hashString(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }

  const round2 = (n) => Math.round(n * 100) / 100;

  // ---------- Orders ----------
  // A delivery order: customer pays up to `reserve`; fulfilling it costs a bot
  // based on distance/weight/urgency and the bot's own efficiency.
  const ZONES = ["Harbor", "Old Town", "University", "Airport Rd", "Market", "Tech Park", "Riverside", "Hillcrest"];
  function generateOrders(rng, count = 30) {
    const orders = [];
    for (let i = 0; i < count; i++) {
      const distanceKm = round2(1 + rng() * 14);            // 1–15 km
      const weightKg = round2(0.5 + rng() * 9.5);           // 0.5–10 kg
      const urgency = round2(rng());                        // 0 relaxed – 1 urgent
      const baseCost = 4 + distanceKm * 1.1 + weightKg * 0.45 + urgency * 6;
      const reserve = round2(baseCost * (1.25 + rng() * 0.9)); // customer's max price
      orders.push({
        id: i + 1,
        from: ZONES[Math.floor(rng() * ZONES.length)],
        to: ZONES[Math.floor(rng() * ZONES.length)],
        distanceKm, weightKg, urgency,
        baseCost: round2(baseCost),
        reserve,
      });
    }
    return orders;
  }

  // A bot's true fulfilment cost for an order (private information).
  function trueCost(bot, order) {
    return round2(order.baseCost * bot.efficiency);
  }

  // ---------- Bot strategies ----------
  // Each strategy sees the order, its own true cost, match history, and a
  // seeded RNG (for tie-breaking jitter). It returns a sealed bid price,
  // or null to pass. Lowest bid at or under reserve wins; profit = bid − cost.
  const BOTS = [
    {
      id: "balanced", name: "Balanced Bella", emoji: "⚖️", efficiency: 1.0,
      blurb: "Steady 22% margin on every order. Rarely spectacular, rarely broke.",
      bid(ctx) { return round2(ctx.cost * 1.22); },
    },
    {
      id: "aggressive", name: "Aggressive Ace", emoji: "🚀", efficiency: 0.94,
      blurb: "Thin 6% margin, wins volume. Efficient fleet, lives on turnover.",
      bid(ctx) { return round2(ctx.cost * 1.06); },
    },
    {
      id: "conservative", name: "Conservative Cora", emoji: "🛡️", efficiency: 1.05,
      blurb: "Fat 45% margin or nothing. Loses auctions, banks big when she wins.",
      bid(ctx) { return round2(ctx.cost * 1.45); },
    },
    {
      id: "sniper", name: "Sniper Sam", emoji: "🎯", efficiency: 0.98,
      blurb: "Passes on small orders; undercuts hard on high-value ones.",
      bid(ctx) {
        if (ctx.order.reserve < 26) return null;
        return round2(ctx.cost * 1.09);
      },
    },
    {
      id: "adaptive", name: "Adaptive Ada", emoji: "🧠", efficiency: 1.0,
      blurb: "Learns in-match: lowers margin after losses, raises it after wins.",
      bid(ctx) {
        const margin = Math.min(0.5, Math.max(0.04, 0.24 + ctx.history.wins * 0.02 - ctx.history.losses * 0.03));
        return round2(ctx.cost * (1 + margin));
      },
    },
    {
      id: "gambler", name: "Gambler Gus", emoji: "🎲", efficiency: 1.02,
      blurb: "Seeded-random margins from −5% to +55%. Chaos, but reproducible chaos.",
      bid(ctx) { return round2(ctx.cost * (0.95 + ctx.rng() * 0.6)); },
    },
  ];
  const botById = (id) => BOTS.find((b) => b.id === id);

  // ---------- One game: 30 orders, sealed bids ----------
  // seatOrder: [botInSeat1, botInSeat2]. Seat 1 wins exact ties — that small
  // edge is why a match always plays a second game with seats swapped.
  function playGame(botA, botB, seed, orderCount = 30) {
    const rng = makeRng(seed);
    const orders = generateOrders(rng, orderCount);
    const seats = [botA, botB];
    const history = { [botA.id]: { wins: 0, losses: 0 }, [botB.id]: { wins: 0, losses: 0 } };
    const score = { [botA.id]: 0, [botB.id]: 0 };
    const events = [];

    for (const order of orders) {
      const bids = seats.map((bot, seat) => {
        const cost = trueCost(bot, order);
        const bid = bot.bid({ order, cost, history: history[bot.id], rng, seat });
        return { botId: bot.id, seat: seat + 1, cost, bid };
      });
      const valid = bids.filter((b) => b.bid !== null && b.bid <= order.reserve);
      let winner = null;
      if (valid.length) {
        valid.sort((x, y) => x.bid - y.bid || x.seat - y.seat); // seat 1 wins ties
        winner = valid[0];
      }
      let profit = 0;
      if (winner) {
        profit = round2(winner.bid - winner.cost);
        score[winner.botId] = round2(score[winner.botId] + profit);
        history[winner.botId].wins++;
        const loser = seats.find((b) => b.id !== winner.botId);
        history[loser.id].losses++;
      }
      events.push({
        type: "order", order, bids,
        winnerId: winner ? winner.botId : null,
        winningBid: winner ? winner.bid : null,
        profit,
        scoreAfter: { ...score },
      });
    }
    return { seed: String(seed), seats: seats.map((b) => b.id), orders, events, score, history };
  }

  // ---------- A match: two games, seats swapped ----------
  // Game 2 uses the same order stream (same seed) with seats exchanged, so
  // the only difference between games is the seat tie-break edge. Combined
  // profit decides the match; this cancels seat advantage.
  function playMatch(botAId, botBId, seed, orderCount = 30) {
    const botA = botById(botAId), botB = botById(botBId);
    if (!botA || !botB) throw new Error("unknown bot id");
    if (botAId === botBId) throw new Error("pick two different bots");
    const game1 = playGame(botA, botB, seed, orderCount);
    const game2 = playGame(botB, botA, seed, orderCount);
    const total = {
      [botAId]: round2(game1.score[botAId] + game2.score[botAId]),
      [botBId]: round2(game1.score[botBId] + game2.score[botBId]),
    };
    const winnerId = total[botAId] === total[botBId] ? null : (total[botAId] > total[botBId] ? botAId : botBId);
    const log = canonicalLog(botAId, botBId, seed, [game1, game2], total, winnerId);
    return { botAId, botBId, seed: String(seed), games: [game1, game2], total, winnerId, log, logHash: hashString(log) };
  }

  // Canonical text log: stable formatting so the hash is reproducible.
  function canonicalLog(botAId, botBId, seed, games, total, winnerId) {
    const lines = [`BotArena match seed=${seed} ${botAId} vs ${botBId}`];
    games.forEach((g, gi) => {
      lines.push(`Game ${gi + 1} seats: 1=${g.seats[0]} 2=${g.seats[1]}`);
      for (const e of g.events) {
        const bidStr = e.bids.map((b) => `${b.botId}:${b.bid === null ? "pass" : b.bid.toFixed(2)}`).join(" ");
        lines.push(`#${e.order.id} ${e.order.from}->${e.order.to} ${e.order.distanceKm}km ${e.order.weightKg}kg urg=${e.order.urgency} reserve=${e.order.reserve.toFixed(2)} bids[${bidStr}] winner=${e.winnerId || "none"} profit=${e.profit.toFixed(2)} score=${Object.entries(e.scoreAfter).map(([k, v]) => `${k}=${v.toFixed(2)}`).join(",")}`);
      }
      lines.push(`Game ${gi + 1} score: ${Object.entries(g.score).map(([k, v]) => `${k}=${v.toFixed(2)}`).join(" ")}`);
    });
    lines.push(`Total: ${Object.entries(total).map(([k, v]) => `${k}=${v.toFixed(2)}`).join(" ")} winner=${winnerId || "draw"}`);
    return lines.join("\n");
  }

  // ---------- Tournament / leaderboard ----------
  // Round-robin: every pair plays a seat-swapped match on a seed derived
  // from the tournament seed. Ranked by total profit, then match wins.
  function playTournament(seed, orderCount = 30) {
    const table = {};
    for (const b of BOTS) table[b.id] = { botId: b.id, profit: 0, matchWins: 0, matchLosses: 0, draws: 0, ordersWon: 0 };
    const matches = [];
    for (let i = 0; i < BOTS.length; i++) {
      for (let j = i + 1; j < BOTS.length; j++) {
        const m = playMatch(BOTS[i].id, BOTS[j].id, `${seed}:${BOTS[i].id}-vs-${BOTS[j].id}`, orderCount);
        matches.push(m);
        for (const id of [m.botAId, m.botBId]) {
          table[id].profit = round2(table[id].profit + m.total[id]);
          table[id].ordersWon += m.games.reduce((n, g) => n + g.events.filter((e) => e.winnerId === id).length, 0);
        }
        if (m.winnerId === null) { table[m.botAId].draws++; table[m.botBId].draws++; }
        else {
          table[m.winnerId].matchWins++;
          table[m.winnerId === m.botAId ? m.botBId : m.botAId].matchLosses++;
        }
      }
    }
    const leaderboard = Object.values(table).sort((a, b) => b.profit - a.profit || b.matchWins - a.matchWins);
    return { seed: String(seed), matches, leaderboard };
  }

  const api = { BOTS, botById, makeRng, hashString, generateOrders, trueCost, playGame, playMatch, playTournament };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== "undefined" ? window : globalThis);
