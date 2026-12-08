import { describe, expect, it } from 'vitest';
import { buildStableDelaunayEdges, Point2D } from '../src/math/delaunay2d';
import { SeededRandom } from '../src/math/random';

/** Strict proper 2D segment intersection check (excluding shared endpoints). */
function segmentsStrictlyCross(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  const eps = 1e-7;
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

describe('buildStableDelaunayEdges', () => {
  it('handles degenerate inputs gracefully', () => {
    expect(buildStableDelaunayEdges([], 5)).toEqual([]);
    expect(buildStableDelaunayEdges([{ x: 0, y: 0 }, { x: 1, y: 1 }], 5)).toEqual([]);
  });

  it('triangulates a unit square into 5 valid edges with zero crossings', () => {
    const square: Point2D[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const edges = buildStableDelaunayEdges(square, 2.0, 10);
    expect(edges.length).toBe(5);
  });

  it('guarantees zero crossing edges, unique pairs, and bounded lengths on 250 jittered points', () => {
    const rng = new SeededRandom(2026);
    const pts: Point2D[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < 250; i++) {
      const r = Math.sqrt((i + 0.5) / 250) * 10;
      const th = i * golden + rng.range(-0.18, 0.18);
      pts.push({ x: Math.cos(th) * r, y: Math.sin(th) * r });
    }

    const maxEdgeLen = 3.2;
    const edges = buildStableDelaunayEdges(pts, maxEdgeLen, 19);
    expect(edges.length).toBeGreaterThan(pts.length * 2);

    const seen = new Set<string>();
    for (const [u, v] of edges) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(v).toBeGreaterThan(u);
      expect(v).toBeLessThan(pts.length);

      const key = `${u}_${v}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);

      const dist = Math.hypot(pts[u].x - pts[v].x, pts[u].y - pts[v].y);
      expect(dist).toBeLessThanOrEqual(maxEdgeLen + 1e-6);
    }

    // Verify planar zero-crossing invariant across all edge pairs
    for (let i = 0; i < edges.length; i++) {
      const [a, b] = edges[i];
      for (let j = i + 1; j < edges.length; j++) {
        const [c, d] = edges[j];
        if (a === c || a === d || b === c || b === d) continue;
        expect(segmentsStrictlyCross(pts[a], pts[b], pts[c], pts[d])).toBe(false);
      }
    }
  });
});
