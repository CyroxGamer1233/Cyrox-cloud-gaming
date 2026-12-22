import os from "node:os";

const CONTROL_PLANE_URL = (process.env.CONTROL_PLANE_URL || "").replace(/\/$/, "");
const HOST_REGISTRATION_TOKEN = process.env.HOST_REGISTRATION_TOKEN || "";
const HOST_ID = process.env.HOST_ID || os.hostname().replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80);
const HOST_NAME = process.env.HOST_NAME || HOST_ID;
const HOST_STREAM_URL = process.env.HOST_STREAM_URL || "";
const HOST_GAMES = (process.env.HOST_GAMES || "minecraft,supertuxkart,openttd,0ad").split(",").map(x => x.trim()).filter(Boolean);
const HEARTBEAT_MS = Math.max(10_000, Number(process.env.HEARTBEAT_MS || 15_000));
const RETRY_MS = 10_000;

if (!CONTROL_PLANE_URL || !HOST_REGISTRATION_TOKEN || !HOST_STREAM_URL) {
  console.error("Missing required environment: CONTROL_PLANE_URL, HOST_REGISTRATION_TOKEN, HOST_STREAM_URL.");
  process.exit(1);
}
if (!/^https:\/\//i.test(HOST_STREAM_URL) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(HOST_STREAM_URL)) {
  console.error("HOST_STREAM_URL must use HTTPS (localhost HTTP is allowed only for development).");
  process.exit(1);
}
async function request(path, body) {
  const response = await fetch(CONTROL_PLANE_URL + path, {
    method: "POST",
    headers: { authorization: "Bearer " + HOST_REGISTRATION_TOKEN, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Control plane returned HTTP " + response.status);
  return data;
}
async function checkStreamEndpoint() {
  const response = await fetch(HOST_STREAM_URL, {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(8_000)
  });
  const acceptable = response.ok || [301, 302, 303, 307, 308, 401].includes(response.status);
  if (!acceptable) throw new Error("Selkies endpoint check returned HTTP " + response.status);
}
const registration = {
  hostId: HOST_ID, name: HOST_NAME, streamUrl: HOST_STREAM_URL,
  games: HOST_GAMES, maxSessions: 1
};
async function register() {
  await checkStreamEndpoint();
  await request("/api/hosts/register", registration);
  console.log("Registered host " + HOST_ID + " at " + HOST_STREAM_URL);
}
async function heartbeat() {
  await checkStreamEndpoint();
  try {
    await request("/api/hosts/" + encodeURIComponent(HOST_ID) + "/heartbeat", {});
  } catch (error) {
    if (!error.message.includes("not registered")) throw error;
    await register();
  }
  console.log("Host healthy · " + new Date().toISOString());
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let stopping = false;
let timer;
async function start() {
  while (!stopping) {
    try {
      await register();
      break;
    } catch (error) {
      console.error("Host startup check failed:", error.message, "Retrying...");
      await sleep(RETRY_MS);
    }
  }
  if (stopping) return;
  timer = setInterval(() => {
    heartbeat().catch(error => console.error("Host heartbeat failed:", error.message));
  }, HEARTBEAT_MS);
}
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  try { await request("/api/hosts/" + encodeURIComponent(HOST_ID) + "/offline", {}); }
  catch (error) { console.error("Could not mark host offline:", error.message); }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await start();
