/**
 * editor.js – Konva-based 2D polygon editor
 * Handles drawing outer contours, holes (Schikanen), walls/supports
 */

import { snapToGrid, snapToPoint, stageToWorld, worldToStage } from './snap.js';

const GRID_SIZE = 0.1;  // metres
const SCALE_PX = 80;   // pixels per metre (initial)
const POINT_RADIUS = 5;

let stage, layer, gridLayer, previewLayer;
let scale = SCALE_PX;
let origin = { x: 0, y: 0 };

let currentTool = 'select';
let activeComponent = null;
let drawingPoints = [];
let snapEnabled = true;
let onChangeCallback = () => { };
let onWallClickCallback = null;  // (wall, comp) → void

const componentGroups = new Map();

/** Initialize the Konva stage */
export function initEditor(containerEl, onChange, onWallClick) {
    onChangeCallback = onChange;
    onWallClickCallback = onWallClick || null;

    // Make container focusable so keydown events fire reliably
    containerEl.setAttribute('tabindex', '0');
    containerEl.style.outline = 'none';

    stage = new Konva.Stage({
        container: containerEl,
        width: containerEl.clientWidth,
        height: containerEl.clientHeight,
    });

    gridLayer = new Konva.Layer({ listening: false });
    layer = new Konva.Layer();
    previewLayer = new Konva.Layer({ listening: false });

    stage.add(gridLayer, layer, previewLayer);

    // Centre origin
    origin = { x: stage.width() / 2, y: stage.height() / 2 };

    drawGrid();
    bindEvents(containerEl);

    // Resize
    const ro = new ResizeObserver(() => {
        stage.width(containerEl.clientWidth);
        stage.height(containerEl.clientHeight);
        origin = { x: stage.width() / 2, y: stage.height() / 2 };
        drawGrid();
        redrawAll();
    });
    ro.observe(containerEl);
}

/** Set active tool */
export function setTool(tool) {
    currentTool = tool;
    cancelDrawing();
    const cursor = { select: 'default', 'draw-outer': 'crosshair', 'draw-hole': 'crosshair', 'draw-wall': 'cell', delete: 'not-allowed' };
    stage.container().style.cursor = cursor[tool] || 'default';
    // Show/hide the 'Fertig' button
    const fertigBtn = document.getElementById('btn-finish-drawing');
    if (fertigBtn) fertigBtn.style.display = (tool === 'draw-outer' || tool === 'draw-hole') ? 'flex' : 'none';
}

/** Close the current polygon – exported so toolbar button can call it */
export function finishDrawing() { closePolygon(); }

/** Set active component */
export function setActiveComponent(comp) {
    activeComponent = comp;
    redrawAll();
}

/** Set snap state */
export function setSnap(enabled) { snapEnabled = enabled; }

/** Fit view to component geometry */
export function fitToComponent(comp) {
    if (!comp?.outerContour?.length) return;
    const pts = comp.outerContour;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const padFactor = 0.75;
    const scaleX = (stage.width() * padFactor) / (maxX - minX || 10);
    const scaleY = (stage.height() * padFactor) / (maxY - minY || 10);
    scale = Math.min(scaleX, scaleY, 200);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    origin = {
        x: stage.width() / 2 - cx * scale,
        y: stage.height() / 2 - cy * scale,
    };
    drawGrid();
    redrawAll();
}

/** Render results overlay – comp is {id, results, color} */
export function renderResultsOverlay(comp, colorFn, visible) {
    const res = comp?.results;
    if (!res?.elements) return;
    const group = componentGroups.get(comp.id);
    if (!group) return;

    if (group.resultGroup) group.resultGroup.destroy();
    if (!visible) { layer.batchDraw(); return; }

    const rg = new Konva.Group();
    for (const ef of res.elements) {
        const mesh = res.mesh;
        const nodes = mesh.nodes;
        const nodeIds = ef.id !== undefined
            ? mesh.elements.find(e => e.id === ef.id)?.nodeIds
            : null;
        if (!nodeIds) continue;

        const pts = nodeIds.flatMap(nid => {
            const n = nodes[nid];
            const sp = worldToStage(n, scale, origin);
            return [sp.x, sp.y];
        });

        const color = colorFn(ef);
        rg.add(new Konva.Line({ points: pts, closed: true, fill: color, stroke: 'transparent', strokeWidth: 0 }));
    }
    group.resultGroup = rg;
    group.group.add(rg);
    layer.batchDraw();
}

