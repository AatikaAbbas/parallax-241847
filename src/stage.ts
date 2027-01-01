import { readFileSync } from "node:fs";
const data = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
export type Cue = { tick: number; masks: number[][] };
export const score: {
  title: string;
  home: number[];
  blocked: number[];
  seal: number[];
  haze: number[];
  cues: Cue[];
} = data(process.env.SCORE === "tide" ? "tide" : "orbit");
export const model = data("model");
export type Position = {
  cells: number[];
  tick: number;
  prev?: number[];
  energy: number;
  loss: number;
  fault: boolean;
};
export function probability(s: {
  contrast: number;
  focus: number;
  haze: number;
}) {
  const x = [1, s.contrast / 100, s.focus / 100, s.haze / 25];
  return 1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * model.w[i], 0)));
}
export const coord = (i: number) => [
  i % 3,
  Math.floor(i / 3) % 3,
  Math.floor(i / 9),
];
const unique = (a: number[]) => Array.from(new Set(a)).sort((a, b) => a - b);
export function project(a: number[]) {
  const pixels = a
    .map(coord)
    .map(([x, y, z]) => [x + 3 * z, y + 3 * z, x + 3 * y, x + y + 5 * z]);
  return [0, 1, 2, 3].map((k) => unique(pixels.map((p) => p[k])));
}
export function analyse(s: Position) {
  const masks = project(s.cells);
  const cue = score.cues.find((c) => c.tick === s.tick);
  const distance =
    cue?.masks.map((m, i) => m.filter((p) => !masks[i].includes(p)).length) ??
    [];
  const wall = unique([...masks[3], ...project(s.prev ?? s.cells)[3]]);
  return {
    masks,
    wall,
    distance,
    match:
      !cue || cue.masks.every((m, i) => unique(m).join() === masks[i].join()),
    next: score.cues.find((c) => c.tick > s.tick),
  };
}
// straight-line centres coincide iff the relative vectors point exactly opposite
function collide(a: number[], b: number[]) {
  const p = a.map(coord),
    q = b.map(coord);
  for (let i = 0; i < a.length; i++)
    for (let j = i + 1; j < a.length; j++) {
      if (b[i] === b[j]) return true;
      const u = p[i].map((v, k) => v - p[j][k]),
        w = q[i].map((v, k) => v - q[j][k]);
      const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
      const size = (z: number[]) => z[0] ** 2 + z[1] ** 2 + z[2] ** 2;
      if (dot < 0 && dot * dot === size(u) * size(w)) return true;
    }
  return false;
}
const step = (a: number, b: number) =>
  coord(a).reduce((n, v, k) => n + Math.abs(v - coord(b)[k]), 0);
