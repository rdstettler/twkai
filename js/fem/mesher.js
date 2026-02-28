/**
 * mesher.js – Polygon triangulation and FEM mesh generation
 * Uses the global earcut library (loaded via CDN)
 *
 * Input: component with outerContour [{x,y}], holes [[{x,y}]], walls [{p1,p2}]
 * Output: { nodes, elements, supports }
 */

/**
 * Convert polygon to flat array for earcut
 * @param {Array<{x,y}>} contour
 * @returns {number[]}
 */
function flattenContour(contour) {
    const arr = [];
    for (const p of contour) { arr.push(p.x, p.y); }
    return arr;
}

/**
 * Triangulate polygon (outer + holes) using earcut.js
 * @param {Array<{x,y}>} outer
 * @param {Array<Array<{x,y}>>} holes
 * @returns {{ vertices: number[], triangles: number[], holeIndices: number[] }}
 */
function triangulate(outer, holes = []) {
    const data = flattenContour(outer);
    const holeIdxs = [];
    for (const hole of holes) {
        holeIdxs.push(data.length / 2);
        const flat = flattenContour(hole);
        flat.forEach(v => data.push(v));
    }
    // earcut is global (loaded via CDN)
    const tris = earcut(data, holeIdxs, 2);
    return { vertices: data, triangles: tris, holeIndices: holeIdxs };
}

/**
 * Point-to-segment distance (2D)
 */
function ptSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * Check if a point lies on a wall segment (within tolerance)
 */
function isOnWall(x, y, walls, tol = 0.05) {
    for (const w of walls) {
        if (ptSegDist(x, y, w.p1.x, w.p1.y, w.p2.x, w.p2.y) < tol) return w;
    }
    return null;
}

/**
 * Build FEM mesh from component geometry
 * @param {object} comp – component
 * @returns {{ nodes, elements, supports }}
 *   nodes:    [{x, y, id}]
 *   elements: [{id, nodeIds:[n0,n1,n2]}]
 *   supports: [{nodeId, dofs:[0|1|2]}]  0=w, 1=θx, 2=θy
 */
export function buildMesh(comp) {
    const { outerContour, holes, walls } = comp;

    if (!outerContour || outerContour.length < 3) {
        throw new Error('Kein gültiges Polygon vorhanden. Mindestens 3 Punkte erforderlich.');
    }

    const { vertices, triangles } = triangulate(outerContour, holes || []);

    // Build node list (dedup by x,y position)
    const nodeMap = new Map();
    const nodes = [];

    const getOrCreate = (x, y) => {
        const key = `${x.toFixed(6)},${y.toFixed(6)}`;
        if (!nodeMap.has(key)) {
            const id = nodes.length;
            nodes.push({ id, x, y });
            nodeMap.set(key, id);
        }
        return nodeMap.get(key);
    };

    const elements = [];
    for (let i = 0; i < triangles.length; i += 3) {
        const i0 = triangles[i], i1 = triangles[i + 1], i2 = triangles[i + 2];
        const x0 = vertices[i0 * 2], y0 = vertices[i0 * 2 + 1];
        const x1 = vertices[i1 * 2], y1 = vertices[i1 * 2 + 1];
        const x2 = vertices[i2 * 2], y2 = vertices[i2 * 2 + 1];
        const n0 = getOrCreate(x0, y0);
        const n1 = getOrCreate(x1, y1);
        const n2 = getOrCreate(x2, y2);

        // Skip degenerate triangles
        const area = 0.5 * Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
        if (area < 1e-8) continue;

        elements.push({
            id: elements.length,
            nodeIds: [n0, n1, n2],
            // centroid for result display
            cx: (x0 + x1 + x2) / 3,
            cy: (y0 + y1 + y2) / 3,
            area,
        });
    }

    // Assign support DOFs for nodes on wall lines
    // bearingType: 'fixed' → all DOFs (w=0, θx=0, θy=0)
    //              'pinned' → w=0 only
    //              'free'   → no constraint
    const supportMap = new Map(); // nodeId → Set of dof indices

    const activewalls = (walls || []).filter(w => w.bearingType !== 'free');

    for (const node of nodes) {
        const w = isOnWall(node.x, node.y, activewalls);
        if (!w) continue;
        const dofs = new Set([0]); // always constrain w
        if (w.bearingType === 'fixed') { dofs.add(1); dofs.add(2); }
        supportMap.set(node.id, dofs);
    }

    const supports = [];
    for (const [nodeId, dofSet] of supportMap) {
        supports.push({ nodeId, dofs: [...dofSet] });
    }

    return { nodes, elements, supports };
}
