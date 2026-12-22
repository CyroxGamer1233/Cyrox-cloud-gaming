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

test("HTTP API smoke tests", async t => {
  const port = await freePort();
  const child = spawn(process.execPath, ["backend/src/server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore"
  });
  const base = `http://127.0.0.1:${port}`;
  t.after(() => child.kill("SIGTERM"));

  let ready = false;
  for (let i = 0; i < 50; i++) {
    if (child.exitCode !== null) throw new Error("Server exited before becoming ready");
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, "server should start and answer health checks");

  const health = await fetch(`${base}/api/health`).then(r => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.streamingHostConnected, false);

  const catalogResponse = await fetch(`${base}/api/games`);
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.ok(Array.isArray(catalog.games));
  assert.ok(catalog.games.some(game => game.id === "minecraft"));

  const invalid = await fetch(`${base}/api/session`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "not-a-real-game" })
  });
  assert.equal(invalid.status, 404);

  const created = await fetch(`${base}/api/session`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ gameId: "minecraft" })
  });
  assert.equal(created.status, 201);
  const payload = await created.json();
  assert.equal(payload.session.gameId, "minecraft");
  assert.equal(payload.session.status, "waiting-for-host");
  assert.ok(payload.session.id);
});