// ── Private helpers ───────────────────────────────────────────────────────────

function bindEvents(containerEl) {
    stage.on('click tap', onStageClick);

    // Right-click: use native DOM event on the container
    stage.container().addEventListener('contextmenu', (e) => {
        e.preventDefault();
        closePolygon();
    });

    stage.on('mousemove touchmove', onMouseMove);

    // Keyboard shortcuts – listen on both window and the container
    const handleKey = e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closePolygon(); }
        if (e.key === 'Escape') cancelDrawing();
        if (e.key === 'Backspace' && drawingPoints.length > 0) {
            e.preventDefault();
            drawingPoints.pop();
            refreshPreview(getSnappedWorld());
        }
        if (e.key === 'v' || e.key === 'V') setTool('select');
        if (e.key === 'o' || e.key === 'O') setTool('draw-outer');
        if (e.key === 'h' || e.key === 'H') setTool('draw-hole');
        if (e.key === 'w' || e.key === 'W') setTool('draw-wall');
    };
    window.addEventListener('keydown', handleKey);
    stage.container().addEventListener('keydown', handleKey);

    // Zoom with mouse wheel
    stage.on('wheel', e => {
        e.evt.preventDefault();
        const factor = e.evt.deltaY < 0 ? 1.12 : 0.89;
        const ptr = stage.getPointerPosition();
        const wx = (ptr.x - origin.x) / scale;
        const wy = (ptr.y - origin.y) / scale;
        scale *= factor;
        origin.x = ptr.x - wx * scale;
        origin.y = ptr.y - wy * scale;
        drawGrid();
        redrawAll();
    });

    // Pan with middle mouse
    let panning = false, panStart = {};
    stage.on('mousedown', e => { if (e.evt.button === 1) { panning = true; panStart = stage.getPointerPosition(); e.evt.preventDefault(); } });
    stage.on('mousemove', e => {
        if (!panning) return;
        const pos = stage.getPointerPosition();
        origin.x += pos.x - panStart.x;
        origin.y += pos.y - panStart.y;
        panStart = pos;
        drawGrid();
        redrawAll();
    });
    stage.on('mouseup', () => { panning = false; });
}

function getSnappedWorld() {
    const ptr = stage.getPointerPosition();
    if (!ptr) return null;
    let wp = stageToWorld(ptr, scale, origin);
    if (snapEnabled) wp = snapToGrid(wp, GRID_SIZE);
    return wp;
}

function onStageClick(e) {
    if (e.evt.button !== 0) return;
    const wp = getSnappedWorld();
    if (!wp) return;

    if (currentTool === 'draw-outer' || currentTool === 'draw-hole') {
        drawingPoints.push(wp);
        refreshPreview();
    } else if (currentTool === 'draw-wall') {
        if (drawingPoints.length === 0) {
            drawingPoints.push(wp);
        } else {
            if (activeComponent) {
                activeComponent.walls = activeComponent.walls || [];
                activeComponent.walls.push({
                    id: `wall_${Date.now()}`,
                    p1: drawingPoints[0],
                    p2: wp,
                    thickness: 0.3,
                    bearingType: 'fixed',
                    label: '',
                });
                onChangeCallback();
            }
            drawingPoints = [];
            refreshPreview();
            redrawAll();
        }
    }
}

