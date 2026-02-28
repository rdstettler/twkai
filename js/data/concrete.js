/**
 * concrete.js – TWK 2017 concrete and reinforcement material data
 * Tabelle 11 / SIA 262
 */
export const CONCRETE = {
    'C25/30': {
        fcd: 38,    // N/mm² (design compressive strength per TWK Tab. 11)
        taucd: 1.6,   // N/mm² (design shear strength)
        Ecm: 30500, // N/mm² (mean elastic modulus)
        fctm: 2.6,   // N/mm² (mean tensile strength)
        fbd: 3.6,   // N/mm² (Verbundspannung B500B in guter Verbundlage)
        nu: 0.2,   // Poisson ratio
    },
    'C30/37': {
        fcd: 44,
        taucd: 1.7,
        Ecm: 32000,
        fctm: 2.9,
        fbd: 4.0,
        nu: 0.2,
    },
    'C35/45': {
        fcd: 48,
        taucd: 1.8,
        Ecm: 33500,
        fctm: 3.2,
        fbd: 4.0,
        nu: 0.2,
    },
    'C40/50': {
        fcd: 53,
        taucd: 1.9,
        Ecm: 35000,
        fctm: 3.5,
        fbd: 4.0,
        nu: 0.2,
    },
};

export const STEEL = {
    'B500B': {
        fsd: 600,    // N/mm² (design yield strength per TWK Tab. 11)
        Es: 205000, // N/mm²
        epsuk: 0.05, // characteristic uniform strain at max force
    },
    'B500C': {
        fsd: 600,
        Es: 205000,
        epsuk: 0.075,
    },
};

/** Default reinforcement densities per TWK Tabelle 12/13 (minimum) */
export const MIN_REINFORCEMENT = {
    // Biegezugbewehrung: 0.18 % of gross cross-section
    bendingTension: 0.0018,
    // Druckbewehrung: 0.10–0.18 %
    bendingCompression: 0.0010,
    // Scherbewehrung: 0.15–0.20 %
    shear: 0.0015,
};

/** Minimum thicknesses per component type (mm) per TWK Tab. 12 */
export const MIN_THICKNESS = {
    Decke: 200,
    Fundament: 200,
    Aussenwand: 200,
    Schleusenwand: 300,
};
