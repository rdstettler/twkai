/**
 * punching.js – TWK 2017 Durchstanznachweis (Stufe 3 Näherung, Kap. 7)
 *
 * VRd,c = kr × taucd × dv × ured
 *   kr    = 0.5  (Näherungswert Stufe 3, SIA 262)
 *   taucd in kN/m²
 *   dv    = 0.9 * d [m]
 *   ured  = critical perimeter at dv/2 from column face [m]
 */

/**
 * Compute VRd,c for punching without shear reinforcement [kN]
 * @param {number} taucd – [N/mm²]
 * @param {number} d     – effective depth [mm]
 * @param {number} ured  – critical perimeter [m]
 * @param {number} kr    – factor (default 0.5 Stufe 3)
 */
export function calcVrdPunchingC(taucd, d, ured, kr = 0.5) {
    const dv = 0.9 * d / 1000;      // m
    const taucd_kNm2 = taucd * 1000;        // N/mm² → kN/m²
    return kr * taucd_kNm2 * dv * ured;      // kN
}

/**
 * Critical perimeter ured [m] at dv/2 from rectangular column
 * @param {number} cx – column dimension x [m]
 * @param {number} cy – column dimension y [m]
 * @param {number} d  – effective depth [mm]
 */
export function criticalPerimeter(cx, cy, d) {
    const dv = 0.9 * d / 1000; // m
    return 2 * (cx + cy) + Math.PI * dv; // rectangular + circular ends
}

/**
 * Full punching check at a point load or column
 * @param {number} VEd   – design punching force [kN]
 * @param {number} taucd – [N/mm²]
 * @param {number} d     – [mm]
 * @param {number} cx    – column x [m]
 * @param {number} cy    – column y [m]
 * @returns {{ eta, VRd_c, status }}
 */
export function checkPunching(VEd, taucd, d, cx = 0.3, cy = 0.3) {
    const ured = criticalPerimeter(cx, cy, d);
    const VRd_c = calcVrdPunchingC(taucd, d, ured);
    const eta = VRd_c > 0 ? Math.abs(VEd) / VRd_c : Infinity;
    const status = eta > 1.0 ? 'fail' : eta > 0.80 ? 'warn' : 'ok';
    return { eta, VRd_c, ured, VEd: Math.abs(VEd), status };
}