function onMouseMove() {
    const wp = getSnappedWorld();
    if (!wp) return;

    const coordEl = document.getElementById('coord-display');
    const isDrawing = currentTool === 'draw-outer' || currentTool === 'draw-hole' || currentTool === 'draw-wall';

    if (isDrawing && drawingPoints.length > 0) {
        // Show distance from last point in coord bar
        const last = drawingPoints[drawingPoints.length - 1];
        const dx = wp.x - last.x, dy = wp.y - last.y;
        const segLen = Math.hypot(dx, dy);
        const pts = drawingPoints.length;
        const hint = currentTool === 'draw-wall'
            ? `Wandlänge: ${segLen.toFixed(2)} m   (2. Punkt klicken)`
            : `x: ${wp.x.toFixed(2)} m  y: ${wp.y.toFixed(2)} m  │  Segment: ${segLen.toFixed(2)} m  │  Punkte: ${pts}  │  Enter/Rechtsklick = fertig  │  Esc = abbrechen  │  ⌫ = rückgängig`;
        if (coordEl) coordEl.textContent = hint;
        refreshPreview(wp);
    } else {
        if (coordEl) {
            const hint = isDrawing
                ? `x: ${wp.x.toFixed(2)} m  y: ${wp.y.toFixed(2)} m  │  Klicken = erster Punkt  │  Esc = abbrechen`
                : `x: ${wp.x.toFixed(2)} m  y: ${wp.y.toFixed(2)} m`;
            coordEl.textContent = hint;
        }
    }
}

// Guard: ignore the click that is part of a double-click
// REMOVED – was causing clicks to be dropped

function closePolygon() {
    console.log('[editor] closePolygon | tool:', currentTool, '| pts:', drawingPoints.length, '| comp:', activeComponent?.id);

    if (!activeComponent) {
        showToast('⚠ Kein Bauteil aktiv.', 'warn');
        drawingPoints = []; refreshPreview(); return;
    }
    if (drawingPoints.length < 3 && currentTool !== 'draw-wall') {
        showToast(`Mindestens 3 Punkte (aktuell: ${drawingPoints.length}).`, 'warn');
        return;
    }

    if (currentTool === 'draw-outer') {
        activeComponent.outerContour = [...drawingPoints];
        autoDetectWalls(activeComponent);
    } else if (currentTool === 'draw-hole') {
        activeComponent.holes = [...(activeComponent.holes || []), [...drawingPoints]];
    }

    console.log('[editor] outerContour set, len:', activeComponent?.outerContour?.length);

    // Clear draw state manually (no setTool — avoids side-effects)
    drawingPoints = [];
    currentTool = 'select';
    stage.container().style.cursor = 'default';
    const fb = document.getElementById('btn-finish-drawing');
    if (fb) fb.style.display = 'none';
    document.querySelectorAll('.tool-btn[data-tool]')
        .forEach(b => b.classList.toggle('active', b.dataset.tool === 'select'));

    previewLayer.destroyChildren();
    previewLayer.batchDraw();

    console.log('[editor] calling redrawAll');
    redrawAll();
    fitToComponent(activeComponent);
    onChangeCallback();
    showHint('Polygon fertig.');
    console.log('[editor] closePolygon DONE');
}




function cancelDrawing() {
    drawingPoints = [];
    refreshPreview();
}


function autoDetectWalls(comp) {
    const pts = comp.outerContour;
    comp.walls = [];
    for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        comp.walls.push({
            id: `wall_${i}`,
            edgeIdx: i,
            p1, p2,
            thickness: 0.3,
            bearingType: 'fixed',
            isConfigured: false,   // turns true when user explicitly saves in inspector
            isSchleuse: false,
            label: `Wand ${i + 1}`,
        });
    }
}

