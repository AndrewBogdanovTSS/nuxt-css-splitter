/**
 * The page of the "CSS Splitter" DevTools tab: plain HTML, CSS and JS, no dependency.
 * It reads `api/preview` and `api/build` (relative URLs: it is served at `<baseURL>__css-splitter/`)
 * and polls `api/version` to refresh when a file changes or a build report is written.
 *
 * The script avoids template literals so it can live in this template string.
 */

const STYLE = /* css */ `
:root {
  color-scheme: light dark;
  --bg: #fff; --fg: #1f2328; --muted: #6b7280; --border: #e5e7eb; --soft: #f6f7f9;
  --accent: #00a16e; --accent-soft: #00a16e22; --warn: #b45309; --warn-soft: #f59e0b22;
  --off: #9ca3af; --link: #2563eb; --link-soft: #2563eb22;
  font: 13px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #151515; --fg: #e5e7eb; --muted: #9ca3af; --border: #2a2a2a; --soft: #1d1d1d;
    --accent: #34d399; --accent-soft: #34d39922; --warn: #fbbf24; --warn-soft: #fbbf2422;
    --off: #6b7280; --link: #60a5fa; --link-soft: #60a5fa22;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); }
header { position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--border); padding: 10px 16px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
h1 { font-size: 15px; margin: 0; font-weight: 600; }
h2 { font-size: 13px; margin: 0; font-weight: 600; }
h3 { font-size: 12px; margin: 12px 0 4px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
main { padding: 16px; display: grid; gap: 16px; max-width: 1200px; }
button, select, input { font: inherit; color: inherit; }
button { background: var(--soft); border: 1px solid var(--border); border-radius: 6px; padding: 3px 10px; cursor: pointer; }
button:hover { border-color: var(--accent); }
button[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent); }
button:disabled { opacity: .5; cursor: default; }
.segmented { display: inline-flex; }
.segmented button { border-radius: 0; margin-left: -1px; }
.segmented button:first-child { border-radius: 6px 0 0 6px; margin-left: 0; }
.segmented button:last-child { border-radius: 0 6px 6px 0; }
.spacer { flex: 1; }
.muted { color: var(--muted); }
.small { font-size: 12px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.card { border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; }
.notice { border-radius: 8px; padding: 8px 12px; background: var(--warn-soft); }
.badge { display: inline-block; border-radius: 4px; padding: 0 6px; font-size: 11px; background: var(--soft); border: 1px solid var(--border); white-space: nowrap; }
.badge.estimate { background: var(--warn-soft); border-color: transparent; color: var(--warn); }
.badge.exact { background: var(--accent-soft); border-color: transparent; color: var(--accent); }
.viewport { display: grid; gap: 10px; }
.viewport-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.viewport input[type="range"] { flex: 1; min-width: 200px; accent-color: var(--accent); }
.viewport input[type="number"] { width: 80px; background: var(--soft); border: 1px solid var(--border); border-radius: 6px; padding: 2px 6px; }
.total { font-size: 18px; font-weight: 600; }
.bar { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--soft); border: 1px solid var(--border); }
.bar span { display: block; height: 100%; }
.legend { display: flex; gap: 14px; flex-wrap: wrap; }
.legend i, .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; vertical-align: baseline; }
.c-source { background: var(--fg); opacity: .55; }
.c-loaded { background: var(--accent); }
.c-link { background: var(--link); }
.c-off { background: var(--off); opacity: .35; }
.c-unknown { background: var(--warn); }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
th { font-weight: 500; color: var(--muted); font-size: 12px; }
td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
tr.off td { color: var(--muted); }
.file-head { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
details summary { cursor: pointer; color: var(--muted); }
ul.plain { margin: 4px 0; padding-left: 18px; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.warn { color: var(--warn); }
pre { margin: 6px 0 0; padding: 8px; background: var(--soft); border-radius: 6px; overflow: auto; max-height: 300px; }
.empty { padding: 32px; text-align: center; color: var(--muted); }
`

