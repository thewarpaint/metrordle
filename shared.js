'use strict';

// Shared data and helpers for the Metro CDMX minigame family (Metrordle,
// Metrolaberinto, ...). Loaded as a plain <script src="/shared.js"> before
// each game's own script, so there's no module system - everything hangs
// off window.MetroShared instead of the global scope.

// --- Header toolbar: light/dark toggle (every page) + debug log panel
// (?debug=true only). The theme toggle sits next to the gear on every
// page. Under debug mode we also mirror console.{log,debug,info,warn,
// error} and uncaught errors into an on-page panel (phones have no
// DevTools) with a 🐞 toggle. Set up at the top of shared.js so the
// console hook (debug only) is in place before any MetroShared/game
// logging fires. isDebugMode/pad2/copyToClipboard/getThemeMode/
// setThemeMode are hoisted declarations, so referencing them here is fine.
// Toolbar/settings icons - one source for initToolbar and the /design catalog
// (MetroShared.buildToolbarIcon). stroke: currentColor reads on both themes.
function svgIcon(inner) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"'
    + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
}
var TOOLBAR_ICON_PATHS = {
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  bug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'
};
function buildToolbarIcon(name) {
  return svgIcon(TOOLBAR_ICON_PATHS[name] || '');
}

// Debug mode has three states (see debugRunMode() further down): 'off'
// (normal), 'dry' (date-nav on, nothing persisted), 'live' (date-nav on,
// scores STILL persisted - for debugging persistence itself). Set by a
// ?debug URL param (presence = dry) or /configurar's toggle, stored here.
// Read with a literal key, not loadConfig(), since debugRunMode() runs in
// initToolbar below before CONFIG_STORAGE_KEY is assigned further down.
var DEBUG_STORAGE_KEY = 'metrordle:debug';

(function initToolbar() {
  var debug = isDebugMode();
  var mounted = false;
  var MAX_ENTRIES = 500;
  var entries = [];
  var listEl = null;
  var countEl = null;

  function formatArg(a) {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.stack || (a.name + ': ' + a.message);
    try { return JSON.stringify(a); } catch (e) { return String(a); }
  }

  function stamp(t) {
    var d = new Date(t);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
      + '.' + ('00' + d.getMilliseconds()).slice(-3);
  }

  function renderRow(entry) {
    var row = document.createElement('div');
    row.className = 'toolbar-row toolbar-row--' + entry.level;
    // Meta line (time + level) on top so the message below gets full width.
    var meta = document.createElement('div');
    meta.className = 'toolbar-meta';
    var ts = document.createElement('span');
    ts.className = 'toolbar-ts';
    ts.textContent = stamp(entry.time);
    var lv = document.createElement('span');
    lv.className = 'toolbar-lv';
    lv.textContent = entry.level;
    meta.appendChild(ts);
    meta.appendChild(lv);
    var tx = document.createElement('div');
    tx.className = 'toolbar-tx';
    tx.textContent = entry.text; // textContent, never innerHTML - log text is arbitrary
    row.appendChild(meta);
    row.appendChild(tx);
    listEl.appendChild(row);
  }

  function record(level, text) {
    entries.push({ level: level, time: Date.now(), text: text });
    if (entries.length > MAX_ENTRIES) entries.shift();
    if (!listEl) return; // not mounted yet - flushed on mount
    renderRow(entries[entries.length - 1]);
    while (listEl.childNodes.length > MAX_ENTRIES) listEl.removeChild(listEl.firstChild);
    if (countEl) countEl.textContent = '(' + entries.length + ')';
    // Stick to the latest unless the reader has scrolled up into history.
    if (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 40) {
      listEl.scrollTop = listEl.scrollHeight;
    }
  }

  // Fail-safe: a setup failure here must never abort shared.js before
  // MetroShared is defined below (the deferred mount() is wrapped at its
  // scheduling site; the per-call hooks guard record()).
  try {
    if (debug) {
      // Wrap each console method: call the original first (so desktop
      // DevTools still works), then mirror into the panel. try/catch so a
      // logging failure can never break the page.
      ['log', 'debug', 'info', 'warn', 'error'].forEach(function (level) {
        var original = (typeof console !== 'undefined' && console[level])
          ? console[level].bind(console) : function () {};
        console[level] = function () {
          var args = Array.prototype.slice.call(arguments);
          original.apply(null, args);
          try { record(level, args.map(formatArg).join(' ')); } catch (e) { /* noop */ }
        };
      });

      // Uncaught errors/rejections don't go through console.error on their
      // own - exactly what you can't otherwise see on a phone.
      window.addEventListener('error', function (e) {
        var where = e.filename ? ' @ ' + e.filename + ':' + e.lineno + ':' + e.colno : '';
        try { record('error', 'Uncaught: ' + (e.message || formatArg(e.error)) + where); } catch (x) {}
      });
      window.addEventListener('unhandledrejection', function (e) {
        try { record('error', 'Unhandled rejection: ' + formatArg(e.reason)); } catch (x) {}
      });
    }

    // Mount the toolbar (theme toggle always; panel only in debug).
    // Deferred to DOMContentLoaded so the game's own inline script mounts
    // first and the panel lands last in the body. The deferred callback
    // runs after this try exits, so it carries its own guard.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        try { mount(); } catch (e) { /* best-effort */ }
      });
    } else {
      mount();
    }
  } catch (e) {
    /* debug panel is best-effort - never let it break the page */
  }

  function mount() {
    if (mounted || !document.body) return;
    mounted = true;

    // Light/dark toggle - shown on every page. Styles live in shared.css
    // (.toolbar-*). Shows the icon of the mode it switches TO.
    function isDark() {
      var m = getThemeMode();
      if (m === 'dark') return true;
      if (m === 'light') return false;
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    var themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'toolbar-iconbtn';
    themeBtn.title = 'Tema claro/oscuro';
    themeBtn.setAttribute('aria-label', 'Cambiar entre tema claro y oscuro');
    // Shows the icon of the mode it switches TO (sun = go light, moon = go dark).
    function renderThemeIcon() { themeBtn.innerHTML = buildToolbarIcon(isDark() ? 'sun' : 'moon'); }
    themeBtn.addEventListener('click', function () {
      setThemeMode(isDark() ? 'light' : 'dark');
      renderThemeIcon();
    });
    renderThemeIcon();

    // Full-page reload for standalone PWA users, who have no browser
    // refresh of their own. Re-runs the network-first navigation (sw.js),
    // so it also picks up the latest deploy.
    var refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'toolbar-iconbtn';
    refreshBtn.title = 'Recargar';
    refreshBtn.setAttribute('aria-label', 'Recargar la página');
    refreshBtn.innerHTML = buildToolbarIcon('refresh');
    refreshBtn.addEventListener('click', function () { window.location.reload(); });

    var tools = document.createElement('span');
    tools.className = 'toolbar-tools';
    tools.appendChild(refreshBtn);
    tools.appendChild(themeBtn);

    // Debug mode only: the on-page console panel + its 🐞 toggle (placed
    // leftmost in the cluster, before the refresh button).
    if (debug) {
      var panel = document.createElement('section');
      panel.id = 'metro-debug-log';

      var head = document.createElement('div');
      head.className = 'toolbar-head';
      var title = document.createElement('span');
      title.className = 'toolbar-title';
      title.textContent = '🐞 Debug log';
      countEl = document.createElement('span');
      countEl.className = 'toolbar-count';
      countEl.textContent = '(' + entries.length + ')';
      var spacer = document.createElement('span');
      spacer.className = 'toolbar-spacer';
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'copy';
      copyBtn.addEventListener('click', function () {
        var text = entries.map(function (e) {
          return stamp(e.time) + ' [' + e.level + '] ' + e.text;
        }).join('\n');
        copyToClipboard(text);
        copyBtn.textContent = 'copied';
        setTimeout(function () { copyBtn.textContent = 'copy'; }, 1200);
      });
      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.textContent = 'clear';
      clearBtn.addEventListener('click', function () {
        entries = [];
        listEl.textContent = '';
        countEl.textContent = '(0)';
      });
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'toolbar-close';
      closeBtn.textContent = '✕';
      closeBtn.title = 'Cerrar';
      closeBtn.setAttribute('aria-label', 'Cerrar el registro de depuración');
      closeBtn.addEventListener('click', function () { setPanelOpen(false); });
      head.appendChild(title);
      head.appendChild(countEl);
      head.appendChild(spacer);
      head.appendChild(copyBtn);
      head.appendChild(clearBtn);
      head.appendChild(closeBtn);

      listEl = document.createElement('div');
      listEl.className = 'toolbar-list';

      panel.appendChild(head);
      panel.appendChild(listEl);
      panel.style.display = 'none'; // hidden until the 🐞 toggle opens it
      document.body.appendChild(panel);

      var bug = document.createElement('button');
      bug.type = 'button';
      bug.className = 'toolbar-iconbtn';
      bug.innerHTML = buildToolbarIcon('bug');
      bug.title = 'Debug log';
      bug.setAttribute('aria-label', 'Mostrar u ocultar el registro de depuración');
      bug.setAttribute('aria-pressed', 'false');
      var setPanelOpen = function (open) {
        panel.style.display = open ? '' : 'none';
        bug.setAttribute('aria-pressed', open ? 'true' : 'false');
        if (open) listEl.scrollTop = listEl.scrollHeight;
      };
      bug.addEventListener('click', function () { setPanelOpen(panel.style.display === 'none'); });
      tools.insertBefore(bug, refreshBtn);

      // Flush anything logged before the panel existed.
      entries.forEach(renderRow);
      listEl.scrollTop = listEl.scrollHeight;
    }

    // Move the gear into .toolbar-tools (as its last icon) so all three icons
    // share one container/gap, not the gear's own wider .brand/.topbar gap.
    var gear = document.querySelector('.brand__settings, .topbar__settings');
    var brand = document.querySelector('.brand');
    if (gear) {
      gear.innerHTML = buildToolbarIcon('gear');
      tools.classList.add(gear.classList.contains('topbar__settings')
        ? 'toolbar-tools--abs' : 'toolbar-tools--push');
      gear.parentNode.insertBefore(tools, gear);
      tools.appendChild(gear);
    } else if (brand) {
      // Gearless .brand page (only /configurar/): anchor inline, not floating.
      tools.classList.add('toolbar-tools--push');
      brand.appendChild(tools);
    } else {
      tools.classList.add('toolbar-tools--fixed');
      document.body.appendChild(tools);
    }
  }
})();

