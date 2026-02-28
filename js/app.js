/**
 * app.js – Main application orchestrator
 * Wires up all modules: editor, properties panel, FEM runner, results, nachweis, bericht.
 */

import { newProject, newComponent, downloadProject, deserializeProject } from './data/project.js';
import { initEditor, setTool, setActiveComponent, fitToComponent, setSnap, renderResultsOverlay, finishDrawing } from './editor/editor.js';
import { renderProperties, renderWallInspector } from './ui/properties.js';
import { utilisationColor, momentColor } from './results/colormap.js';
import { runFEM } from './fem/runner.js';
import { t } from './i18n.js';

// ── State ─────────────────────────────────────────────────────────────────────
let project = newProject();
let activeTab = 'editor';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const compListEl = document.getElementById('component-list');
const propSection = document.getElementById('properties-section');
const propTitle = document.getElementById('properties-title');
const propPanel = document.getElementById('properties-panel');
const femStatus = document.getElementById('fem-status');
const femProgressCont = document.getElementById('fem-progress-container');
const femProgressFill = document.getElementById('fem-progress-fill');
const femProgressLabel = document.getElementById('fem-progress-label');
const resultsLayerSec = document.getElementById('results-layer-section');

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    initEditor(
        document.getElementById('konva-container'),
        onGeometryChange,
        (wall, comp, onDone) => renderWallInspector(wall, () => { onDone(); })
    );
    bindToolbarEvents();
    bindHeaderEvents();
    bindSidebarEvents();
    bindModalEvents();
    bindResultLayerToggle();
    bindInspectorClose();
    renderComponentList();
    switchTab('editor');
    showEmptyState();
});

// ── Tabs ──────────────────────────────────────────────────────────────────────
function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

    // Show/hide sidebar sections
    const isResults = tab === 'results';
    const isNachweis = tab === 'nachweis';
    const isBericht = tab === 'bericht';

    resultsLayerSec.style.display = isResults ? 'block' : 'none';
    document.getElementById('fem-section').style.display = (tab === 'editor') ? 'flex' : 'none';
    document.getElementById('konva-container').style.display = (isBericht) ? 'none' : 'block';

    // Re-render content
    if (isResults) renderResultsTab();
    if (isNachweis) renderNachweisTab();
    if (isBericht) renderBerichtTab();
}

document.querySelectorAll('.tab-btn').forEach(b => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
});

// ── Component list ────────────────────────────────────────────────────────────
function renderComponentList() {
    compListEl.innerHTML = '';
    if (!project.components.length) {
        compListEl.innerHTML = `<div class="empty-state" style="padding:20px"><p>Kein Raum. Klick "+" um zu beginnen.</p></div>`;
        return;
    }
    for (const comp of project.components) {
        // Status based on decke FEM results (summary indicator)
        const res = comp.decke?.results;
        const hasResults = !!res;
        const worstEta = hasResults
            ? Math.max(...res.elements.map(e => e.check?.bending?.eta ?? 0))
            : null;
        const status = !hasResults ? ''
            : worstEta > 1.0 ? 'fail'
                : worstEta > 0.85 ? 'warn'
                    : 'ok';
        const item = document.createElement('div');
        item.className = `component-item ${comp.id === project.activeComponentId ? 'active' : ''}`;
        item.innerHTML = `
          <span class="component-dot" style="background:${comp.color}"></span>
          <span class="component-name">${comp.name}</span>
          <span class="component-type-badge">Raum</span>
          <span class="component-status ${status}"></span>
        `;
        item.addEventListener('click', () => activateComponent(comp.id));
        compListEl.appendChild(item);
    }
}

function activateComponent(id) {
    project.activeComponentId = id;
    const comp = getActiveComp();
    setActiveComponent(comp);
    renderComponentList();

    if (comp) {
        propSection.style.display = 'block';
        propTitle.textContent = comp.name;
        renderProperties(comp, propPanel, onPropertiesChange);
        fitToComponent(comp);
    } else {
        propSection.style.display = 'none';
    }
}

function getActiveComp() {
    return project.components.find(c => c.id === project.activeComponentId) ?? null;
}

