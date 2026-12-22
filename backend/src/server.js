import express from "express";
import { createServer } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../");
const app = express();
const server = createServer(app);
const PORT = Number(process.env.PORT || 3000);
const HOST_REGISTRATION_TOKEN = process.env.HOST_REGISTRATION_TOKEN || "";
const HOST_TTL_MS = Number(process.env.HOST_TTL_MS || 45_000);
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 2 * 60 * 60 * 1000);
const LOCAL_CONTAINER = "cyrox-codespace-gaming";
const localGames = {
  supertuxkart: { name: "SuperTuxKart", command: "supertuxkart --fullscreen" },
  openttd: { name: "OpenTTD", command: "openttd" },
  "0ad": { name: "0 A.D.", command: "0ad" }
};
const games = [
  { id: "supertuxkart", name: "SuperTuxKart", genre: "Racing", platform: "Linux · Local", art: "🏎️", color: "orange", local: true },
  { id: "openttd", name: "OpenTTD", genre: "Strategy", platform: "Linux · Local", art: "🚆", color: "blue", local: true },
  { id: "0ad", name: "0 A.D.", genre: "Strategy", platform: "Linux · Local", art: "🏛️", color: "purple", local: true },
  { id: "minecraft", name: "Minecraft", genre: "Sandbox", platform: "Java · Manual install", art: "⛏️", color: "green", local: false }
];
const gameIds = new Set(games.map(game => game.id));
const hosts = new Map();
const sessions = new Map();

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use(express.static(path.join(root, "frontend")));

function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.status === "closed" || Date.parse(session.expiresAt) <= now) sessions.delete(id);
  }
}
function isHostOnline(host) {
  return host.status === "online" && Date.now() - host.lastHeartbeat < HOST_TTL_MS;
}
function activeSessionsFor(hostId) {
  cleanupExpiredSessions();
  return [...sessions.values()].filter(session => session.hostId === hostId && session.status === "assigned").length;
}
function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function requireHostToken(req, res, next) {
  if (!HOST_REGISTRATION_TOKEN) return res.status(503).json({ error: "Host registration is disabled. Configure HOST_REGISTRATION_TOKEN." });
  const header = req.get("authorization") || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!supplied || !safeEqual(supplied, HOST_REGISTRATION_TOKEN)) return res.status(401).json({ error: "Invalid host registration token." });
  next();
}
function validHostId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9._-]{3,80}$/.test(value);
}
function normalizeStreamUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return null;
    if (url.username || url.password || url.hash) return null;
    return url.toString().replace(/\/$/, "");
  } catch { return null; }
}
function publicHost(host) {
  return { id: host.id, name: host.name, online: isHostOnline(host), maxSessions: host.maxSessions, activeSessions: activeSessionsFor(host.id), games: host.games };
}
function localStreamUrl() {
  const name = process.env.CODESPACE_NAME;
  const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  if (name && domain) return "https://" + name + "-8080." + domain;
  return process.env.LOCAL_STREAM_URL || "http://localhost:8080";
}
async function localContainerReady() {
  try {
    const { stdout } = await execFileAsync("docker", ["inspect", "-f", "{{.State.Running}}", LOCAL_CONTAINER], { timeout: 5000 });
    return stdout.trim() === "true";
  } catch { return false; }
}