var LINES = [
  { id: '1', name: 'Línea 1', color: '#ec2a7b', textColor: '#ffffff', stations: ['Observatorio', 'Tacubaya', 'Juanacatlán', 'Chapultepec', 'Sevilla', 'Insurgentes', 'Cuauhtémoc', 'Balderas', 'Salto del Agua', 'Isabel la Católica', 'Pino Suárez', 'Merced', 'Candelaria', 'San Lázaro', 'Moctezuma', 'Balbuena', 'Boulevard Puerto Aéreo', 'Gómez Farías', 'Zaragoza', 'Pantitlán'] },
  { id: '2', name: 'Línea 2', color: '#0057a8', textColor: '#ffffff', stations: ['Cuatro Caminos', 'Panteones', 'Tacuba', 'Cuitláhuac', 'Popotla', 'Colegio Militar', 'Normal', 'San Cosme', 'Revolución', 'Hidalgo', 'Bellas Artes', 'Allende', 'Zócalo / Tenochtitlán', 'Pino Suárez', 'San Antonio Abad', 'Chabacano', 'Viaducto', 'Xola', 'Villa de Cortés', 'Nativitas', 'Portales', 'Ermita', 'General Anaya', 'Tasqueña'] },
  { id: '3', name: 'Línea 3', color: '#8f8f00', textColor: '#ffffff', stations: ['Indios Verdes', 'Deportivo 18 de Marzo', 'Potrero', 'La Raza', 'Tlatelolco', 'Guerrero', 'Hidalgo', 'Juárez', 'Balderas', 'Niños Héroes', 'Hospital General', 'Centro Médico', 'Etiopía', 'Eugenia', 'División del Norte', 'Zapata', 'Coyoacán', 'Viveros', 'Miguel Ángel de Quevedo', 'Copilco', 'Universidad'] },
  { id: '4', name: 'Línea 4', color: '#00a99d', textColor: '#ffffff', stations: ['Martín Carrera', 'Talismán', 'Bondojito', 'Consulado', 'Canal del Norte', 'Morelos', 'Candelaria', 'Fray Servando', 'Jamaica', 'Santa Anita'] },
  { id: '5', name: 'Línea 5', color: '#ffcd00', textColor: '#1a1a1a', stations: ['Politécnico', 'Instituto del Petróleo', 'Autobuses del Norte', 'La Raza', 'Misterios', 'Valle Gómez', 'Consulado', 'Eduardo Molina', 'Aragón', 'Oceanía', 'Terminal Aérea', 'Hangares', 'Pantitlán'] },
  { id: '6', name: 'Línea 6', color: '#e2231a', textColor: '#ffffff', stations: ['El Rosario', 'Tezozómoc', 'UAM - Azcapotzalco', 'Ferrería / Arena CDMX', 'Norte 45', 'Vallejo', 'Instituto del Petróleo', 'Lindavista', 'Deportivo 18 de Marzo', 'La Villa / Basílica', 'Martín Carrera'] },
  { id: '7', name: 'Línea 7', color: '#f68b1f', textColor: '#1a1a1a', stations: ['El Rosario', 'Aquiles Serdán', 'Camarones', 'Refinería', 'Tacuba', 'San Joaquín', 'Polanco', 'Auditorio', 'Constituyentes', 'Tacubaya', 'San Pedro de los Pinos', 'San Antonio', 'Mixcoac', 'Barranca del Muerto'] },
  { id: '8', name: 'Línea 8', color: '#0e8a4b', textColor: '#ffffff', stations: ['Garibaldi / Lagunilla', 'Bellas Artes', 'San Juan de Letrán', 'Salto del Agua', 'Doctores', 'Obrera', 'Chabacano', 'La Viga', 'Santa Anita', 'Coyuya', 'Iztacalco', 'Apatlaco', 'Aculco', 'Escuadrón 201', 'Atlalilco', 'Iztapalapa', 'Cerro de la Estrella', 'UAM - I', 'Constitución de 1917'] },
  { id: '9', name: 'Línea 9', color: '#6d4c33', textColor: '#ffffff', stations: ['Tacubaya', 'Patriotismo', 'Chilpancingo', 'Centro Médico', 'Lázaro Cárdenas', 'Chabacano', 'Jamaica', 'Mixiuhca', 'Velódromo', 'Ciudad Deportiva', 'Puebla', 'Pantitlán'] },
  { id: 'A', name: 'Línea A', color: '#8e2c8f', textColor: '#ffffff', stations: ['Pantitlán', 'Agrícola Oriental', 'Canal de San Juan', 'Tepalcates', 'Guelatao', 'Peñón Viejo', 'Acatitla', 'Santa Marta', 'Los Reyes', 'La Paz'] },
  { id: '12', name: 'Línea 12', color: '#a67c00', textColor: '#ffffff', stations: ['Mixcoac', 'Insurgentes Sur', 'Hospital 20 de Noviembre', 'Zapata', 'Parque de los Venados', 'Eje Central', 'Ermita', 'Mexicaltzingo', 'Atlalilco', 'Culhuacán', 'San Andrés Tomatlán', 'Lomas Estrella', 'Calle 11', 'Periférico Oriente', 'Tezonco', 'Olivos', 'Nopalera', 'Zapotitlán', 'Tlaltenco', 'Tláhuac'] },
  { id: 'B', name: 'Línea B', color: '#6b8570', textColor: '#ffffff', stations: ['Buenavista', 'Guerrero', 'Garibaldi / Lagunilla', 'Lagunilla', 'Tepito', 'Morelos', 'San Lázaro', 'Ricardo Flores Magón', 'Romero Rubio', 'Oceanía', 'Deportivo Oceanía', 'Bosque de Aragón', 'Villa de Aragón', 'Nezahualcóyotl', 'Impulsora', 'Río de los Remedios', 'Múzquiz', 'Ecatepec', 'Olímpica', 'Plaza Aragón', 'Ciudad Azteca'] },
];

// Station name -> pictogram slug, resolved against the symbols in
// station-icons.svg. Stations without an entry (or whose slug has no
// matching <symbol>) simply render without an icon - each game's own
// render code is responsible for that fallback.
// Stations renamed after launch (old -> current). Saved rounds may still
// hold the old names - see migrateStationNames().
var RENAMED_STATIONS = {
  'Zócalo': 'Zócalo / Tenochtitlán',
  'Ferrería': 'Ferrería / Arena CDMX',
  'Garibaldi/Lagunilla': 'Garibaldi / Lagunilla',
  'UAM-I': 'UAM - I',
  'UAM Azcapotzalco': 'UAM - Azcapotzalco',
};

// Returns a copy of a parsed saved state with every old station name
// (string value or object key, at any depth) swapped for its current one.
function migrateStationNames(value) {
  if (typeof value === 'string') {
    return Object.prototype.hasOwnProperty.call(RENAMED_STATIONS, value) ? RENAMED_STATIONS[value] : value;
  }
  if (Array.isArray(value)) return value.map(migrateStationNames);
  if (value && typeof value === 'object') {
    var out = {};
    Object.keys(value).forEach(function (key) {
      out[migrateStationNames(key)] = migrateStationNames(value[key]);
    });
    return out;
  }
  return value;
}

var STATION_ICON_SLUGS = {
  'Observatorio': 'observatorio',
  'Tacubaya': 'tacubaya',
  'Juanacatlán': 'juanacatlan',
  'Chapultepec': 'chapultepec',
  'Sevilla': 'sevilla',
  'Insurgentes': 'insurgentes',
  'Cuauhtémoc': 'cuauhtemoc',
  'Balderas': 'balderas',
  'Salto del Agua': 'salto-del-agua',
  'Isabel la Católica': 'isabel-la-catolica',
  'Pino Suárez': 'pino-suarez',
  'Merced': 'merced',
  'Candelaria': 'candelaria',
  'San Lázaro': 'san-lazaro',
  'Moctezuma': 'moctezuma',
  'Balbuena': 'balbuena',
  'Boulevard Puerto Aéreo': 'boulevard-puerto-aereo',
  'Gómez Farías': 'gomez-farias',
  'Zaragoza': 'zaragoza',
  'Pantitlán': 'pantitlan',
  'Cuatro Caminos': 'cuatro-caminos',
  'Panteones': 'panteones',
  'Tacuba': 'tacuba',
  'Cuitláhuac': 'cuitlahuac',
  'Popotla': 'popotla',
  'Colegio Militar': 'colegio-militar',
  'Normal': 'normal',
  'San Cosme': 'san-cosme',
  'Revolución': 'revolucion',
  'Hidalgo': 'hidalgo',
  'Bellas Artes': 'bellas-artes',
  'Allende': 'allende',
  'Zócalo / Tenochtitlán': 'zocalo',
  'San Antonio Abad': 'san-antonio-abad',
  'Chabacano': 'chabacano',
  'Viaducto': 'viaducto',
  'Xola': 'xola',
  'Villa de Cortés': 'villa-de-cortes',
  'Nativitas': 'nativitas',
  'Portales': 'portales',
  'Ermita': 'ermita',
  'General Anaya': 'general-anaya',
  'Tasqueña': 'tasquena',
  'Indios Verdes': 'indios-verdes',
  'Deportivo 18 de Marzo': 'deportivo-18-de-marzo',
  'Potrero': 'potrero',
  'La Raza': 'la-raza',
  'Tlatelolco': 'tlatelolco',
  'Guerrero': 'guerrero',
  'Juárez': 'juarez',
  'Niños Héroes': 'ninos-heroes',
  'Hospital General': 'hospital-general',
  'Centro Médico': 'centro-medico',
  'Etiopía': 'etiopia',
  'Eugenia': 'eugenia',
  'División del Norte': 'division-del-norte',
  'Zapata': 'zapata',
  'Coyoacán': 'coyoacan',
  'Viveros': 'viveros',
  'Miguel Ángel de Quevedo': 'miguel-angel-de-quevedo',
  'Copilco': 'coplico',
  'Universidad': 'universidad',
  'Martín Carrera': 'martin-carrera',
  'Talismán': 'talisman',
  'Bondojito': 'bondojito',
  'Consulado': 'consulado',
  'Canal del Norte': 'canal-del-norte',
  'Morelos': 'morelos',
  'Fray Servando': 'fray-servando',
  'Jamaica': 'jamaica',
  'Santa Anita': 'santa-anita',
  'Politécnico': 'politecnico',
  'Instituto del Petróleo': 'instituto-del-petroleo',
  'Autobuses del Norte': 'autobuses-del-norte',
  'Misterios': 'misterios',
  'Valle Gómez': 'valle-gomez',
  'Eduardo Molina': 'eduardo-molina',
  'Aragón': 'aragon',
  'Oceanía': 'oceania',
  'Terminal Aérea': 'terminal-aerea',
  'Hangares': 'hangares',
  'El Rosario': 'el-rosario',
  'Tezozómoc': 'tezozomoc',
  'UAM - Azcapotzalco': 'azcapotzalco',
  'Ferrería / Arena CDMX': 'ferreria',
  'Norte 45': 'norte-45',
  'Vallejo': 'vallejo',
  'Lindavista': 'lindavista',
  'La Villa / Basílica': 'la-villa',
  'Aquiles Serdán': 'aquiles-serdan',
  'Camarones': 'camarones',
  'Refinería': 'refineria',
  'San Joaquín': 'san-joaquin',
  'Polanco': 'polanco',
  'Auditorio': 'auditorio',
  'Constituyentes': 'constituyentes',
  'San Pedro de los Pinos': 'san-pedro-de-los-pinos',
  'San Antonio': 'san-antonio',
  'Mixcoac': 'mixcoac',
  'Barranca del Muerto': 'barranca-del-muerto',
  'Garibaldi / Lagunilla': 'garibaldi',
  'San Juan de Letrán': 'san-juan-de-letran',
  'Doctores': 'doctores',
  'Obrera': 'obrera',
  'La Viga': 'la-viga',
  'Coyuya': 'coyuya',
  'Iztacalco': 'iztacalco',
  'Apatlaco': 'apatlaco',
  'Aculco': 'aculco',
  'Escuadrón 201': 'escuadron-201',
  'Atlalilco': 'atlalilco',
  'Iztapalapa': 'iztapalapa',
  'Cerro de la Estrella': 'cerro-de-la-estrella',
  'UAM - I': 'uam',
  'Constitución de 1917': 'constitucion-de-1917',
  'Patriotismo': 'patriotismo',
  'Chilpancingo': 'chilpancingo',
  'Lázaro Cárdenas': 'lazaro-cardenas',
  'Mixiuhca': 'mixiuhca',
  'Velódromo': 'velodromo',
  'Ciudad Deportiva': 'ciudad-deportiva',
  'Puebla': 'puebla',
  'Agrícola Oriental': 'agricola-oriental',
  'Canal de San Juan': 'canal-de-san-juan',
  'Tepalcates': 'tepalcates',
  'Guelatao': 'guelatao',
  'Peñón Viejo': 'penon-viejo',
  'Acatitla': 'acatitla',
  'Santa Marta': 'santa-marta',
  'Los Reyes': 'los-reyes',
  'La Paz': 'la-paz',
  'Insurgentes Sur': 'insurgentes-sur',
  'Hospital 20 de Noviembre': 'hospital-20-de-noviembre',
  'Parque de los Venados': 'parque-de-los-venados',
  'Eje Central': 'eje-central',
  'Mexicaltzingo': 'mexicaltzingo',
  'Culhuacán': 'culhuacan',
  'San Andrés Tomatlán': 'san-andres-tomatlan',
  'Lomas Estrella': 'lomas-estrella',
  'Calle 11': 'calle-11',
  'Periférico Oriente': 'periferico-oriente',
  'Tezonco': 'tezonco',
  'Olivos': 'olivos',
  'Nopalera': 'nopalera',
  'Zapotitlán': 'zapotitlan',
  'Tlaltenco': 'tlaltenco',
  'Tláhuac': 'tlahuac',
  'Buenavista': 'buenavista',
  'Lagunilla': 'lagunilla',
  'Tepito': 'tepito',
  'Ricardo Flores Magón': 'ricardo-flores-magon',
  'Romero Rubio': 'romero-rubio',
  'Deportivo Oceanía': 'deportivo-oceania',
  'Bosque de Aragón': 'bosque-de-aragon',
  'Villa de Aragón': 'villa-de-aragon',
  'Nezahualcóyotl': 'nezahualcoyotl',
  'Impulsora': 'impulsora',
  'Río de los Remedios': 'rio-de-los-remedios',
  'Múzquiz': 'muzquiz',
  'Ecatepec': 'ecatepec',
  'Olímpica': 'olimpica',
  'Plaza Aragón': 'plaza-aragon',
  'Ciudad Azteca': 'ciudad-azteca',
};

