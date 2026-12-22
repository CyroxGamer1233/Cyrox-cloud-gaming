const $ = selector => document.querySelector(selector);
const toast = $("#toast");
let games = [];
let filter = "All";
let hosts = [];
let currentSessionId = null;
let toastTimer;

function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 4000);
}
function onlineHostsFor(gameId) {
  return hosts.filter(host => host.online && host.games.includes(gameId));
}
function renderGames() {
  const term = $("#search").value.trim().toLowerCase();
  const visible = games.filter(game =>
    (filter === "All" || game.genre === filter) &&
    (game.name + " " + game.genre + " " + game.platform).toLowerCase().includes(term)
  );
  const grid = $("#game-grid");
  grid.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement("p");
    empty.textContent = "No games found. Try another search or category.";
    grid.append(empty);
    return;
  }
  for (const game of visible) {
    const available = onlineHostsFor(game.id).length > 0;
    const card = document.createElement("article");
    card.className = "game-card";
    const art = document.createElement("div");
    art.className = "game-art " + game.color;
    art.textContent = game.art;
    const info = document.createElement("div");
    info.className = "game-info";
    const top = document.createElement("div");
    top.className = "game-top";
    const title = document.createElement("h3");
    title.textContent = game.name;
    const status = document.createElement("span");
    status.className = "game-status " + (available ? "online" : "");
    status.textContent = available ? "HOST ONLINE" : "HOST OFFLINE";
    top.append(title, status);
    const genre = document.createElement("div");
    genre.className = "genre";
    genre.textContent = game.genre + " · " + game.platform;
    const button = document.createElement("button");
    button.className = "launch-button";
    button.textContent = available ? "START SESSION ↗" : "HOST UNAVAILABLE";
    button.disabled = !available;
    button.addEventListener("click", () => createSession(game.id));
    info.append(top, genre, button);
    card.append(art, info);
    grid.append(card);
  }
}
function showSession(session) {
  currentSessionId = session.id;
  $("#session-id").textContent = session.id.slice(0, 8).toUpperCase();
  $("#session-status").textContent = "HOST ASSIGNED";
  $("#close-session").disabled = false;
  const content = $("#player-content");
  content.replaceChildren();
  const icon = document.createElement("div");
  icon.className = "play-icon";
  icon.textContent = "↗";
  const heading = document.createElement("h3");
  heading.textContent = session.gameName + " session ready";
  const description = document.createElement("p");
  description.textContent = "Connected host: " + session.hostName + ". Open its secure browser desktop, then start the installed game.";
  const link = document.createElement("a");
  link.className = "stream-link";
  link.href = session.streamUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "OPEN CLOUD DESKTOP ↗";
  const note = document.createElement("small");
  note.textContent = "Your host may ask for its Selkies desktop username and password.";
  content.append(icon, heading, description, link, note);
  $("#stream").scrollIntoView({ behavior: "smooth" });
}
async function createSession(gameId) {
  try {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not create session.");
    showSession(data.session);
    notify("Cloud desktop assigned successfully.");
  } catch (error) {
    notify(error.message);
  }
}
async function closeSession() {
  if (!currentSessionId) return;
  try {
    const response = await fetch("/api/session/" + encodeURIComponent(currentSessionId) + "/close", { method: "POST" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not close session.");
    currentSessionId = null;
    $("#session-id").textContent = "NOT CONNECTED";
    $("#session-status").textContent = "IDLE";
    $("#close-session").disabled = true;
    const content = $("#player-content");
    content.replaceChildren();
    const icon = document.createElement("div");
    icon.className = "play-icon";
    icon.textContent = "▷";
    const title = document.createElement("h3");
    title.textContent = "Session closed";
    const message = document.createElement("p");
    message.textContent = "Choose a game to create another session.";
    content.append(icon, title, message);
    await refreshStatus();
    notify("Session closed.");
  } catch (error) {
    notify(error.message);
  }
}
async function refreshStatus() {
  const [healthResponse, catalogResponse, hostsResponse] = await Promise.all([
    fetch("/api/health"),
    fetch("/api/games"),
    fetch("/api/hosts")
  ]);
  if (!healthResponse.ok || !catalogResponse.ok || !hostsResponse.ok) throw new Error("Server returned an error.");
  const health = await healthResponse.json();
  const catalog = await catalogResponse.json();
  const hostData = await hostsResponse.json();
  games = catalog.games || [];
  hosts = hostData.hosts || [];
  const online = Number(hostData.online || 0);
  $("#server-label").textContent = health.ok ? "API ONLINE" : "API OFFLINE";
  $("#connection-state").textContent = online + " ONLINE";
  $("#host-capacity").textContent = online ? "AVAILABLE" : "OFFLINE";
  $("#sidebar-host-status").textContent = online ? online + " cloud host(s) online" : "No cloud host connected";
  $("#game-count").textContent = String(games.length).padStart(2, "0") + " TITLES";
  renderGames();
}
async function init() {
  try {
    await refreshStatus();
  } catch {
    $("#server-label").textContent = "API OFFLINE";
    $("#sidebar-host-status").textContent = "Could not reach the control plane";
    $("#game-grid").textContent = "Could not reach the server. Start the backend and refresh.";
  }
}

$("#search").addEventListener("input", renderGames);
document.querySelectorAll(".filter").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    filter = button.dataset.filter;
    renderGames();
  });
});
$("#fullscreen").addEventListener("click", async () => {
  try {
    if (!document.fullscreenElement) await $("#player-frame").requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    notify("Fullscreen is not available in this browser.");
  }
});
$("#close-session").addEventListener("click", closeSession);
$("#menu-toggle").addEventListener("click", () => $("#mobile-menu").classList.toggle("open"));
$("#mobile-menu").querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => $("#mobile-menu").classList.remove("open"));
});
init();
setInterval(() => refreshStatus().catch(() => {}), 15000);
