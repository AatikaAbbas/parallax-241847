// Private copy of The Twins: first cue moved from beat 2 to beat 1; fewest pixel edits
const st = require("../dist/stage"),
  { opening } = require("../dist/show");
st.score.cues[0].tick = 1;
const original = JSON.stringify(st.score.cues);
const feasible = () => (st.reset(), !!st.solve(opening()));
console.log("matinee guaranteed feasible:", feasible());
// A guaranteed cue image must be the shadow of some legal pose, so only those are searched.
const cells = [...Array(18).keys()].filter(
  (c) => !st.score.blocked.includes(c),
);
const poses = [];
for (const a of cells)
  for (const b of cells)
    for (const c of cells)
      if (new Set([a, b, c]).size === 3) poses.push([a, b, c]);
const cues = JSON.parse(original);
const choices = cues.map((cue) => {
  const seen = new Map();
  for (const pose of poses) {
    const masks = st.project(pose).slice(0, 3);
    const edits = [];
    masks.forEach((m, i) => {
      for (let p = 0; p < 9; p++)
        if (m.includes(p) !== cue.masks[i].includes(p))
          edits.push([cue.tick, i, p]);
    });
    seen.set(JSON.stringify(masks), { masks, edits });
  }
  return [...seen.values()].sort((a, b) => a.edits.length - b.edits.length);
});
const order = (a, b) => {
  for (let i = 0; i < a.length; i++)
    for (let k = 0; k < 3; k++)
      if (a[i][k] !== b[i][k]) return a[i][k] - b[i][k];
  return 0;
};
const began = Date.now();
for (let total = 1; total <= 20; total++) {
  const found = [];
  (function pick(i, left, picked) {
    if (i === cues.length) {
      if (!left) found.push({ picked, edits: picked.flatMap((c) => c.edits) });
      return;
    }
    for (const c of choices[i]) {
      if (c.edits.length > left) break;
      pick(i + 1, left - c.edits.length, [...picked, c]);
    }
  })(0, total, []);
  console.log("edits", total, "candidates", found.length);
  found.sort((a, b) => order(a.edits, b.edits));
  for (const { picked, edits } of found) {
    st.score.cues = cues.map((c, i) => ({
      tick: c.tick,
      masks: picked[i].masks,
    }));
    if (feasible()) {
      console.log(
        "smallest concession [beat, screen, pixel]:",
        JSON.stringify(edits),
      );
      process.exit(0);
    }
    if (Date.now() - began > 150000) {
      console.log("time limit reached at", total, "edits");
      process.exit(1);
    }
  }
}
