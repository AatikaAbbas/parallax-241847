// Finite explanation for the impossible matinee score (first cue moved to beat 1)
const fs = require("node:fs");
const st = require("../dist/stage"),
  { opening } = require("../dist/show");
st.score.cues[0].tick = 1;
st.reset();
const nodes = {};
const key = (s) => `${s.cells.join()}|${s.tick}|${Number(s.fault)}`;
function lose(s) {
  const k = key(s);
  if (nodes[k]) return k;
  nodes[k] = { pose: s.cells, t: s.tick, used: s.fault, refute: [] };
  for (const target of st.moves(s.cells)) {
    const stalls = [
      -1,
      ...(s.fault ? [] : [0, 1, 2].filter((i) => target[i] !== s.cells[i])),
    ];
    const bad =
      stalls.find((x) => !st.inspect(s, target, x)) ??
      stalls.find((x) => !st.solve(st.inspect(s, target, x)));
    if (bad === undefined) throw Error("State is not losing");
    const next = st.inspect(s, target, bad);
    nodes[k].refute.push({ target, stall: bad, to: next ? lose(next) : null });
  }
  return k;
}
if (st.solve(opening())) throw Error("Score is feasible");
const root = lose(opening());
fs.mkdirSync("exports", { recursive: true });
fs.writeFileSync(
  "exports/impossible-matinee.json",
  JSON.stringify({ score: st.score, root, nodes }),
);
console.log("losing states:", Object.keys(nodes).length);