// [name, lat, lng]. Sourced from a public station-coordinate
// dataset and cross-checked against shared.js's own station
// lists/counts per line (name spelling normalized to match
// shared.js; only cosmetic accent/slug differences found, no
// coordinate conflicts across interchange stations). Línea 12's
// 16 own stations come from Wikipedia. Adding or removing a row
// changes Metroguessr's past puzzles unless it's excluded there
// (see its LINE_12_ADDED_STATIONS).
var STATION_COORDS = [
  ["Acatitla", 19.3647, -99.005699],
  ["Aculco", 19.3738, -99.107697],
  ["Agrícola Oriental", 19.4048, -99.069901],
  ["Allende", 19.4356, -99.137398],
  ["Apatlaco", 19.379299, -99.109596],
  ["Aquiles Serdán", 19.490499, -99.194901],
  ["Aragón", 19.4512, -99.096397],
  ["Atlalilco", 19.356199, -99.101303],
  ["Auditorio", 19.425501, -99.192001],
  ["Autobuses del Norte", 19.479099, -99.140701],
  ["Balbuena", 19.423, -99.102501],
  ["Balderas", 19.427401, -99.149101],
  ["Barranca del Muerto", 19.360701, -99.189598],
  ["Bellas Artes", 19.436199, -99.141899],
  ["Bondojito", 19.464701, -99.1119],
  ["Bosque de Aragón", 19.458105, -99.069257],
  ["Boulevard Puerto Aéreo", 19.419701, -99.096001],
  ["Buenavista", 19.446501, -99.153198],
  ["Calle 11", 19.320463, -99.085734],
  ["Camarones", 19.4792, -99.190201],
  ["Canal de San Juan", 19.3985, -99.059303],
  ["Canal del Norte", 19.4489, -99.116096],
  ["Candelaria", 19.428801, -99.1194],
  ["Centro Médico", 19.4069, -99.155197],
  ["Cerro de la Estrella", 19.3561, -99.085503],
  ["Chabacano", 19.4084, -99.135803],
  ["Chapultepec", 19.420799, -99.1763],
  ["Chilpancingo", 19.4062, -99.168404],
  ["Ciudad Azteca", 19.534599, -99.027496],
  ["Ciudad Deportiva", 19.408501, -99.091202],
  ["Colegio Militar", 19.449301, -99.171402],
  ["Constitución de 1917", 19.346001, -99.063904],
  ["Constituyentes", 19.4119, -99.191299],
  ["Consulado", 19.458099, -99.113899],
  ["Copilco", 19.335899, -99.176598],
  ["Coyoacán", 19.3615, -99.170502],
  ["Coyuya", 19.3986, -99.113503],
  ["Cuatro Caminos", 19.4596, -99.215897],
  ["Cuauhtémoc", 19.4259, -99.154701],
  ["Cuitláhuac", 19.4575, -99.182198],
  ["Culhuacán", 19.337001, -99.10899],
  ["Deportivo 18 de Marzo", 19.483801, -99.126602],
  ["Deportivo Oceanía", 19.451, -99.079399],
  ["División del Norte", 19.379849, -99.159111],
  ["Doctores", 19.4217, -99.143303],
  ["Ecatepec", 19.515301, -99.036003],
  ["Eduardo Molina", 19.451401, -99.1054],
  ["Eje Central", 19.361351, -99.151416],
  ["El Rosario", 19.504601, -99.200104],
  ["Ermita", 19.3619, -99.142899],
  ["Escuadrón 201", 19.365, -99.1092],
  ["Etiopía", 19.395599, -99.156303],
  ["Eugenia", 19.3855, -99.157501],
  ["Ferrería / Arena CDMX", 19.490499, -99.173897],
  ["Fray Servando", 19.4217, -99.120499],
  ["Garibaldi / Lagunilla", 19.444401, -99.139801],
  ["General Anaya", 19.3533, -99.144997],
  ["Gómez Farías", 19.4158, -99.090302],
  ["Guelatao", 19.385099, -99.035599],
  ["Guerrero", 19.444799, -99.145401],
  ["Hangares", 19.4242, -99.087898],
  ["Hidalgo", 19.4373, -99.147102],
  ["Hospital 20 de Noviembre", 19.372042, -99.171005],
  ["Hospital General", 19.413601, -99.1539],
  ["Impulsora", 19.485901, -99.048897],
  ["Indios Verdes", 19.495399, -99.119499],
  ["Instituto del Petróleo", 19.4908, -99.14709],
  ["Insurgentes", 19.423599, -99.162804],
  ["Insurgentes Sur", 19.373581, -99.178762],
  ["Isabel la Católica", 19.4265, -99.137497],
  ["Iztacalco", 19.3887, -99.112198],
  ["Iztapalapa", 19.357901, -99.093498],
  ["Jamaica", 19.4088, -99.1222],
  ["Juanacatlán", 19.412901, -99.182198],
  ["Juárez", 19.433599, -99.147903],
  ["La Paz", 19.3507, -98.960999],
  ["La Raza", 19.470301, -99.136902],
  ["La Viga", 19.406601, -99.126297],
  ["La Villa / Basílica", 19.4816, -99.117897],
  ["Lagunilla", 19.4433, -99.130997],
  ["Lázaro Cárdenas", 19.4069, -99.144699],
  ["Lindavista", 19.4879, -99.134598],
  ["Lomas Estrella", 19.322256, -99.096111],
  ["Los Reyes", 19.358999, -98.976898],
  ["Martín Carrera", 19.485001, -99.104401],
  ["Merced", 19.425501, -99.124702],
  ["Mexicaltzingo", 19.357671, -99.121852],
  ["Miguel Ángel de Quevedo", 19.3468, -99.181],
  ["Misterios", 19.4634, -99.130798],
  ["Mixcoac", 19.3762, -99.187798],
  ["Mixiuhca", 19.4086, -99.1129],
  ["Moctezuma", 19.4272, -99.110298],
  ["Morelos", 19.4391, -99.11959],
  ["Múzquiz", 19.500999, -99.041901],
  ["Nativitas", 19.379499, -99.140198],
  ["Nezahualcóyotl", 19.473101, -99.054497],
  ["Niños Héroes", 19.421, -99.150497],
  ["Nopalera", 19.29997, -99.046049],
  ["Normal", 19.444401, -99.167397],
  ["Norte 45", 19.488899, -99.163498],
  ["Obrera", 19.413099, -99.144096],
  ["Observatorio", 19.398551, -99.200449],
  ["Oceanía", 19.445801, -99.087196],
  ["Olímpica", 19.521299, -99.033401],
  ["Olivos", 19.304275, -99.059385],
  ["Panteones", 19.458799, -99.203201],
  ["Pantitlán", 19.4154, -99.072197],
  ["Parque de los Venados", 19.370662, -99.158716],
  ["Patriotismo", 19.4062, -99.178902],
  ["Peñón Viejo", 19.373301, -99.017097],
  ["Periférico Oriente", 19.317673, -99.074647],
  ["Pino Suárez", 19.4259, -99.133202],
  ["Plaza Aragón", 19.5285, -99.030197],
  ["Polanco", 19.433701, -99.190697],
  ["Politécnico", 19.5009, -99.1493],
  ["Popotla", 19.4522, -99.174797],
  ["Portales", 19.3699, -99.141602],
  ["Potrero", 19.476999, -99.132202],
  ["Puebla", 19.4072, -99.081902],
  ["Refinería", 19.4701, -99.1903],
  ["Revolución", 19.4392, -99.1543472],
  ["Ricardo Flores Magón", 19.4366, -99.103699],
  ["Río de los Remedios", 19.490999, -99.0467],
  ["Romero Rubio", 19.4408, -99.094299],
  ["Salto del Agua", 19.4268, -99.142197],
  ["San Andrés Tomatlán", 19.328306, -99.104868],
  ["San Antonio", 19.3848, -99.186302],
  ["San Antonio Abad", 19.418699, -99.134102],
  ["San Cosme", 19.441799, -99.161102],
  ["San Joaquín", 19.445801, -99.191803],
  ["San Juan de Letrán", 19.431299, -99.141602],
  ["San Lázaro", 19.4303, -99.114799],
  ["San Pedro de los Pinos", 19.3913, -99.186096],
  ["Santa Anita", 19.4027, -99.121696],
  ["Santa Marta", 19.3603, -98.995102],
  ["Sevilla", 19.4219, -99.170601],
  ["Tacuba", 19.459499, -99.188698],
  ["Tacubaya", 19.4032, -99.187103],
  ["Talismán", 19.4746, -99.108002],
  ["Tasqueña", 19.3442, -99.142502],
  ["Tepalcates", 19.3913, -99.046402],
  ["Tepito", 19.442801, -99.123703],
  ["Terminal Aérea", 19.4338, -99.0877],
  ["Tezonco", 19.306365, -99.065533],
  ["Tezozómoc", 19.494699, -99.19559],
  ["Tláhuac", 19.28639, -99.01417],
  ["Tlaltenco", 19.29438, -99.024104],
  ["Tlatelolco", 19.455218, -99.143164],
  ["UAM - Azcapotzalco", 19.490999, -99.186401],
  ["UAM - I", 19.3508, -99.074699],
  ["Universidad", 19.324499, -99.174004],
  ["Valle Gómez", 19.4594, -99.119499],
  ["Vallejo", 19.490299, -99.155602],
  ["Velódromo", 19.4086, -99.102997],
  ["Viaducto", 19.4009, -99.136902],
  ["Villa de Aragón", 19.4617, -99.061302],
  ["Villa de Cortés", 19.3876, -99.139],
  ["Viveros", 19.353701, -99.176003],
  ["Xola", 19.395201, -99.137802],
  ["Zapata", 19.370701, -99.164902],
  ["Zapotitlán", 19.296635, -99.034649],
  ["Zaragoza", 19.4123, -99.082397],
  ["Zócalo / Tenochtitlán", 19.433001, -99.1325]
];

