/**
 * snap.js – Grid and point snapping helpers
 */

/**
 * Snap a point to nearest grid position
 * @param {{x,y}} pt
 * @param {number} gridSize – grid cell size in metres
 * @returns {{x,y}}
 */
export function snapToGrid(pt, gridSize = 0.1) {
    return {
        x: Math.round(pt.x / gridSize) * gridSize,
        y: Math.round(pt.y / gridSize) * gridSize,
    };
}

/**
 * Snap to nearest existing point if within tolerance
 * @param {{x,y}}   pt
 * @param {Array<{x,y}>} candidates
 * @param {number}  tol – tolerance in metres
 * @returns {{x,y}}
 */
export function snapToPoint(pt, candidates, tol = 0.05) {
    let best = null, bestDist = tol;
    for (const c of candidates) {
        const d = Math.hypot(pt.x - c.x, pt.y - c.y);
        if (d < bestDist) { bestDist = d; best = c; }
    }
    return best ?? pt;
}

/**
 * Convert Konva stage coordinates to world coordinates (metres)
 * @param {Konva.Stage} stage
 * @param {{x,y}} stagePos – position in stage pixels
 * @param {number} scale – pixels per metre
 * @param {{x,y}} origin – world origin in stage pixels
 */
export function stageToWorld(stagePos, scale, origin) {
    return {
        x: (stagePos.x - origin.x) / scale,
        y: (stagePos.y - origin.y) / scale,
    };
}

export function worldToStage(worldPos, scale, origin) {
    return {
        x: worldPos.x * scale + origin.x,
        y: worldPos.y * scale + origin.y,
    };
}
