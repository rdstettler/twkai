/**
 * minimums.js – TWK 2017 Mindestanforderungen (Tabelle 12 & 13)
 * Minimum thicknesses and minimum reinforcement for shelter components.
 */
import { MIN_REINFORCEMENT, MIN_THICKNESS } from '../data/concrete.js';

/**
 * Check minimum thickness requirement
 * @param {number} h     – actual thickness [mm]
 * @param {string} type  – component type key
 * @returns {{ required, actual, status }}
 */
export function checkMinThickness(h, type) {
    const required = MIN_THICKNESS[type] ?? 200;
    const status = h >= required ? 'ok' : 'fail';
    return { required, actual: h, status };
}

/**
 * Check minimum bending tension reinforcement
 * rho_min = 0.18 % of gross cross-section b*h
 * @param {number} as    – actual As [cm²/m]
 * @param {number} h     – thickness [mm]
 * @returns {{ required_cm2pm, actual, status }}
 */
export function checkMinAsBending(as, h) {
    const h_m = h / 1000;
    const rhoMin = MIN_REINFORCEMENT.bendingTension;
    const required_m2pm = rhoMin * 1.0 * h_m; // m²/m (b=1m, h=h_m)
    const required_cm2pm = required_m2pm * 1e4; // cm²/m
    const status = as >= required_cm2pm ? 'ok' : 'warn';
    return { required_cm2pm, actual: as, status };
}

/**
 * Check minimum shear reinforcement
 * rho_w_min = 0.15 %
 * @param {number} asw   – actual Asw/s [cm²/m²]  (0 if no links)
 * @param {number} h     – thickness [mm]
 * @returns {{ required_cm2pm2, actual, status }}
 */
export function checkMinAsShear(asw, h) {
    if (asw === 0) return { required_cm2pm2: 0, actual: 0, status: 'ok' }; // no links needed if vRd,c sufficient
    const h_m = h / 1000;
    const rhoMin = MIN_REINFORCEMENT.shear;
    const required_m2pm2 = rhoMin * h_m; // very simplified
    const required_cm2pm2 = required_m2pm2 * 1e4;
    const status = asw >= required_cm2pm2 ? 'ok' : 'warn';
    return { required_cm2pm2, actual: asw, status };
}

/**
 * Combined minimums check
 */
export function checkMinimums(component) {
    const { section, type } = component;
    const h_mm = section.h * 1000;
    const thickness = checkMinThickness(h_mm, type);
    const asBending = checkMinAsBending(Math.min(section.asTop, section.asBottom), h_mm);
    const asShear = checkMinAsShear(section.asShear, h_mm);

    const statuses = [thickness.status, asBending.status, asShear.status];
    const overall = statuses.includes('fail') ? 'fail' : statuses.includes('warn') ? 'warn' : 'ok';

    return { thickness, asBending, asShear, overall };
}
