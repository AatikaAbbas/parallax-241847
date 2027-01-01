const { test, before, after } = require("node:test"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process"),
  os = require("node:os"),
  fs = require("node:fs"),
  path = require("node:path");
const port = 3900 + Math.floor(Math.random() * 90),
  base = "http://127.0.0.1:" + port;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plx-"));
let server;
const tokens = {};
async function call(url, token, body) {
  const r = await fetch(base + "/" + url, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, headers: r.headers, data: await r.json() };
}
before(async () => {
  const env = {
    ...process.env,
    PORT: String(port),
    DB_FILE: path.join(dir, "t.sqlite"),
  };
  for (const k of ["DATABASE_URL", "REDIS_URL", "SCORE"]) delete env[k];
  for (const k of ["DIRECTOR", "OPERATOR", "CRITIC"])
    delete env[k + "_PASSWORD"];
  server = spawn(process.execPath, ["dist/main.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(base + "/health");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  for (const name of ["director", "operator", "critic"])
    tokens[name] = (
      await call("login", "", { name, password: name + "-local" })
    ).data.token;
});
after(() => server.kill());
const open = { action: "open", version: 0, key: "k1" };
const queue = { action: "queue", version: 1, key: "k2", target: [3, 5, 16] };

test("api: wrong password is 401", async () =>
  assert.equal(
    (await call("login", "", { name: "critic", password: "wrong-password" }))
      .status,
    401,
  ));
test("api: missing token is 401", async () =>
  assert.equal((await call("api/score", "bad")).status, 401));
test("api: responses carry a request id", async () =>
  assert.ok(
    (await call("api/score", tokens.critic)).headers.get("x-request-id"),
  ));
test("api: invalid show name is 400", async () =>
  assert.equal((await call("api/show/BAD_NAME", tokens.critic)).status, 400));
test("api: unknown field is 400", async () =>
  assert.equal(
    (await call("api/show/a", tokens.director, { ...open, extra: 1 })).status,
    400,
  ));
test("api: critic cannot open, nothing changes", async () => {
  assert.equal((await call("api/show/a", tokens.critic, open)).status, 403);
  assert.equal((await call("api/show/a", tokens.critic)).data.version, 0);
});
test("api: open then identical retry returns the original", async () => {
  const first = await call("api/show/b", tokens.director, open);
  const retry = await call("api/show/b", tokens.director, open);
  assert.equal(first.data.version, 1);
  assert.deepEqual(retry.data, first.data);
  assert.equal((await call("api/show/b/events", tokens.critic)).data.length, 1);
});
test("api: reused key with new meaning is 409", async () =>
  assert.equal(
    (await call("api/show/b", tokens.director, { ...queue, key: "k1" })).status,
    409,
  ));
test("api: stale version is 409", async () =>
  assert.equal(
    (await call("api/show/b", tokens.director, { ...queue, version: 0 }))
      .status,
    409,
  ));
test("api: unguaranteed target is 409", async () =>
  assert.equal(
    (
      await call("api/show/b", tokens.director, {
        ...queue,
        target: [0, 2, 16],
      })
    ).status,
    409,
  ));
test("api: two commands on one version, only one wins", async () => {
  const both = await Promise.all(
    ["x", "y"].map((key) =>
      call("api/show/b", tokens.director, { ...queue, key }),
    ),
  );
  assert.deepEqual(both.map((r) => r.status < 300).sort(), [false, true]);
});
test("api: history keeps the old version", async () => {
  assert.equal(
    (await call("api/show/b?at=1", tokens.critic)).data.phase,
    "Live",
  );
  assert.equal((await call("api/show/b?at=9", tokens.critic)).status, 400);
});