export function inspect(s: Position, target: number[], stall = -1) {
  if (
    !Array.isArray(target) ||
    target.length !== s.cells.length ||
    !target.every(
      (i) =>
        Number.isInteger(i) && i >= 0 && i < 18 && !score.blocked.includes(i),
    )
  )
    return null;
  const moving = target
    .map((v, i) => (v !== s.cells[i] ? i : -1))
    .filter((i) => i >= 0);
  if (
    moving.length > 2 ||
    s.tick >= score.haze.length ||
    (stall !== -1 && (s.fault || !moving.includes(stall)))
  )
    return null;
  // one coordinate by one unit (no wrapping between rows)
  if (moving.some((i) => step(s.cells[i], target[i]) !== 1)) return null;
  const cells = target.map((v, i) => (i === stall ? s.cells[i] : v));
  if (collide(s.cells, target) || collide(s.cells, cells)) return null;
  // the wall shows the previous AND the current frame
  const fourth = project(cells)[3];
  const visible = new Set([...project(s.cells)[3], ...fourth]);
  if (score.seal.every((p) => visible.has(p))) return null;
  const cost = moving.reduce(
    (n, i) => n + (Math.abs(target[i] - s.cells[i]) === 9 ? 2 : 1),
    0,
  );
  const light = probability({
    contrast: 20 * fourth.length,
    focus: 100 - 20 * cells.filter((v, i) => v !== s.cells[i]).length,
    haze: score.haze[s.tick],
  });
  const next = {
    tick: s.tick + 1,
    cells,
    prev: s.cells,
    energy: s.energy + cost,
    loss: s.loss + Math.round(1000 * (1 - light)),
    fault: s.fault || stall >= 0, // a used stall stays used
  };
  if (
    next.tick === score.haze.length &&
    cells.some((v, i) => v !== score.home[i])
  )
    return null;
  return analyse(next).match ? next : null;
}
const byCells = (a: number[], b: number[]) => {
  const i = a.findIndex((v, k) => v !== b[k]);
  return i < 0 ? 0 : a[i] - b[i];
};
// every geometrically legal target under full execution, in tie-break order
const geometry = new Map<string, number[][]>();
export function moves(cells: number[]) {
  const key = cells.join();
  let out = geometry.get(key);
  if (out) return out;
  const found: number[][] = [];
  const visit = (a: number[], n: number) => {
    const i = a.length;
    if (i === cells.length) {
      if (!collide(cells, a)) found.push(a);
      return;
    }
    visit([...a, cells[i]], n);
    if (n < 2)
      for (let c = 0; c < 18; c++)
        if (!score.blocked.includes(c) && step(cells[i], c) === 1)
          visit([...a, c], n + 1);
  };
  visit([], 0);
  found.sort(byCells);
  geometry.set(key, found);
  return found;
}
type Value = {
  energy: number;
  loss: number;
  target: number[];
  worstStall: number;
};
const worse = (
  a: { energy: number; loss: number },
  b: { energy: number; loss: number },
) => a.energy - b.energy || a.loss - b.loss;
const memo = new Map<string, Value | null>();
const outcomes = (s: Position, target: number[]) => [
  -1,
  ...(s.fault
    ? []
    : target.map((v, i) => (v !== s.cells[i] ? i : -1)).filter((i) => i >= 0)),
];
// worst case of one instruction; null if any permitted outcome can fail
export function evaluate(s: Position, target: number[]): Value | null {
  const frames = outcomes(s, target).map((stall) => ({
    stall,
    next: inspect(s, target, stall),
  }));
  if (frames.some((f) => !f.next)) return null;
  let worst: Value | null = null;
  for (const { stall, next } of frames) {
    const tail = solve(next!);
    if (!tail) return null;
    const v = {
      energy: next!.energy - s.energy + tail.energy,
      loss: next!.loss - s.loss + tail.loss,
      target,
      worstStall: stall,
    };
    if (!worst || worse(v, worst) > 0) worst = v;
  }
  return worst;
}
// minimax over all permitted stalls
export function solve(s: Position): Value | null {
  if (s.tick === score.haze.length)
    return s.cells.every((v, i) => v === score.home[i])
      ? { energy: 0, loss: 0, target: [], worstStall: -1 }
      : null;
  const key = s.tick + ":" + Number(s.fault) + ":" + s.cells.join();
  if (memo.has(key)) return memo.get(key)!;
  let best: Value | null = null;
  for (const target of moves(s.cells)) {
    const v = evaluate(s, target);
    if (v && (!best || worse(v, best) < 0)) best = v;
  }
  memo.set(key, best);
  return best;
}
export const reset = () => {
  memo.clear();
  geometry.clear();
};
export const options = (s: Position) =>
  s.tick < score.haze.length ? moves(s.cells).filter((t) => inspect(s, t)) : [];
export function recommend(s: Position) {
  const root = solve(s);
  const path: number[][] = [];
  for (let a = s, v = root; v && a.tick < score.haze.length; v = solve(a)) {
    path.push(v.target);
    a = inspect(a, v.target)!;
  }
  return {
    plan: root && {
      cost: root.energy,
      loss: root.loss,
      worstStall: root.worstStall,
      path,
    },
    states: memo.size,
    geometric: s.tick < score.haze.length ? moves(s.cells).length : 0,
    model: model.version,
    show: score.title,
  };
}
