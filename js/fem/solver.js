/**
 * solver.js – Mindlin plate FEM solver (triangular DKT-like element)
 * 3 nodes × 3 DOF (w, θx, θy) = 9 DOF per element
 *
 * Reference: Batoz & Tahar (1982); simplified for isotropic thin plates.
 * For thin plates (h/L < 0.1), Kirchhoff assumption is valid.
 */

const NDOF_PER_NODE = 3; // w, θx, θy

/**
 * Compute element stiffness matrix Ke (9×9) for a triangular DKT element.
 * Uses the displacement-based formulation with 3-point integration.
 *
 * @param {number[]} xy – flat [x0,y0,x1,y1,x2,y2]
 * @param {number}   h  – plate thickness [m]
 * @param {number}   E  – Young's modulus [kN/m²]
 * @param {number}   nu – Poisson ratio
 * @returns {number[][]} Ke 9×9 matrix
 */
function elementStiffness(xy, h, E, nu) {
    const [x0, y0, x1, y1, x2, y2] = xy;

    // Area
    const area = 0.5 * Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
    if (area < 1e-12) return zeros(9, 9);

    // Flexural rigidity D [kNm]
    const D = (E * h ** 3) / (12 * (1 - nu * nu));

    // Derived edge vectors for shape function derivatives
    const x10 = x1 - x0, y10 = y1 - y0;
    const x20 = x2 - x0, y20 = y2 - y0;

    // B-matrix for constant-strain plate (DKT simplified bending B-matrix at centroid)
    // For thin plate: κ = [κx, κy, 2κxy] = B * u_e
    // Using natural coordinates ξ, η; centroid at (1/3, 1/3)
    const A2 = 2 * area;

    // Shape function derivatives (constant-strain triangle)
    const dN1_dx = (y1 - y2) / A2;
    const dN2_dx = (y2 - y0) / A2;
    const dN3_dx = (y0 - y1) / A2;
    const dN1_dy = (x2 - x1) / A2;
    const dN2_dy = (x0 - x2) / A2;
    const dN3_dy = (x1 - x0) / A2;

    // Simplified DKT Bending B-matrix (9 cols = [w1,θx1,θy1, w2,θx2,θy2, w3,θx3,θy3])
    // Using the rotation-only B-matrix (Kirchhoff, thin plate):
    // κx  = -dθy/dx    or equivalently ∂²w/∂x²
    // κy  = -dθx/dy
    // κxy = -(dθy/dy + dθx/dx)
    //
    // B = [0, 0, -dNi/dx;  0, dNi/dy, 0;  0, -dNi/dy, -dNi/dx] per node i
    // Expanded for 3 nodes:

    const B = [
        // Row κx: cols [w1, θx1, θy1, w2, θx2, θy2, w3, θx3, θy3]
        [0, 0, -dN1_dx, 0, 0, -dN2_dx, 0, 0, -dN3_dx],
        // Row κy:
        [0, dN1_dy, 0, 0, dN2_dy, 0, 0, dN3_dy, 0],
        // Row 2κxy:
        [0, -dN1_dx, -dN1_dy, 0, -dN2_dx, -dN2_dy, 0, -dN3_dx, -dN3_dy],
    ];

    // Elasticity matrix Dm for bending
    const Dm = [
        [D, D * nu, 0],
        [D * nu, D, 0],
        [0, 0, D * (1 - nu) / 2],
    ];

    // Ke = area * B^T * Dm * B  (constant strain, 1 integration point)
    const KB = matMul(Dm, B);          // 3×9
    const Ke = matMulTrans(B, KB);     // 9×9  (B^T * Dm * B)
    return scalarMul(Ke, area);
}

