/**
 * shear.js – TWK 2017 Schubnachweis / Querkraftnachweis
 * SIA 262 Gleichungen 38 / 39
 */

/**
 * vRd,c – shear resistance without shear reinforcement [kN/m]
 * SIA 262 Eq. 38
 *
 * vRd,c = k × taucd × dv
 *   k    = size effect factor: min(1, sqrt(0.2/dv))  — dv in metres
 *   dv   = effective shear depth ≈ 0.9 * d (in metres)
 *   taucd in kN/m²
 *
 * @param {number} taucd – [N/mm²]
 * @param {number} d     – effective depth [mm]
 * @returns {number} vRd_c [kN/m]
 */
export function calcVrdC(taucd, d) {
    const dv = 0.9 * d / 1000; // m
    const k = Math.min(1.0, Math.sqrt(0.2 / dv));
    const taucd_kNm2 = taucd * 1000; // N/mm² → kN/m²
    return k * taucd_kNm2 * dv;     // kN/m
}

/**
 * vRd,s – shear resistance with shear reinforcement [kN/m]
 * SIA 262 Eq. 39
 *
 * vRd,s = (Asw/s) × fsd × z × cot(alpha)
 *   Asw/s in cm²/m², fsd in N/mm², z = 0.9*d in mm, alpha = 90° → cot=0 for vertical links
 *   Standard: alpha = 45° (Druckstrebe) → cot(alpha) = 1
 *
 * @param {number} aswPerS – shear link density [cm²/m²]
 * @param {number} fsd     – [N/mm²]
 * @param {number} d       – [mm]
 * @param {number} alpha   – strut angle [deg] (default 45)
 * @returns {number} vRd_s [kN/m]
 */
export function calcVrdS(aswPerS, fsd, d, alpha = 45) {
    if (!aswPerS || aswPerS <= 0) return 0;
    const Asw_mm2pm = aswPerS * 100; // cm²/m → mm²/m
    const z = 0.9 * d;               // mm
    const cotAlpha = 1 / Math.tan((alpha * Math.PI) / 180);
    // [mm²/m * N/mm² * mm] = N/m → /1000 = kN/m
    return (Asw_mm2pm * fsd * z * cotAlpha) / 1e3;
}

/**
 * Full shear check
 * @param {number} vEd   – design shear from FEM (with Phi=2.0) [kN/m]
 * @param {object} mat   – {taucd, fsd}
 * @param {number} d     – effective depth [mm]
 * @param {number} asw   – shear reinforcement [cm²/m] (0 if none)
 * @returns {{ eta:number, vRd:number, vRd_c:number, vRd_s:number, status:string }}
 */
export function checkShear(vEd, mat, d, asw = 0) {
    const vRd_c = calcVrdC(mat.taucd, d);
    const vRd_s = calcVrdS(asw, mat.fsd, d);
    const vRd = vRd_c + vRd_s;
    const absV = Math.abs(vEd);

    const eta = vRd > 0 ? absV / vRd : Infinity;
    const status = eta > 1.0 ? 'fail' : eta > 0.80 ? 'warn' : 'ok';
    return { eta, vRd, vRd_c, vRd_s, vEd: absV, status };
}
