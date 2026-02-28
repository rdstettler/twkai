/**
 * colormap.js – Map scalar values to colors for FEM result visualization
 */

/**
 * Rainbow colormap: 0 (blue) → 0.5 (green) → 1+ (red)
 * @param {number} t – normalized value [0,1]
 * @returns {string} CSS rgba color
 */
export function rainbowColor(t) {
    const clamped = Math.max(0, Math.min(1, t));
    let r, g, b;
    if (clamped < 0.25) {
        // blue → cyan
        r = 0; g = clamped * 4 * 255; b = 255;
    } else if (clamped < 0.5) {
        // cyan → green
        r = 0; g = 255; b = (1 - (clamped - 0.25) * 4) * 255;
    } else if (clamped < 0.75) {
        // green → yellow
        r = (clamped - 0.5) * 4 * 255; g = 255; b = 0;
    } else {
        // yellow → red
        r = 255; g = (1 - (clamped - 0.75) * 4) * 255; b = 0;
    }
    return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},0.75)`;
}

/**
 * Traffic-light colormap for utilisation ratio η
 * @param {number} eta – utilisation [0,∞]
 * @returns {string} CSS rgba
 */
export function utilisationColor(eta) {
    if (!isFinite(eta) || eta > 1.5) return 'rgba(248,81,73,0.85)';  // red
    if (eta > 1.0) return 'rgba(248,81,73,0.80)';
    if (eta > 0.80) return 'rgba(210,153,34,0.80)';
    if (eta > 0.50) return `rgba(${Math.round(63 + eta * 192)},185,${Math.round(80 - eta * 80)},0.75)`;
    return 'rgba(63,185,80,0.70)';  // green
}

/**
 * Map a scalar (kNm/m or kN/m) to color using normalised rainbow
 * @param {number} val  – actual value
 * @param {number} max  – reference max for normalization
 */
export function momentColor(val, max) {
    if (max === 0) return 'rgba(63,185,80,0.70)';
    return rainbowColor(Math.abs(val) / max);
}
