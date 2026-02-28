/**
 * properties.js – Context-sensitive properties panel
 * Shows Decke / Fundamentplatte tabs and wall inspector.
 */


/** Render the dual-tab properties panel for a Raum component */
export function renderProperties(comp, container, onChange) {
  if (!comp || !container) return;

  const activeTab = container._activeTab || 'decke';

  container.innerHTML = `
      <div class="prop-tabs">
        <button class="prop-tab ${activeTab === 'decke' ? 'active' : ''}" data-tab="decke">Decke</button>
        <button class="prop-tab ${activeTab === 'fundament' ? 'active' : ''}" data-tab="fundament">Fundamentplatte</button>
      </div>
      <div id="prop-content"></div>
    `;

  const renderTab = (tab) => {
    container._activeTab = tab;
    container.querySelectorAll('.prop-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const plate = comp[tab];  // comp.decke or comp.fundament
    const content = container.querySelector('#prop-content');
    content.innerHTML = plateForm(plate, tab, comp);
    bindPlateEvents(content, plate, comp, tab, onChange);
  };

  container.querySelectorAll('.prop-tab').forEach(btn => {
    btn.addEventListener('click', () => renderTab(btn.dataset.tab));
  });

  renderTab(activeTab);
}

function plateForm(plate, tab, comp) {
  const m = plate.material;
  const s = plate.section;
  const ld = plate.loads;
  const d = Math.max(0, s.h * 1000 - s.cover - 6);  // effective depth mm

  const classOptions = ['C20/25', 'C25/30', 'C28/35', 'C30/37', 'C35/45', 'C40/50'].map(c =>
    `<option value="${c}" ${c === m.concreteClass ? 'selected' : ''}>${c}</option>`).join('');

  const shelterOpts = ['2', '3', '4', '4+'].map(cls =>
    `<option value="${cls}" ${cls === ld.shelterClass ? 'selected' : ''}>${cls}</option>`).join('');

  const isFoundation = tab === 'fundament';
  const qkLabel = isFoundation ? 'qk Erddruck' : 'qk Luftstoss';

  return `
      <!-- Material -->
      <div class="prop-section-title">Material</div>
      <div class="result-row">
        <span class="result-label">Betonklasse</span>
        <select class="field-input" id="pp-concrete">${classOptions}</select>
      </div>
      <div class="result-row"><span class="result-label">fcd</span><span class="result-value">${m.fcd} N/mm²</span></div>
      <div class="result-row"><span class="result-label">τcd</span><span class="result-value">${m.taucd} N/mm²</span></div>
      <div class="result-row"><span class="result-label">fsd</span><span class="result-value">${m.fsd} N/mm²</span></div>

      <!-- Cross-section -->
      <div class="prop-section-title">Querschnitt</div>
      <div class="result-row">
        <span class="result-label">Dicke h</span>
        <input type="number" class="field-input field-sm" id="pp-h" value="${(s.h * 100).toFixed(0)}" min="10" max="100" step="1"> cm
      </div>
      <div class="result-row">
        <span class="result-label">Überdeckung c</span>
        <input type="number" class="field-input field-sm" id="pp-cover" value="${s.cover}" min="20" max="80" step="5"> mm
      </div>
      <div class="result-row"><span class="result-label">d eff.</span><span class="result-value" id="pp-d-live">${d.toFixed(0)} mm</span></div>

      <!-- Reinforcement -->
      <div class="prop-section-title">Bewehrung</div>
      <div class="result-row">
        <span class="result-label">As oben</span>
        <input type="number" class="field-input field-sm" id="pp-as-top" value="${s.asTop}" min="0" max="50" step="0.1"> cm²/m
      </div>
      <div class="result-row">
        <span class="result-label">As unten</span>
        <input type="number" class="field-input field-sm" id="pp-as-bot" value="${s.asBottom}" min="0" max="50" step="0.1"> cm²/m
      </div>
      <div class="result-row">
        <span class="result-label">Asbü Schub</span>
        <input type="number" class="field-input field-sm" id="pp-as-shear" value="${s.asShear}" min="0" max="20" step="0.1"> cm²/m
      </div>

      <!-- Loads -->
      <div class="prop-section-title">Einwirkungen</div>
      <div class="result-row">
        <span class="result-label">gk (Eigenlast)</span>
        <input type="number" class="field-input field-sm" id="pp-gk" value="${ld.gk}" min="0" max="50" step="0.5"> kN/m²
      </div>
      <div class="result-row">
        <span class="result-label">${qkLabel}</span>
        <input type="number" class="field-input field-sm" id="pp-qk" value="${ld.qk}" min="0" max="500" step="5"> kN/m²
      </div>
      <div class="result-row">
        <span class="result-label">Φ Biegung</span>
        <input type="number" class="field-input field-sm" id="pp-phi-b" value="${ld.phi_bending}" min="0.5" max="3" step="0.1">
      </div>
      <div class="result-row">
        <span class="result-label">Φ Schub</span>
        <input type="number" class="field-input field-sm" id="pp-phi-s" value="${ld.phi_shear}" min="0.5" max="3" step="0.1">
      </div>
      <div class="result-row">
        <span class="result-label">Schutzklasse</span>
        <select class="field-input" id="pp-shelter">${shelterOpts}</select>
      </div>

      <!-- Live preview -->
      <div class="prop-section-title">Vorschau</div>
      <div id="pp-preview" class="prop-preview"></div>
    `;
}

function bindPlateEvents(content, plate, comp, tab, onChange) {
  const m = plate.material;
  const s = plate.section;
  const ld = plate.loads;

  const updatePreview = () => {
    const d = Math.max(1, s.h * 1000 - s.cover - 6);
    const EdB = ld.gk + ld.phi_bending * ld.qk + 0.3 * ld.qk;
    const EdS = ld.gk + ld.phi_shear * ld.qk + 0.3 * ld.qk;
    const x = (s.asBottom * 100 * m.fsd) / (0.8 * m.fcd * 1000);
    const z = Math.max(0, d - 0.4 * x);
    const mRd = (s.asBottom * 100 * m.fsd * z) / 1e6;
    const dEff = content.querySelector('#pp-d-live');
    if (dEff) dEff.textContent = `${d.toFixed(0)} mm`;
    const prev = content.querySelector('#pp-preview');
    if (prev) prev.innerHTML = `
          <div class="result-row"><span class="result-label">Ed Biegung</span><span class="result-value">${EdB.toFixed(1)} kN/m²</span></div>
          <div class="result-row"><span class="result-label">Ed Schub</span><span class="result-value">${EdS.toFixed(1)} kN/m²</span></div>
          <div class="result-row"><span class="result-label">mRd (unten)</span><span class="result-value">${mRd.toFixed(1)} kNm/m</span></div>
        `;
  };

  const bind = (id, setter) => {
    const el = content.querySelector(id);
    if (!el) return;
    el.addEventListener('change', () => { setter(el); updatePreview(); onChange(); });
  };

  // Concrete class
  bind('#pp-concrete', el => {
    m.concreteClass = el.value;
    const cc = el.value;
    const fcdMap = { 'C20/25': 26, 'C25/30': 33, 'C28/35': 37, 'C30/37': 44, 'C35/45': 53, 'C40/50': 60 };
    const tauMap = { 'C20/25': 1.3, 'C25/30': 1.5, 'C28/35': 1.6, 'C30/37': 1.7, 'C35/45': 1.9, 'C40/50': 2.1 };
    m.fcd = fcdMap[cc] ?? 44;
    m.taucd = tauMap[cc] ?? 1.7;
  });

  bind('#pp-h', el => { s.h = parseFloat(el.value) / 100; });
  bind('#pp-cover', el => { s.cover = parseFloat(el.value); });
  bind('#pp-as-top', el => { s.asTop = parseFloat(el.value); });
  bind('#pp-as-bot', el => { s.asBottom = parseFloat(el.value); });
  bind('#pp-as-shear', el => { s.asShear = parseFloat(el.value); });
  bind('#pp-gk', el => { ld.gk = parseFloat(el.value); });
  bind('#pp-qk', el => { ld.qk = parseFloat(el.value); });
  bind('#pp-phi-b', el => { ld.phi_bending = parseFloat(el.value); });
  bind('#pp-phi-s', el => { ld.phi_shear = parseFloat(el.value); });
  bind('#pp-shelter', el => { ld.shelterClass = el.value; });

  updatePreview();
}

/** Render wall inspector (called from editor on edge click) */
export function renderWallInspector(wall, onChange) {
  const body = document.getElementById('inspector-body');
  const title = document.getElementById('inspector-title');
  const panel = document.getElementById('element-inspector');
  if (!body || !panel) return;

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
        <input type="text" id="wall-label" class="field-input"
               value="${wall.label || ''}" style="width:100px">
      </div>
      <button class="btn-primary" id="wall-apply-btn" style="margin-top:8px;width:100%">Übernehmen</button>
    `;

  panel.style.display = 'block';
  body.querySelector('#wall-apply-btn').addEventListener('click', () => {
    wall.bearingType = body.querySelector('#wall-bearing-sel').value;
    wall.thickness = parseFloat(body.querySelector('#wall-thick').value) / 100;
    wall.isSchleuse = body.querySelector('#wall-schleuse').checked;
    wall.label = body.querySelector('#wall-label').value;
    panel.style.display = 'none';
    onChange();
  });
}
