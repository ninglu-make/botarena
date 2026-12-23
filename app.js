/* BotArena UI — drives engine.js, renders replay + leaderboard. */
(function () {
  "use strict";
  const { BOTS, botById, playMatch, playTournament } = window.BotArena;
  const $ = (id) => document.getElementById(id);
  const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toFixed(2);

  // --- setup controls ---
  for (const sel of [$("botA"), $("botB")]) {
    for (const b of BOTS) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = `${b.emoji} ${b.name}`;
      sel.appendChild(opt);
    }
  }
  $("botA").value = "adaptive";
  $("botB").value = "aggressive";
  function syncBlurbs() {
    $("blurbA").textContent = botById($("botA").value).blurb;
    $("blurbB").textContent = botById($("botB").value).blurb;
  }
  $("botA").addEventListener("change", syncBlurbs);
  $("botB").addEventListener("change", syncBlurbs);
  syncBlurbs();
  $("dice").addEventListener("click", () => {
    $("seed").value = "arena-" + Math.floor(Math.random() * 100000);
  });

  // --- replay state ---
  let match = null, gameIdx = 0, step = 0, timer = null;

  function stopPlay() {
    if (timer) { clearInterval(timer); timer = null; $("play").textContent = "▶"; }
  }
  function currentGame() { return match.games[gameIdx]; }

  function renderScoreboard() {
    const a = botById(match.botAId), b = botById(match.botBId);
    const wins = (id) => match.games.reduce((n, g) => n + g.events.filter((e) => e.winnerId === id).length, 0);
    const card = (bot) => `
      <div class="bot-name">${bot.emoji} ${bot.name}</div>
      <div class="bot-total">${money(match.total[bot.id])}</div>
      <div class="bot-sub">game 1 ${money(match.games[0].score[bot.id])} · game 2 ${money(match.games[1].score[bot.id])} · ${wins(bot.id)} orders won</div>`;
    $("cardA").innerHTML = card(a);
    $("cardB").innerHTML = card(b);
    $("cardA").classList.toggle("winner", match.winnerId === a.id);
    $("cardB").classList.toggle("winner", match.winnerId === b.id);
    $("matchStatus").textContent = match.winnerId
      ? `🏆 ${botById(match.winnerId).name} wins by ${money(Math.abs(match.total[a.id] - match.total[b.id]))}`
      : "🤝 Exact draw";
    $("logHash").textContent = "log hash " + match.logHash;
    $("rawLog").textContent = match.log;
  }

  function renderStep() {
    const game = currentGame();
    const e = game.events[step];
    const o = e.order;
    $("scrub").value = step;
    $("stepLabel").textContent = `${step + 1} / ${game.events.length}`;
    $("tabGame1").classList.toggle("active", gameIdx === 0);
    $("tabGame2").classList.toggle("active", gameIdx === 1);

    const bidRows = e.bids.map((bid) => {
      const bot = botById(bid.botId);
      const won = e.winnerId === bid.botId;
      const pct = bid.bid === null ? 0 : Math.min(100, (bid.bid / o.reserve) * 100);
      return `<div class="bid-row ${won ? "won" : ""}">
        <div><span class="who">${bot.emoji} ${bot.name}</span> <span class="detail">seat ${bid.seat} · true cost ${money(bid.cost)}</span></div>
        <div class="bid-amount ${bid.bid === null ? "pass" : ""}">${bid.bid === null ? "PASS" : money(bid.bid)}${won ? " ✓" : ""}</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>`;
    }).join("");

    const verdict = e.winnerId
      ? `<div class="verdict">${botById(e.winnerId).emoji} ${botById(e.winnerId).name} wins at ${money(e.winningBid)} —
         profit <span class="profit ${e.profit >= 0 ? "pos" : "neg"}">${money(e.profit)}</span></div>`
      : `<div class="verdict">No winner — both bids over reserve or passed. Order unfilled.</div>`;

    const running = Object.entries(e.scoreAfter)
      .map(([id, v]) => `${botById(id).name}: ${money(v)}`).join(" · ");

    $("stage").innerHTML = `
      <div class="order-head"><span>📦 Order #${o.id}: ${o.from} → ${o.to}</span><span>reserve ${money(o.reserve)}</span></div>
      <div class="order-meta">${o.distanceKm} km · ${o.weightKg} kg · urgency ${(o.urgency * 100).toFixed(0)}% ·
        game ${gameIdx + 1} seats: 1=${botById(game.seats[0]).name}, 2=${botById(game.seats[1]).name}</div>
      ${bidRows}${verdict}
      <div class="order-meta" style="margin-top:.5rem">Running score — ${running}</div>`;

    // event log list (click to jump)
    $("eventLog").innerHTML = game.events.map((ev, i) => {
      const w = ev.winnerId ? `${botById(ev.winnerId).name} ${money(ev.winningBid)} (+${money(ev.profit)})` : "unfilled";
      return `<li data-i="${i}" class="${i === step ? "current" : ""}">#${ev.order.id} ${ev.order.from}→${ev.order.to} · reserve ${money(ev.order.reserve)} · ${w}</li>`;
    }).join("");
    for (const li of $("eventLog").children) {
      li.addEventListener("click", () => { stopPlay(); step = Number(li.dataset.i); renderStep(); });
    }
    const cur = $("eventLog").querySelector(".current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }

  function runMatch() {
    stopPlay();
    const a = $("botA").value, b = $("botB").value;
    if (a === b) { $("matchStatus").textContent = "Pick two different bots."; return; }
    match = playMatch(a, b, $("seed").value.trim() || "arena-42");
    gameIdx = 0; step = 0;
    renderScoreboard();
    renderStep();
  }
  $("run").addEventListener("click", runMatch);

  // --- transport ---
  $("prev").addEventListener("click", () => { if (!match) return; stopPlay(); step = Math.max(0, step - 1); renderStep(); });
  $("next").addEventListener("click", () => { if (!match) return; stopPlay(); step = Math.min(29, step + 1); renderStep(); });
  $("scrub").addEventListener("input", (ev) => { if (!match) return; stopPlay(); step = Number(ev.target.value); renderStep(); });
  $("play").addEventListener("click", () => {
    if (!match) return;
    if (timer) { stopPlay(); return; }
    $("play").textContent = "⏸";
    timer = setInterval(() => {
      if (step < 29) { step++; renderStep(); }
      else if (gameIdx === 0) { gameIdx = 1; step = 0; renderStep(); }
      else stopPlay();
    }, Number($("speed").value));
  });
  $("speed").addEventListener("change", () => { if (timer) { stopPlay(); $("play").click(); } });
  $("tabGame1").addEventListener("click", () => { if (!match) return; stopPlay(); gameIdx = 0; step = 0; renderStep(); });
  $("tabGame2").addEventListener("click", () => { if (!match) return; stopPlay(); gameIdx = 1; step = 0; renderStep(); });
  $("copyLog").addEventListener("click", async () => {
    if (!match) return;
    try { await navigator.clipboard.writeText(match.log); $("copyLog").textContent = "Copied ✓"; }
    catch { $("copyLog").textContent = "Copy failed — select the text manually"; }
    setTimeout(() => { $("copyLog").textContent = "Copy log"; }, 2000);
  });

  // --- tournament ---
  $("runCup").addEventListener("click", () => {
    const seed = $("seed").value.trim() || "arena-42";
    const { leaderboard } = playTournament(seed);
    const rows = leaderboard.map((r, i) => {
      const bot = botById(r.botId);
      return `<tr class="${i === 0 ? "champion" : ""}">
        <td>${i + 1}. ${bot.emoji} ${bot.name}</td>
        <td>${money(r.profit)}</td><td>${r.matchWins}W–${r.matchLosses}L–${r.draws}D</td><td>${r.ordersWon}</td></tr>`;
    }).join("");
    $("leaderboard").innerHTML = `<table>
      <thead><tr><th>Bot</th><th>Total profit</th><th>Matches</th><th>Orders won</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="blurb">Tournament seed “${seed}” — rerun any time, same table.</p>`;
  });

  runMatch(); // open with a match already in the arena
})();