const SCRIPT = /* js */ `
var state = { view: 'preview', preview: null, build: null, versions: null, loading: false, error: null, width: 1280, type: 'screen', scheme: 'light', pointer: 'mouse', unit: 'size' };
var $ = function (id) { return document.getElementById(id); };

function esc(value) {
  return String(value).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
}
function bytes(n) {
  if (n == null) return '';
  return Math.abs(n) < 1000 ? n + ' B' : (n / 1000).toFixed(2) + ' kB';
}
function limit(n, unit) {
  return bytes(n) + (unit === 'gzip' ? ' gzip' : '');
}
function size(item, original) {
  if (state.unit === 'gzip') return original ? item.originalGzip : (item.transformedGzip != null ? item.transformedGzip : item.gzip);
  return original ? item.originalSize : (item.transformedSize != null ? item.transformedSize : item.size);
}
function label(part) {
  var text = [part.layer && '@layer ' + part.layer, part.media && '@media ' + part.media].filter(Boolean).join(' × ');
  return text + (part.chunk ? ' (' + part.chunk[0] + '/' + part.chunk[1] + ')' : '');
}
function matches(part) {
  if (!part.media) return true;
  if (!part.match) return false;
  var key = state.type + '-' + state.scheme;
  // Reports of older builds have no touch ranges: the mouse ones are close enough.
  var ranges = (state.type === 'screen' && state.pointer === 'touch' && part.match[key + '-touch']) || part.match[key] || [];
  for (var i = 0; i < ranges.length; i++) {
    if (state.width >= ranges[i][0] && (ranges[i][1] === null || state.width <= ranges[i][1])) return true;
  }
  return false;
}
/** loaded | link (downloaded, low priority) | off | unknown */
function status(part) {
  var match = matches(part);
  if (part.strategy === 'link') return match ? 'loaded' : 'link';
  if (match) return 'loaded';
  return part.unknownMedia ? 'unknown' : 'off';
}
/** blocking (applied before the first paint) | after (applied by the loader, maybe after it) | null */
function phase(part) {
  var s = status(part);
  if (s !== 'loaded') return null;
  if (part.strategy === 'blocking' || part.strategy === 'link' || (part.strategy === 'js' && part.renderBlocking)) return 'blocking';
  return 'after';
}
function strategyLabel(part) {
  return [part.strategy, part.renderBlocking && 'render-blocking', part.preload && 'preload'].filter(Boolean).join(' + ');
}
var AUTO_TEXT = {
  'interaction-only': 'auto: every rule needs :hover, :focus-visible or :active, so it cannot change the first paint',
  layout: 'auto: some rules apply without interaction, so the part holds the first paint',
};
var STATUS_TEXT = {
  loaded: 'loaded at this width',
  link: 'downloaded at low priority, does not apply',
  off: 'not loaded at this width',
  unknown: 'the browser decides (unknown media feature)',
};
var STRATEGY_TEXT = {
  js: 'inserted by the loader when the media query matches, applied after the first paint',
  'js + render-blocking': 'inserted by the loader when the media query matches, holds the first paint while the page loads',
  link: '<link media>: always downloaded, render-blocking only when it matches',
  blocking: 'render-blocking <link>, next to the source file',
  async: 'inserted by the loader right away, not render-blocking',
  idle: 'inserted by the loader when the browser is idle',
};

function totals(report) {
  var t = { original: 0, source: 0, loaded: 0, link: 0, off: 0, blocking: 0, after: 0 };
  report.files.forEach(function (file) {
    if (file.async) return;
    t.original += size(file, true);
    t.source += size(file);
    file.parts.forEach(function (part) {
      var s = status(part);
      t[s === 'unknown' ? 'off' : s] += size(part);
      var p = phase(part);
      if (p) t[p] += size(part);
    });
  });
  t.all = t.source + t.loaded + t.link + t.off;
  t.downloaded = t.source + t.loaded + t.link;
  t.blocking += t.source;
  return t;
}

function current() {
  return state.view === 'build' ? state.build : (state.preview && state.preview.report);
}

function renderHeader() {
  var build = state.build;
  $('view-preview').setAttribute('aria-pressed', String(state.view === 'preview'));
  $('view-build').setAttribute('aria-pressed', String(state.view === 'build'));
  $('view-build').disabled = !build;
  $('view-build').textContent = build ? 'Last production build, ' + new Date(build.date).toLocaleString() : 'No production build yet';
  $('refresh').disabled = state.loading;
  $('refresh').textContent = state.loading ? 'Refreshing…' : 'Refresh';
  ['size', 'gzip'].forEach(function (unit) { $('unit-' + unit).setAttribute('aria-pressed', String(state.unit === unit)); });
  ['screen', 'print'].forEach(function (type) { $('type-' + type).setAttribute('aria-pressed', String(state.type === type)); });
  ['light', 'dark'].forEach(function (scheme) { $('scheme-' + scheme).setAttribute('aria-pressed', String(state.scheme === scheme)); });
  ['mouse', 'touch'].forEach(function (pointer) { $('pointer-' + pointer).setAttribute('aria-pressed', String(state.pointer === pointer)); });
}

function renderViewport(report) {
  var t = totals(report);
  var pct = function (n) { return t.all ? (n / t.all * 100) : 0; };
  var saved = t.original ? Math.round((1 - t.downloaded / t.original) * 100) : 0;
  return '<div class="total">' + esc(state.width) + 'px ' + esc(state.type) + (state.type === 'screen' && state.pointer === 'touch' ? ', touch' : '') + (state.scheme === 'dark' ? ', dark' : '') +
    ': ' + bytes(t.source + t.loaded) + ' applied' + (t.link ? ' + ' + bytes(t.link) + ' downloaded at low priority' : '') + '</div>' +
    '<div id="phases" title="Render-blocking: source files, blocking / matching link parts, matching js parts with renderBlocking. After the first paint: js parts without renderBlocking, async / idle parts (a layout shift risk).">' +
    bytes(t.blocking) + ' render-blocking, ' + bytes(t.after) + ' applied after the first paint</div>' +
    '<div class="muted">' + bytes(t.downloaded) + ' downloaded of ' + bytes(t.all) + ' (app CSS: ' + bytes(t.original) + ' without splitting' +
    (saved > 0 ? ', ' + saved + '% less' : '') + '). CSS of pages and lazy components is not counted: it loads with them.</div>' +
    '<div class="bar" title="source files, loaded parts, parts downloaded at low priority, parts not loaded">' +
    '<span class="c-source" style="width:' + pct(t.source) + '%"></span>' +
    '<span class="c-loaded" style="width:' + pct(t.loaded) + '%"></span>' +
    '<span class="c-link" style="width:' + pct(t.link) + '%"></span>' +
    '<span class="c-off" style="width:' + pct(t.off) + '%"></span></div>' +
    '<div class="legend small muted"><span><i class="c-source"></i>source files ' + bytes(t.source) + '</span>' +
    '<span><i class="c-loaded"></i>parts loaded ' + bytes(t.loaded) + '</span>' +
    '<span><i class="c-link"></i>&lt;link media&gt; not matching ' + bytes(t.link) + '</span>' +
    '<span><i class="c-off"></i>not loaded ' + bytes(t.off) + '</span></div>';
}

function renderParts(file) {
  if (!file.parts.length) return '<p class="muted small">Nothing is moved out of this file.</p>';
  var rows = file.parts.map(function (part) {
    var s = status(part);
    return '<tr class="' + (s === 'off' ? 'off' : '') + '">' +
      '<td><span class="dot c-' + s + '" title="' + esc(STATUS_TEXT[s]) + '"></span>' + esc(label(part)) +
      (part.interleavedWith && part.interleavedWith.length ? '<div class="muted small">own file: interleaved with ' + esc(part.interleavedWith.join(', ')) + ' in the source</div>' : '') + '</td>' +
      '<td><span class="badge" title="' + esc(STRATEGY_TEXT[strategyLabel(part).replace(' + preload', '')] || '') + (part.preload ? ', preloaded from the server HTML' : '') + (part.auto ? '. ' + AUTO_TEXT[part.auto] : '') + '">' + esc(strategyLabel(part)) + (part.auto ? ' (auto)' : '') + '</span></td>' +
      '<td class="mono muted">' + esc(part.file.split('/').pop()) + '</td>' +
      '<td class="num">' + bytes(part.size) + '</td><td class="num">' + bytes(part.gzip) + '</td></tr>';
  }).join('');
  return '<table><thead><tr><th>Part</th><th>Strategy</th><th>File</th><th class="num">Size</th><th class="num">gzip</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

function renderFile(file, report) {
  var html = '<section class="card"><div class="file-head"><h2 class="mono">' + esc(file.file) + '</h2>' +
    (file.async ? '<span class="badge" title="CSS of a page, layout or lazy component: loaded with it">async</span>' : '') +
    '<span class="muted">' + bytes(state.unit === 'gzip' ? file.originalGzip : file.originalSize) + ' → ' + bytes(size(file)) + ' left in the file' +
    (state.unit === 'gzip' ? ' (gzip)' : '') + '</span></div>';
  if (file.inputs && file.inputs.length) {
    html += '<details class="small"><summary>' + file.inputs.length + ' dev module(s)</summary><ul class="plain mono">' +
      file.inputs.map(function (input) { return '<li>' + esc(input) + '</li>'; }).join('') + '</ul></details>';
  }
  html += '<h3>Parts</h3>' + renderParts(file);
  if (file.kept.length) {
    html += '<h3>Kept in the file (minSize)</h3><table><thead><tr><th>Part</th><th>Strategy</th><th>Reason</th></tr></thead><tbody>' +
      file.kept.map(function (part) {
        return '<tr><td>' + esc(label(part)) + '</td><td><span class="badge">' + esc(part.strategy) + '</span></td>' +
          '<td class="muted">' + limit(part.size, report.sizeUnit) + ' is smaller than minSize ' + limit(part.minSize, report.sizeUnit) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  if (file.forced && file.forced.length) {
    html += '<h3>Moved despite minSize</h3><table><thead><tr><th>Part</th><th>Strategy</th><th>Reason</th></tr></thead><tbody>' +
      file.forced.map(function (part) {
        return '<tr><td>' + esc(label(part)) + '</td><td><span class="badge">' + esc(part.strategy) + '</span></td>' +
          '<td class="muted">' + limit(part.size, report.sizeUnit) + ' is smaller than minSize ' + limit(part.minSize, report.sizeUnit) +
          ', but it used to override ' + esc(part.by.join(', ')) + ': left in the file, it would load before ' + (part.by.length > 1 ? 'them' : 'it') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  if (file.reordered && file.reordered.length) {
    html += '<h3>Order relaxed by orderCheck: &quot;selector&quot; (' + file.reordered.length + ' pair' + (file.reordered.length > 1 ? 's' : '') + ')</h3>' +
      '<p class="muted small">The default &quot;property&quot; check would have kept these parts in source order. Different classes of one element can still override each other across them.</p>' +
      '<ul class="plain warn mono">' + file.reordered.map(function (pair) { return '<li>' + esc(pair.earlier) + ' now loads after ' + esc(pair.later) + '</li>'; }).join('') + '</ul>';
  }
  if (file.layers.length) {
    html += '<h3>Cascade layers</h3><div class="chips">' + file.layers.map(function (layer) {
      return '<span class="badge mono" title="' + (layer.group ? 'extracted to layer.' + esc(layer.group) + '.*.css' : 'stays in the source file') + '">' +
        esc(layer.name) + (layer.group ? ' → ' + esc(layer.group) : ' (not extracted)') + '</span>';
    }).join('') + '</div>';
  }
  if (file.warnings.length) {
    html += '<h3>Warnings</h3><ul class="plain warn">' + file.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
  }
  if (file.conflicts.length) {
    html += '<h3>Cascade conflicts</h3><ul class="plain warn mono">' + file.conflicts.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>';
  }
  return html + '</section>';
}

function renderReport(report) {
  var exact = report.kind === 'build';
  var html = '<section class="card viewport">' +
    '<div class="viewport-row"><h2>Viewport</h2>' +
    (exact ? '<span class="badge exact">exact sizes</span>' : '<span class="badge estimate" title="Dev CSS minified with ' + esc(report.minifier || '?') + ', chunked from the dev module graph">estimated sizes</span>') +
    '<span class="spacer"></span><span class="muted small">' + (exact ? 'nuxt build, ' + new Date(report.date).toLocaleString() : 'dev preview, ' + new Date(report.date).toLocaleTimeString()) + '</span></div>' +
    '<div class="viewport-row"><input id="width" type="range" min="240" max="2560" step="1" value="' + state.width + '" aria-label="Viewport width">' +
    '<input id="width-number" type="number" min="0" max="10000" value="' + state.width + '" aria-label="Viewport width in px"> px ' +
    '<span class="segmented">' + [['375', 'Phone', 'touch'], ['768', 'Tablet', 'touch'], ['1280', 'Laptop', 'mouse'], ['1920', 'Desktop', 'mouse']].map(function (p) {
      return '<button data-width="' + p[0] + '" data-pointer="' + p[2] + '" title="' + p[0] + 'px, ' + p[2] + '">' + p[1] + '</button>';
    }).join('') + '</span></div>' +
    '<div id="viewport-total">' + renderViewport(report) + '</div></section>';

  if (!exact) {
    html += '<div class="notice small">Dev CSS is not chunked and minified like production CSS: sizes, and so <code>minSize</code> / <code>maxSize</code> decisions, are estimates. ' +
      'Run <code>nuxt build</code> for exact numbers, they show up here as the last production build.</div>';
  }
  if (report.errors && report.errors.length) {
    html += '<section class="card"><h2 class="warn">Not collected</h2><ul class="plain mono warn">' + report.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></section>';
  }
  var files = report.files.slice().sort(function (a, b) { return Number(a.async) - Number(b.async); });
  if (!files.length) html += '<div class="card empty">No CSS found. Open a page of the app, then refresh.</div>';
  html += files.map(function (file) { return renderFile(file, report); }).join('');
  if (report.skipped.length) {
    html += '<section class="card"><h2>Not split</h2><p class="muted small">CSS of pages, layouts and lazy components, left as it is (<code>asyncChunks: false</code>).</p><table><tbody>' +
      report.skipped.map(function (file) {
        return '<tr><td class="mono">' + esc(file.file) + '</td><td class="num">' + bytes(file.size) + '</td><td class="num">' + bytes(file.gzip) + ' gzip</td></tr>';
      }).join('') + '</tbody></table></section>';
  }
  html += '<details class="card"><summary>Options</summary><pre class="mono">' + esc(JSON.stringify(report.options, null, 2)) + '</pre></details>';
  return html;
}

function render() {
  renderHeader();
  var root = $('content');
  if (state.error) {
    root.innerHTML = '<div class="card warn"><h2>Could not load the data</h2><pre class="mono">' + esc(state.error) + '</pre></div>';
    return;
  }
  if (state.view === 'preview' && state.preview && state.preview.error) {
    root.innerHTML = '<div class="card warn"><h2>The preview failed</h2><pre class="mono">' + esc(state.preview.error) + '</pre></div>';
    return;
  }
  var report = current();
  if (!report) {
    root.innerHTML = '<div class="empty">' + (state.loading ? 'Collecting the dev CSS…' : 'No data.') + '</div>';
    return;
  }
  var active = document.activeElement && document.activeElement.id;
  root.innerHTML = renderReport(report);
  if (active && $(active)) $(active).focus();
}

function renderWidth() {
  var report = current();
  if (!report) return;
  $('viewport-total').innerHTML = renderViewport(report);
  $('width-number').value = state.width;
  $('width').value = state.width;
  // Status dots and rows only, the rest does not depend on the width.
  var cards = document.querySelectorAll('section.card .file-head');
  if (cards.length) {
    var files = report.files.slice().sort(function (a, b) { return Number(a.async) - Number(b.async); });
    var sections = document.querySelectorAll('#content > section.card:not(.viewport)');
    var index = 0;
    sections.forEach(function (section) {
      if (!section.querySelector('.file-head')) return;
      var file = files[index++];
      var table = section.querySelector('h3 + table, h3 + p');
      if (file && table) table.outerHTML = renderParts(file);
    });
  }
}

function getJson(url) {
  return fetch(url, { cache: 'no-store' }).then(function (res) {
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    return res.json();
  });
}

function load(force) {
  state.loading = true;
  render();
  return Promise.all([getJson('api/preview' + (force ? '?force' : '')), getJson('api/build'), getJson('api/version')])
    .then(function (results) {
      state.preview = results[0];
      state.build = results[1];
      state.versions = results[2];
      state.error = null;
      if (state.view === 'build' && !state.build) state.view = 'preview';
    })
    .catch(function (error) { state.error = error.message; })
    .then(function () { state.loading = false; render(); });
}

function poll() {
  if (document.visibilityState !== 'visible' || state.loading) return;
  getJson('api/version').then(function (versions) {
    var old = state.versions;
    if (state.error || !old || old.preview !== versions.preview || old.build !== versions.build) load(false);
  }).catch(function () {
    // The dev server restarts (nuxt.config change): try again on the next tick.
    state.versions = null;
  });
}

document.addEventListener('input', function (event) {
  if (event.target.id === 'width' || event.target.id === 'width-number') {
    var value = Number(event.target.value);
    if (!isFinite(value) || value < 0) return;
    state.width = Math.round(value);
    renderWidth();
  }
});
document.addEventListener('click', function (event) {
  var button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.width) {
    state.width = Number(button.dataset.width);
    // Phone and tablet presets switch to touch (hover: none), laptop and desktop to a mouse.
    state.pointer = button.dataset.pointer;
    renderHeader();
    renderWidth();
    return;
  }
  if (button.id === 'refresh') { load(true); return; }
  var id = button.id.split('-');
  if (id[0] === 'view') state.view = id[1];
  else if (id[0] === 'unit') state.unit = id[1];
  else if (id[0] === 'type') state.type = id[1];
  else if (id[0] === 'scheme') state.scheme = id[1];
  else if (id[0] === 'pointer') state.pointer = id[1];
  else return;
  render();
});

state.width = Math.min(2560, Math.max(240, window.parent && window.parent !== window ? 1280 : window.innerWidth));
load(false);
setInterval(poll, 2000);
`