function refreshPreview(cursorPt = null) {
    previewLayer.destroyChildren();
    if (drawingPoints.length === 0) { previewLayer.batchDraw(); return; }

    const isHole = currentTool === 'draw-hole';
    const isWall = currentTool === 'draw-wall';
    const strokeColor = isWall ? '#58a6ff' : isHole ? '#ed6c6c' : '#f0a830';

    // ── Draw placed segments with length labels ──────────────────────────────
    for (let i = 0; i < drawingPoints.length - 1; i++) {
        const a = drawingPoints[i];
        const b = drawingPoints[i + 1];
        const sa = worldToStage(a, scale, origin);
        const sb = worldToStage(b, scale, origin);

        previewLayer.add(new Konva.Line({
            points: [sa.x, sa.y, sb.x, sb.y],
            stroke: strokeColor,
            strokeWidth: isWall ? 3 : 2,
            dash: isWall ? [8, 4] : [6, 4],
        }));

        drawSegmentLabel(sa, sb, a, b, strokeColor, false);
    }

    // ── Draw live segment to cursor ──────────────────────────────────────────
    if (cursorPt && drawingPoints.length > 0) {
        const last = drawingPoints[drawingPoints.length - 1];
        const slast = worldToStage(last, scale, origin);
        const scur = worldToStage(cursorPt, scale, origin);

        previewLayer.add(new Konva.Line({
            points: [slast.x, slast.y, scur.x, scur.y],
            stroke: strokeColor,
            strokeWidth: isWall ? 3 : 2,
            dash: [4, 4],
            opacity: 0.6,
        }));

        drawSegmentLabel(slast, scur, last, cursorPt, strokeColor, true);

        // Closing line hint (polygon only, ≥ 3 placed points + cursor)
        if (!isWall && drawingPoints.length >= 2) {
            const sfirst = worldToStage(drawingPoints[0], scale, origin);
            previewLayer.add(new Konva.Line({
                points: [scur.x, scur.y, sfirst.x, sfirst.y],
                stroke: strokeColor,
                strokeWidth: 1,
                dash: [3, 6],
                opacity: 0.3,
            }));
        }
    }

    // ── Control point dots ───────────────────────────────────────────────────
    drawingPoints.forEach((p, idx) => {
        const sp = worldToStage(p, scale, origin);
        const isFirst = idx === 0;
        previewLayer.add(new Konva.Circle({
            x: sp.x, y: sp.y,
            radius: isFirst ? POINT_RADIUS + 2 : POINT_RADIUS,
            fill: isFirst ? '#ffffff' : strokeColor,
            stroke: '#0d1117',
            strokeWidth: 1.5,
        }));
        // Index label
        if (drawingPoints.length > 1) {
            previewLayer.add(new Konva.Text({
                x: sp.x + 6, y: sp.y - 14,
                text: String(idx + 1),
                fontSize: 9,
                fontFamily: 'JetBrains Mono, monospace',
                fill: strokeColor,
                opacity: 0.7,
            }));
        }
    });

    previewLayer.batchDraw();
}

/** Draw a mid-segment length label */
function drawSegmentLabel(sa, sb, wa, wb, color, isLive) {
    const len = Math.hypot(wb.x - wa.x, wb.y - wa.y);
    if (len < 0.02) return; // skip zero-length

    const mx = (sa.x + sb.x) / 2;
    const my = (sa.y + sb.y) / 2;

    // Rotate label perpendicular to segment
    const dx = sb.x - sa.x, dy = sb.y - sa.y;
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const labelText = `${len.toFixed(2)} m`;

    // Background pill
    const txtNode = new Konva.Text({
        text: labelText,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        fill: color,
        opacity: isLive ? 0.75 : 1.0,
    });
    const tw = txtNode.width(), th = txtNode.height();
    const pad = 3;

    previewLayer.add(new Konva.Rect({
        x: mx - tw / 2 - pad,
        y: my - th / 2 - pad,
        width: tw + pad * 2,
        height: th + pad * 2,
        fill: '#0d1117',
        opacity: 0.75,
        cornerRadius: 3,
    }));

    txtNode.x(mx - tw / 2);
    txtNode.y(my - th / 2);
    previewLayer.add(txtNode);
}

