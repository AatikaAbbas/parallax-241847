// node scripts/compare.cjs data/studio.json -> exports/model-report.json (does not change the deployed model)
const fs = require("fs"),
  crypto = require("crypto"),
  { predict, vec } = require("./model.cjs");
const raw = fs.readFileSync(process.argv[2], "utf8"),
  json = JSON.parse(raw);
const data = Array.isArray(json) ? json : json.observations;
const session = (r) => Number(String(r.batch).replace(/\D/g, ""));
const split = (a, b) => data.filter((r) => session(r) >= a && session(r) <= b);
const train = split(1, 75),
  valid = split(76, 90),
  dev = split(1, 90),
  test = split(91, 140);
if (!train.length || !valid.length || !test.length)
  throw new Error("Empty split: check batch format");

const mean = (rows) => rows.reduce((s, r) => s + r.visible, 0) / rows.length;
const fitConstant = (rows) => ({ type: "constant", p: mean(rows) });
function fitLogistic(rows) {
  // batch gradient descent, zero start, deterministic
  const w = [0, 0, 0, 0];
  for (let it = 0; it < 5000; it++) {
    const g = [0, 0, 0, 0];
    for (const r of rows) {
      const e = predict({ type: "logistic", w }, r) - r.visible;
      [1, ...vec(r)].forEach((v, i) => (g[i] += e * v));
    }
    g.forEach((v, i) => (w[i] -= v / rows.length));
  }
  return { type: "logistic", w };
}
const fitKnn = (rows, k) => ({
  type: "knn",
  k,
  rows: rows.map((r) => [...vec(r), r.visible]),
});
const mse = (m, rows) =>
  rows.reduce((s, r) => s + (predict(m, r) - r.visible) ** 2, 0) / rows.length;

const k = [15, 31, 61, 101]
  .map((k) => [mse(fitKnn(train, k), valid), k])
  .sort((a, b) => a[0] - b[0])[0][1];
const fitters = {
  constant: fitConstant,
  logistic: fitLogistic,
  knn: (rows) => fitKnn(rows, k),
};
const report = {
  dataSha256: crypto.createHash("sha256").update(raw).digest("hex"),
  features: ["contrast/100", "focus/100", "haze/25"],
  k,
  models: {},
};
for (const [name, fit] of Object.entries(fitters))
  report.models[name] = { validationMSE: mse(fit(train), valid) };
const selected = Object.keys(fitters).sort(
  (a, b) => report.models[a].validationMSE - report.models[b].validationMSE,
)[0];
for (const [name, fit] of Object.entries(fitters)) {
  // refit on 1-90, evaluate once on 91-140
  const m = fit(dev),
    bands = [0, 1, 2, 3, 4].map((i) => {
      const rows = test.filter(
        (r) => Math.min(4, Math.floor(predict(m, r) * 5)) === i,
      );
      return rows.length
        ? {
            band: i,
            n: rows.length,
            predicted:
              rows.reduce((s, r) => s + predict(m, r), 0) / rows.length,
            observed: mean(rows),
          }
        : { band: i, n: 0, empty: true };
    });
  Object.assign(report.models[name], {
    testMSE: mse(m, test),
    testN: test.length,
    bands,
  });
  if (name === selected) {
    const groups = {};
    for (const r of test) (groups[r.batch] ||= []).push(r);
    report.worstSession = Object.entries(groups)
      .map(([batch, rows]) => ({
        batch,
        n: rows.length,
        mse: mse(m, rows),
        observed: mean(rows),
      }))
      .sort((a, b) => b.mse - a.mse)[0];
  }
}
report.selected = selected;
fs.mkdirSync("exports", { recursive: true });
fs.writeFileSync("exports/model-report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