// The OS-level media query OR this site's own "Animaciones limitadas"
// setting (see getReducedMotion() below) - additive, never the other
// way around: nobody wants MORE motion than their OS already asked to
// reduce, so there's no "force animations on" override here, unlike
// getThemeMode()'s own light/dark/system three-way. This one function
// is the single call site every game already uses to gate its own
// setTimeout-driven animation delays (see each page's own delay()) and
// CSS animation classes, so turning the site setting on reduces motion
// everywhere for free, with no separate per-game wiring needed.
function prefersReducedMotion() {
  return (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || getReducedMotion();
}

// Deterministic daily puzzles: every visitor on the same calendar day gets
// the same puzzle, derived from a seeded PRNG (mulberry32) keyed by that
// day's date string. Each game picks its own RNG seed namespace (e.g.
// 'metrordle-' + dateKey) so different games' daily picks don't correlate.

function hashStringToInt(str) {
  var hash = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createSeededRandom(seedString) {
  var seed = hashStringToInt(seedString);
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function getDateKey(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function getPreviousDateKey(dateKey) {
  var d = new Date(dateKey + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  return getDateKey(d);
}

// Debug/QA hook: ?date=YYYY-MM-DD overrides "today" so any day's puzzle can
// be previewed without waiting for it. Falls back to the real date for
// anything missing or malformed. Each page keeps its own debugDate (set by
// its ?debug=true date-nav buttons, which takes priority over ?date= and
// lets the two be combined) and passes it in explicitly.

var DEBUG_RUN_MODES = ['off', 'dry', 'live'];

// Resolves the active debug state: 'off' | 'dry' | 'live'. The stored
// setting (from /configurar) wins; otherwise a ?debug URL param (presence is
// enough, any value) means 'dry' - the safe legacy entry that never
// persists. 'live' is reachable only via the stored toggle.
function debugRunMode() {
  try {
    var stored = localStorage.getItem(DEBUG_STORAGE_KEY);
    if (stored === 'dry' || stored === 'live') return stored;
  } catch (e) { /* fall through to the URL param */ }
  try {
    if (new URL(window.location.href).searchParams.has('debug')) return 'dry';
  } catch (e) { /* no URL access - treat as off */ }
  return 'off';
}

// True in either debug state - gates date-nav, the 🐞 log panel, skipped
// start overlays, etc. (everything but score persistence).
function isDebugMode() {
  return debugRunMode() !== 'off';
}

// True ONLY in dry-run debug - the one state where score submission is
// skipped. Normal play and live-run debug both persist.
function isDryRun() {
  return debugRunMode() === 'dry';
}

// The persisted setting as /configurar renders it: 'off' | 'dry' | 'live'
// (ignores the URL param, which the toggle doesn't control).
function getStoredDebugMode() {
  try {
    var stored = localStorage.getItem(DEBUG_STORAGE_KEY);
    return (stored === 'dry' || stored === 'live') ? stored : 'off';
  } catch (e) {
    return 'off';
  }
}

// Persist the debug state - what /configurar's toggle calls. 'off' clears
// the key; 'dry'/'live' store it. Returns the normalized value.
function setDebugMode(mode) {
  var normalized = DEBUG_RUN_MODES.indexOf(mode) === -1 ? 'off' : mode;
  try {
    if (normalized === 'off') localStorage.removeItem(DEBUG_STORAGE_KEY);
    else localStorage.setItem(DEBUG_STORAGE_KEY, normalized);
  } catch (e) {
    // localStorage unavailable - the toggle just won't persist this session.
  }
  return normalized;
}

function getEffectiveToday(debugDate) {
  if (debugDate) return debugDate;
  try {
    var override = new URL(window.location.href).searchParams.get('date');
    if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) {
      var parsed = new Date(override + 'T00:00:00');
      if (!isNaN(parsed.getTime()) && getDateKey(parsed) === override) {
        return parsed;
      }
    }
  } catch (e) {}
  return new Date();
}

function getGameNumberForDateKey(dateKey, startDateKey) {
  var start = new Date(startDateKey + 'T00:00:00');
  var target = new Date(dateKey + 'T00:00:00');
  var msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((target.getTime() - start.getTime()) / msPerDay) + 1;
}

// The whole game family. Each entry's `display` map decides where it shows:
// `suggestions` (eligible for a reveal's "sigue jugando hoy" rotation) and
// `index` (listed on /juegos/) - independent, so a game can appear on one
// surface without the other. Every game's localStorage key is
// '<key>:' + dateKey (each page's storageKeyFor()), which lets one shared
// isGamePlayedToday() cover them all.
var GAMES = [
  { key: 'metrordle', href: '/', name: 'Metrordle', glyph: '🚇', sub: 'Ordena cinco estaciones de la misma línea →', display: { suggestions: true, index: true } },
  { key: 'memoria', href: '/memoria/', name: 'Memoria', glyph: '🃏', sub: 'Haz parejas del nombre de la estación con su logo →', display: { suggestions: true, index: true } },
  { key: 'metroguessr', href: '/metroguessr/', name: 'Metroguessr', glyph: '🗺️', sub: 'Adivina la estación en el mapa →', display: { suggestions: true, index: true } },
  { key: 'laberinto', href: '/laberinto/', name: 'Laberinto', glyph: '🧭', sub: 'Navega la red para llegar a tu destino →', display: { suggestions: true, index: true } },
  { key: 'metrocrush', href: '/metrocrush/', name: 'Metro Crush', glyph: '🍬', sub: 'Junta tres o más estaciones →', display: { suggestions: true, index: true } },
  { key: 'clasificador', href: '/clasificador/', name: 'Clasificador', glyph: '🪣', sub: 'Mueve las estaciones a la línea correcta →', display: { suggestions: true, index: true } },
  { key: 'copo-de-nieve', href: '/copo-de-nieve/', name: 'Copo de nieve', glyph: '❄️', sub: 'Encuentra la estación que no es como el resto →', display: { suggestions: true, index: true } },
  { key: 'sopa-de-metros', href: '/sopa-de-metros/', name: 'Sopa de metros', glyph: '🔤', sub: 'Encuentra las estaciones ocultas en la cuadrícula →', display: { suggestions: true, index: true } },
];

// The daily-suggestion pool: the games whose display.suggestions is on.
var SUGGESTABLE_GAMES = GAMES.filter(function (g) { return g.display.suggestions; });

// Whether `gameKey` already has a completed result for `dateKey`, read
// straight from that game's own saved state - "completed" rather than
// merely "has an entry" matters for Metrordle/Laberinto/Metroguessr,
// whose saved state can also represent an in-progress round; Memoria,
// Metro Crush, Clasificador, and Copo de nieve only ever persist a result
// once a round is actually over, so any saved entry there already means
// done. Deliberately
// ignores the debug date-nav's simulated "today" (a caller passes the
// real dateKey it wants checked) - suggestions reflect the player's
// actual daily activity, not whatever day they happen to be previewing.
function isGamePlayedToday(gameKey, dateKey) {
  try {
    // Sopa de metros is monthly, not daily: its progress lives under
    // 'metrordle-sopa:' + the month (not '<key>:' + dateKey), and it counts
    // as "played" only once that month's board is fully solved (`won`). So a
    // solved month drops out of suggestions and mutes on /juegos, while an
    // unsolved one keeps showing - for the rest of that month, not just a day.
    if (gameKey === 'sopa-de-metros') {
      var sopaRaw = localStorage.getItem('metrordle-sopa:' + dateKey.slice(0, 7));
      if (!sopaRaw) return false;
      var sopa = JSON.parse(sopaRaw);
      return !!(sopa && sopa.won);
    }
    var raw = localStorage.getItem(gameKey + ':' + dateKey);
    if (!raw) return false;
    var parsed = JSON.parse(raw);
    if (!parsed) return false;
    switch (gameKey) {
      case 'metrordle': return parsed.gameOver === true;
      case 'laberinto': return !!parsed.status && parsed.status !== 'playing';
      case 'metroguessr': return parsed.done === true;
      case 'memoria': return true;
      case 'metrocrush': return true;
      case 'clasificador': return true;
      case 'copo-de-nieve': return true;
      default: return false;
    }
  } catch (e) {
    return false;
  }
}

// How many suggestions a game's end screen shows at once - capped so the
// promo section stays a quick glance rather than a full game menu.
var MAX_SUGGESTED_GAMES = 2;

// The filtered, shuffled list a game's own end screen should suggest:
// every game but the current one and anything already completed today,
// shuffled and capped to MAX_SUGGESTED_GAMES. The shuffle is seeded on
// the real dateKey + current game (not a fresh Math.random), so the
// picks vary day to day and per game - surfacing all the games over
// time instead of always the same few from a fixed order - while
// staying stable within a day so a reload doesn't reshuffle them.
function getSuggestedGames(currentGameKey, dateKey) {
  var candidates = SUGGESTABLE_GAMES.filter(function (game) {
    return game.key !== currentGameKey && !isGamePlayedToday(game.key, dateKey);
  });
  var rand = createSeededRandom('metrordle-suggest-' + dateKey + '-' + currentGameKey);
  for (var i = candidates.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1));
    var tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }
  return candidates.slice(0, MAX_SUGGESTED_GAMES);
}

// One game card (the anchor used by both the end-screen promo and the
// /juegos/ grid). muted marks a game already played today.
function buildGameCard(game, muted) {
  var a = document.createElement('a');
  a.className = 'game-promo__card' + (muted ? ' game-promo__card--played' : '');
  a.href = game.href;

  var glyph = document.createElement('span');
  glyph.className = 'game-promo__glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.textContent = game.glyph;

  var name = document.createElement('span');
  name.className = 'game-promo__name';
  name.textContent = game.name;

  var sub = document.createElement('span');
  sub.className = 'game-promo__sub';
  sub.textContent = game.sub;

  a.appendChild(glyph);
  a.appendChild(name);
  a.appendChild(sub);
  return a;
}

// Builds the "sigue jugando hoy" promo component for currentGameKey, or
// null if every other game is already done today (the caller should
// remove/hide any previously-inserted promo in that case). Returns a
// detached element - it only knows the component's own markup, never
// the page's.
function buildGamePromo(currentGameKey, dateKey) {
  var suggestions = getSuggestedGames(currentGameKey, dateKey);
  if (suggestions.length === 0) return null;

  var section = document.createElement('div');
  section.className = 'game-promo';

  var eyebrow = document.createElement('p');
  eyebrow.className = 'game-promo__eyebrow';
  eyebrow.textContent = 'Sigue jugando hoy';
  section.appendChild(eyebrow);

  var grid = document.createElement('div');
  grid.className = 'game-promo__grid';
  suggestions.forEach(function (game) { grid.appendChild(buildGameCard(game, false)); });

  // Full games index, as a card (no glyph/sub). It fills the row's empty
  // column beside a single suggestion, but spans both columns otherwise.
  var all = document.createElement('a');
  all.className = 'game-promo__card game-promo__all';
  if (suggestions.length !== 1) all.classList.add('game-promo__all--wide');
  all.href = '/juegos/';
  var allGlyphs = SUGGESTABLE_GAMES.map(function (g) { return g.glyph; }).join('');
  var allName = document.createElement('span');
  allName.className = 'game-promo__name';
  allName.appendChild(document.createTextNode(allGlyphs));
  allName.appendChild(document.createElement('br'));
  allName.appendChild(document.createTextNode('Todos los juegos'));
  all.appendChild(allName);
  grid.appendChild(all);

  section.appendChild(grid);

  return section;
}

// The full games grid for /juegos/: every game as a card, sorted A-Z,
// with the ones already played today moved to the end and muted (still
// enabled links). Returns a detached .game-promo__grid.
function buildAllGamesGrid(dateKey) {
  var sorted = GAMES.filter(function (g) { return g.display.index; }).sort(function (a, b) {
    return a.name.localeCompare(b.name, 'es');
  });
  var grid = document.createElement('div');
  grid.className = 'game-promo__grid';
  var played = [];
  sorted.forEach(function (game) {
    if (isGamePlayedToday(game.key, dateKey)) played.push(game);
    else grid.appendChild(buildGameCard(game, false));
  });
  played.forEach(function (game) { grid.appendChild(buildGameCard(game, true)); });
  return grid;
}

function loadStreak(storageKey) {
  try {
    var raw = localStorage.getItem(storageKey);
    if (!raw) return { count: 0, lastResultDate: null, max: 0 };
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.count !== 'number') return { count: 0, lastResultDate: null, max: 0 };
    // Backfill max for streaks saved before this field existed - the
    // current count is always a lower bound on the best ever reached.
    if (typeof parsed.max !== 'number') parsed.max = parsed.count;
    return parsed;
  } catch (e) {
    return { count: 0, lastResultDate: null, max: 0 };
  }
}

function saveStreak(storageKey, streak) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(streak));
  } catch (e) {
    // localStorage unavailable - streak just won't persist this session.
  }
}

function updateStreakForResult(storageKey, dateKey, won) {
  var streak = loadStreak(storageKey);

  if (won) {
    var previousDateKey = getPreviousDateKey(dateKey);
    // A win only extends the streak if yesterday's result is the last
    // one recorded; otherwise (first game ever, or a gap where a day
    // was skipped or lost) today's win starts a fresh streak of 1.
    streak.count = streak.lastResultDate === previousDateKey ? streak.count + 1 : 1;
  } else {
    streak.count = 0;
  }

  streak.max = Math.max(streak.max || 0, streak.count);
  streak.lastResultDate = dateKey;
  saveStreak(storageKey, streak);

  return streak.count;
}

function formatStreak(count) {
  return 'Racha: ' + count + (count === 1 ? ' día' : ' días');
}

function formatMaxStreak(count) {
  return 'máxima: ' + count + (count === 1 ? ' día' : ' días');
}

// Every reveal-screen .notice banner (Metrordle/Laberinto/Memoria/Metro
// Crush/Clasificador) is a win/lose/round-over headline plus the day's
// streak line underneath - identical two-part shape, one shared
// renderer instead of five copies of the same textContent assignment.
function renderNoticeBanner(el, variantClass, title, bodyText) {
  el.className = 'notice ' + variantClass;
  el.textContent = '';

  var titleEl = document.createElement('div');
  titleEl.className = 'notice__title';
  titleEl.textContent = title;
  el.appendChild(titleEl);

  var textEl = document.createElement('div');
  textEl.className = 'notice__text';
  textEl.textContent = bodyText;
  el.appendChild(textEl);
}

// Hard-mode elastic-clock cue (Clasificador, Copo de nieve): flash timeEl
// green/red and float a +N/−N .attempt-chip over deltaEl, so a bonus/penalty
// second isn't lost against the countdown. Pairs with the .clock* CSS in
// shared.css; the games only set textContent, so the toggled classes survive
// the next render/tick.
function pulseClock(timeEl, deltaEl, delta) {
  var up = delta > 0;
  var numCls = up ? 'clock--up' : 'clock--down';
  timeEl.classList.remove('clock--up', 'clock--down');
  void timeEl.offsetWidth;
  timeEl.classList.add(numCls);
  setTimeout(function () { timeEl.classList.remove(numCls); }, 300);

  deltaEl.textContent = (up ? '+' : '−') + Math.abs(delta);
  deltaEl.className = 'clock__delta attempt-chip attempt-chip--' + (up ? 'good' : 'bad');
  void deltaEl.offsetWidth;
  deltaEl.classList.add('clock__delta--show');
  setTimeout(function () { deltaEl.classList.remove('clock__delta--show'); }, 700);
}

// The "🔥 × N" streak badge every leaderboard row that tracks a streak
// uses (Metrordle/Laberinto/Memoria's own leaderboards, and /tablero/'s
// matching column for those same three collections) - a streak of 0 or
// 1 isn't yet "a streak" worth calling out, so this still returns a
// span (for the column's own fixed-width alignment, see
// .leaderboard__streak in shared.css) but leaves it empty in that case.
// Always built from entry.streak, which only reaches a leaderboard
// entry at all when the caller's own getTopLeaderboardScores() call
// names 'streak' in options.extraFields (see that function's own
// comment for why a field left out of orderBySpecs still needs that).
function buildStreakBadge(streak) {
  var span = document.createElement('span');
  span.className = 'leaderboard__streak';
  if (streak > 1) span.textContent = '🔥 × ' + streak;
  return span;
}

