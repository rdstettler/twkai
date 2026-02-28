/**
 * radiation.js – TWK 2017 Kapitel 5: Strahlenschutz
 *
 * HINWEIS: Die hier verwendeten Mindestdicken sind REPRÄSENTATIVE Richtwerte
 * basierend auf den öffentlich verfügbaren TWK-Beispieldokumenten.
 * Sie ersetzen NICHT die offiziellen TWK-Strahlenschutztabellen und -kurven,
 * welche vom VBS / armasuisse bezogen werden müssen.
 * Für die endgültige Bemessung sind die offiziellen Tabellen massgebend.
 *
 * Representative minimum concrete thicknesses [mm] by shelter class
 * (Source: TWK 2017 examples, public BABS/VBS documents)
 */

/** Minimum concrete wall thickness [mm] for radiation shielding by shelter class */
export const RADIATION_MIN_THICKNESS = {
    '2': 200,  // Klasse 2 – basic shelter
    '3': 250,  // Klasse 3 – enhanced shelter
    '4': 300,  // Klasse 4 – high-protection shelter
    '4+': 350,  // Klasse 4+ – special constructions (tabellen/kurven required)
};

/** Human-readable label per shelter class */
export const SHELTER_CLASS_LABELS = {
    '2': 'Klasse 2',
    '3': 'Klasse 3',
    '4': 'Klasse 4',
    '4+': 'Klasse 4+',
};

/**
 * Check if actual thickness h meets radiation shielding requirement.
 * @param {number} hActual      – actual concrete thickness [mm]
 * @param {string} shelterClass – '2' | '3' | '4' | '4+'
 * @returns {{ required:number, actual:number, ok:boolean, status:string, note:string }}
 */
export function checkRadiation(hActual, shelterClass) {
    const required = RADIATION_MIN_THICKNESS[shelterClass] ?? 300;
    const ok = hActual >= required;
    const status = ok ? 'ok' : 'fail';
    const note = shelterClass === '4+'
        ? '⚠ Klasse 4+: Offizielle TWK-Tabellen/Kurven sind zwingend beizuziehen (repräsentativer Richtwert).'
        : '⚠ Richtwert aus TWK-Beispieldokumenten – offizielle Tabellen sind massgebend.';

    return { required, actual: hActual, ok, status, note };
}
