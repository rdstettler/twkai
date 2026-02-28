/**
 * bending.js – TWK 2017 Biegebemessung (Kapitel 7)
 * Rectangular stress block per SIA 262 + TWK
 *
 * x   = (As * fsd) / (0.80 * fcd * b)
 * z   = d - 0.4 * x
 * mRd = As * fsd * z         [kNm/m]
 */

/**
 * Calculate the design moment resistance mRd [kNm/m]
 * @param {number} as    – reinforcement area [cm²/m]
 * @param {number} fsd   – design steel strength [N/mm²]
 * @param {number} fcd   – design concrete compressive strength [N/mm²]
 * @param {number} d     – effective depth [mm]
 * @param {number} b     – width (default 1000 mm for per-metre calc)
 * @returns {{ mRd:number, x:number, z:number, valid:boolean }}
 */
export function calcMrd(as, fsd, fcd, d, b = 1000) {
    // Convert cm²/m → mm²/mm (= mm²/m / 1000)
    const As_mm2 = as * 100; // cm²/m → mm²/m
    const b_mm = b;        // 1000 mm/m

    const x = (As_mm2 * fsd) / (0.8 * fcd * b_mm); // mm
    const z = d - 0.4 * x;                           // mm

    if (z <= 0) return { mRd: 0, x, z, valid: false };

    const mRd = (As_mm2 * fsd * z) / 1e6; // N·mm/m → kNm/m  (÷1e6: N→kN, mm→m)
    return { mRd, x, z, valid: true };
}

/**
 * Required As [cm²/m] for a given moment mEd [kNm/m]
 * Iterative solution: start with lever arm z ≈ 0.9d
 * @param {number} mEd   – [kNm/m]
 * @param {number} fsd   – [N/mm²]
 * @param {number} d     – [mm]
 * @returns {number} As in cm²/m
 */
export function requiredAs(mEd, fsd, d) {
    if (mEd <= 0) return 0;
    const mEd_Nmm = mEd * 1e6; // kNm/m → N·mm/m
    const z_est = 0.9 * d;   // initial lever arm estimate
    return (mEd_Nmm / (fsd * z_est)) / 100; // mm²/m → cm²/m
}

/**
 * Full bending check: returns utilisation ratio η = mEd / mRd, and status.
 * Since FEM gives principal moments, we check worst direction.
 *
 * @param {number} mEd – design moment [kNm/m]
 * @param {number} as  – actual As [cm²/m]
 * @param {object} mat – {fsd, fcd}
 * @param {number} d   – effective depth [mm]
 * @returns {{ eta:number, mRd:number, mEd:number, status:string }}
 */
export function checkBending(mEd, as, mat, d) {
    const absM = Math.abs(mEd);
    const { mRd, valid } = calcMrd(as, mat.fsd, mat.fcd, d);
    if (!valid || mRd === 0) return { eta: Infinity, mRd: 0, mEd: absM, status: 'fail' };

    const eta = absM / mRd;
    const status = eta > 1.0 ? 'fail' : eta > 0.80 ? 'warn' : 'ok';
    return { eta, mRd, mEd: absM, status };
}