function redrawAll() {
    layer.destroyChildren();

    // Draw each component
    if (!activeComponent) { layer.batchDraw(); return; }

    const comp = activeComponent;
    const group = new Konva.Group();
    componentGroups.set(comp.id, { group, resultGroup: null });

    // Outer contour
    if (comp.outerContour?.length >= 3) {
        const outerPts = comp.outerContour.flatMap(p => {
            const sp = worldToStage(p, scale, origin);
            return [sp.x, sp.y];
        });
        const poly = new Konva.Line({
            points: outerPts,
            closed: true,
            fill: comp.color + '59',  // 35% opacity – clearly visible on dark bg
            stroke: comp.color,
            strokeWidth: 2.5,
        });
        group.add(poly);

        // Vertex handles
        for (const p of comp.outerContour) {
            const sp = worldToStage(p, scale, origin);
            const dot = new Konva.Circle({
                x: sp.x, y: sp.y, radius: 4,
                fill: comp.color, stroke: '#0d1117', strokeWidth: 1,
                draggable: currentTool === 'select',
            });
            if (currentTool === 'select') {
                dot.on('dragmove', () => {
                    const wp = stageToWorld({ x: dot.x(), y: dot.y() }, scale, origin);
                    const snapped = snapEnabled ? snapToGrid(wp, GRID_SIZE) : wp;
                    p.x = snapped.x; p.y = snapped.y;
                    redrawAll();
                    onChangeCallback();
                });
            }
            group.add(dot);
        }
    }

    // Holes
    for (const hole of (comp.holes || [])) {
        if (hole.length < 3) continue;
        const holePts = hole.flatMap(p => {
            const sp = worldToStage(p, scale, origin);
            return [sp.x, sp.y];
        });
        const h = new Konva.Line({
            points: holePts, closed: true,
            fill: '#0d1117', stroke: '#ed6c6c', strokeWidth: 1.5, dash: [4, 3],
        });
        group.add(h);
    }

    // Walls / supports – clickable edges
    for (const wall of (comp.walls || [])) {
        const sp1 = worldToStage(wall.p1, scale, origin);
        const sp2 = worldToStage(wall.p2, scale, origin);

        // Colour indicates bearing type; dashed grey = not yet configured by user
        const configured = wall.isConfigured === true;
        const wallColor = !configured ? '#6e7a8a'
            : wall.bearingType === 'free' ? '#4d5a6b'
                : wall.bearingType === 'pinned' ? '#79c0ff'
                    : '#f0a830';  // fixed (default)
        const strokeW = !configured ? 2 : (wall.bearingType === 'free' ? 2 : 5);
        const dashPat = configured ? undefined : [8, 5];  // dashed = not configured

        const wl = new Konva.Line({
            points: [sp1.x, sp1.y, sp2.x, sp2.y],
            stroke: wallColor,
            strokeWidth: strokeW,
            lineCap: 'round',
            listening: true,
            hitStrokeWidth: 22,
            ...(dashPat ? { dash: dashPat } : {}),
        });

        wl.on('mouseenter', () => {
            stage.container().style.cursor = 'pointer';
            wl.stroke('#ffffff');
            wl.strokeWidth(strokeW + 2);
            layer.batchDraw();
        });
        wl.on('mouseleave', () => {
            stage.container().style.cursor = 'default';
            wl.stroke(wallColor);
            wl.strokeWidth(strokeW);
            layer.batchDraw();
        });
        wl.on('click tap', (e) => {
            e.cancelBubble = true;
            showWallPopup(wall, comp);
        });
        group.add(wl);

        // Support hatch for configured fixed/pinned walls
        // IMPORTANT: listening:false so hatching never blocks clicks on the wall line
        if (configured && wall.bearingType !== 'free') {
            drawSupportHatch(group, sp1, sp2, wallColor);
        }

        // Label for configured walls
        if (configured && wall.label) {
            const mx = (sp1.x + sp2.x) / 2;
            const my = (sp1.y + sp2.y) / 2;
            group.add(new Konva.Text({
                x: mx + 4, y: my - 12,
                text: wall.label,
                fontSize: 9,
                fontFamily: 'JetBrains Mono, monospace',
                fill: wallColor,
                listening: false,
            }));
        }
    }


    layer.add(group);
    layer.batchDraw();
}

function drawSupportHatch(group, p1, p2, color) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len, ny = dx / len;
    const nHatches = Math.max(3, Math.round(len / 12));
    for (let i = 0; i <= nHatches; i++) {
        const t = i / nHatches;
        const hx = p1.x + t * dx, hy = p1.y + t * dy;
        group.add(new Konva.Line({
            points: [hx, hy, hx + nx * 8, hy + ny * 8],
            stroke: color, strokeWidth: 1, opacity: 0.6,
            listening: false,    // <<< never blocks clicks on wall lines
        }));
    }
}

