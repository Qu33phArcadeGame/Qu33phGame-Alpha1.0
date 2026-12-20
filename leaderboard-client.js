/* QU33PH online leaderboard client — drop-in snippet.
   Paste into a game page (or load as leaderboard-client.js) BEFORE the
   run-start / end-of-run hooks call qu33phRunStart() / qu33phSubmitScore().
   No secrets here by design.

   Anti-cheat contract with the worker:
   - qu33phRunStart(game) at the START of every run fetches a one-time run
     token (fire-and-forget, never blocks or breaks gameplay).
   - qu33phSubmitScore(game, score) at run end always records locally first,
     then posts online with the token. No token (offline at run start, or
     run-start hook not wired) = local record only, game unaffected.
   - A score above the game's review threshold comes back {held:true}:
     stored server-side for admin approval, not on the public board yet.

   >>> FILL THIS IN AFTER DEPLOYING THE WORKER (see DEPLOY-README.md) <<<
   e.g. "https://qu33ph-leaderboard.<your-subdomain>.workers.dev"
   Leave it empty and everything silently falls back to local Top 10 lists. */
var QU33PH_LB_BASE = "https://qu33ph-leaderboard.cobyqu33ph.workers.dev"; /* <<< BACKEND URL GOES HERE AFTER DEPLOY >>> */

(function () {
  var runTokens = {}; // game -> one-time token for the current run (memory only)

  function localRecord(game, score) {
    try {
      var key = "qu33phTop10_" + game;
      var list = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(list)) list = [];
      list.push({ score: score, date: new Date().toISOString().slice(0, 10) });
      list.sort(function (a, b) { return b.score - a.score; });
      localStorage.setItem(key, JSON.stringify(list.slice(0, 10)));
    } catch (e) {}
  }
  function playerName() {
    try {
      var n = localStorage.getItem("qu33phPlayerName");
      if (n) return n;
      n = window.prompt("TOP 10 name (1-12 characters):", "") || "";
      n = n.replace(/[^\p{L}\p{N} _.\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);
      if (!n) return null; // declined: local only, ask again next run
      localStorage.setItem("qu33phPlayerName", n);
      return n;
    } catch (e) { return null; }
  }

  /* Call at the START of every run (and every restart). Fire-and-forget:
     a failed fetch just means this run's score stays local-only. */
  window.qu33phRunStart = function (game) {
    if (!game) return Promise.resolve(null);
    delete runTokens[game];
    if (!QU33PH_LB_BASE) return Promise.resolve(null);
    return fetch(QU33PH_LB_BASE + "/run/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: game }),
      keepalive: true,
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.token) runTokens[game] = d.token;
        return d && d.token ? d.token : null;
      })
      .catch(function () { return null; });
  };

  /* Fire-and-forget. Always records locally first (existing fallback),
     then posts online if a backend is configured, a run token was fetched
     at run start, and a name is set. The token is spent either way.
     Returns a Promise for {rank, top} / {held:true, top} or null —
     callers may ignore it. */
  window.qu33phSubmitScore = function (game, score) {
    score = Math.floor(Number(score) || 0);
    if (!game || score <= 0) return Promise.resolve(null);
    localRecord(game, score);
    if (!QU33PH_LB_BASE) return Promise.resolve(null);
    var token = runTokens[game];
    delete runTokens[game]; // one-time: never reuse, even if the POST fails
    if (!token) return Promise.resolve(null); // offline at run start: local only
    var name = playerName();
    if (!name) return Promise.resolve(null);
    return fetch(QU33PH_LB_BASE + "/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: game, name: name, score: score, token: token }),
      keepalive: true,
    }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  };

  /* -> Promise<[{name,score,date}]> online, or null if offline/unconfigured
     (caller then renders the local qu33phTop10_<game> list). */
  window.qu33phFetchTop = function (game) {
    if (!QU33PH_LB_BASE) return Promise.resolve(null);
    return fetch(QU33PH_LB_BASE + "/top?game=" + encodeURIComponent(game))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && Array.isArray(d.top) ? d.top : null; })
      .catch(function () { return null; });
  };

  /* Set/change the leaderboard name (no login). Same sanitization as server. */
  window.qu33phSetPlayerName = function (n) {
    n = String(n || "").replace(/[^\p{L}\p{N} _.\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);
    try {
      if (n) localStorage.setItem("qu33phPlayerName", n);
      else localStorage.removeItem("qu33phPlayerName");
    } catch (e) {}
    return n || null;
  };
  window.qu33phPlayerName = function () {
    try { return localStorage.getItem("qu33phPlayerName") || null; } catch (e) { return null; }
  };
})();
