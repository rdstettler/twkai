/**
 * i18n.js – German UI labels, units, and messages for TWK App
 */
export const t = {
    // Component types
    types: {
        Decke: 'Decke',
        Fundament: 'Fundamentplatte',
        Aussenwand: 'Aussenwand',
        Schleusenwand: 'Schleusenwand',
    },

    // Bearing types
    bearing: {
        fixed: 'Eingespannt',
        pinned: 'Gelenkig',
        free: 'Frei',
    },

    // Concrete classes
    concreteClasses: ['C25/30', 'C30/37', 'C35/45', 'C40/50'],

    // Properties panel labels
    props: {
        materialTitle: 'Material',
        sectionTitle: 'Querschnitt',
        loadsTitle: 'Einwirkungen',
        reinforcementTitle: 'Bewehrung',
        concreteClass: 'Betonklasse',
        fcd: 'fcd',
        taucd: 'τcd',
        fsd: 'fsd',
        thickness: 'Dicke h',
        cover: 'Betondeckung c',
        asTop: 'As oben',
        asBottom: 'As unten',
        asShear: 'Asw/s',
        gk: 'gk (Eigengewicht)',
        qk: 'qk (Luftstoss)',
        phi_bending: 'Φ Biegung',
        phi_shear: 'Φ Schub',
        shelterClass: 'Schutzklasse',
        psi2: 'ψ₂i',
    },

    // Results / checks
    check: {
        ok: 'OK',
        warn: 'Ausgenutzt',
        fail: 'Nicht erfüllt',
        bending: 'Biegenachweis',
        shear: 'Schubnachweis',
        punching: 'Durchstanzen',
        minH: 'Mindestdicke',
        minAs: 'Mindestbewehrung',
        radShield: 'Strahlenschutz',
    },

    // Units
    units: {
        m: 'm',
        mm: 'mm',
        kN: 'kN',
        kNm: 'kNm/m',
        kNm2: 'kN/m²',
        kNpm: 'kN/m',
        Nmm2: 'N/mm²',
        cm2pm: 'cm²/m',
    },

    // Toasts / messages
    msg: {
        projectSaved: 'Projekt gespeichert.',
        projectLoaded: 'Projekt geladen.',
        projectLoadError: 'Fehler beim Laden der Projektdatei.',
        componentAdded: 'Bauteil hinzugefügt.',
        componentDeleted: 'Bauteil gelöscht.',
        femStarting: 'FEM-Berechnung gestartet…',
        femDone: 'FEM-Berechnung abgeschlossen.',
        femNoModel: 'Kein Modell vorhanden. Bitte zuerst Geometrie zeichnen.',
        femError: 'FEM-Fehler: ',
        noActiveComponent: 'Kein Bauteil ausgewählt.',
        polygonClosed: 'Polygon geschlossen.',
        polygonMinPoints: 'Mindestens 3 Punkte erforderlich.',
        wallAdded: 'Wand / Auflager hinzugefügt.',
        drawingHint: 'Klicken = Punkt setzen   Enter / Rechtsklick = Abschliessen   Esc = Abbrechen',
    },

    // Shelter classes for radiation shielding
    shelterClasses: {
        '2': 'Klasse 2 (mind. 200 mm)',
        '3': 'Klasse 3 (mind. 250 mm)',
        '4': 'Klasse 4 (mind. 300 mm)',
        '4+': 'Klasse 4+ (mind. 350 mm + Tabelle TWK)',
    },
};
