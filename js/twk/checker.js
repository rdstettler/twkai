/**
 * checker.js – Combined TWK 2017 compliance check per element/component
 * Orchestrates: bending, shear, punching, radiation, minimums
 */
import { checkBending, requiredAs } from './bending.js';
import { checkShear } from './shear.js';
import { checkPunching } from './punching.js';
import { checkRadiation } from './radiation.js';
import { checkMinimums } from './minimums.js';

/**
 * Run full check on a single FEM element's forces.
 *
 * @param {object} forces  – { mx, my, mxy, vx, vy } all in [kNm/m or kN/m]
 * @param {object} comp    – component (section, material, loads, type)
 * @param {'bending'|'shear'} forceSet – which force set (affects Phi)
 * @returns {ElementResult}
 */
export function checkElement(forces, comp) {
    const { section, material } = comp;
    const d_mm = section.h * 1000 - section.cover;  // effective depth [mm]

    // Worst moment: use principal or max of mx, my
    const mEd_max = Math.max(Math.abs(forces.mx ?? 0), Math.abs(forces.my ?? 0));
    const as_bot = section.asBottom;
    const as_top = section.asTop;
    // Use the side with more tension (positive moment → bottom tension)
    const as_used = forces.mx >= 0 ? as_bot : as_top;

    const bending = checkBending(mEd_max, as_used, material, d_mm);

    // Shear: worst direction
    const vEd_max = Math.max(Math.abs(forces.vx ?? 0), Math.abs(forces.vy ?? 0));
    const shear = checkShear(vEd_max, material, d_mm, section.asShear);

    const statuses = [bending.status, shear.status];
    const overall = statuses.includes('fail') ? 'fail'
        : statuses.includes('warn') ? 'warn'
            : 'ok';

    return { bending, shear, overall, mEd: mEd_max, vEd: vEd_max };
}

/**
 * Run full check on an entire component (after FEM).
 * Finds critical elements and evaluates minimums + radiation.
 *
 * @param {object} comp – component with .results set after FEM
 * @returns {ComponentCheck}
 */
export function checkComponent(comp) {
    const mins = checkMinimums(comp);
    const radiation = checkRadiation(
        comp.section.h * 1000,
        comp.loads.shelterClass ?? '3'
    );

    if (!comp.results || !comp.results.elements) {
        return {
            minimums: mins,
            radiation,
            bending: { status: 'fail', eta: null },
            shear: { status: 'fail', eta: null },
            overall: mins.overall === 'ok' ? 'warn' : mins.overall,
            noFEM: true,
        };
    }

    // Find critical bending and shear across all elements
    let worstBending = { eta: 0, status: 'ok' };
    let worstShear = { eta: 0, status: 'ok' };

    for (const el of comp.results.elements) {
        const r = el.check;
        if (!r) continue;
        if (r.bending.eta > worstBending.eta) worstBending = r.bending;
        if (r.shear.eta > worstShear.eta) worstShear = r.shear;
    }

    const statuses = [
        worstBending.status,
        worstShear.status,
        mins.overall,
        radiation.status,
    ];
    const overall = statuses.includes('fail') ? 'fail'
        : statuses.includes('warn') ? 'warn'
            : 'ok';

    return { minimums: mins, radiation, bending: worstBending, shear: worstShear, overall };
}

/** Map status string to emoji badge */
export function statusBadge(status) {
    return { ok: '✅', warn: '⚠️', fail: '❌' }[status] ?? '—';
}

/** Map utilisation ratio 0–∞ to CSS class */
export function etaToClass(eta) {
    if (eta === null || eta === undefined || !isFinite(eta)) return 'fail';
    return eta > 1.0 ? 'fail' : eta > 0.80 ? 'warn' : 'ok';
}
