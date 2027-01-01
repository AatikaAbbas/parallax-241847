// Independent check: imports NOTHING from engine.js or model.js
// usage: node scripts/verify.cjs data/orbit.json data/model.json certificate.json
const fs = require("fs"),
  assert = require("assert");
const [score, model, cert] = process.argv
  .slice(2)
  .map((f) => JSON.parse(fs.readFileSync(f)));
model.type = model.type || "logistic";
const X = (c) => c % 3,
  Y = (c) => Math.floor(c / 3) % 3,
  Z = (c) => Math.floor(c / 9);
const uniq = (a) => [...new Set(a)].sort((p, q) => p - q).join();
function prob(f) {
  const x = [f[0] / 100, f[1] / 100, f[2] / 25];
  if (model.type === "constant") return model.p;
  if (model.type === "logistic")
    return (
      1 /
      (1 +
        Math.exp(
          -(
            model.w[0] +
            model.w[1] * x[0] +
            model.w[2] * x[1] +
            model.w[3] * x[2]
          ),
        ))
    );
  const d = model.rows
    .map((r) => [
      (r[0] - x[0]) ** 2 + (r[1] - x[1]) ** 2 + (r[2] - x[2]) ** 2,
      r[3],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, model.k);
  return d.reduce((s, r) => s + r[1], 0) / d.length;
}
function legalPath(a, b, what) {
  for (let i = 0; i < a.length; i++)
    for (let j = i + 1; j < a.length; j++) {
      assert(b[i] !== b[j], what + ": same cell");
      const u = [X, Y, Z].map((f) => f(a[i]) - f(a[j])),
        v = [X, Y, Z].map((f) => f(b[i]) - f(b[j]));
      // sample the midpoint and quarter points: enough for unit moves
      for (const s of [0.25, 0.5, 0.75])
        assert(
          u.some((p, k) => p + s * (v[k] - p) !== 0),
          what + ": collision",
        );
    }
}
const H = score.haze.length,
  seen = new Map();
assert.strictEqual(cert.model, model.version, "model version differs");
assert.strictEqual(
  cert.root,
  `${score.home.join(",")}|0|0`,
  "root is not the opening",
);
const marks = (p) => p.map((c) => X(c) + Y(c) + 5 * Z(c));
assert(
  !score.seal.every((p) => marks(score.home).includes(p)),
  "opening breaches seal",
);
function check(key) {
  if (seen.has(key)) return seen.get(key);
  const n = cert.nodes[key];
  assert(n, "absent state " + key);
  assert.strictEqual(
    key,
    `${n.pose.join(",")}|${n.t}|${+n.used}`,
    "state mislabelled " + key,
  );
  if (n.t === H) {
    assert.deepStrictEqual(n.pose, score.home, "not home at " + key);
    assert.deepStrictEqual(
      n.value,
      { energy: 0, loss: 0 },
      "bad final value " + key,
    );
    seen.set(key, n.value);
    return n.value;
  }
  const moving = n.pose
    .map((c, i) => i)
    .filter((i) => n.target[i] !== n.pose[i]);
  assert(
    n.target.length === n.pose.length && moving.length <= 2,
    "bad instruction " + key,
  );
  for (const i of moving) {
    const a = n.pose[i],
      b = n.target[i];
    assert(b >= 0 && b < 18 && !score.blocked.includes(b), "bad cell " + key);
    assert.strictEqual(
      Math.abs(X(a) - X(b)) + Math.abs(Y(a) - Y(b)) + Math.abs(Z(a) - Z(b)),
      1,
      "not a unit move " + key,
    );
  }
  legalPath(n.pose, n.target, key);
  const need = n.used ? [-1] : [-1, ...moving];
  assert.deepStrictEqual(
    n.next.map((e) => e.stall),
    need,
    "absent branch at " + key,
  );
  const energy = moving.reduce(
    (s, i) => s + (Z(n.pose[i]) === Z(n.target[i]) ? 1 : 2),
    0,
  );
  let worst = null;
  for (const e of n.next) {
    const a = n.target.map((c, i) => (i === e.stall ? n.pose[i] : c)),
      t = n.t + 1;
    legalPath(n.pose, a, key);
    assert.strictEqual(
      e.to,
      `${a.join(",")}|${t}|${+(n.used || e.stall >= 0)}`,
      "wrong successor at " + key,
    );
    const seen10 = [...marks(n.pose), ...marks(a)];
    assert(
      !score.seal.every((p) => seen10.includes(p)),
      "seal breach at " + key,
    );
    const cue = score.cues.find((c) => c.tick === t);
    if (cue) {
      const want = cue.masks || [cue.east, cue.west, cue.roof];
      [
        a.map((c) => X(c) + 3 * Z(c)),
        a.map((c) => Y(c) + 3 * Z(c)),
        a.map((c) => X(c) + 3 * Y(c)),
      ].forEach((got, i) =>
        assert.strictEqual(uniq(got), uniq(want[i]), "cue mismatch at " + key),
      );
    }
    const changed = a.filter((c, i) => c !== n.pose[i]).length;
    const l = Math.floor(
      1000 *
        (1 -
          prob([
            20 * new Set(marks(a)).size,
            100 - 20 * changed,
            score.haze[n.t],
          ])) +
        0.5,
    );
    const child = check(e.to),
      v = { energy: energy + child.energy, loss: l + child.loss };
    if (
      !worst ||
      v.energy > worst.energy ||
      (v.energy === worst.energy && v.loss > worst.loss)
    )
      worst = v;
  }
  assert.deepStrictEqual(n.value, worst, "wrong value at " + key);
  seen.set(key, worst);
  return worst;
}
try {
  check(cert.root);
  console.log(
    "VERIFIED (branches, legality, values; not optimality)",
    cert.nodes[cert.root].value,
  );
} catch (e) {
  console.log("REJECTED:", e.message.split("\n")[0]);
  process.exit(1);
}
