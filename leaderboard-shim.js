// Static-deploy leaderboard bridge for Super Enchin (GitHub Pages build).
// The game bundle calls the space actions endpoint (./actions); on GitHub
// Pages there is no space server, so listScores/submitScore are translated
// to the Netlify leaderboard API. Until that API function is deployed,
// listScores falls back to the four existing endless records carried over
// from the space, and submitScore fails honestly (game shows
// "SCORE NOT SAVED") instead of pretending the score was stored.
//
// Top-30 gate (user request): a score is only POSTed to the API when it
// actually makes the board -- the board has fewer than 30 entries, or the
// score strictly beats the current 30th-place score (a tie with 30th does
// not count). Otherwise no request is sent at all, saving API calls, and
// the game honestly shows "SCORE NOT SAVED" with no rank. The judgement
// uses the most recently fetched leaderboard; if none has been fetched
// yet this session, the board is fetched first. The server also keeps
// only the top 30, so a stale cached board can never corrupt the ranking.
(function () {
  var API = "https://enchinjump-api.netlify.app/.netlify/functions/mario-leaderboard";
  var SEED = [
    { id: 1, character: "PU-NI", score: 10590, coins: 37, timeSeconds: 60, cleared: false, level: "", createdAt: "2026-12-27T20:15:44.174Z" },
    { id: 10, character: "WONCHU", score: 6930, coins: 27, timeSeconds: 40, cleared: false, level: "", createdAt: "2026-12-27T23:01:53.700Z" },
    { id: 2, character: "PU-NI", score: 5470, coins: 18, timeSeconds: 35, cleared: false, level: "", createdAt: "2026-12-27T21:40:43.238Z" },
    { id: 11, character: "SNOWE", score: 3300, coins: 8, timeSeconds: 24, cleared: false, level: "", createdAt: "2026-12-27T23:14:27.666Z" }
  ];
  var cachedScores = null;
  var realFetch = window.fetch.bind(window);
  function jsonResponse(body, status) {
    return new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { "content-type": "application/json" }
    });
  }
  function fetchScores() {
    return realFetch(API, { headers: { accept: "application/json" } })
      .then(function (res) { if (!res.ok) throw new Error("api " + res.status); return res.json(); })
      .then(function (data) {
        var scores = data && Array.isArray(data.scores) ? data.scores : SEED;
        cachedScores = scores.slice(0, 30);
        return cachedScores;
      })
      .catch(function () {
        cachedScores = SEED;
        return cachedScores;
      });
  }
  function makesTop30(scores, score) {
    var sorted = scores.slice().sort(function (a, b) { return b.score - a.score; });
    if (sorted.length < 30) return true;
    return score > sorted[29].score;
  }
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : input && input.url;
    var method = (init && init.method) || (input && input.method) || "GET";
    if (!url || !/\/actions(\?|$)/.test(url) || method.toUpperCase() !== "POST") {
      return realFetch(input, init);
    }
    var payload = {};
    try { payload = JSON.parse((init && init.body) || "{}"); } catch (e) { /* fall through */ }
    if (payload.action === "listScores") {
      return fetchScores().then(function (scores) {
        return jsonResponse({ data: { scores: scores } });
      });
    }
    if (payload.action === "submitScore") {
      var args = payload.args || {};
      var board = cachedScores ? Promise.resolve(cachedScores) : fetchScores();
      return board.then(function (scores) {
        if (!makesTop30(scores, args.score || 0)) {
          // Did not beat the top 30: send nothing, record nothing.
          // The game surfaces this as "SCORE NOT SAVED" with no rank.
          return jsonResponse({ error: "score did not make top 30" }, 422);
        }
        return realFetch(API, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(args)
        }).then(function (res) {
          if (!res.ok) return jsonResponse({ error: "leaderboard api unavailable" }, 502);
          return res.json().then(function (data) {
            return jsonResponse({ data: { id: data.id, rank: data.rank } });
          });
        }).catch(function () {
          return jsonResponse({ error: "leaderboard api unavailable" }, 502);
        });
      });
    }
    return jsonResponse({ error: "unknown action" }, 404);
  };
})();
