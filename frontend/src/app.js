const $ = selector => document.querySelector(selector);
let games = [];
let filter = "All";
let localStatus = { available: false, streamUrl: "" };
let toastTimer;
function notify(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
}
function renderGames() {
  const term = $("#search").value.trim().toLowerCase();
  const visible = games.filter(game => (filter === "All" || game.genre === filter) && (game.name + " " + game.genre + " " + game.platform).toLowerCase().includes(term));
  const grid = $("#game-grid"); grid.replaceChildren();
  if (!visible.length) { const empty = document.createElement("p"); empty.className = "loading"; empty.textContent = "No games found."; grid.append(empty); return; }
  for (const game of visible) {
    const card = document.createElement("article"); card.className = "game-card";
    const art = document.createElement("div"); art.className = "game-art " + game.color; art.textContent = game.art;
    const info = document.createElement("div"); info.className = "game-info";
    const top = document.createElement("div"); top.className = "game-top";
    const title = document.createElement("h3"); title.textContent = game.name;
    const status = document.createElement("span"); status.className = "game-status " + (game.local && localStatus.available ? "online" : ""); status.textContent = game.local ? (localStatus.available ? "INSTALLED" : "LINUX DESKTOP OFFLINE") : "MANUAL SETUP";
    top.append(title, status);
    const genre = document.createElement("div"); genre.className = "genre"; genre.textContent = game.genre + " · " + game.platform;
    const button = document.createElement("button"); button.className = "launch-button"; button.textContent = game.local ? "PLAY NOW ↗" : "COMING SOON"; button.disabled = !game.local || !localStatus.available;
    button.addEventListener("click", () => launchGame(game.id));
    info.append(top, genre, button); card.append(art, info); grid.append(card);
  }
}
function showStream(url) {
  localStatus.streamUrl = url;
  $("#stream-frame").src = url;
  $("#stream-frame").hidden = false;
  $("#player-empty").hidden = true;
  $("#open-stream").disabled = false;
  $("#fullscreen").disabled = false;
  $("#stream-state").textContent = "DESKTOP CONNECTED";
  $("#open-stream").textContent = "RELOAD STREAM ↻";
  $("#open-stream").onclick = () => { $("#stream-frame").src = url; };
}
async function launchGame(gameId) {
  try {
    const response = await fetch("/api/local-gaming/launch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not launch game.");
    showStream(data.streamUrl); notify(data.message);
  } catch (error) { notify(error.message); }
}
async function refresh() {
  const [healthRes, gamesRes, localRes] = await Promise.all([fetch("/api/health"), fetch("/api/games"), fetch("/api/local-gaming/status")]);
  if (!healthRes.ok || !gamesRes.ok || !localRes.ok) throw new Error("Could not reach the Cyrox server.");
  const health = await healthRes.json(); const catalog = await gamesRes.json(); localStatus = await localRes.json(); games = catalog.games || [];
  $("#server-label").textContent = health.ok ? "CONTROL PLANE ONLINE" : "SERVER OFFLINE";
  $("#desktop-state").textContent = localStatus.available ? "ONLINE" : "OFFLINE";
  $("#sidebar-status").textContent = localStatus.message;
  $("#game-count").textContent = String(games.length).padStart(2, "0");
  if (localStatus.available) {
    $("#stream-state").textContent = "DESKTOP READY";
    $("#open-stream").disabled = false;
    $("#open-stream").onclick = () => showStream(localStatus.streamUrl);
  } else {
    $("#stream-state").textContent = "WAITING FOR DESKTOP";
    $("#open-stream").disabled = true;
  }
  renderGames();
}
$("#search").addEventListener("input", renderGames);
document.querySelectorAll(".filter").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".filter").forEach(item => item.classList.remove("active")); button.classList.add("active"); filter = button.dataset.filter; renderGames();
}));
$("#fullscreen").addEventListener("click", async () => {
  try { const frame = $("#stream-frame"); if (!document.fullscreenElement) await frame.requestFullscreen(); else await document.exitFullscreen(); }
  catch { notify("Fullscreen is not available in this browser."); }
});
$("#menu-toggle").addEventListener("click", () => $("#mobile-menu").classList.toggle("open"));
$("#mobile-menu").querySelectorAll("a").forEach(link => link.addEventListener("click", () => $("#mobile-menu").classList.remove("open")));
refresh().catch(error => { $("#server-label").textContent = "SERVER OFFLINE"; $("#sidebar-status").textContent = error.message; $("#game-grid").textContent = error.message; });
setInterval(() => refresh().catch(() => {}), 12000);