app.get("/api/health", (_req, res) => {
  const onlineHosts = [...hosts.values()].filter(isHostOnline).length;
  res.json({ ok: true, service: "Cyrox Cloud Gaming", mode: "codespaces-local-plus-remote", streamingHostConnected: onlineHosts > 0, onlineHosts, catalogSize: games.length });
});
app.get("/api/games", (_req, res) => res.json({ games }));
app.get("/api/hosts", (_req, res) => {
  const list = [...hosts.values()].map(publicHost);
  res.json({ online: list.filter(host => host.online).length, hosts: list });
});
app.get("/api/local-gaming/status", async (_req, res) => {
  const running = await localContainerReady();
  res.json({
    available: running,
    mode: "codespaces-container",
    container: LOCAL_CONTAINER,
    streamUrl: localStreamUrl(),
    games: Object.keys(localGames),
    message: running ? "Linux gaming desktop is running." : "Start the Codespaces gaming desktop with the setup command."
  });
});
app.post("/api/local-gaming/launch", async (req, res) => {
  const game = localGames[String(req.body?.gameId || "")];
  if (!game) return res.status(400).json({ error: "That game is not in the local install list." });
  if (!(await localContainerReady())) return res.status(503).json({ error: "Linux gaming desktop is offline. Start the Codespaces gaming desktop first." });
  try {
    await execFileAsync("docker", ["exec", "-d", "--user", "ubuntu", "-e", "DISPLAY=:0", LOCAL_CONTAINER, "bash", "-lc", game.command], { timeout: 8000 });
    res.json({ ok: true, game: game.name, streamUrl: localStreamUrl(), message: game.name + " launch command sent to the Linux desktop." });
  } catch {
    res.status(500).json({ error: "Could not launch the game inside the Linux desktop." });
  }
});

app.post("/api/hosts/register", requireHostToken, (req, res) => {
  const { hostId, name, streamUrl } = req.body || {};
  const normalizedUrl = normalizeStreamUrl(streamUrl);
  if (!validHostId(hostId)) return res.status(400).json({ error: "hostId must be 3-80 characters: letters, numbers, dot, underscore, or hyphen." });
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80) return res.status(400).json({ error: "A host name of 1-80 characters is required." });
  if (!normalizedUrl) return res.status(400).json({ error: "streamUrl must be HTTPS. HTTP is allowed only for localhost development." });
  const rawGames = Array.isArray(req.body.games) ? req.body.games : [...gameIds];
  const supportedGames = [...new Set(rawGames.filter(id => typeof id === "string" && gameIds.has(id)))];
  if (!supportedGames.length) return res.status(400).json({ error: "The host must support at least one catalog game." });
  const host = { id: hostId, name: name.trim(), streamUrl: normalizedUrl, games: supportedGames, maxSessions: 1, status: "online", registeredAt: hosts.get(hostId)?.registeredAt || new Date().toISOString(), lastHeartbeat: Date.now() };
  hosts.set(hostId, host);
  res.status(201).json({ host: publicHost(host), message: "Host registered." });
});
app.post("/api/hosts/:hostId/heartbeat", requireHostToken, (req, res) => {
  const host = hosts.get(req.params.hostId);
  if (!host) return res.status(404).json({ error: "Host is not registered. Call /api/hosts/register first." });
  host.lastHeartbeat = Date.now(); host.status = "online";
  res.json({ ok: true, host: publicHost(host) });
});
app.post("/api/hosts/:hostId/offline", requireHostToken, (req, res) => {
  const host = hosts.get(req.params.hostId);
  if (!host) return res.status(404).json({ error: "Host not found." });
  host.status = "offline"; res.json({ ok: true });
});
app.post("/api/session", (req, res) => {
  cleanupExpiredSessions();
  const game = games.find(item => item.id === String(req.body?.gameId || ""));
  if (!game) return res.status(404).json({ error: "Game not found." });
  const availableHost = [...hosts.values()].find(host => isHostOnline(host) && host.games.includes(game.id) && activeSessionsFor(host.id) < host.maxSessions);
  if (!availableHost) return res.status(503).json({ error: "No compatible remote cloud host is online.", code: "NO_HOST_AVAILABLE" });
  const createdAt = new Date();
  const session = { id: randomUUID(), gameId: game.id, gameName: game.name, hostId: availableHost.id, hostName: availableHost.name, streamUrl: availableHost.streamUrl, status: "assigned", createdAt: createdAt.toISOString(), expiresAt: new Date(createdAt.getTime() + SESSION_TTL_MS).toISOString() };
  sessions.set(session.id, session);
  res.status(201).json({ session, message: "Remote host assigned." });
});
app.post("/api/session/:sessionId/close", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: "Session not found or expired." });
  session.status = "closed"; res.json({ ok: true });
});
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));
server.listen(PORT, "0.0.0.0", () => console.log("Cyrox Cloud Gaming listening on port " + PORT));
function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
