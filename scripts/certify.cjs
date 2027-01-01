// node scripts/certify.cjs  (set SCORE=tide for The Ferryman) -> exports/certificate-*.json
const fs = require("node:fs");
const st = require("../dist/stage"),
  { opening } = require("../dist/show");
const nodes = {};
const key = (s) => `${s.cells.join()}|${s.tick}|${Number(s.fault)}`;
function visit(s) {
  const k = key(s);
  if (nodes[k]) return k;
  const v = st.solve(s);
  if (!v) throw Error("No guaranteed performance");
  nodes[k] = {
    pose: s.cells,
    t: s.tick,
    used: s.fault,
    value: { energy: v.energy, loss: v.loss },
  };
  if (s.tick === st.score.haze.length) return k;
  const moving = v.target
    .map((c, i) => i)
    .filter((i) => v.target[i] !== s.cells[i]);
  nodes[k].target = v.target;
  nodes[k].next = [-1, ...(s.fault ? [] : moving)].map((stall) => ({
    stall,
    to: visit(st.inspect(s, v.target, stall)),
  }));
  return k;
}
const root = visit(opening());
fs.mkdirSync("exports", { recursive: true });
const name = `exports/certificate-${process.env.SCORE === "tide" ? "tide" : "orbit"}.json`;
fs.writeFileSync(
  name,
  JSON.stringify({ model: st.model.version, root, nodes }),
);
console.log(name, Object.keys(nodes).length, "states", nodes[root].value);