// Seconds won/lost on the hard-mode elastic clock (Metro Crush,
// Clasificador, Copo de nieve), shown inside the leaderboard score cell:
// +X in green, −Y in red. Always returns the span (often empty) so rows
// lay out the same; a normal-mode entry, or one from before this field
// shipped, has undefined values and renders nothing. Each chip only shows
// when its value is a positive number (no "+0"/"−0" noise).
function buildSecondsBadge(secondsWon, secondsLost) {
  var span = document.createElement('span');
  span.className = 'leaderboard__seconds';
  if (typeof secondsWon === 'number' && secondsWon > 0) {
    var won = document.createElement('span');
    won.className = 'leaderboard__seconds-won';
    won.textContent = '+' + secondsWon;
    span.appendChild(won);
  }
  if (typeof secondsLost === 'number' && secondsLost > 0) {
    var lost = document.createElement('span');
    lost.className = 'leaderboard__seconds-lost';
    lost.textContent = '−' + secondsLost; // U+2212 minus, not a hyphen
    span.appendChild(lost);
  }
  return span;
}

function copyViaExecCommand(text) {
  var textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();

  var succeeded = false;
  try {
    succeeded = document.execCommand('copy');
  } catch (e) {
    succeeded = false;
  }

  document.body.removeChild(textarea);

  return succeeded ? Promise.resolve() : Promise.reject(new Error('copy failed'));
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(function () {
      return copyViaExecCommand(text);
    });
  }

  return copyViaExecCommand(text);
}

function copyTextWithButtonFeedback(text, buttonEl) {
  var originalLabel = buttonEl.textContent;

  copyToClipboard(text).then(function () {
    buttonEl.textContent = '¡Copiado!';
  }, function () {
    buttonEl.textContent = 'No se pudo copiar';
  }).then(function () {
    setTimeout(function () {
      buttonEl.textContent = originalLabel;
    }, 1600);
  });
}

// Shares text via the native OS share sheet when available - it hands
// the target app a proper structured field, rather than relying on the
// player to manually paste a clipboard blob through whatever app they
// pick (which has been reported to mangle a pasted multi-line/emoji
// block into a URL-encoded mess instead of showing it as plain text).
// Falls back to a clipboard copy (with buttonEl's own label as a
// temporary confirmation) when navigator.share isn't available, or if
// the share sheet itself fails for a reason other than the player just
// closing it (AbortError).
function shareOrCopyText(text, buttonEl) {
  if (navigator.share) {
    navigator.share({ text: text }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      copyTextWithButtonFeedback(text, buttonEl);
    });
    return;
  }

  copyTextWithButtonFeedback(text, buttonEl);
}

// Daily leaderboards (Firestore-backed). The player's alias is site-wide
// (one localStorage key shared across every game), not per-game, so it
// carries over if a leaderboard ever comes to Metrordle or Laberinto too.
var ALIAS_STORAGE_KEY = 'metrordle:alias';
var ALIAS_MAX_LENGTH = 20;

function normalizeAlias(alias) {
  var s = String(alias || '').trim().slice(0, ALIAS_MAX_LENGTH);
  // .slice() counts UTF-16 units, so the cap can cut an emoji's surrogate
  // pair in half, leaving a lone high surrogate (invalid UTF-8). When the
  // last unit is an unpaired high surrogate, drop it - its low-surrogate
  // partner was the next unit, which the cap removed.
  var last = s.charCodeAt(s.length - 1);
  if (last >= 0xD800 && last <= 0xDBFF) s = s.slice(0, -1);
  return s;
}

// The document ID a given alias maps to in a leaderboard's "entries"
// subcollection - lowercased so "Eduardo" and "eduardo" land in the same
// slot instead of coexisting as separate near-duplicate entries.
function aliasDocId(alias) {
  return normalizeAlias(alias).toLowerCase();
}

function getAlias() {
  try {
    return localStorage.getItem(ALIAS_STORAGE_KEY) || '';
  } catch (e) {
    return '';
  }
}

