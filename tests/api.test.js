import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

test("control plane API and host lifecycle", async t => {
  const port = await freePort();
  const token = "test-host-token-0123456789";
  const child = spawn(process.execPath, ["backend/src/server.js"], {
    env: { ...process.env, PORT: String(port), HOST_REGISTRATION_TOKEN: token },
    stdio: "ignore"
  });
  const base = "http://127.0.0.1:" + port;
  t.after(() => child.kill("SIGTERM"));

  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error("Server exited before becoming ready.");
    try {
      const response = await fetch(base + "/api/health");
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, "server should start and answer health checks");

  const health = await fetch(base + "/api/health").then(r => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.streamingHostConnected, false);

  const catalogResponse = await fetch(base + "/api/games");
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.equal(catalog.games.length, 4);
  assert.ok(catalog.games.some(game => game.id === "minecraft"));

  const unavailable = await fetch(base + "/api/session", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "minecraft" })
  });
  assert.equal(unavailable.status, 503);

  const unauthorized = await fetch(base + "/api/hosts/register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ hostId: "test-host", name: "Test Host", streamUrl: "https://play.example.com" })
  });
  assert.equal(unauthorized.status, 401);

  const badUrl = await fetch(base + "/api/hosts/register", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ hostId: "test-host", name: "Test Host", streamUrl: "http://example.com" })
  });
  assert.equal(badUrl.status, 400);

  const registered = await fetch(base + "/api/hosts/register", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({
      hostId: "test-host", name: "Test GPU", streamUrl: "https://play.example.com",
      games: ["minecraft"], maxSessions: 3
    })
  });
  assert.equal(registered.status, 201);

  const hosts = await fetch(base + "/api/hosts").then(r => r.json());
  assert.equal(hosts.online, 1);
  assert.equal(hosts.hosts[0].maxSessions, 1);

  const created = await fetch(base + "/api/session", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "minecraft" })
  });
  assert.equal(created.status, 201);
  const payload = await created.json();
  assert.equal(payload.session.gameId, "minecraft");
  assert.equal(payload.session.hostId, "test-host");
  assert.equal(payload.session.streamUrl, "https://play.example.com");
  assert.equal(payload.session.status, "assigned");

  const full = await fetch(base + "/api/session", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "minecraft" })
  });
  assert.equal(full.status, 503);

  const closed = await fetch(base + "/api/session/" + payload.session.id + "/close", { method: "POST" });
  assert.equal(closed.status, 200);

  const availableAgain = await fetch(base + "/api/session", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "minecraft" })
  });
  assert.equal(availableAgain.status, 201);

  const offline = await fetch(base + "/api/hosts/test-host/offline", {
    method: "POST", headers: { authorization: "Bearer " + token }
  });
  assert.equal(offline.status, 200);
  const healthAfter = await fetch(base + "/api/health").then(r => r.json());
  assert.equal(healthAfter.streamingHostConnected, false);
});