// ── Add component (modal) ─────────────────────────────────────────────────────
function bindModalEvents() {
    document.getElementById('btn-add-component').addEventListener('click', () => {
        showModal('modal-add-component');
        document.getElementById('new-component-name').value = '';
    });

    document.getElementById('btn-confirm-add-component').addEventListener('click', () => {
        const name = (document.getElementById('new-component-name')?.value || '').trim()
            || `Raum ${project.components.length + 1}`;
        const comp = newComponent('Raum', name);
        project.components.push(comp);
        project.activeComponentId = comp.id;
        hideModal('modal-add-component');
        renderComponentList();
        activateComponent(comp.id);
        showEmptyState();
        toast('Raum hinzugefügt. Jetzt Grundriss zeichnen.', 'ok');
    });

    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', () => hideModal(btn.dataset.modal));
    });
}

function showModal(id) { document.getElementById(id).style.display = 'flex'; }
function hideModal(id) { document.getElementById(id).style.display = 'none'; }

// ── Toolbar ───────────────────────────────────────────────────────────────────
function bindToolbarEvents() {
    const DRAW_TOOLS = new Set(['draw-outer', 'draw-hole', 'draw-wall']);

    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
        btn.addEventListener('click', () => {
            const tool = btn.dataset.tool;

            // Guard: draw tools require an active component
            if (DRAW_TOOLS.has(tool)) {
                let comp = getActiveComp();
                if (!comp) {
                    // Auto-activate if there is exactly one component
                    if (project.components.length === 1) {
                        activateComponent(project.components[0].id);
                        comp = getActiveComp();
                    } else if (project.components.length > 1) {
                        toast('Bitte zuerst ein Bauteil in der Liste auswählen.', 'warn');
                        return;
                    } else {
                        toast('Kein Bauteil vorhanden – bitte zuerst "+" klicken.', 'warn');
                        return;
                    }
                }
            }

            document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            setTool(btn.dataset.tool);
        });
    });

    document.getElementById('btn-zoom-fit').addEventListener('click', () => {
        const comp = getActiveComp();
        if (comp) fitToComponent(comp);
    });

    document.getElementById('chk-snap').addEventListener('change', e => {
        setSnap(e.target.checked);
    });

    document.getElementById('btn-finish-drawing')?.addEventListener('click', () => {
        finishDrawing();
    });
}

// ── Header actions ────────────────────────────────────────────────────────────
function bindHeaderEvents() {
    document.getElementById('btn-new-project').addEventListener('click', () => {
        if (!confirm('Neues Projekt? Alle ungespeicherten Änderungen gehen verloren.')) return;
        project = newProject();
        renderComponentList();
        propSection.style.display = 'none';
        showEmptyState();
        toast('Neues Projekt erstellt.', 'ok');
    });

    document.getElementById('btn-save-project').addEventListener('click', () => {
        downloadProject(project);
        toast(t.msg.projectSaved, 'ok');
    });

    document.getElementById('btn-load-project').addEventListener('click', () => {
        document.getElementById('file-input').click();
    });

    document.getElementById('file-input').addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
            try {
                project = deserializeProject(ev.target.result);
                renderComponentList();
                if (project.activeComponentId) activateComponent(project.activeComponentId);
                toast(t.msg.projectLoaded, 'ok');
            } catch (err) {
                toast(t.msg.projectLoadError + ' ' + err.message, 'fail');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    });
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function bindSidebarEvents() {
    document.getElementById('btn-run-fem').addEventListener('click', async () => {
        const comp = getActiveComp();
        if (!comp) { toast(t.msg.noActiveComponent, 'warn'); return; }
        if (!comp.outerContour?.length) { toast(t.msg.femNoModel, 'warn'); return; }
        await runFEMForComponent(comp);
    });
}

// ── FEM run ───────────────────────────────────────────────────────────────────
async function runFEMForComponent(comp) {
    femProgressCont.style.display = 'flex';
    femStatus.textContent = 'Berechnung läuft (Decke + Fundament)…';
    femStatus.className = 'caption';
    femProgressFill.style.width = '0%';
    document.getElementById('btn-run-fem').disabled = true;

    try {
        await runFEM(comp, (frac) => {
            femProgressFill.style.width = `${Math.round(frac * 100)}%`;
            femProgressLabel.textContent = `${Math.round(frac * 100)}% …`;
        });
        // Results are stored directly on comp.decke.results / comp.fundament.results
        femStatus.textContent = 'Berechnung abgeschlossen.';
        femStatus.className = 'caption fem-status-done';
        renderComponentList();
        switchTab('results');
        toast('FEM Berechnung abgeschlossen (Decke + Fundamentplatte).', 'ok');
    } catch (err) {
        femStatus.textContent = 'Fehler: ' + err.message;
        femStatus.className = 'caption fem-status-error';
        console.error('FEM error:', err);
        toast('FEM Fehler: ' + err.message, 'fail');
    } finally {
        femProgressCont.style.display = 'none';
        document.getElementById('btn-run-fem').disabled = false;
    }
}

