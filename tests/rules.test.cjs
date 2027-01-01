const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { opening, decide } = require("../dist/show");
const st = require("../dist/stage");
const at = (cells, extra = {}) => ({ ...opening(), cells, ...extra });

test("no wrap from end of a row", () =>
  assert.equal(st.inspect(at([2, 12, 16]), [3, 12, 16]), null));
test("swap refused", () =>
  assert.equal(st.inspect(at([0, 1, 16]), [1, 0, 16]), null));
test("a used stall stays used", () => {
  const next = st.inspect(at(st.score.home, { fault: true }), st.score.home);
  assert.equal(next.fault, true);
});
test("seal is checked across two frames", () => {
  // marks {0,2,8} then {1,2,8}; seal of The Twins is {0,2,6}
  st.score.seal.splice(0, 3, 0, 1, 2);
  assert.equal(st.inspect(at([0, 2, 16]), [1, 2, 16]), null);
  st.score.seal.splice(0, 3, 0, 2, 6);
});
test("opening has a guaranteed plan ending at home", () => {
  st.reset();
  const { plan } = st.recommend(opening());
  assert.ok(plan);
  assert.deepEqual(plan.path.at(-1), st.score.home);
});
test("every permitted outcome of the policy continues", () => {
  (function walk(s, seen) {
    if (s.tick === st.score.haze.length) return;
    const key = s.tick + ":" + s.fault + ":" + s.cells;
    if (seen.has(key)) return;
    seen.add(key);
    const v = st.solve(s);
    assert.ok(v);
    const stalls = [-1, ...(s.fault ? [] : [0, 1, 2])];
    for (const k of stalls) {
      if (k >= 0 && v.target[k] === s.cells[k]) continue;
      const next = st.inspect(s, v.target, k);
      assert.ok(next);
      walk(next, seen);
    }
  })(opening(), new Set());
});
test("payload must belong to the action", () =>
  assert.throws(() =>
    decide(
      opening(),
      { action: "open", version: 0, key: "k", stall: 0 },
      "director",
    ),
  ));
test("blocked cell refused", () =>
  assert.equal(st.inspect(at([1, 2, 16]), [4, 2, 16]), null));
test("three moving cubes refused", () =>
  assert.equal(st.inspect(opening(), [3, 5, 15]), null));
test("duplicate destination refused", () =>
  assert.equal(st.inspect(at([0, 2, 16]), [1, 1, 16]), null));
test("stall of a stationary cube refused", () =>
  assert.equal(st.inspect(opening(), [3, 5, 16], 2), null));
test("vertical move costs two", () =>
  assert.equal(
    st.inspect(at([3, 5, 16], { tick: 2 }), [12, 14, 16]).energy,
    4,
  ));
test("cue with extra dark pixels does not match", () => {
  const s = at([0, 2, 16], { tick: 2 });
  assert.equal(st.analyse(s).match, false);
});
