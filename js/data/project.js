/**
 * project.js – Project data schema, factory, save/load
 * Model: One polygon = one Raum (room). Decke and Fundamentplatte
 * share the same floor plan and are defined simultaneously.
 * Walls = auto-detected from polygon edges.
 */

export const PROJECT_VERSION = '2.0';

const COMPONENT_COLORS = [
    '#f0a830', '#3fb950', '#58a6ff', '#ed6c6c',
    '#b392f0', '#79c0ff', '#ffa657', '#7ee787',
];
let colorIdx = 0;

/** Default plate properties factory */
function defaultPlate(isFoundation = false) {
    return {
        material: {
            concreteClass: 'C30/37',
            fcd: 44,     // N/mm²  (design compressive strength)
            taucd: 1.7,  // N/mm²  (design shear strength of concrete)
            fsd: 600,    // N/mm²  (design yield strength of rebar)
            Ecm: 32000,  // N/mm²  (mean modulus of elasticity)
            nu: 0.2,     // Poisson ratio
        },
        section: {
            h: isFoundation ? 0.30 : 0.25,  // m (total thickness)
            cover: isFoundation ? 45 : 35,  // mm (concrete cover)
            asTop: 3.14,     // cm²/m (top / outer reinforcement)
            asBottom: 3.14,  // cm²/m (bottom / inner reinforcement)
            asShear: 0,      // cm²/m (shear links if any)
        },
        loads: {
            gk: isFoundation ? 10.0 : 7.5,  // kN/m² (permanent load)
            qk: 100,                          // kN/m² (Luftstoss blast)
            phi_bending: 1.2,   // TWK dynamic factor for bending
            phi_shear: 2.0,     // TWK dynamic factor for shear
            psi2i: 0.3,         // SIA 260 combination factor
            shelterClass: '3',  // Schutzklasse for radiation check
        },
        results: null,  // populated by runFEM
    };
}

/**
 * Create a new empty room component.
 * @param {string} name
 */
export function newComponent(type = 'Raum', name = '') {
    return {
        id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'Raum',
        name: name || `Raum ${(colorIdx + 1)}`,
        color: COMPONENT_COLORS[colorIdx++ % COMPONENT_COLORS.length],

        // ── Geometry (metres, world coords) ──────────────────────────
        outerContour: [],   // [{x, y}]  – the floor plan polygon
        holes: [],          // [[{x,y}]] – interior voids (Schikanen)

        // ── Walls (auto-detected from outerContour edges) ─────────────
        // Each wall corresponds to one polygon edge.
        walls: [],
        /* wall object:
        {
          id: string,
          edgeIdx: number,   // index of p1 in outerContour
          p1: {x,y}, p2: {x,y},
          thickness: 0.3,    // m  (wall thickness for min-thickness check)
          bearingType: 'fixed'|'pinned'|'free',
          isSchleuse: false, // true → Schleusenwand min-thickness check
          label: '',
        } */

        // ── Decke (ceiling slab) ─────────────────────────────────────
        decke: defaultPlate(false),

        // ── Fundamentplatte (foundation slab) ───────────────────────
        fundament: defaultPlate(true),
    };
}

/** Create a blank project */
export function newProject() {
    colorIdx = 0;
    return {
        version: PROJECT_VERSION,
        name: 'Neues Projekt',
        createdAt: new Date().toISOString(),
        components: [],          // array of Raum objects
        activeComponentId: null,
    };
}

/** Serialize to JSON */
export function serializeProject(project) {
    // Strip large results before saving (recomputed on demand)
    const clean = JSON.parse(JSON.stringify(project));
    for (const c of clean.components) {
        if (c.decke) c.decke.results = null;
        if (c.fundament) c.fundament.results = null;
    }
    return JSON.stringify(clean, null, 2);
}

/** Deserialize from JSON, migrate old v1 projects */
export function deserializeProject(jsonStr) {
    const data = JSON.parse(jsonStr);
    if (!Array.isArray(data.components)) throw new Error('Ungültige Projektdatei.');

    // Migrate v1 → v2 (old flat material/section/loads)
    for (const c of data.components) {
        if (!c.decke && (c.material || c.section || c.loads)) {
            c.decke = { material: c.material, section: c.section, loads: c.loads, results: null };
            c.fundament = defaultPlate(true);
            delete c.material; delete c.section; delete c.loads; delete c.results;
            c.type = 'Raum';
        }
        if (!c.decke) c.decke = defaultPlate(false);
        if (!c.fundament) c.fundament = defaultPlate(true);
    }
    return data;
}

/** Download as .twk.json */
export function downloadProject(project) {
    const blob = new Blob([serializeProject(project)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${project.name || 'Projekt'}.twk.json`;
    a.click(); URL.revokeObjectURL(url);
}