export function renderPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CSS Splitter</title>
<link rel="icon" href="icon.svg">
<style>${STYLE}</style>
</head>
<body>
<header>
  <h1>CSS Splitter</h1>
  <span class="segmented">
    <button id="view-preview" aria-pressed="true" title="The dev CSS split with your options">Dev preview</button>
    <button id="view-build" aria-pressed="false" disabled>No production build yet</button>
  </span>
  <span class="spacer"></span>
  <span class="segmented" title="Media type">
    <button id="type-screen" aria-pressed="true">screen</button>
    <button id="type-print" aria-pressed="false">print</button>
  </span>
  <span class="segmented" title="Primary pointer: hover / pointer media features">
    <button id="pointer-mouse" aria-pressed="true">mouse</button>
    <button id="pointer-touch" aria-pressed="false">touch</button>
  </span>
  <span class="segmented" title="prefers-color-scheme">
    <button id="scheme-light" aria-pressed="true">light</button>
    <button id="scheme-dark" aria-pressed="false">dark</button>
  </span>
  <span class="segmented" title="Sizes in the viewport summary">
    <button id="unit-size" aria-pressed="true">bytes</button>
    <button id="unit-gzip" aria-pressed="false">gzip</button>
  </span>
  <button id="refresh">Refresh</button>
</header>
<main id="content"><div class="empty">Collecting the dev CSS…</div></main>
<script>${SCRIPT}</script>
</body>
</html>
`
}