// ── Results tab ───────────────────────────────────────────────────────────────
function renderResultsTab() {
    const comp = getActiveComp();
    if (!comp?.decke?.results) return;
    const mode = document.querySelector('input[name="result-layer"]:checked')?.value ?? 'decke-util';
    applyResultOverlay(comp, mode);
}

function bindResultLayerToggle() {
    document.querySelectorAll('input[name="result-layer"]').forEach(r => {
        r.addEventListener('change', () => {
            const comp = getActiveComp();
            if (comp?.decke?.results) applyResultOverlay(comp, r.value);
        });
    });
}

function applyResultOverlay(comp, mode) {
    // Determine which plate's results to visualize
    const isDecke = !mode.startsWith('fund');
    const results = isDecke ? comp.decke?.results : comp.fundament?.results;
    if (!results) return;

    const { ranges } = results;
    let colorFn;
    if (mode.endsWith('util')) {
        colorFn = ef => utilisationColor(ef.check?.overall === 'fail' ? 1.5 : ef.check?.bending?.eta ?? 0);
    } else if (mode.endsWith('mx')) {
        colorFn = ef => momentColor(ef.mx, ranges.mxMax);
    } else if (mode.endsWith('my')) {
        colorFn = ef => momentColor(ef.my, ranges.myMax);
    } else if (mode.endsWith('v')) {
        colorFn = ef => momentColor(ef.vx, ranges.vMax);
    } else {
        colorFn = ef => utilisationColor(ef.check?.bending?.eta ?? 0);
    }
    // Pass the results-level info to overlay: comp.decke.results.mesh etc.
    renderResultsOverlay({ id: comp.id, results, color: comp.color }, colorFn, true);
    renderColorLegend(mode, ranges);
}

function renderColorLegend(mode, ranges) {
    // Remove old legend
    const old = document.querySelector('.colormap-legend');
    if (old) old.remove();

    const container = document.getElementById('konva-container');
    const legend = document.createElement('div');
    legend.className = 'colormap-legend';

    const labels = {
        utilisation: { title: 'Ausnutzung', min: '0%', max: '100%+' },
        mx: { title: `mx [kNm/m]`, min: '0', max: ranges.mxMax.toFixed(1) },
        my: { title: `my [kNm/m]`, min: '0', max: ranges.myMax.toFixed(1) },
        vx: { title: `v [kN/m]`, min: '0', max: ranges.vMax.toFixed(1) },
    }[mode] ?? { title: mode, min: 'min', max: 'max' };

    legend.innerHTML = `
    <div style="font-size:11px;color:var(--text-secondary);margin-bottom:4px">${labels.title}</div>
    <div class="colormap-bar"></div>
    <div class="colormap-labels"><span>${labels.min}</span><span>${labels.max}</span></div>
  `;
    container.appendChild(legend);
}

// ── Nachweis tab ──────────────────────────────────────────────────────────────
function renderNachweisTab() {
    const summaryEl = document.getElementById('nachweis-summary');
    summaryEl.style.display = 'block';
    const comp = getActiveComp();
    if (!comp) { summaryEl.innerHTML = '<p class="caption">Kein Raum ausgewählt.</p>'; return; }

    const plateSection = (label, plate) => {
        if (!plate?.results) {
            return `<div class="hint-box"><span>${label}: FEM noch nicht berechnet.</span></div>`;
        }
        const { elements } = plate.results;
        const worstEta = Math.max(...elements.map(e => e.check?.bending?.eta ?? 0));
        const worstShear = Math.max(...elements.map(e => e.check?.shear?.eta ?? 0));
        const s = plate.section;
        const radCheck = elements[0]?.check?.radiation ?? { status: '–', actual: s.h * 1000, required: '?' };

        const cls = eta => eta > 1.0 ? 'fail' : eta > 0.85 ? 'warn' : 'ok';
        const badge = st => st === 'ok' ? '✅' : st === 'warn' ? '⚠' : '❌';

        return `
          <div style="font-weight:600;margin:10px 0 6px">${label}</div>
          <div class="nachweis-grid">
            <div class="nachweis-card ${cls(worstEta)}">
              <div class="nachweis-card-title">Biegung η</div>
              <div class="nachweis-card-value">${badge(cls(worstEta))} ${(worstEta * 100).toFixed(0)}%</div>
            </div>
            <div class="nachweis-card ${cls(worstShear)}">
              <div class="nachweis-card-title">Schub η</div>
              <div class="nachweis-card-value">${badge(cls(worstShear))} ${(worstShear * 100).toFixed(0)}%</div>
            </div>
            <div class="nachweis-card ${radCheck.status}">
              <div class="nachweis-card-title">Strahlenschutz</div>
              <div class="nachweis-card-value">${badge(radCheck.status)} ${radCheck.actual}/${radCheck.required} mm</div>
            </div>
          </div>
        `;
    };

    summaryEl.innerHTML = `
      <div style="font-weight:600;font-size:14px;margin-bottom:12px">${comp.name}</div>
      ${plateSection('Decke', comp.decke)}
      ${plateSection('Fundamentplatte', comp.fundament)}
    `;
}

