// Independent check of an impossibility proof. Imports nothing from the planner.
const assert = require("node:assert/strict");
const { score, root, nodes } = JSON.parse(
  require("node:fs").readFileSync(
    process.argv[2] || "exports/impossible-matinee.json",
  ),
);
const X = (c) => [c % 3, Math.floor(c / 3) % 3, Math.floor(c / 9)];
const set = (a) => [...new Set(a)].sort((p, q) => p - q).join();
const dist = (a, b) => X(a).reduce((n, v, k) => n + Math.abs(v - X(b)[k]), 0);
const clash = (a, b) =>
  a.some((_, i) =>
    a.some((_, j) => {
      if (j <= i) return false;
      if (b[i] === b[j]) return true;
      const u = X(a[i]).map((v, k) => v - X(a[j])[k]),
        w = X(b[i]).map((v, k) => v - X(b[j])[k]);
      return [0.25, 0.5, 0.75].some((s) =>
        u.every((v, k) => v + s * (w[k] - v) === 0),
      );
    }),
  );
function violates(pose, target, actual, t) {
  if (clash(pose, target) || clash(pose, actual)) return true;
  const wall = [...pose, ...actual].map((c) => X(c)[0] + X(c)[1] + 5 * X(c)[2]);
  if (score.seal.every((p) => wall.includes(p))) return true;
  const cue = score.cues.find((c) => c.tick === t);
  const shadow = [
    actual.map((c) => X(c)[0] + 3 * X(c)[2]),
    actual.map((c) => X(c)[1] + 3 * X(c)[2]),
    actual.map((c) => X(c)[0] + 3 * X(c)[1]),
  ];
  if (cue && shadow.some((m, i) => set(m) !== set(cue.masks[i]))) return true;
  return t === score.haze.length && actual.join() !== score.home.join();
}
const done = new Set();
function check(k) {
  if (done.has(k)) return;
  const n = nodes[k];
  assert.ok(
    n && k === `${n.pose.join()}|${n.t}|${Number(n.used)}`,
    "absent state " + k,
  );
  assert.ok(n.t < score.haze.length, "closing state claimed losing " + k);
  // every geometric instruction, enumerated here independently
  const options = n.pose.map((c) => [
    c,
    ...[...Array(18).keys()].filter(
      (d) => !score.blocked.includes(d) && dist(c, d) === 1,
    ),
  ]);
  const all = options
    .reduce((acc, o) => acc.flatMap((a) => o.map((v) => [...a, v])), [[]])
    .filter(
      (t) =>
        t.filter((v, i) => v !== n.pose[i]).length <= 2 && !clash(n.pose, t),
    );
  const given = new Set(n.refute.map((r) => r.target.join()));
  for (const t of all)
    assert.ok(given.has(t.join()), "unrefuted instruction " + t + " at " + k);
  for (const r of n.refute) {
    assert.ok(
      r.stall === -1 || (!n.used && r.target[r.stall] !== n.pose[r.stall]),
      "bad stall " + k,
    );
    const actual = r.target.map((v, i) => (i === r.stall ? n.pose[i] : v));
    if (r.to === null) {
      assert.ok(
        violates(n.pose, r.target, actual, n.t + 1),
        "no violation " + k,
      );
      continue;
    }
    assert.ok(
      !violates(n.pose, r.target, actual, n.t + 1),
      "violating edge followed " + k,
    );
    assert.equal(
      r.to,
      `${actual.join()}|${n.t + 1}|${Number(n.used || r.stall >= 0)}`,
    );
    check(r.to);
  }
  done.add(k);
}
assert.equal(root, `${score.home.join()}|0|0`, "root is not the opening");
check(root);
console.log("VERIFIED impossible:", done.size, "losing states");