/** Assemble global stiffness matrix K and load vector f */
export function assemble(mesh, section, material, qd) {
    const { nodes, elements, supports } = mesh;
    const nDOF = nodes.length * NDOF_PER_NODE;

    // Dense matrix (acceptable for ≤ 1000 nodes ≈ 3000 DOF)
    const K = zeros(nDOF, nDOF);
    const f = new Array(nDOF).fill(0);

    // Material
    const E_kNm2 = material.Ecm * 1000; // N/mm² → kN/m²
    const nu = material.nu;
    const h_m = section.h;             // m

    for (const el of elements) {
        const { nodeIds } = el;
        const nd = nodeIds.map(id => nodes[id]);
        const xy = [nd[0].x, nd[0].y, nd[1].x, nd[1].y, nd[2].x, nd[2].y];

        const Ke = elementStiffness(xy, h_m, E_kNm2, nu);

        // Global DOF indices for element
        const gDOFs = [];
        for (const nid of nodeIds) {
            const base = nid * NDOF_PER_NODE;
            gDOFs.push(base, base + 1, base + 2);
        }

        // Add Ke to K
        for (let i = 0; i < 9; i++) {
            for (let j = 0; j < 9; j++) {
                K[gDOFs[i]][gDOFs[j]] += Ke[i][j];
            }
        }

        // Consistent nodal load (uniform qd [kN/m²] → w-DOF only)
        const fe = qd * el.area / 3; // kN per node (divided equally among 3 nodes)
        for (const nid of nodeIds) {
            f[nid * NDOF_PER_NODE] += fe; // w-DOF
        }
    }

    // Apply boundary conditions by penalty method (large stiffness)
    const PENALTY = 1e12;
    for (const sup of supports) {
        for (const dof of sup.dofs) {
            const g = sup.nodeId * NDOF_PER_NODE + dof;
            K[g][g] += PENALTY;
            // f[g] remains 0 (prescribed zero displacement/rotation)
        }
    }

    return { K, f, nDOF };
}

/**
 * Solve K·u = f via Cholesky-like LDL^T factorisation (dense, symmetric)
 * For larger systems, use conjugate gradient instead.
 * @param {number[][]} K
 * @param {number[]}   f
 * @returns {number[]} u
 */
export function solve(K, f) {
    const n = f.length;
    // Gaussian elimination with partial pivoting
    const A = K.map(row => [...row]);
    const b = [...f];

    for (let col = 0; col < n; col++) {
        // Find pivot
        let maxVal = Math.abs(A[col][col]);
        let maxRow = col;
        for (let row = col + 1; row < n; row++) {
            if (Math.abs(A[row][col]) > maxVal) { maxVal = Math.abs(A[row][col]); maxRow = row; }
        }
        [A[col], A[maxRow]] = [A[maxRow], A[col]];
        [b[col], b[maxRow]] = [b[maxRow], b[col]];

        if (Math.abs(A[col][col]) < 1e-15) continue; // singular — skip

        for (let row = col + 1; row < n; row++) {
            const factor = A[row][col] / A[col][col];
            for (let c = col; c < n; c++) A[row][c] -= factor * A[col][c];
            b[row] -= factor * b[col];
        }
    }

    // Back substitution
    const u = new Array(n).fill(0);
    for (let row = n - 1; row >= 0; row--) {
        if (Math.abs(A[row][row]) < 1e-15) continue;
        u[row] = b[row];
        for (let c = row + 1; c < n; c++) u[row] -= A[row][c] * u[c];
        u[row] /= A[row][row];
    }
    return u;
}

// ── Matrix helpers ────────────────────────────────────────────────────────────
function zeros(r, c) {
    return Array.from({ length: r }, () => new Array(c).fill(0));
}
function matMul(A, B) {
    const m = A.length, k = A[0].length, n = B[0].length;
    const C = zeros(m, n);
    for (let i = 0; i < m; i++)
        for (let j = 0; j < n; j++)
            for (let l = 0; l < k; l++) C[i][j] += A[i][l] * B[l][j];
    return C;
}
function matMulTrans(A, B) {  // returns A^T * B
    const m = A[0].length, k = A.length, n = B[0].length;
    const C = zeros(m, n);
    for (let i = 0; i < m; i++)
        for (let j = 0; j < n; j++)
            for (let l = 0; l < k; l++) C[i][j] += A[l][i] * B[l][j];
    return C;
}
function scalarMul(A, s) {
    return A.map(row => row.map(v => v * s));
}
