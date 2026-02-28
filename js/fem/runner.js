/**
 * runner.js – FEM pipeline for a Raum component
 *
 * Runs FEM twice: once for Decke, once for Fundamentplatte.
 * Both plates share the same mesh geometry but have different
 * material, section, and load parameters.
 */

import { buildMesh } from './mesher.js';
import { assemble, solve } from './solver.js';
import { computeForces, patchShear, computeRanges } from './postprocessor.js';
import { checkElement } from '../twk/checker.js';
import { computeEdBending, computeEdShear } from '../twk/loads.js';

/**
 * Run FEM for a single plate (Decke or Fundament).
 * @param {object} mesh   – pre-built mesh (shared geometry)
 * @param {object} plate  – { material, section, loads }
 * @param {object} comp   – full Raum component (for checker context)
 * @param {string} which  – 'decke' | 'fundament'
 * @param {function} onP  – progress callback(0–1)
 */
async function runPlate(mesh, plate, comp, which, onP) {
    onP(0.05);
    const Ed_bending = computeEdBending(plate.loads);
    const Ed_shear = computeEdShear(plate.loads);

    const { K, f } = assemble(mesh, plate.section, plate.material, Ed_bending);
    onP(0.45);

    const u = solve(K, f);
    onP(0.70);

    let elementForces = computeForces(mesh, u, plate.section, plate.material);
    elementForces = patchShear(elementForces, Ed_shear);
    onP(0.85);

    // Adapter: pass a synthetic comp to checkElement that looks like old format
    const compAdapter = {
        material: plate.material,
        section: plate.section,
        loads: plate.loads,
        walls: comp.walls,
    };
    for (const ef of elementForces) {
        ef.check = checkElement(ef, compAdapter);
    }
    onP(0.95);

    const ranges = computeRanges(elementForces);
    onP(1.0);

    return {
        mesh, u, elements: elementForces, ranges, Ed_bending, Ed_shear,
        which, timestamp: new Date().toISOString()
    };
}

/**
 * Run full FEM for a Raum component (Decke + Fundament).
 * Results stored on comp.decke.results and comp.fundament.results.
 */
export async function runFEM(comp, onProgress = () => { }) {
    if (!comp.outerContour?.length) throw new Error('Kein Grundriss definiert.');

    onProgress(0.02);

    // Build mesh once – geometry is shared
    const mesh = buildMesh(comp);
    onProgress(0.10);

    // Run Decke
    comp.decke.results = await runPlate(
        mesh, comp.decke, comp, 'decke',
        p => onProgress(0.10 + p * 0.42),
    );

    // Run Fundament
    comp.fundament.results = await runPlate(
        mesh, comp.fundament, comp, 'fundament',
        p => onProgress(0.52 + p * 0.46),
    );

    onProgress(1.0);

    // Return a combined summary for the results view
    return {
        decke: comp.decke.results,
        fundament: comp.fundament.results,
        mesh,
    };
}
