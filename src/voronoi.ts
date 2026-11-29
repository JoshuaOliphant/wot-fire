export type Pt = [number, number];

/** Clip a convex polygon to the half-plane closer to `a` than to `b` (Sutherland-Hodgman). */
function clip(poly: Pt[], a: Pt, b: Pt): Pt[] {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const nx = b[0] - a[0];
  const ny = b[1] - a[1];
  const side = (p: Pt) => (p[0] - mx) * nx + (p[1] - my) * ny; // <= 0 means closer to a
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const sp = side(p);
    const sq = side(q);
    if (sp <= 0) out.push(p);
    if ((sp <= 0) !== (sq <= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

/** Brute-force Voronoi cells, O(n^2). Plenty fast for a couple dozen sites. */
export function voronoi(sites: Pt[], w: number, h: number): Pt[][] {
  return sites.map((a, i) => {
    let cell: Pt[] = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    sites.forEach((b, j) => {
      if (i !== j && cell.length) cell = clip(cell, a, b);
    });
    return cell;
  });
}

/** Roughen straight cell edges a little so borders look hand-drawn. Deterministic per edge. */
export function roughPath(cell: Pt[], amp = 6): string {
  const parts: string[] = [];
  for (let i = 0; i < cell.length; i++) {
    const p = cell[i];
    const q = cell[(i + 1) % cell.length];
    if (i === 0) parts.push(`M${p[0].toFixed(1)},${p[1].toFixed(1)}`);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    // midpoint offset seeded by the (order-independent) edge so neighbors share the same wiggle
    const key = Math.round(p[0] + q[0]) * 31 + Math.round(p[1] + q[1]) * 17;
    const off = (((Math.sin(key) * 10000) % 1) - 0.5) * 2 * Math.min(amp, len / 6);
    const sx = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? 1 : -1;
    const nx = (-(q[1] - p[1]) / (len || 1)) * off * sx;
    const ny = ((q[0] - p[0]) / (len || 1)) * off * sx;
    const cx = (p[0] + q[0]) / 2 + nx;
    const cy = (p[1] + q[1]) / 2 + ny;
    parts.push(`Q${cx.toFixed(1)},${cy.toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`);
  }
  return parts.join(' ') + 'Z';
}
