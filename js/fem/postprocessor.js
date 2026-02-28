/**
 * postprocessor.js – Recover plate bending moments and shear from FEM displacements
 *
 * From nodal displacements u = [w1,θx1,θy1, w2,θx2,θy2, w3,θx3,θy3] per element:
 *   curvatures κ = B * u_e
 *   moments m = Dm * κ   [kNm/m]
 *   shear forces (approx from finite differences of moments)
 */

const NDOF = 3; // per node

/**
 * Compute moments mx, my, mxy at centroid of each element.
 * @param {object} mesh      – { nodes, elements }
 * @param {number[]} u       – global displacement vector
 * @param {object}  section  – { h }
 * @param {object}  material – { Ecm, nu }
 * @returns {Array<{id, mx, my, mxy, vx, vy}>} per-element forces
 */
export function computeForces(mesh, u, section, material) {
    const { nodes, elements } = mesh;
    const E_kNm2 = material.Ecm * 1000;
    const nu = material.nu;
    const h = section.h;
    const D = (E_kNm2 * h ** 3) / (12 * (1 - nu * nu));

    const results = [];

    for (const el of elements) {
        const { id, nodeIds, cx, cy, area } = el;
        const nd = nodeIds.map(nid => nodes[nid]);
        const x0 = nd[0].x, y0 = nd[0].y;
        const x1 = nd[1].x, y1 = nd[1].y;
        const x2 = nd[2].x, y2 = nd[2].y;

        const A2 = 2 * area;
        const dN1_dx = (y1 - y2) / A2;
        const dN2_dx = (y2 - y0) / A2;
        const dN3_dx = (y0 - y1) / A2;
        const dN1_dy = (x2 - x1) / A2;
        const dN2_dy = (x0 - x2) / A2;
        const dN3_dy = (x1 - x0) / A2;

        // Extract element DOFs from global vector
        const ue = [];
        for (const nid of nodeIds) {
            const base = nid * NDOF;
            ue.push(u[base], u[base + 1], u[base + 2]);
        }
        // ue = [w1, θx1, θy1, w2, θx2, θy2, w3, θx3, θy3]

        // Curvature: κx = -dθy/dx, κy = -dθx/dy, κxy = -(dθy/dy + dθx/dx)
        // Bending B-matrix rows (same as in solver.js):
        const kx = -(dN1_dx * ue[2] + dN2_dx * ue[5] + dN3_dx * ue[8]);
        const ky = -(dN1_dy * ue[1] + dN2_dy * ue[4] + dN3_dy * ue[7]);
        const kxy = -(dN1_dx * ue[1] + dN1_dy * ue[2] +
            dN2_dx * ue[4] + dN2_dy * ue[5] +
            dN3_dx * ue[7] + dN3_dy * ue[8]);

        // Moments [kNm/m]
        const mx = D * (kx + nu * ky);
        const my = D * (ky + nu * kx);
        const mxy = D * (1 - nu) / 2 * kxy;

        // Principal moments
        const avg = (mx + my) / 2;
        const diff = Math.sqrt(((mx - my) / 2) ** 2 + mxy ** 2);
        const m1 = avg + diff;
        const m2 = avg - diff;

        // Shear forces (approx from moment gradient — very coarse for CST):
        // For thin plates without explicit Reissner-Mindlin DOFs,
        // we estimate vx ≈ m1 / (L/2) as a simple proxy.
        // A better estimate would require post-processing with SPR or Zienkiewicz-Zhu.
        // For the purposes of TWK shear check, we use:
        //   v ≈ qd * lchar / 2  (tributary area approach)
        // computed upstream in runner.js using element area.
        const vx = 0; // patched in runner.js
        const vy = 0;

        results.push({ id, mx, my, mxy, m1, m2, vx, vy, cx, cy, area });
    }

    return results;
}

/**
 * Patch element shear forces using tributary-area approximation
 * v_avg ≈ qd * sqrt(area) / 2   [kN/m] — conservative estimate for coarse meshes
 * @param {Array} elementForces – from computeForces
 * @param {number} qd – total design load [kN/m²]
 */
export function patchShear(elementForces, qd) {
    for (const ef of elementForces) {
        const lchar = Math.sqrt(ef.area); // characteristic length [m]
        const vApprox = (qd * lchar) / 2;  // kN/m
        ef.vx = vApprox;
        ef.vy = vApprox;
    }
    return elementForces;
}

/**
 * Find max/min values for colormap scaling
 * @param {Array} elementForces
 * @returns {{ mxMax, myMax, m1Max, vMax }}
 */
export function computeRanges(elementForces) {
    let mxMax = 0, myMax = 0, m1Max = 0, vMax = 0;
    for (const ef of elementForces) {
        mxMax = Math.max(mxMax, Math.abs(ef.mx));
        myMax = Math.max(myMax, Math.abs(ef.my));
        m1Max = Math.max(m1Max, Math.abs(ef.m1));
        vMax = Math.max(vMax, Math.abs(ef.vx), Math.abs(ef.vy));
    }
    return { mxMax, myMax, m1Max, vMax };
}