// ── Bericht tab ───────────────────────────────────────────────────────────────
function renderBerichtTab() {
    const container = document.getElementById('konva-container').parentElement;
    let berichtEl = document.getElementById('bericht-view');
    if (!berichtEl) {
        berichtEl = document.createElement('div');
        berichtEl.id = 'bericht-view';
        container.appendChild(berichtEl);
    }

    const plateRow = (comp, plateName, plate) => {
        if (!plate) return '';
        const m = plate.material;
        const s = plate.section;
        const ld = plate.loads;
        const res = plate.results;
        const eta_b = res ? (Math.max(...res.elements.map(e => e.check?.bending?.eta ?? 0)) * 100).toFixed(0) + '%' : '—';
        const eta_s = res ? (Math.max(...res.elements.map(e => e.check?.shear?.eta ?? 0)) * 100).toFixed(0) + '%' : '—';
        const cls_b = res ? (parseFloat(eta_b) > 100 ? 'fail' : parseFloat(eta_b) > 85 ? 'warn' : 'ok') : '';
        const radh = (s.h * 1000).toFixed(0);
        return `
          <tr>
            <td>${comp.name}</td>
            <td>${plateName}</td>
            <td>${m.concreteClass}</td>
            <td class="mono">${radh} mm</td>
            <td class="mono">${s.asBottom} cm²/m</td>
            <td class="mono">${ld.qk} kN/m²</td>
            <td class="mono ${cls_b}">${eta_b}</td>
            <td class="mono">${eta_s}</td>
          </tr>`;
    };

    const rows = project.components.map(c =>
        plateRow(c, 'Decke', c.decke) + plateRow(c, 'Fundamentplatte', c.fundament)
    ).join('');

    const plateDetails = comp => {
        const p = (label, plate) => {
            if (!plate) return '';
            const m = plate.material; const s = plate.section; const ld = plate.loads;
            return `
              <div class="report-section">
                <h3>${comp.name} – ${label}</h3>
                <table class="report-table">
                  <tr><th>Parameter</th><th>Wert</th></tr>
                  <tr><td>Betonklasse</td><td>${m.concreteClass}</td></tr>
                  <tr><td>fcd</td><td class="mono">${m.fcd} N/mm²</td></tr>
                  <tr><td>fsd</td><td class="mono">${m.fsd} N/mm²</td></tr>
                  <tr><td>Dicke h</td><td class="mono">${(s.h * 1000).toFixed(0)} mm</td></tr>
                  <tr><td>Überdeckung c</td><td class="mono">${s.cover} mm</td></tr>
                  <tr><td>As oben</td><td class="mono">${s.asTop} cm²/m</td></tr>
                  <tr><td>As unten</td><td class="mono">${s.asBottom} cm²/m</td></tr>
                  <tr><td>gk</td><td class="mono">${ld.gk} kN/m²</td></tr>
                  <tr><td>qk</td><td class="mono">${ld.qk} kN/m²</td></tr>
                  <tr><td>Ed,Biegung</td><td class="mono">${(ld.gk + ld.phi_bending * ld.qk).toFixed(1)} kN/m²</td></tr>
                </table>
              </div>`;
        };
        return p('Decke', comp.decke) + p('Fundamentplatte', comp.fundament);
    };

    berichtEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
      <div>
        <h2 style="font-size:18px;font-weight:700">Bemessungsbericht TWK 2017</h2>
        <div class="caption">${project.name} &nbsp;·&nbsp; ${new Date().toLocaleDateString('de-CH')}</div>
      </div>
      <button class="btn-primary" id="btn-export-pdf">
        <svg viewBox="0 0 20 20"><path d="M5 3h10a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zm2 4h6M7 11h6M7 14h4" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
        PDF exportieren
      </button>
    </div>

    <div class="report-section">
      <h3>Nachweis-Übersicht</h3>
      <table class="report-table">
        <tr>
          <th>Raum</th><th>Platte</th><th>Beton</th>
          <th>h</th><th>As unten</th><th>qk</th>
          <th>Biegung η</th><th>Schub η</th>
        </tr>
        ${rows || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted)">Keine Räume.</td></tr>'}
      </table>
    </div>

    ${project.components.map(plateDetails).join('')}

    <div class="hint-box">
      <svg viewBox="0 0 16 16"><path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 3a.75.75 0 110 1.5A.75.75 0 018 4zm-.25 3h1.5v4.5h-1.5V7z" fill="currentColor"/></svg>
      <span><strong>Strahlenschutzwerte sind Richtwerte</strong> basierend auf öffentlich verfügbaren TWK-Beispieldokumenten.</span>
    </div>
  `;

    document.getElementById('konva-container').style.display = 'none';
    berichtEl.style.display = 'block';
    document.getElementById('btn-export-pdf')?.addEventListener('click', exportPDF);
}


// ── PDF Export ────────────────────────────────────────────────────────────────
async function exportPDF() {
    const { jsPDF } = window.jspdf;
    const element = document.getElementById('bericht-view');
    if (!element || typeof html2canvas === 'undefined') {
        toast('PDF-Export: html2canvas nicht geladen.', 'fail');
        return;
    }
    toast('PDF wird erstellt…', 'ok');
    try {
        const canvas = await html2canvas(element, { backgroundColor: '#0d1117', scale: 1.5 });
        const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
        const imgW = 210; // A4 width (portrait)
        const imgH = (canvas.height * imgW) / canvas.width;
        let y = 0;
        while (y < canvas.height) {
            const pageCanvas = document.createElement('canvas');
            pageCanvas.width = canvas.width;
            pageCanvas.height = Math.min(canvas.height - y, canvas.width * (297 / 210));
            const ctx = pageCanvas.getContext('2d');
            ctx.drawImage(canvas, 0, -y);
            const imgData = pageCanvas.toDataURL('image/jpeg', 0.9);
            if (y > 0) pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, 0, imgW, pageCanvas.height * imgW / canvas.width);
            y += pageCanvas.height;
        }
        pdf.save(`${project.name || 'Bericht'}.pdf`);
        toast('PDF gespeichert.', 'ok');
    } catch (err) {
        toast('PDF-Fehler: ' + err.message, 'fail');
    }
}

// ── Inspector close ───────────────────────────────────────────────────────────
function bindInspectorClose() {
    document.getElementById('inspector-close')?.addEventListener('click', () => {
        document.getElementById('element-inspector').style.display = 'none';
    });
}

// ── Geometry change callback ──────────────────────────────────────────────────
function onGeometryChange() {
    const comp = getActiveComp();
    if (comp) comp.results = null;
    renderComponentList();
}

function onPropertiesChange(comp) {
    comp.results = null;
    renderComponentList();
    propTitle.textContent = comp.name;
}

// ── Empty state ───────────────────────────────────────────────────────────────
function showEmptyState() {
    const canvas = document.getElementById('konva-container');
    let emptyEl = canvas.querySelector('.empty-state');

    if (!project.components.length) {
        if (!emptyEl) {
            emptyEl = document.createElement('div');
            emptyEl.className = 'empty-state';
            emptyEl.innerHTML = `
        <svg viewBox="0 0 40 40" fill="none"><rect x="4" y="4" width="32" height="32" rx="4" stroke="currentColor" stroke-width="2"/><path d="M4 20h32M20 4v32" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 2"/></svg>
        <p>Klick auf "+" um das erste Bauteil hinzuzufügen, dann Kontur zeichnen.</p>
      `;
            canvas.appendChild(emptyEl);
        }
    } else {
        emptyEl?.remove();
    }
}

// ── Toast utility ─────────────────────────────────────────────────────────────
function toast(msg, type = 'ok') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
}

// Expose globally for debugging
window.__twk = { project, getActiveComp };
