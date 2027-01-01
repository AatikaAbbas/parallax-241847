// 100 warm reads, then 1000 operations (120 decisions), 20 clients
// node scripts/workload.cjs <label>     env: BASE_URL, KILL_PID (replica to stop mid-run)
const fs = require("node:fs");
const { login } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:8080";
const label = process.argv[2] || "healthy";
async function run() {
  const t = {};
  for (const n of ["director", "operator", "critic"]) t[n] = await login(n);
  const nodes = {},
    times = [],
    acked = [],
    unacked = [];
  let failures = 0,
    done = 0,
    killedAt = null;
  async function call(path, who, body) {
    const start = performance.now();
    try {
      const r = await fetch(base + "/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + t[who],
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      await r.json();
      const node = r.headers.get("x-replica");
      if (node) nodes[node] = (nodes[node] || 0) + 1;
      if (!r.ok) throw Error(r.status);
      times.push(performance.now() - start);
      if (body) acked.push(path.split("/")[2] + ":" + body.key);
    } catch {
      failures++;
      if (body) unacked.push(path.split("/")[2] + ":" + body.key);
    }
    if (++done === 400 && process.env.KILL_PID) {
      process.kill(Number(process.env.KILL_PID));
      killedAt = new Date().toISOString();
    }
  }
  for (let i = 0; i < 100; i++) await call("api/show/warm", "critic");
  times.length = 0;
  done = 0;
  const jobs = [];
  for (let s = 0; s < 40; s++) {
    const path = `api/show/${label}-${s}`;
    jobs.push(async () => {
      await call(path, "director", { action: "open", version: 0, key: "o" });
      await call(path, "director", {
        action: "queue",
        version: 1,
        key: "q",
        target: [3, 5, 16],
      });
      await call(path, "operator", {
        action: "record",
        version: 2,
        key: "r",
        stall: -1,
      });
    });
  }
  for (let i = 0; i < 880; i++)
    jobs.push(() => call(`api/show/${label}-${i % 40}`, "critic"));
  jobs.sort(
    (a, b) =>
      ((jobs.indexOf(a) * 7919) % 1009) - ((jobs.indexOf(b) * 7919) % 1009),
  );
  const began = performance.now();
  await Promise.all(
    Array.from({ length: 20 }, async () => {
      while (jobs.length) await jobs.pop()();
    }),
  );
  const seconds = (performance.now() - began) / 1000;
  times.sort((a, b) => a - b);
  const q = (p) => Number(times[Math.ceil(times.length * p) - 1].toFixed(1));
  const result = {
    label,
    operations: done,
    clients: 20,
    seconds: Number(seconds.toFixed(2)),
    throughput: Math.round(done / seconds),
    p50ms: q(0.5),
    p95ms: q(0.95),
    failures,
    acknowledged: acked.length,
    unacknowledged: unacked.length,
    killedAt,
    replicas: nodes,
    ackedKeys: acked,
  };
  fs.mkdirSync("exports", { recursive: true });
  fs.writeFileSync(`exports/load-${label}.json`, JSON.stringify(result));
  console.log({ ...result, ackedKeys: undefined });
}
run();