// Returns the normalized alias that was actually saved (possibly empty,
// if the input was blank/whitespace-only), so callers can tell whether
// the save actually took.
function setAlias(alias) {
  var normalized = normalizeAlias(alias);
  try {
    if (normalized) {
      localStorage.setItem(ALIAS_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(ALIAS_STORAGE_KEY);
    }
  } catch (e) {
    // localStorage unavailable (private mode, quota, etc.) - the alias
    // just won't persist across reloads, same tradeoff as every other
    // localStorage-backed value on this site.
  }
  return normalized;
}

// Site-wide app config (one localStorage key shared across every page,
// same pattern as the alias above) - starts with just the appearance
// mode, meant to grow more settings later without a new key or a
// migration. saveConfig() always merges its argument into whatever's
// already stored, so setting one key never clobbers another one a
// future feature added.
var CONFIG_STORAGE_KEY = 'metrordle:config';
var THEME_MODES = ['light', 'dark', 'system'];

function loadConfig() {
  try {
    var raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    var parsed = raw ? JSON.parse(raw) : null;
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveConfig(partialConfig) {
  var merged = Object.assign({}, loadConfig(), partialConfig);
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(merged));
  } catch (e) {
    // localStorage unavailable (private mode, quota, etc.) - the
    // setting just won't persist across reloads, same tradeoff as
    // every other localStorage-backed value on this site.
  }
  return merged;
}

// 'system' (the default, same as never having configured anything) or
// an unrecognized/corrupted stored value both mean "no override" -
// only 'light'/'dark' are ever treated as an explicit choice.
function getThemeMode() {
  var mode = loadConfig().mode;
  return THEME_MODES.indexOf(mode) === -1 ? 'system' : mode;
}

// Applies a theme mode to the DOM by itself - no storage read/write.
// shared.css's [data-theme] rules already implement both forced modes
// (:root[data-theme="dark"] forces dark regardless of the OS
// preference; :root:not([data-theme="light"]) is what lets
// prefers-color-scheme keep applying dark unless light was explicitly
// forced) - this only toggles the attribute they key off of. 'system'
// (or anything else) removes the override entirely, which is the same
// as never having set it.
function applyThemeMode(mode) {
  if (mode === 'light' || mode === 'dark') {
    document.documentElement.setAttribute('data-theme', mode);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

// Persists + applies in one call, immediately, no reload needed - what
// /configurar/'s mode picker calls on each click.
function setThemeMode(mode) {
  var normalized = THEME_MODES.indexOf(mode) === -1 ? 'system' : mode;
  saveConfig({ mode: normalized });
  applyThemeMode(normalized);
  return normalized;
}

// Defaults to false (no override) for anything missing/invalid, same
// "unrecognized means off" convention as getThemeMode()'s own 'system'
// fallback. This is the explicit in-app accommodation /configurar/'s
// own toggle sets - prefersReducedMotion() above is what actually
// combines it with the OS-level media query everywhere it's checked.
function getReducedMotion() {
  return loadConfig().reducedMotion === true;
}

// Applies to the DOM by itself - no storage read/write, same split as
// applyThemeMode()/setThemeMode() below. Only [data-reduced-motion]
// itself is new here; shared.css's existing prefers-reduced-motion
// media-query block (the one neutralizing every CSS transition/
// @keyframes animation site-wide for a player whose OS already
// requests it) gets a twin selector keyed off this attribute instead,
// so the two stay byte-for-byte in sync rather than this duplicating
// that rule's own declarations here in JS. This is what actually
// catches a raw CSS animation/transition that isn't gated by a JS
// check (a game's own cached delay() helper, or a live
// prefersReducedMotion() call like Metro Crush's collapseBoard()) -
// those two keep working exactly as before, since
// prefersReducedMotion() itself (see its own comment above) already
// folds this same setting in.
function applyReducedMotion(enabled) {
  if (enabled) {
    document.documentElement.setAttribute('data-reduced-motion', 'true');
  } else {
    document.documentElement.removeAttribute('data-reduced-motion');
  }
}

// Persists + applies in one call, immediately, no reload needed - what
// /configurar/'s own toggle calls on each click, same as
// setThemeMode().
function setReducedMotion(enabled) {
  var normalized = !!enabled;
  saveConfig({ reducedMotion: normalized });
  applyReducedMotion(normalized);
  return normalized;
}

// Every page's own inline <head> snippet already applies the stored
// theme before first paint (right after shared.css's own <link>, see
// any page's <head>) to avoid a flash of the wrong theme - shared.js
// loads too late in <body> for that job and can't be the mechanism
// that prevents it. This call is only a harmless, idempotent safety
// net for a page whose snippet is missing or out of date.
applyThemeMode(getThemeMode());

// Unlike the theme above, there's no pre-paint flash to avoid here (a
// frame of default motion behavior isn't jarring the way a wrong
// light/dark theme is), so this one call, running once as shared.js
// itself loads, is this setting's only real application point - not a
// backup for a per-page snippet, since none exists for this setting.
// Comfortably before any game's own animations can start, since
// nothing on these pages animates before the player interacts with it.
applyReducedMotion(getReducedMotion());

function firebaseReady() {
  return typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0;
}

// A localStorage-backed stand-in for the same collection/dateKey/entries
// shape Firestore would hold, so a page can exercise the whole
// submit-then-render-a-top-5 flow before any real Firebase project
// exists - or, in a sandboxed context that can never reach Firestore at
// all (like a Claude Artifact preview), as the only backend it'll ever
// have. Opt-in only (see the `options.useLocalFallback` checks below) so
// a page that hasn't asked for it keeps the original behavior: a real
// Firestore write/read when configured, a clean no-op otherwise.
var LEADERBOARD_FALLBACK_PREFIX = 'metrordle:leaderboard-fallback:';

function fallbackStorageKey(collectionName, dateKey) {
  return LEADERBOARD_FALLBACK_PREFIX + collectionName + ':' + dateKey;
}

function loadFallbackEntries(collectionName, dateKey) {
  try {
    var raw = localStorage.getItem(fallbackStorageKey(collectionName, dateKey));
    var parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveFallbackEntries(collectionName, dateKey, entries) {
  try {
    localStorage.setItem(fallbackStorageKey(collectionName, dateKey), JSON.stringify(entries));
  } catch (e) {
    // localStorage unavailable (private mode, quota, etc.) - the
    // fallback entry just won't persist, same tradeoff as everything
    // else this site keeps in localStorage.
  }
}

// Ranks entries by an ordered list of [fieldName, 'asc'|'desc'] pairs -
// e.g. [['score', 'desc']] for Memoria (higher wins), or
// [['stations', 'asc'], ['transfers', 'asc']] for Laberinto (fewer of
// both wins, stations breaking ties first). submittedAt ascending is
// always the final tiebreak. Used for both the real Firestore path in
// getTopLeaderboardScores() below (which only asks Firestore itself to
// sort by orderBySpecs[0] - see that function's own comment for why)
// and the local fallback path.
function compareByOrderSpecs(orderBySpecs) {
  return function (a, b) {
    for (var i = 0; i < orderBySpecs.length; i++) {
      var field = orderBySpecs[i][0];
      var dir = orderBySpecs[i][1] === 'desc' ? -1 : 1;
      // A field can be missing entirely on an entry submitted before
      // that field existed on this collection (e.g. hardMode, added to
      // Metrordle/Metroguessr's leaderboards after each already had
      // real entries) - treated as false/0 rather than left undefined,
      // which would otherwise make the arithmetic below NaN and silently
      // treat every entry as tied on this field regardless of its real
      // value.
      var av = a[field] === undefined ? false : a[field];
      var bv = b[field] === undefined ? false : b[field];
      if (av !== bv) return dir * (av - bv);
    }
    return a.submittedAt - b.submittedAt;
  };
}

// A leaderboard-submit error carrying a machine-readable .code, so a
// caller's catch can log WHY it failed - Firefox's error.stack omits the
// message, so logging the bare error hides the reason.
function leaderboardError(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

function submitLeaderboardScoreFallback(collectionName, dateKey, alias, fields) {
  var docId = aliasDocId(alias);
  if (!docId) return Promise.reject(leaderboardError('alias-required', 'Alias is required'));

  var entries = loadFallbackEntries(collectionName, dateKey);
  entries[docId] = Object.assign({ alias: normalizeAlias(alias), submittedAt: Date.now() }, fields);
  saveFallbackEntries(collectionName, dateKey, entries);
  return Promise.resolve();
}

function getTopLeaderboardScoresFallback(collectionName, dateKey, limitCount, orderBySpecs) {
  var entries = loadFallbackEntries(collectionName, dateKey);
  var results = Object.keys(entries).map(function (docId) {
    return Object.assign({ id: docId }, entries[docId]);
  });
  results.sort(compareByOrderSpecs(orderBySpecs));
  return Promise.resolve(results.slice(0, limitCount));
}

function firebaseStatusForLog() {
  return {
    firebaseDefined: typeof firebase !== 'undefined',
    firebaseAppsCount: (typeof firebase !== 'undefined' && firebase.apps) ? firebase.apps.length : 'n/a',
    firebaseReady: firebaseReady(),
  };
}

// Why Firebase isn't ready, for the console - the SDK never loading vs. an
// init failure, which otherwise just reads as a generic "not ready".
function firebaseUnavailableReason() {
  if (typeof firebase === 'undefined') {
    return 'the Firebase SDK did not load - it is vendored same-origin (/vendor/firebase/), so a missing file or a stale/broken service-worker cache, not an ad blocker';
  }
  if (!firebase.apps || firebase.apps.length === 0) {
    return 'the Firebase SDK loaded but no app is initialized - see the [Firebase] init logs';
  }
  return 'Firebase is not ready';
}

// Upserts (creates or overwrites) the caller's entry for that day - "last
// write wins" if the same alias submits from more than one device on the
// same day, which is an accepted simplification rather than a bug.
// `fields` is the game-specific ranked data to store alongside alias/
// submittedAt - e.g. { score: 10 } for Memoria, or { stations: 12,
// transfers: 2 } for Laberinto.
function submitLeaderboardScore(collectionName, dateKey, alias, fields, options) {
  var docId = aliasDocId(alias);
  var path = collectionName + '/' + dateKey + '/entries/' + docId;
  console.log('[Leaderboard] submitLeaderboardScore()', Object.assign({
    path: path, alias: alias, fields: fields, useLocalFallback: !!(options && options.useLocalFallback),
  }, firebaseStatusForLog()));

  if (!firebaseReady()) {
    if (options && options.useLocalFallback) {
      console.log('[Leaderboard] Firebase not ready - writing to the localStorage fallback instead:', path);
      return submitLeaderboardScoreFallback(collectionName, dateKey, alias, fields);
    }
    console.warn('[Leaderboard] Firebase not ready and no fallback requested - write skipped:', path, '-', firebaseUnavailableReason());
    return Promise.reject(leaderboardError('firebase-unavailable', 'Firebase not available'));
  }

  if (!docId) {
    console.warn('[Leaderboard] Empty/invalid alias - write skipped:', path, '- raw alias:', JSON.stringify(alias));
    return Promise.reject(leaderboardError('alias-required', 'Alias is required'));
  }

  console.log('[Leaderboard] Writing to Firestore:', path);
  return firebase.firestore()
    .collection(collectionName).doc(dateKey).collection('entries').doc(docId)
    .set(Object.assign({
      alias: normalizeAlias(alias),
      submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, fields))
    .then(function () {
      console.log('[Leaderboard] Write succeeded:', path);
    })
    .catch(function (err) {
      console.error('[Leaderboard] Write FAILED:', path, '\n  code:', err && err.code, '\n  message:', err && err.message, '\n  full error:', err);
      throw err;
    });
}

// Resolves to [] (never rejects) when Firebase isn't available (and no
// fallback was requested) or the query fails - an empty leaderboard is a
// fine degraded state for a read, unlike a failed write, which callers
// may want to surface differently. `orderBySpecs` is an ordered list of
// [fieldName, 'asc'|'desc'] pairs (see compareByOrderSpecs above) - each
// returned entry carries whichever of those fields the doc has, plus id,
// alias, and any `options.extraFields` (an array of field names) too -
// for a field that's purely informational (rendered somewhere, never
// sorted/tie-broken on), passing it as an orderBySpecs entry would only
// buy it the exclusion risk described below for no benefit; extraFields
// is how such a field still reaches the returned entry at all, since
// otherwise it's silently dropped even though the Firestore document
// itself has it - Metroguessr's own hintsUsed field originally tripped
// over exactly this before this parameter existed: it was rendered via
// entry.hintsUsed in that page's own renderLeaderboard(), but nothing
// ever asked this function to actually copy it over, so it read
// undefined for every real, Firestore-backed entry despite being
// correctly submitted by submitScore().
//
// Only orderBySpecs[0] is ever passed to Firestore's own .orderBy() -
// Firestore silently EXCLUDES a document from the results (no error)
// if it's missing ANY field an active .orderBy() clause names, which
// is exactly what happens to every entry submitted before a later
// orderBySpecs field existed on that collection (e.g. hardMode, added
// to Metrordle's and then Metroguessr's leaderboards well after each
// already had real entries - see AGENTS.md's "Leaderboards" section).
// orderBySpecs[0] itself is safe there because it's each collection's
// original ranking field, present on every entry since the collection
// was created. Every later field is instead applied client-side via
// compareByOrderSpecs() (which already treats a missing field as
// false/0, so an old entry just never wins a tiebreak it predates
// rather than vanishing outright) - fetched well past limitCount first
// so that re-sort still has every real contender to promote ahead of a
// same-orderBySpecs[0] entry it should beat on a later tiebreak. This
// is a casual, low-traffic leaderboard, not a paginated one, so
// over-fetching like this is cheap.
//
// Every returned entry also carries its own real board `rank` (1-based,
// computed from the full re-sorted list, before limitCount trims it) -
// a page's own renderLeaderboard() should always show `entry.rank` (via
// formatRank() below, not a bare `entry.rank` read), not just its
// position in the returned array, since that position stops matching
// the real rank the moment `options.myAliasId` (below) pulls in a row
// from further down the board.
//
// `options.myAliasId`, if given, guarantees that alias's own entry is
// somewhere in the returned list - if it would already be within the
// top `limitCount` this changes nothing, otherwise its own row replaces
// the last slot so the list still holds at most `limitCount` rows (e.g.
// limitCount 5, the caller's own alias actually ranked #7: returns
// #1-4 plus #7, not #1-5). A page's own on-page leaderboard uses this so
// a player can always find themselves on the board; /tablero/'s own,
// uncapped view (limitCount far past any real day's entry count) has
// nothing to guarantee - everyone's already shown - so it never passes
// this option.
//
// The sort/rank/myAliasId-substitution part of this (as opposed to the
// actual Firestore fetch above it) is pulled out into its own
// rankAndSelect() below, rather than inlined here, for two reasons: it's
// unit-testable on its own with a plain array (no Firestore/browser
// stub needed), and it's the same shape a test's own fixture data should
// be built with - see formatRank()'s own comment for the bug this is
// guarding against.
function rankAndSelect(entries, orderBySpecs, limitCount, myAliasId) {
  var results = entries.slice();
  results.sort(compareByOrderSpecs(orderBySpecs));
  results.forEach(function (entry, index) {
    entry.rank = index + 1;
  });

  var top = results.slice(0, limitCount);
  if (myAliasId) {
    var alreadyShown = false;
    for (var i = 0; i < top.length; i++) {
      if (top[i].id === myAliasId) { alreadyShown = true; break; }
    }
    if (!alreadyShown) {
      var mine = null;
      for (var j = 0; j < results.length; j++) {
        if (results[j].id === myAliasId) { mine = results[j]; break; }
      }
      if (mine) top = top.slice(0, limitCount - 1).concat([mine]);
    }
  }
  return top;
}

// The one place that turns an entry into the '#N' text a row actually
// shows - every one of the 6 leaderboard-rendering pages (5 games +
// /tablero/) should call this instead of reading entry.rank directly.
// Guards against exactly the bug that shipped once already: a hand-
// authored test/fixture array (or any other caller that bypasses the
// real getTopLeaderboardScores()/rankAndSelect() above) that forgets to
// set .rank rendered the literal string "#undefined" in production-
// shaped markup, with nothing to catch it - schema drift between the
// data layer's contract (every entry has a numeric rank) and the render
// layer's assumption that the contract always holds. Falling back to
// the entry's own array position isn't always the *correct* rank (it
// can't be, once myAliasId's own substitution is in play), but it's a
// plausible-looking number instead of visibly broken text, and the
// console.warn means a real occurrence is still debuggable rather than
// silently wrong.
function formatRank(entry, index) {
  if (typeof entry.rank === 'number') return entry.rank;
  console.warn('[Leaderboard] entry missing its own .rank - falling back to array position:', entry);
  return index + 1;
}

function getTopLeaderboardScores(collectionName, dateKey, limitCount, orderBySpecs, options) {
  var path = collectionName + '/' + dateKey + '/entries';
  console.log('[Leaderboard] getTopLeaderboardScores()', Object.assign({
    path: path, limitCount: limitCount, orderBySpecs: orderBySpecs, extraFields: (options && options.extraFields) || [],
    myAliasId: (options && options.myAliasId) || null,
    useLocalFallback: !!(options && options.useLocalFallback),
  }, firebaseStatusForLog()));

  if (!firebaseReady()) {
    if (options && options.useLocalFallback) {
      console.log('[Leaderboard] Firebase not ready - reading from the localStorage fallback instead:', path);
      return getTopLeaderboardScoresFallback(collectionName, dateKey, limitCount, orderBySpecs);
    }
    console.warn('[Leaderboard] Firebase not ready and no fallback requested - read returns []:', path, '-', firebaseUnavailableReason());
    return Promise.resolve([]);
  }

  console.log('[Leaderboard] Querying Firestore:', path);
  var primarySpec = orderBySpecs[0];
  var fetchLimit = Math.max(limitCount, 1000);
  var extraFields = (options && options.extraFields) || [];
  var query = firebase.firestore().collection(collectionName).doc(dateKey).collection('entries')
    .orderBy(primarySpec[0], primarySpec[1])
    .limit(fetchLimit);

  return query
    .get()
    .then(function (snapshot) {
      var results = [];
      snapshot.forEach(function (doc) {
        var data = doc.data();
        // submittedAt should be a Firestore Timestamp (server-stamped). Guard
        // the conversion so a null/pending or wrongly-typed value can't throw
        // or render "Invalid Date", and log the bad case so we can see WHERE a
        // blank solve date comes from (e.g. Sopa de metros).
        var rawSubmittedAt = data.submittedAt;
        var submittedAtMillis = (rawSubmittedAt && typeof rawSubmittedAt.toMillis === 'function') ? rawSubmittedAt.toMillis() : 0;
        if (!submittedAtMillis) {
          console.warn('[Leaderboard] ' + path + ' doc "' + doc.id + '": submittedAt is not a usable Timestamp (raw:', rawSubmittedAt, '- type ' + (rawSubmittedAt === null ? 'null' : typeof rawSubmittedAt) + '), using 0 -> this entry renders a blank date.');
        }
        var entry = {
          id: doc.id,
          alias: data.alias,
          submittedAt: submittedAtMillis,
        };
        orderBySpecs.forEach(function (spec) {
          // submittedAt is already set to millis above. It's the one
          // orderBy field that isn't a plain scalar on the doc (it's a
          // Firestore Timestamp), and re-copying the raw value here would
          // clobber the millis - making new Date(entry.submittedAt) render
          // "Invalid Date" and the comparator's `av - bv` go NaN. Only Sopa
          // de metros orders by it, which is why this only surfaced there.
          if (spec[0] === 'submittedAt') return;
          entry[spec[0]] = data[spec[0]];
        });
        extraFields.forEach(function (field) {
          entry[field] = data[field];
        });
        results.push(entry);
      });
      var top = rankAndSelect(results, orderBySpecs, limitCount, options && options.myAliasId);
      console.log('[Leaderboard] Query succeeded:', path, '- got', top.length, 'result(s):', top);
      return top;
    })
    .catch(function (err) {
      console.error('[Leaderboard] Query FAILED:', path, '\n  code:', err && err.code, '\n  message:', err && err.message, '\n  full error:', err);
      return [];
    });
}

// records/{gameKey} - a single long-lived document per game tracking its
// own highest score ever, for Memoria, Metro Crush, and Clasificador
// (the games ranked by a raw score rather than a fixed puzzle's
// outcome, so "highest ever" is meaningful to chase) - see
// firestore.rules' own comment on this collection for the full design
// rationale.
//
// A Firestore transaction (not a plain read-then-write) is what makes
// this safe against two players' near-simultaneous submissions both
// reading the same "old" record and both believing they're the new high
// score - only one of two transactions racing on the same document can
// commit; Firestore itself detects the conflict and retries the loser
// against the now-current data, so the comparison this function makes
// is always against a genuinely fresh read.
//
// Called as a best-effort side effect of a successful leaderboard
// submission (same pattern as the leaderboard write itself) - never
// rejects, so a transaction failure can't interfere with the player's
// own already-succeeded leaderboard submission. Resolves
// { isNewRecord, record } either way, so a caller that wants to
// celebrate a new record can check isNewRecord without needing its own
// try/catch.
function updateHighScoreRecord(gameKey, score, alias, dateKey, gameNumber) {
  var path = 'records/' + gameKey;
  console.log('[HighScore] updateHighScoreRecord()', Object.assign({
    path: path, score: score, alias: alias, dateKey: dateKey, gameNumber: gameNumber,
  }, firebaseStatusForLog()));

  if (!firebaseReady()) {
    console.warn('[HighScore] Firebase not ready - update skipped:', path);
    return Promise.resolve({ isNewRecord: false, record: null });
  }

  var docRef = firebase.firestore().collection('records').doc(gameKey);
  return firebase.firestore().runTransaction(function (transaction) {
    return transaction.get(docRef).then(function (snapshot) {
      var current = snapshot.exists ? snapshot.data() : null;
      // A tie keeps the earlier holder's own record - matches
      // firestore.rules' own strict `score > resource.data.score`
      // requirement on update, so a tied write here would only ever be
      // rejected server-side anyway.
      if (current && current.score >= score) {
        return { isNewRecord: false, record: current };
      }
      var record = {
        score: score,
        alias: normalizeAlias(alias),
        dateKey: dateKey,
        gameNumber: gameNumber,
        submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
      };
      transaction.set(docRef, record);
      return { isNewRecord: true, record: record };
    });
  })
    .then(function (result) {
      console.log('[HighScore] Transaction succeeded:', path, result);
      return result;
    })
    .catch(function (err) {
      console.error('[HighScore] Transaction FAILED:', path, '\n  code:', err && err.code, '\n  message:', err && err.message, '\n  full error:', err);
      return { isNewRecord: false, record: null };
    });
}

// Plain read for display (e.g. /tablero/'s own stat tiles) - never part of
// a transaction, so safe to call as often as needed. Resolves null both
// when Firebase isn't reachable and when the record simply doesn't
// exist yet (no score has ever been submitted for that game) - a caller
// treats both the same way, nothing to show yet.
function getHighScoreRecord(gameKey) {
  var path = 'records/' + gameKey;
  console.log('[HighScore] getHighScoreRecord()', Object.assign({ path: path }, firebaseStatusForLog()));

  if (!firebaseReady()) {
    console.warn('[HighScore] Firebase not ready - read returns null:', path);
    return Promise.resolve(null);
  }

  return firebase.firestore().collection('records').doc(gameKey).get()
    .then(function (snapshot) {
      if (!snapshot.exists) return null;
      var data = snapshot.data();
      return { score: data.score, alias: data.alias, dateKey: data.dateKey, gameNumber: data.gameNumber };
    })
    .catch(function (err) {
      console.error('[HighScore] Read FAILED:', path, '\n  code:', err && err.code, '\n  message:', err && err.message, '\n  full error:', err);
      return null;
    });
}

// record.dateKey comes straight from Firestore with no shape validation
// beyond firestore.rules' own `is string` check (see records/{gameKey}'s
// own comment) - it isn't necessarily a clean 'YYYY-MM-DD' the way every
// OTHER dateKey in this app always is, since (unlike every other write
// to Firestore here) records/{gameKey} can also be hand-edited directly
// in the Firebase console rather than only ever written by
// updateHighScoreRecord() - exactly how the real records/metrocrush
// document ended up with a trailing "\n" on its dateKey from a console
// copy-paste, which silently produced a literal "Invalid Date" string
// here (new Date(...).toLocaleDateString() on an unparseable input
// returns that as text, it doesn't throw). trim() alone fixes that
// specific case; isNaN(d.getTime()) below is the actual fault-tolerance
// backstop, for anything trim() doesn't - a missing/non-string dateKey,
// or one that still isn't a real date after trimming.
function formatRecordDateLabel(dateKey) {
  if (typeof dateKey !== 'string') return null;
  var d = new Date(dateKey.trim() + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  // es-MX, matching the rest of the site's own copy/UI language -
  // '20 sep 2026'.
  return d.toLocaleDateString('es-MX', { month: 'short', day: 'numeric', year: 'numeric' });
}

// One shared renderer for a getHighScoreRecord() result, used by
// /tablero/ and by Memoria's/Metro Crush's own reveal screens alike -
// '🏆 Récord: 39 por 🐱 · #23 · 20 sep 2026', or the same line with the
// trailing date dropped entirely (not "· Invalid Date") when
// formatRecordDateLabel() can't make sense of record.dateKey.
function formatHighScoreRecord(record) {
  var base = '🏆 ' + record.score + ' por ' + record.alias + ' · #' + record.gameNumber;
  var dateLabel = formatRecordDateLabel(record.dateKey);
  return dateLabel ? base + ' · ' + dateLabel : base;
}

// Build a { slug: maskUrl } map from the station-icons sprite - each a
// `url("data:...")` for the --station-mask of the .station__icon--mask
// variant (shared.css). {} on a parse failure.
function buildStationMasks(svgText) {
  var out = {};
  // Timed to gauge how long this blocks before game start - see if it's
  // worth precomputing/caching rather than parsing the sprite each load.
  var t0 = performance.now();
  try {
    var doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    var serializer = new XMLSerializer();
    var seen = {};
    for (var name in STATION_ICON_SLUGS) {
      var slug = STATION_ICON_SLUGS[name];
      if (!slug || seen[slug]) continue;
      seen[slug] = true;
      var sym = doc.getElementById(slug);
      if (!sym) continue;
      var inner = '';
      for (var c = sym.firstChild; c; c = c.nextSibling) inner += serializer.serializeToString(c);
      var vb = sym.getAttribute('viewBox') || '0 0 1024 1024';
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb + '">' + inner + '</svg>';
      out[slug] = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    }
  } catch (e) {}
  console.debug('[MetroShared] buildStationMasks:', (performance.now() - t0).toFixed(1) + 'ms,', Object.keys(out).length, 'masks');
  return out;
}

// ---- PWA install data transfer -------------------------------------------
// An installed PWA gets storage separate from Safari on iOS, so progress
// looks wiped after "Agregar a inicio". These helpers snapshot all
// app-owned localStorage into a one-shot, expiring transfers/{id} doc
// (shown as a code + link) and merge it back on the new device. Scores and
// records are already in Firestore keyed by the alias, so restoring the
// alias reassociates them - only localStorage-only data has to travel.
// See docs/systems.md -> "PWA install & data transfer".

var TRANSFER_SCHEMA = 1;
var TRANSFER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // one-shot tokens expire
var TRANSFER_ID_LENGTH = 14;
var TRANSFER_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
var STREAK_KEY_SUFFIX = ':streak';
var TRANSFER_DAILY_KEEP_DAYS = 7;
var DATED_KEY_RE = /:\d{4}-\d{2}-\d{2}$/; // a <game>:YYYY-MM-DD daily state
// Cap the serialized snapshot under the transfers/{id} rules limit (100000).
// JS string length upper-bounds Firestore's size(), so this guarantees it.
var TRANSFER_MAX_DATA_CHARS = 95000;

// Today minus the keep window, as 'YYYY-MM-DD' (which sorts chronologically).
function transferDateCutoff() {
  var d = new Date();
  d.setDate(d.getDate() - TRANSFER_DAILY_KEEP_DAYS);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

// Snapshot of the app's localStorage (minus the dev-only leaderboard
// fallback), pruning dated daily-state keys older than the keep window -
// they pile up one-per-day forever; the streak they fed lives in its own key.
function exportLocalData() {
  var out = {};
  var cutoff = transferDateCutoff();
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (!key || key.indexOf(LEADERBOARD_FALLBACK_PREFIX) === 0) continue;
      if (DATED_KEY_RE.test(key) && key.slice(key.length - 10) < cutoff) continue;
      out[key] = localStorage.getItem(key);
    }
  } catch (e) {
    // localStorage unavailable (private mode, etc.) - nothing to export.
  }
  // Even within the window a heavy player can exceed the cap, so drop daily
  // states oldest-first until it fits - undated keys (streaks/config) stay.
  var dated = [];
  Object.keys(out).forEach(function (k) { if (DATED_KEY_RE.test(k)) dated.push(k); });
  dated.sort(function (a, b) { return a.slice(a.length - 10) < b.slice(b.length - 10) ? -1 : 1; });
  while (dated.length && JSON.stringify(out).length > TRANSFER_MAX_DATA_CHARS) {
    delete out[dated.shift()];
  }
  return out;
}

// The doc id doubles as the code the player types, and anyone with it can
// read that snapshot - so it's random/unguessable, and short-lived.
function randomTransferId() {
  var id = '';
  try {
    var bytes = new Uint8Array(TRANSFER_ID_LENGTH);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    for (var i = 0; i < bytes.length; i++) {
      id += TRANSFER_ID_ALPHABET[bytes[i] % TRANSFER_ID_ALPHABET.length];
    }
  } catch (e) {
    for (var j = 0; j < TRANSFER_ID_LENGTH; j++) {
      id += TRANSFER_ID_ALPHABET[Math.floor(Math.random() * TRANSFER_ID_ALPHABET.length)];
    }
  }
  return id;
}

// Writes a snapshot of all app data to transfers/{id} and resolves the id.
// Rejects when Firebase isn't reachable so the caller can say so plainly.
function createTransfer() {
  if (!firebaseReady()) {
    console.warn('[Transfer] createTransfer skipped - Firebase not ready', firebaseStatusForLog());
    return Promise.reject(new Error('firebase-unavailable'));
  }
  var id = randomTransferId();
  var data = JSON.stringify(exportLocalData());
  console.log('[Transfer] createTransfer', 'transfers/' + id, 'snapshot chars:', data.length);
  return firebase.firestore().collection('transfers').doc(id).set({
    schema: TRANSFER_SCHEMA,
    data: data,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  }).then(function () { return id; })
    .catch(function (err) {
      // Log the real code/message - the UI only shows a generic message.
      console.error('[Transfer] createTransfer FAILED:', 'transfers/' + id, 'snapshot chars:', data.length,
        '\n  code:', err && err.code, '\n  message:', err && err.message,
        '\n  (permission-denied usually = transfers/{id} rules not deployed)',
        '\n  full error:', err);
      throw err;
    });
}

// 'YYYY-MM-DD' strings compare lexicographically, so this is just the later
// of two dates (either may be null/empty).
function laterDateKey(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return a >= b ? a : b;
}

// Merge one incoming streak, keeping the higher count/max so restoring never
// regresses a streak already built on this device (the common case is a
// fresh install where the local side is just {count:0}).
function mergeStreakKey(key, incomingRaw) {
  try {
    var theirs = JSON.parse(incomingRaw);
    if (!theirs || typeof theirs.count !== 'number') return false;
    if (typeof theirs.max !== 'number') theirs.max = theirs.count;
    var mine = loadStreak(key);
    saveStreak(key, {
      count: Math.max(mine.count, theirs.count),
      max: Math.max(mine.max, theirs.max),
      lastResultDate: laterDateKey(mine.lastResultDate, theirs.lastResultDate),
    });
    return true;
  } catch (e) {
    return false;
  }
}

// Merge config so a setting already chosen on THIS device wins; the snapshot
// only fills what isn't set here. Re-applies theme/motion immediately.
function mergeConfigData(incomingRaw) {
  try {
    var theirs = JSON.parse(incomingRaw);
    if (!theirs || typeof theirs !== 'object') return false;
    var merged = Object.assign({}, theirs, loadConfig());
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(merged));
    applyThemeMode(getThemeMode());
    applyReducedMotion(getReducedMotion());
    return true;
  } catch (e) {
    return false;
  }
}

// Merges a snapshot into localStorage and returns how many keys were
// written. Streaks keep the higher value; config lets local choices win;
// the alias is adopted only if none is set here; every other key (daily
// states, notice flags) is filled only when absent, so progress already made
// on this device is never clobbered.
function mergeImportedData(data) {
  var written = 0;
  Object.keys(data).forEach(function (key) {
    var incoming = data[key];
    if (typeof incoming !== 'string') return;
    var isStreak = key.length >= STREAK_KEY_SUFFIX.length &&
      key.lastIndexOf(STREAK_KEY_SUFFIX) === key.length - STREAK_KEY_SUFFIX.length;
    if (isStreak) {
      if (mergeStreakKey(key, incoming)) written++;
    } else if (key === CONFIG_STORAGE_KEY) {
      if (mergeConfigData(incoming)) written++;
    } else if (key === ALIAS_STORAGE_KEY) {
      if (!getAlias()) { setAlias(incoming); written++; }
    } else {
      try {
        if (localStorage.getItem(key) === null) {
          localStorage.setItem(key, incoming);
          written++;
        }
      } catch (e) {
        // localStorage unavailable - skip this key.
      }
    }
  });
  return written;
}

// Fetches transfers/{id} and merges it into localStorage. Resolves
// { restored: true, keys: n } on success, or { restored: false, reason }
// ('empty' | 'firebase-unavailable' | 'not-found' | 'expired' | 'corrupt'
// | 'error') so the caller can show a precise message. Never rejects.
function restoreTransfer(id) {
  var cleanId = String(id || '').trim();
  if (!cleanId) return Promise.resolve({ restored: false, reason: 'empty' });
  if (!firebaseReady()) {
    console.warn('[Transfer] restoreTransfer skipped - Firebase not ready', firebaseStatusForLog());
    return Promise.resolve({ restored: false, reason: 'firebase-unavailable' });
  }

  return firebase.firestore().collection('transfers').doc(cleanId).get()
    .then(function (snap) {
      if (!snap.exists) return { restored: false, reason: 'not-found' };
      var doc = snap.data();
      var createdMs = doc.createdAt && doc.createdAt.toMillis ? doc.createdAt.toMillis() : 0;
      if (createdMs && (Date.now() - createdMs) > TRANSFER_MAX_AGE_MS) {
        return { restored: false, reason: 'expired' };
      }
      var data;
      try {
        data = JSON.parse(doc.data);
      } catch (e) {
        return { restored: false, reason: 'corrupt' };
      }
      if (!data || typeof data !== 'object') return { restored: false, reason: 'corrupt' };
      return { restored: true, keys: mergeImportedData(data) };
    })
    .catch(function (err) {
      console.error('[Transfer] restoreTransfer FAILED:', 'transfers/' + cleanId,
        '\n  code:', err && err.code, '\n  message:', err && err.message,
        '\n  full error:', err);
      return { restored: false, reason: 'error' };
    });
}

// True when running as an installed PWA (its own storage on iOS), not a
// browser tab - the case where a just-installed app starts data-less.
function isStandalonePWA() {
  try {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  } catch (e) {
    return false;
  }
}

// Android fires beforeinstallprompt; stash it so /configurar's install button
// can call .prompt() later. iOS fires nothing (install is a manual Share
// menu step), so a null here just means "show the iOS instructions instead".
var deferredInstallPrompt = null;
try {
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
  });
} catch (e) { /* no window event support - ignore */ }

function getDeferredInstallPrompt() {
  return deferredInstallPrompt;
}

// True when this device has no progress yet - no alias and every streak at
// zero. Used to decide whether a just-installed standalone app should nudge
// the player to restore (see initDataTransferBanner below).
var TRANSFER_GAME_KEYS = ['metrordle', 'metroguessr', 'memoria', 'laberinto', 'metrocrush', 'clasificador', 'copo-de-nieve'];

function storageLooksEmpty() {
  if (getAlias()) return false;
  for (var i = 0; i < TRANSFER_GAME_KEYS.length; i++) {
    if (loadStreak(TRANSFER_GAME_KEYS[i] + STREAK_KEY_SUFFIX).count > 0) return false;
  }
  return true;
}

var RESTORE_ERROR_TEXT = {
  'not-found': 'No encontramos ese código. Revísalo e inténtalo de nuevo.',
  'expired': 'Ese código ya expiró. Genera uno nuevo desde el dispositivo anterior.',
  'firebase-unavailable': 'No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.',
  'corrupt': 'Ese código está dañado. Genera uno nuevo.',
  'error': 'Algo salió mal. Inténtalo de nuevo.',
  'empty': 'Escribe un código válido.',
};

function removeTransferBanner(host) {
  if (host && host.parentNode) host.parentNode.removeChild(host);
}

// A self-contained card pinned to the bottom of the page (see .transfer-banner
// in shared.css) - needs no per-page mount point, so it works on every page.
// `actions` is a list of <a>/<button> nodes for the bottom row.
function showTransferBanner(variantClass, title, text, actions) {
  var host = document.createElement('div');
  host.className = 'transfer-banner';
  var notice = document.createElement('div');
  notice.className = 'notice ' + variantClass;

  var titleEl = document.createElement('div');
  titleEl.className = 'notice__title';
  titleEl.textContent = title;
  notice.appendChild(titleEl);

  if (text) {
    var textEl = document.createElement('div');
    textEl.className = 'notice__text';
    textEl.textContent = text;
    notice.appendChild(textEl);
  }
  if (actions && actions.length) {
    var row = document.createElement('div');
    row.className = 'transfer-banner__actions';
    for (var i = 0; i < actions.length; i++) row.appendChild(actions[i]);
    notice.appendChild(row);
  }

  host.appendChild(notice);
  if (document.body) document.body.appendChild(host);
  return host;
}

function makeTransferDismissButton(label) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label || 'Cerrar';
  btn.addEventListener('click', function () {
    var host = btn.closest ? btn.closest('.transfer-banner') : btn.parentNode;
    while (host && !(host.className && host.className.indexOf('transfer-banner') !== -1)) host = host.parentNode;
    removeTransferBanner(host);
  });
  return btn;
}

function stripRestoreParam() {
  try {
    var url = new URL(window.location.href);
    url.searchParams.delete('restore');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (e) {
    // history/URL unsupported - harmless, the param just stays in the bar.
  }
}

// Runs on every page once shared.js loads. A ?restore=<id> link (tapped
// inside the installed app) auto-restores and reloads; otherwise a just-
// installed standalone app with no data yet gets a gentle nudge toward
// /configurar, where the manual code field lives.
function initDataTransferBanner() {
  var restoreId = '';
  try {
    restoreId = new URLSearchParams(window.location.search).get('restore') || '';
  } catch (e) { restoreId = ''; }

  if (restoreId) {
    var pending = showTransferBanner('notice--info', 'Restaurando tus datos…', '', null);
    restoreTransfer(restoreId).then(function (res) {
      removeTransferBanner(pending);
      stripRestoreParam();
      if (res.restored) {
        showTransferBanner('notice--success', '¡Datos restaurados!', 'Recargando…', null);
        setTimeout(function () { window.location.reload(); }, 900);
      } else {
        showTransferBanner('notice--error', 'No se pudo restaurar',
          RESTORE_ERROR_TEXT[res.reason] || RESTORE_ERROR_TEXT.error, [makeTransferDismissButton()]);
      }
    });
    return;
  }

  var onConfigurar = false;
  try { onConfigurar = window.location.pathname.indexOf('/configurar') === 0; } catch (e) {}
  // No firebaseReady() gate: the PWA start page (/juegos) doesn't load the
  // Firebase SDK, and this banner only links to /configurar, which does.
  if (!onConfigurar && isStandalonePWA() && storageLooksEmpty()) {
    var link = document.createElement('a');
    link.href = '/configurar/';
    link.textContent = 'Restaurar';
    showTransferBanner('notice--info', '¿Ya jugabas en este teléfono?',
      'Si tenías rachas en el navegador, tráelas con tu código de transferencia.',
      [link, makeTransferDismissButton('Ahora no')]);
  }
}

// The cache version the SW is serving (its cache is named metrordle-v<n>),
// read from Cache Storage. Highest if an update left two; null if none.
function readAppVersion() {
  if (!('caches' in window)) return Promise.resolve(null);
  return caches.keys().then(function (keys) {
    var versions = keys
      .filter(function (k) { return /^metrordle-v\d+$/.test(k); })
      .map(function (k) { return parseInt(k.slice('metrordle-v'.length), 10); })
      .sort(function (a, b) { return a - b; });
    return versions.length ? 'v' + versions[versions.length - 1] : null;
  }).catch(function () { return null; });
}

// Site footer in a page's .credit mount: the Tablero / Todos los juegos
// links minus the current page, plus the running "Metrordle v<n>". A page
// opts in by carrying an (empty) .credit.
function initFooter() {
  var credit = document.querySelector('.credit');
  if (!credit) return;
  credit.textContent = '';
  var here = window.location.pathname.replace(/index\.html$/, '');
  var version = document.createElement('span');
  version.className = 'credit__version';
  version.textContent = 'Metrordle';
  var items = [];
  [
    { href: '/juegos/', text: 'Todos los juegos' },
    { href: '/tablero/', text: 'Tablero' },
  ].filter(function (l) { return l.href !== here; }).forEach(function (l) {
    var a = document.createElement('a');
    a.href = l.href;
    a.textContent = l.text;
    items.push(a);
  });
  items.push(version);
  // Each '·' is its own element so the flex column-gap spaces both sides
  // equally - a literal ' · ' text node renders unevenly (font-fallback
  // side bearings of the glyph).
  items.forEach(function (el, i) {
    if (i > 0) {
      var sep = document.createElement('span');
      sep.className = 'credit__sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '·';
      credit.appendChild(sep);
    }
    credit.appendChild(el);
  });
  readAppVersion().then(function (v) { if (v) version.textContent = 'Metrordle ' + v; });
}

// A thin top progress bar during a full-page navigation - this is a
// multi-page site, so every nav link is a whole document load. Shown ~150ms
// after a same-origin nav starts (so fast/cached loads never flash it); the
// incoming document just discards it. Pairs with the CSS @view-transition
// fade. See docs/navigation-loader.md.
function initNavLoader() {
  var bar = document.createElement('div');
  bar.className = 'nav-loader';
  bar.setAttribute('aria-hidden', 'true');
  var timer = null;
  var shown = false;

  function show() {
    if (timer || shown) return;
    timer = setTimeout(function () {
      timer = null;
      shown = true;
      (document.body || document.documentElement).appendChild(bar);
      void bar.offsetWidth; // flush so the keyframes run from the start
      bar.classList.add('nav-loader--active');
    }, 150);
  }

  function hide() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!shown) return;
    shown = false;
    bar.classList.remove('nav-loader--active');
    if (bar.parentNode) bar.parentNode.removeChild(bar);
  }

  // A plain left-click on a same-origin link that actually navigates away.
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download')) return;
    if (a.target && a.target !== '_self') return; // opens elsewhere
    var url;
    try { url = new URL(a.getAttribute('href'), window.location.href); } catch (err) { return; }
    if (url.origin !== window.location.origin) return; // external
    if (url.href === window.location.href) return; // same URL (no nav)
    // Same document, only the hash differs: an in-page anchor, not a load.
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;
    show();
  }, true);

  // Catch-all for navigations not driven by a link click (JS redirects,
  // form posts). Back/forward restores from bfcache - clear any stale bar.
  window.addEventListener('pagehide', show);
  window.addEventListener('pageshow', hide);
}