function showWallPopup(wall, comp) {
    console.log('[editor] showWallPopup', wall?.id, 'callback?', !!onWallClickCallback);
    const panel = document.getElementById('element-inspector');
    const body = document.getElementById('inspector-body');
    const title = document.getElementById('inspector-title');
    if (!panel || !body) { console.warn('[editor] inspector panel not found'); return; }

    title.textContent = wall.label || `Kante ${(wall.edgeIdx ?? 0) + 1}`;

    body.innerHTML = `
      <div class="result-row">
        <span class="result-label">Lagertyp</span>
        <select id="wall-bearing-sel" class="field-input" style="width:auto">
          <option value="fixed"  ${wall.bearingType === 'fixed' ? 'selected' : ''}>Eingespannt</option>
          <option value="pinned" ${wall.bearingType === 'pinned' ? 'selected' : ''}>Gelenkig</option>
          <option value="free"   ${wall.bearingType === 'free' ? 'selected' : ''}>Frei</option>
        </select>
      </div>
      <div class="result-row">
        <span class="result-label">Wanddicke</span>
        <input type="number" id="wall-thick" class="field-input" value="${(wall.thickness * 100).toFixed(0)}"
               min="15" max="120" style="width:70px"> cm
      </div>
      <div class="result-row">
        <span class="result-label">Schleusenwand</span>
        <input type="checkbox" id="wall-schleuse" ${wall.isSchleuse ? 'checked' : ''}>
      </div>
      <div class="result-row">
        <span class="result-label">Label</span>
        <input type="text" id="wall-label" class="field-input" value="${wall.label || ''}" style="width:100px">
      </div>
      <button class="btn-primary" id="wall-apply-btn" style="margin-top:8px;width:100%">Übernehmen</button>
    `;
    panel.style.display = 'block';

    body.querySelector('#wall-apply-btn').addEventListener('click', () => {
        wall.bearingType = body.querySelector('#wall-bearing-sel').value;
        wall.thickness = parseFloat(body.querySelector('#wall-thick').value) / 100;
        wall.isSchleuse = body.querySelector('#wall-schleuse').checked;
        wall.label = body.querySelector('#wall-label').value;
        wall.isConfigured = true;   // mark as explicitly configured
        panel.style.display = 'none';
        redrawAll();
        onChangeCallback();
    });
}

function drawGrid() {
    gridLayer.destroyChildren();
    const gridPx = GRID_SIZE * scale;
    if (gridPx < 4) { gridLayer.batchDraw(); return; }

    const w = stage.width(), h = stage.height();
    const startX = ((origin.x % gridPx) + gridPx) % gridPx;
    const startY = ((origin.y % gridPx) + gridPx) % gridPx;

    // Minor grid lines
    for (let x = startX; x < w; x += gridPx) {
        gridLayer.add(new Konva.Line({ points: [x, 0, x, h], stroke: '#1c2230', strokeWidth: 0.5 }));
    }
    for (let y = startY; y < h; y += gridPx) {
        gridLayer.add(new Konva.Line({ points: [0, y, w, y], stroke: '#1c2230', strokeWidth: 0.5 }));
    }

    // Major grid every metre
    const majorPx = 1.0 * scale;
    if (majorPx > 10) {
        const mStartX = ((origin.x % majorPx) + majorPx) % majorPx;
        const mStartY = ((origin.y % majorPx) + majorPx) % majorPx;
        for (let x = mStartX; x < w; x += majorPx) {
            gridLayer.add(new Konva.Line({ points: [x, 0, x, h], stroke: '#2a3447', strokeWidth: 1 }));
        }
        for (let y = mStartY; y < h; y += majorPx) {
            gridLayer.add(new Konva.Line({ points: [0, y, w, y], stroke: '#2a3447', strokeWidth: 1 }));
        }
    }

    // Axes
    gridLayer.add(new Konva.Line({ points: [origin.x, 0, origin.x, h], stroke: '#3a4a60', strokeWidth: 1.5 }));
    gridLayer.add(new Konva.Line({ points: [0, origin.y, w, origin.y], stroke: '#3a4a60', strokeWidth: 1.5 }));

    gridLayer.batchDraw();
}

function showHint(msg) {
    const el = document.getElementById('fem-status');
    if (el) { el.textContent = msg; el.className = 'caption'; }
}

/** Small toast notification from editor context */
function showToast(msg, type = 'ok') {
    const container = document.getElementById('toast-container');
    if (!container) { console.warn('[editor]', msg); return; }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4000);
}
