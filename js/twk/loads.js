/**
 * loads.js – TWK 2017 Kapitel 4 & 6: Einwirkungen / Actions
 *
 * Ed = gk + Phi * qk + psi2i * qki
 * For foundations: qsd = delta * (gk + Phi * qk + psi2i * qki)
 */

/**
 * Compute the design load Ed [kN/m²] for bending checks (Phi = 1.2)
 * @param {object} loads – component.loads object
 * @returns {number} Ed in kN/m²
 */
export function computeEdBending(loads) {
    const { gk = 0, qk = 100, phi_bending = 1.2, psi2i = 0.3, delta = 1.0 } = loads;
    return delta * (gk + phi_bending * qk + psi2i * qk);
}

/**
 * Compute the design load Ed [kN/m²] for shear/punching checks (Phi = 2.0)
 * @param {object} loads – component.loads object
 * @returns {number} Ed in kN/m²
 */
export function computeEdShear(loads) {
    const { gk = 0, qk = 100, phi_shear = 2.0, psi2i = 0.3, delta = 1.0 } = loads;
    return delta * (gk + phi_shear * qk + psi2i * qk);
}

/**
 * Validate qk against allowable range
 * @param {number} qk – [kN/m²]
 * @returns {{ ok: boolean, msg: string }}
 */
export function validateQk(qk) {
    if (qk < 0) return { ok: false, msg: 'qk muss positiv sein.' };
    if (qk > 270) return { ok: false, msg: 'qk > 270 kN/m² deutet auf Nahbereich hin – bitte prüfen.' };
    return { ok: true, msg: '' };
}

/**
 * Suggested qk by location (TWK Kap. 4)
 * - freies Feld: 100 kN/m²
 * - reflektiert (Aussenwand): 200–270 kN/m²
 */
export const QK_PRESETS = {
    'Freies Feld': 100,
    'Reflektiert (mittel)': 200,
    'Reflektiert (max)': 270,
};

/**
 * Boden-Reduktionsfaktor delta (TWK Kap. 6 – Fundamente)
 * Baugrundtyp A (fels): 0.5
 * Baugrundtyp B/C:      0.6
 */
export const DELTA_SOIL = {
    'A (Fels)': 0.5,
    'B/C (Normale)': 0.6,
};