window.MetroShared = {
  LINES: LINES,
  readAppVersion: readAppVersion,
  STATION_ICON_SLUGS: STATION_ICON_SLUGS,
  buildStationMasks: buildStationMasks,
  buildToolbarIcon: buildToolbarIcon,
  STATION_COORDS: STATION_COORDS,
  migrateStationNames: migrateStationNames,
  hashStringToInt: hashStringToInt,
  createSeededRandom: createSeededRandom,
  pad2: pad2,
  getDateKey: getDateKey,
  getPreviousDateKey: getPreviousDateKey,
  getGameNumberForDateKey: getGameNumberForDateKey,
  getSuggestedGames: getSuggestedGames,
  buildGamePromo: buildGamePromo,
  buildAllGamesGrid: buildAllGamesGrid,
  isDebugMode: isDebugMode,
  isDryRun: isDryRun,
  getStoredDebugMode: getStoredDebugMode,
  setDebugMode: setDebugMode,
  getEffectiveToday: getEffectiveToday,
  prefersReducedMotion: prefersReducedMotion,
  copyViaExecCommand: copyViaExecCommand,
  copyToClipboard: copyToClipboard,
  shareOrCopyText: shareOrCopyText,
  loadStreak: loadStreak,
  saveStreak: saveStreak,
  updateStreakForResult: updateStreakForResult,
  formatStreak: formatStreak,
  formatMaxStreak: formatMaxStreak,
  buildStreakBadge: buildStreakBadge,
  buildSecondsBadge: buildSecondsBadge,
  renderNoticeBanner: renderNoticeBanner,
  pulseClock: pulseClock,
  normalizeAlias: normalizeAlias,
  aliasDocId: aliasDocId,
  getAlias: getAlias,
  setAlias: setAlias,
  loadConfig: loadConfig,
  saveConfig: saveConfig,
  getThemeMode: getThemeMode,
  applyThemeMode: applyThemeMode,
  setThemeMode: setThemeMode,
  getReducedMotion: getReducedMotion,
  applyReducedMotion: applyReducedMotion,
  setReducedMotion: setReducedMotion,
  submitLeaderboardScore: submitLeaderboardScore,
  getTopLeaderboardScores: getTopLeaderboardScores,
  rankAndSelect: rankAndSelect,
  formatRank: formatRank,
  updateHighScoreRecord: updateHighScoreRecord,
  getHighScoreRecord: getHighScoreRecord,
  formatHighScoreRecord: formatHighScoreRecord,
  exportLocalData: exportLocalData,
  createTransfer: createTransfer,
  restoreTransfer: restoreTransfer,
  isStandalonePWA: isStandalonePWA,
  getDeferredInstallPrompt: getDeferredInstallPrompt,
};

// shared.js loads at the end of <body>, so the DOM is ready - but guard
// anyway for any page that loads it earlier.
if (document.body) {
  initDataTransferBanner();
  initFooter();
  initNavLoader();
} else {
  document.addEventListener('DOMContentLoaded', function () {
    initDataTransferBanner();
    initFooter();
    initNavLoader();
  });
}
