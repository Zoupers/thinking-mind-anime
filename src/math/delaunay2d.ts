/**
 * Fast, zero-dependency Bowyer-Watson 2D Delaunay Triangulation.
 * Maximizes the minimum angle of all triangles and guarantees zero crossing edges,
 * producing a clean, stable, non-scratchy 2D neural mesh.
 */

export interface Point2D {
  x: number;
  y: number;
}

interface Triangle {
  a: number;
  b: number;
  c: number;
  cx: number;
  cy: number;
  rSq: number;
}

function makeCircumTriangle(
  pts: Point2D[],
  a: number,
  b: number,
  c: number
): Triangle | null {
  const pa = pts[a];
  const pb = pts[b];
  const pc = pts[c];

  const ax = pa.x;
  const ay = pa.y;
  const bx = pb.x;
  const by = pb.y;
  const cx = pc.x;
  const cy = pc.y;

  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-10) return null;

  const aSq = ax * ax + ay * ay;
  const bSq = bx * bx + by * by;
  const cSq = cx * cx + cy * cy;

  const ux = (aSq * (by - cy) + bSq * (cy - ay) + cSq * (ay - by)) / d;
  const uy = (aSq * (cx - bx) + bSq * (ax - cx) + cSq * (bx - ax)) / d;

  const dx = ux - ax;
  const dy = uy - ay;
  return { a, b, c, cx: ux, cy: uy, rSq: dx * dx + dy * dy };
}

function minTriangleAngleRad(pts: Point2D[], a: number, b: number, c: number): number {
  const pa = pts[a];
  const pb = pts[b];
  const pc = pts[c];

  const ab2 = (pb.x - pa.x) ** 2 + (pb.y - pa.y) ** 2;
  const bc2 = (pc.x - pb.x) ** 2 + (pc.y - pb.y) ** 2;
  const ca2 = (pa.x - pc.x) ** 2 + (pa.y - pc.y) ** 2;

  const ab = Math.sqrt(ab2);
  const bc = Math.sqrt(bc2);
  const ca = Math.sqrt(ca2);
  if (ab < 1e-6 || bc < 1e-6 || ca < 1e-6) return 0;

  const cosA = Math.max(-1, Math.min(1, (ab2 + ca2 - bc2) / (2 * ab * ca)));
  const cosB = Math.max(-1, Math.min(1, (ab2 + bc2 - ca2) / (2 * ab * bc)));
  const cosC = Math.max(-1, Math.min(1, (bc2 + ca2 - ab2) / (2 * bc * ca)));
  return Math.min(Math.acos(cosA), Math.acos(cosB), Math.acos(cosC));
}

/**
 * Computes clean, filtered 2D Delaunay edges `[i, j][]` for a set of 2D points,
 * pruning extreme outer convex-hull skinnies and overly long peripheral chords.
 */
export function buildStableDelaunayEdges(
  inputPoints: Point2D[],
  maxEdgeLength: number,
  minOuterAngleDeg = 18
): Array<[number, number]> {
  const n = inputPoints.length;
  if (n < 3) return [];

  // Compute bounding box for super-triangle
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = inputPoints[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const dx = maxX - minX;
  const dy = maxY - minY;
  const deltaMax = Math.max(dx, dy, 1) * 4;
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  const pts: Point2D[] = inputPoints.slice();
  const s0 = n;
  const s1 = n + 1;
  const s2 = n + 2;
  pts.push(
    { x: midX - deltaMax * 2, y: midY - deltaMax },
    { x: midX, y: midY + deltaMax * 2 },
    { x: midX + deltaMax * 2, y: midY - deltaMax }
  );

  const superTri = makeCircumTriangle(pts, s0, s1, s2);
  if (!superTri) return [];

  let triangles: Triangle[] = [superTri];

  for (let pIdx = 0; pIdx < n; pIdx++) {
    const p = pts[pIdx];
    const bad: Triangle[] = [];
    const kept: Triangle[] = [];

    for (let t = 0; t < triangles.length; t++) {
      const tri = triangles[t];
      const dSq = (p.x - tri.cx) ** 2 + (p.y - tri.cy) ** 2;
      if (dSq < tri.rSq + 1e-9) {
        bad.push(tri);
      } else {
        kept.push(tri);
      }
    }

    // Collect boundary polygon edges of the cavity (edges appearing exactly once among bad triangles)
    const edgeCount = new Map<string, { u: number; v: number; count: number }>();
    const pushEdge = (u: number, v: number) => {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      const key = `${lo}_${hi}`;
      const existing = edgeCount.get(key);
      if (existing) {
        existing.count++;
      } else {
        edgeCount.set(key, { u, v, count: 1 });
      }
    };

    for (let b = 0; b < bad.length; b++) {
      const tri = bad[b];
      pushEdge(tri.a, tri.b);
      pushEdge(tri.b, tri.c);
      pushEdge(tri.c, tri.a);
    }

    for (const entry of edgeCount.values()) {
      if (entry.count === 1) {
        const newTri = makeCircumTriangle(pts, entry.u, entry.v, pIdx);
        if (newTri) kept.push(newTri);
      }
    }

    triangles = kept;
  }

  // Extract deduplicated edges from valid non-super, non-sliver triangles
  const minAngleRad = (minOuterAngleDeg * Math.PI) / 180;
  const maxLenSq = maxEdgeLength * maxEdgeLength;
  const edgeSet = new Set<string>();
  const edges: Array<[number, number]> = [];

  const addValidEdge = (u: number, v: number) => {
    const lo = u < v ? u : v;
    const hi = u < v ? v : u;
    const key = `${lo}_${hi}`;
    if (edgeSet.has(key)) return;
    const pu = inputPoints[lo];
    const pv = inputPoints[hi];
    const dSq = (pu.x - pv.x) ** 2 + (pu.y - pv.y) ** 2;
    if (dSq <= maxLenSq) {
      edgeSet.add(key);
      edges.push([lo, hi]);
    }
  };

  for (let t = 0; t < triangles.length; t++) {
    const tri = triangles[t];
    if (tri.a >= n || tri.b >= n || tri.c >= n) continue;

    // Prune razor-thin boundary slivers on the outer perimeter
    const minAng = minTriangleAngleRad(inputPoints, tri.a, tri.b, tri.c);
    if (minAng < minAngleRad) continue;

    addValidEdge(tri.a, tri.b);
    addValidEdge(tri.b, tri.c);
    addValidEdge(tri.c, tri.a);
  }

  return edges;
}
