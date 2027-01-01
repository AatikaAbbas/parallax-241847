"use strict";
const vec = (r) => [r.contrast / 100, r.focus / 100, r.haze / 25];
function predict(m, r) {
  const x = vec(r);
  if (m.type === "constant") return m.p;
  if (m.type === "logistic")
    return (
      1 /
      (1 + Math.exp(-(m.w[0] + x.reduce((s, v, i) => s + v * m.w[i + 1], 0))))
    );
  const near = m.rows
    .map((q) => [
      q[0] === x[0] && q[1] === x[1] && q[2] === x[2]
        ? 0
        : (q[0] - x[0]) ** 2 + (q[1] - x[1]) ** 2 + (q[2] - x[2]) ** 2,
      q[3],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, m.k);
  return near.reduce((s, n) => s + n[1], 0) / near.length;
}
module.exports = { predict, vec };
