'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('..');
const { Head } = api;

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(error.stack || error);
  }
}

console.log('\n▸ Public API coverage');

test('page options and renderFromJSON overloads', () => {
  const minimal = api.page('Minimal', { lang: 'fr', viewport: false, resetCss: false });
  const minimalHtml = minimal.render();
  assert(minimalHtml.includes('<html lang="fr">'));
  assert(!minimalHtml.includes('name="viewport"'));
  assert(!minimalHtml.includes('box-sizing:border-box'));

  const withSetup = api.renderFromJSON(
    { title: 'JSON', body: { tag: 'p', text: 'body' } },
    (doc) => doc.p('setup')
  );
  assert(withSetup.includes('<title>JSON</title>'));
  assert(withSetup.includes('body'));
  assert(withSetup.includes('setup'));

  const withOptions = api.renderJSON(
    { body: { tag: 'p', text: 'cached' } },
    { nonce: 'json-nonce' }
  );
  assert(withOptions.includes('cached'));
});

/** Retrying a rejected list must produce only the corrected rows. */
test('invalid tbody list leaves no partial rows or callbacks on retry', () => {
  const doc = new api.Document();
  doc.states({ rows: [{ id: 1 }, { id: 2 }] });
  const table = doc.table();
  const options = { containerTag: 'tbody', key: 'id' };
  const callbacks = doc._callbackSources.length;

  assert.throws(() => table.liveList('rows', row => ({
    tag: row.id === 1 ? 'tr' : 'div',
    children: [{ tag: 'td', text: row.id }],
  }), options), /tbody item must be a tr/);
  assert.strictEqual(table.children.length, 0);
  assert.strictEqual(doc._callbackSources.length, callbacks);

  table.liveList('rows', row => ({
    tag: 'tr',
    children: [{ tag: 'td', text: row.id }],
  }), options);
  assert.match(doc.render(), /<table><tbody[^>]*><tr><td>1<\/td><\/tr><tr><td>2<\/td><\/tr><\/tbody><\/table>/);
});

/** Even an unused empty row must serialize before list registration. */
test('unserializable empty content leaves a reactive table safe to retry', () => {
  const doc = new api.Document();
  doc.states({ rows: [{ id: 1 }] });
  const table = doc.table();
  const options = { containerTag: 'tbody', key: 'id' };
  const empty = { tag: 'tr', children: [{ tag: 'td', text: 0n }] };
  const scripts = doc._inlineScripts.length;
  const callbacks = doc._callbackSources.length;

  assert.throws(() => table.liveList('rows', () => ({ tag: 'tr' }), { ...options, empty }), TypeError);
  assert.strictEqual(table.children.length, 0);
  assert.strictEqual(doc._callbackSources.length, callbacks);
  assert.strictEqual(doc._inlineScripts.length, scripts);

  table.liveList('rows', () => ({ tag: 'tr' }), options);
  assert.strictEqual(doc._callbackSources.length, callbacks + 1);
  assert.match(doc.render(), /<table><tbody[^>]*><tr><\/tr><\/tbody><\/table>/);
});

test('bulkRows matches ordinary escaped table markup and rejects a broken batch', () => {
  const { Document } = require('..');
  const values = ['A & B', '<tag> "quoted"'];
  const regular = new Document();
  const bulk = new Document();
  const regularBody = regular.create('table').create('tbody');
  const bulkBody = bulk.create('table').create('tbody');
  for (const value of values) regularBody.create('tr').create('td').text(value);

  assert.strictEqual(bulkBody.bulkRows(values, value => ({
    tag: 'tr', children: [{ tag: 'td', text: value }],
  })), bulkBody);
  assert.strictEqual(bulkBody.html(), regularBody.html());

  const previous = bulkBody.html();
  const failure = new Error('row unavailable');
  assert.throws(() => bulkBody.bulkRows(values, (value, index) => {
    if (index) throw failure;
    return { tag: 'tr', children: [{ tag: 'td', text: value }] };
  }), error => error.cause === failure);
  assert.strictEqual(bulkBody.html(), previous, 'no rows are appended on a failed batch');
});

test('Document aliases, head helpers, fragments, output, and save', () => {
  const doc = new api.Document();
  doc.meta('description', 'api audit')
    .charset('ISO-8859-1')
    .favicon('/icon.svg', 'image/svg+xml')
    .addStyle('body{margin:0}')
    .defineClass('notice', { color: 'red' })
    .defineClass('.raw-selector', { display: 'block' }, true);

  const created = doc.createElement('section');
  created.create('span').textContent = 'setter';
  doc.child('p').text('child alias');

  const fragmentSource = doc.create('aside').css({ color: 'blue' }).text('fragment');
  const fragment = fragmentSource.renderFragment();
  const stamped = new api.Document().stamp(fragment).stamp(null);
  assert(stamped.render().includes('fragment'));

  const html = doc.render();
  assert.strictEqual(doc.output(), html);
  assert(html.includes('charset="ISO-8859-1"'));
  assert(html.includes('rel="icon"'));
  assert(html.includes('setter'));
  assert(html.includes('child alias'));
  assert(html.includes('.raw-selector{display:block;}'));

  const savePath = path.join(os.tmpdir(), `buildhtml-public-api-${process.pid}-${Date.now()}.html`);
  try {
    const saved = new api.Document();
    saved.h1().text('saved');
    saved.save(savePath);
    assert(fs.readFileSync(savePath, 'utf8').includes('saved'));
  } finally {
    if (fs.existsSync(savePath)) fs.unlinkSync(savePath);
  }
});

test('Head methods render metadata, raw links, scripts, and styles', () => {
  const head = new Head();
  head.setTitle('Title')
    .setCharset('UTF-16')
    .setNonce('head-nonce')
    .addMeta({ name: 'description', content: 'Head test' })
    .addLink('/site.css')
    .addRawLink('<link rel="alternate" href="/feed">')
    .addStyle('body{color:red}')
    .addScript('/site.js')
    .globalCss('main', { display: 'grid' })
    .addClass('card', { padding: '1rem' });
  assert.strictEqual(head.hasStyles(), true);
  const html = head.render();
  assert(html.includes('charset="UTF-16"'));
  assert(html.includes('rel="alternate"'));
  assert(html.includes('nonce="head-nonce"'));
  assert(html.includes('/site.js'));
});

test('Element aliases and attribute shortcuts preserve expected values', () => {
  const doc = new api.Document();
  const parent = doc.div();
  const child = parent.create('a')
    .attribute('data-alias', 'yes')
    .href('/path')
    .src('/asset')
    .role('button')
    .target('_blank')
    .rel('noopener')
    .alt('alt text')
    .width(100)
    .height(50)
    .autocomplete()
    .selected()
    .disabled(false)
    .hidden(false);
  child.append('safe <text>').append(null).appendUnsafe('<strong>trusted</strong>');
  child.textContent = 'replaced';
  assert.strictEqual(child.attrs['data-alias'], 'yes');
  assert.strictEqual(child.attrs.autocomplete, 'off');
  assert.strictEqual(child.attrs.selected, 'selected');
  assert(!('disabled' in child.attrs));
  assert(!('hidden' in child.attrs));
  assert(child.html().includes('replaced'));
});

test('boolean attribute shortcuts can both enable and disable attributes', () => {
  const input = new api.Document().input();
  const methods = ['required', 'readonly', 'autofocus', 'multiple', 'checked', 'selected'];
  for (const method of methods) {
    input[method](true);
    assert(method in input.attrs, `${method}(true) should add the attribute`);
    input[method](false);
    assert(!(method in input.attrs), `${method}(false) should remove the attribute`);
  }
});

test('every event shortcut maps to its browser event', () => {
  const doc = new api.Document();
  const el = doc.button('events');
  const shortcuts = {
    onClick: 'click', onChange: 'change', onInput: 'input', onSubmit: 'submit',
    onKeydown: 'keydown', onKeyup: 'keyup', onKeypress: 'keypress', onFocus: 'focus',
    onBlur: 'blur', onMouseenter: 'mouseenter', onMouseleave: 'mouseleave',
    onMousedown: 'mousedown', onMouseup: 'mouseup', onMousemove: 'mousemove',
    onDblclick: 'dblclick', onContextmenu: 'contextmenu', onScroll: 'scroll',
    onLoad: 'load', onError: 'error', onDragstart: 'dragstart', onDragend: 'dragend',
    onDragover: 'dragover', onDrop: 'drop', onTouchstart: 'touchstart',
    onTouchend: 'touchend', onTouchmove: 'touchmove'
  };
  for (const [method, event] of Object.entries(shortcuts)) {
    el[method](function () {});
    assert.strictEqual(el.events.at(-1).event, event, `${method} should register ${event}`);
  }
  assert(doc.render().includes('addEventListener'));
});

test('event runtime passes state and element arguments and reports sync and async failures', () => {
  const doc = new api.Document();
  doc.states({ count: 0 });
  doc.button('events').onClick(function (event, state, element) {
    state.count += element === this && event ? 1 : 0;
  });
  const html = doc.render();
  assert(html.includes('fn.call(el,event,window.State,el,undefined)'));
  assert(html.includes('result.catch(function(error)'));
  assert(html.includes('type:"event:click"'));
});

test('event and binding contexts are serialized without server closures', () => {
  const doc = new api.Document();
  doc.states({ active: 'projects' });
  doc.button('Open').onClick(function (event, state, element, context) {
    state.active = context.page;
  }, { page: 'settings' });
  doc.section('Projects').bindShow('active', function (value, state, context) {
    return value === context.page;
  }, { page: 'projects' });

  const html = doc.render();
  assert(html.includes('fn.call(el,event,window.State,el,{"page":"settings"})'));
  assert(html.includes('(val,window.State,{"page":"projects"})'));
});

test('component registry list, unregister, and clear are consistent', () => {
  api.components.clear();
  api.components.register('AuditOne', (el) => el.text('one'));
  api.components.register('AuditTwo', (el) => el.text('two'));
  assert.deepStrictEqual(api.components.list().sort(), ['AuditOne', 'AuditTwo']);
  assert.strictEqual(api.components.has('AuditOne'), true);
  api.components.unregister('AuditOne');
  assert.strictEqual(api.components.has('AuditOne'), false);
  api.components.clear();
  assert.deepStrictEqual(api.components.list(), []);
});

test('Element.use builds an inline component below its parent', () => {
  const doc = new api.Document();
  const parent = doc.main();
  const component = parent.use((el, props) => {
    el.addClass('inline-component').text(props.label);
  }, { label: 'nested inline component' }, 'article');
  assert.strictEqual(component.parent(), parent);
  const html = doc.render();
  assert(html.includes('<article'));
  assert(html.includes('inline-component'));
  assert(html.includes('nested inline component'));
});

test('create aliases return chainable body and nested elements', () => {
  const doc = new api.Document();
  const first = doc.create('section').id('created');
  const second = doc.createElement('article').id('created-alias');
  const third = doc.child('aside').id('child-alias');
  const nestedCreate = first.create('custom-status').text('Ready');
  const nestedChild = first.child('strong').text('Nested');
  assert.strictEqual(doc.body[0], first);
  assert.strictEqual(doc.body[1], second);
  assert.strictEqual(doc.body[2], third);
  assert.strictEqual(nestedCreate.parent(), first);
  assert.strictEqual(nestedChild.parent(), first);
  const html = doc.render();
  assert(html.includes('<custom-status>Ready</custom-status>'));
  assert(html.includes('<strong>Nested</strong>'));
});

test('configure validates values and Metrics reports and resets samples', () => {
  const original = { ...api.CONFIG };
  const warn = console.warn;
  try {
    console.warn = () => {};
    api.configure({ enableMetrics: true, cacheLimit: 7, unknown: true, poolSize: 'bad' });
    assert.strictEqual(api.CONFIG.cacheLimit, 7);
    assert.strictEqual(api.CONFIG.poolSize, original.poolSize);

    const metrics = new api.Metrics();
    metrics.increment('requests', 2);
    metrics.timing('render', 10);
    metrics.timing('render', 30);
    const stats = metrics.getStats();
    assert.strictEqual(stats.counters.requests, 2);
    assert.strictEqual(stats.timings.render.count, 2);
    assert.strictEqual(stats.timings.render.avg, 20);
    assert.strictEqual(stats.timings.render.p50, 30);
    metrics.reset();
    assert.deepStrictEqual(metrics.getStats(), { counters: {}, timings: {} });
  } finally {
    console.warn = warn;
    api.configure(original);
  }
});

test('optional object and array parameters tolerate null', () => {
  // A `= {}` default only applies to undefined. Passing null — which is what a
  // config loaded from JSON or a database yields — reached the property reads
  // and threw. These helpers are chainable everywhere else in the API.
  const doc = new api.Document();
  doc.states({ view: 'a', page: '/', panel: 'p' });

  assert.doesNotThrow(() => doc.hashRouter(null), 'hashRouter(null)');
  assert.doesNotThrow(() => doc.historyRouter(null), 'historyRouter(null)');
  assert.doesNotThrow(() => doc.views(null), 'views(null)');
  assert.doesNotThrow(() => doc.divider(null), 'divider(null)');
  assert.doesNotThrow(() => doc.flex([], null), 'flex(items, null)');
  assert.doesNotThrow(() => doc.dataTable(['A'], [['1']], null), 'dataTable(headers, rows, null)');
  assert.doesNotThrow(() => doc.div().transition(null), 'transition(null)');
  assert.doesNotThrow(() => doc.div().animate('spin', null), 'animate(name, null)');
  assert.doesNotThrow(() => doc.cssVar(null, 'x'), 'cssVar(null)');
  assert.doesNotThrow(() => doc.cssVar(undefined), 'cssVar() with no arguments');

  // Data parameters accept a missing or wrong-typed collection without throwing,
  // matching each()/when()/setAttrs() which already guard.
  assert.doesNotThrow(() => doc.list(null), 'list(null)');
  assert.doesNotThrow(() => doc.list(undefined), 'list(undefined)');
  assert.doesNotThrow(() => doc.dataTable(null, null), 'dataTable(null, null)');
  assert.doesNotThrow(() => doc.select(null), 'select(null)');
  assert.doesNotThrow(() => doc.radio('n', null), 'radio(name, null)');
  assert.doesNotThrow(() => doc.columns(2, null), 'columns(count, null)');

  // Guarding the collection is not enough: a null entry *inside* it still
  // reached the property reads. grid/flex/list already tolerate one, so these
  // were the outliers. A nullish entry is skipped rather than rendered.
  assert.doesNotThrow(() => doc.select([null, undefined]), 'select([null, undefined])');
  assert.doesNotThrow(() => doc.radio('n', [null, undefined]), 'radio(name, [null, undefined])');
  assert.doesNotThrow(() => doc.dataTable(null, [null]), 'dataTable(null, [null])');
  assert.doesNotThrow(() => doc.dataTable(['a'], [null]), 'dataTable(headers, [null])');
  assert.doesNotThrow(
    () => doc.dataTable(null, [null], { autoHeaders: true }),
    'dataTable(null, [null], { autoHeaders: true })'
  );

  // A truthy non-array `headers` reached the row loop: numbers and objects threw
  // "keys is not iterable", and a string spread into one column per character,
  // which is silently wrong output rather than a failure.
  assert.doesNotThrow(() => doc.dataTable(-1, [{ a: 1 }]), 'dataTable(number, objectRows)');
  assert.doesNotThrow(() => doc.dataTable({}, [{ a: 1 }]), 'dataTable(object, objectRows)');
  assert.doesNotThrow(() => doc.dataTable(true, [{ a: 1 }]), 'dataTable(true, objectRows)');
  assert.strictEqual(
    new api.Document().dataTable('ab', [{ a: '1' }]).html(),
    '<table><tbody><tr><td>1</td></tr></tbody></table>',
    'a string headers value is ignored, not spread into one column per character'
  );

  const skipped = new api.Document();
  assert.strictEqual(
    skipped.select([null, { value: 'a', text: 'A' }]).html(),
    '<select><option value="a">A</option></select>',
    'a nullish option is skipped, not rendered as an empty <option>'
  );

  // A primitive option used to fall through the object property reads and emit
  // <option></option> — no value, no label, and no error.
  assert.strictEqual(
    skipped.select(['uk', 'fr']).html(),
    '<select><option value="uk">uk</option><option value="fr">fr</option></select>',
    'a string option becomes its own value and label'
  );
  assert.strictEqual(
    skipped.select([1, 2]).html(),
    '<select><option value="1">1</option><option value="2">2</option></select>',
    'a numeric option is stringified'
  );
  assert.strictEqual(
    skipped.select(['uk', { value: 'fr', text: 'France' }]).html(),
    '<select><option value="uk">uk</option><option value="fr">France</option></select>',
    'string and object options mix'
  );
  assert.strictEqual(
    skipped.select(['<script>x</script>']).html(),
    '<select><option value="&lt;script&gt;x&lt;/script&gt;">&lt;script&gt;x&lt;/script&gt;</option></select>',
    'a string option is escaped in both the value and the label'
  );
  assert.strictEqual(
    skipped.radio('n', [null]).html(),
    '<div></div>',
    'a nullish radio option is skipped'
  );
  assert.strictEqual(
    skipped.dataTable(['a'], [null, { a: '1' }]).html(),
    '<table><thead><tr><th>a</th></tr></thead><tbody><tr></tr><tr><td>1</td></tr></tbody></table>',
    'a null row yields an empty <tr>, matching how undefined already behaved'
  );

  // Primitives in the declarative builder render as text instead of throwing on
  // the `'if' in def` check.
  const built = new api.Document();
  assert.doesNotThrow(() => built.div().build(42), 'build(number)');
  assert.doesNotThrow(() => built.div().build(false), 'build(boolean)');
  assert(built.render().includes('42'), 'a numeric definition renders as text');

  assert(doc.render().startsWith('<!DOCTYPE html>'), 'the document still renders after all of it');
});

test('configure rejects numbers that would uncap the pool and cache', () => {
  const original = { ...api.CONFIG };
  const warn = console.warn;
  const warnings = [];
  try {
    console.warn = message => warnings.push(message);
    // NaN and Infinity are typeof "number"; every size guard is a >= comparison,
    // so accepting them would let the pool and response cache grow without bound.
    api.configure({ poolSize: NaN, cacheLimit: Infinity, maxEventFnSize: -1 });
    assert.strictEqual(api.CONFIG.poolSize, original.poolSize);
    assert.strictEqual(api.CONFIG.cacheLimit, original.cacheLimit);
    assert.strictEqual(api.CONFIG.maxEventFnSize, original.maxEventFnSize);
    assert.strictEqual(warnings.length, 3);
    assert(warnings.every(message => message.includes('finite number >= 0')));

    api.configure({ cacheLimit: 7, poolSize: 0 });
    assert.strictEqual(api.CONFIG.cacheLimit, 7);
    assert.strictEqual(api.CONFIG.poolSize, 0);
  } finally {
    console.warn = warn;
    api.configure(original);
  }
});

test('metrics singleton follows configure({ enableMetrics })', () => {
  const original = { ...api.CONFIG };
  try {
    api.configure({ enableMetrics: false });
    api.metrics.reset();
    assert.strictEqual(api.metrics.enabled, false);
    api.metrics.increment('probe');
    assert.deepStrictEqual(api.metrics.getStats().counters, {});

    api.configure({ enableMetrics: true });
    assert.strictEqual(api.metrics.enabled, true);
    api.metrics.increment('probe');
    assert.strictEqual(api.metrics.getStats().counters.probe, 1);
  } finally {
    api.metrics.reset();
    api.configure(original);
  }
});

test('configure rejects a mode that is neither dev nor prod', () => {
  const original = { ...api.CONFIG };
  const warn = console.warn;
  const warnings = [];
  try {
    console.warn = message => warnings.push(message);
    api.configure({ mode: 'prod' });
    api.configure({ mode: 'production' });
    assert.strictEqual(api.CONFIG.mode, 'prod');
    api.configure({ mode: 'nonsense' });
    assert.strictEqual(api.CONFIG.mode, 'prod');
    assert.strictEqual(warnings.length, 2);
    assert(warnings.every(message => message.includes('must be "dev" or "prod"')));

    api.configure({ mode: 'dev' });
    assert.strictEqual(api.CONFIG.mode, 'dev');
  } finally {
    console.warn = warn;
    api.configure(original);
  }
});

test('validate warns when render already cleared the body', () => {
  const doc = new api.Document();
  doc.div('one').id('shared');
  doc.div('two').id('shared');
  assert.strictEqual(doc.validate().valid, false);

  doc.render();
  const afterRender = doc.validate();
  assert.deepStrictEqual(afterRender.warnings.map(issue => issue.code), ['W_VALIDATE_AFTER_RENDER']);
});

test('renderFragment warns that hydration is not included', () => {
  const original = { ...api.CONFIG };
  const warn = console.warn;
  const warnings = [];
  try {
    console.warn = message => warnings.push(message);
    api.configure({ mode: 'dev' });

    const doc = new api.Document();
    doc.states({ count: 0 });
    const nav = doc.div();
    nav.button('Go').onClick(function () { State.count++; });
    const fragment = nav.renderFragment();
    assert(fragment.html.includes('<button'));
    assert.strictEqual(warnings.length, 1);
    assert(warnings[0].includes('renderFragment()'));

    warnings.length = 0;
    new api.Document().div().text('static').renderFragment();
    assert.deepStrictEqual(warnings, []);
  } finally {
    console.warn = warn;
    api.configure(original);
  }
});

test('healthCheck and resetPools expose stable operational state', () => {
  const health = api.healthCheck();
  assert.strictEqual(health.status, 'ok');
  assert.strictEqual(typeof health.timestamp, 'number');
  assert.strictEqual(typeof health.stats.cache.size, 'number');
  api.resetPools();
  const stats = api.getCacheStats();
  assert.strictEqual(stats.pools.elements, 0);
  assert.strictEqual(stats.pools.arrays, 0);
});

test('views initializes state once and compiles safe view management', () => {
  const doc = new api.Document();
  doc.state('panel', 'existing');
  doc.views({ stateKey: 'panel', default: 'ignored', navigation: '.tabs', viewSelector: '.panel', activeClass: 'current' });
  assert.strictEqual(doc._globalState.panel, 'existing');
  assert.strictEqual(typeof api.compileViews, 'function');
  const html = doc.render();
  assert(html.includes('navSelector=".tabs"'));
  assert(html.includes('viewSelector=".panel"'));
  assert(html.includes('activeClass="current"'));
});

test('textarea shortcut applies attributes', () => {
  const doc = new api.Document();
  doc.textarea({ name: 'notes', rows: 4 }).text('hello');
  const html = doc.render();
  assert(html.includes('<textarea'));
  assert(html.includes('name="notes"'));
  assert(html.includes('rows="4"'));
  assert(html.includes('hello'));
});

test('container and text tag shortcuts accept text consistently', () => {
  const doc = new api.Document();
  const main = doc.main('Dashboard');
  main.div('82%');
  main.span('Active');
  main.h1('Overview');
  main.strong('Important');
  main.small('Updated now');
  main.label('Email');
  main.ol('Steps');
  const table = main.table();
  table.caption('Monthly totals');
  table.thead((head) => head.tr((row) => row.th('Month')));
  table.tbody((body) => body.tr((row) => row.td('August')));
  table.tfoot((foot) => foot.tr((row) => row.td('Total')));

  const html = doc.render();
  for (const text of ['Dashboard', '82%', 'Active', 'Overview', 'Important', 'Updated now', 'Email', 'Month', 'August', 'Steps', 'Monthly totals', 'Total']) {
    assert(html.includes(text), `rendered output should include ${text}`);
  }
});

test('container shortcuts accept setup callbacks on Document and Element', () => {
  const doc = new api.Document();
  const section = doc.section((root) => {
    root.h2('Projects');
    root.p('Four projects are active.');
  });
  section.div((card) => card.span('Ready'));

  const html = doc.render();
  assert(html.includes('<h2>Projects</h2>'));
  assert(html.includes('<p>Four projects are active.</p>'));
  assert(html.includes('<span>Ready</span>'));
});

test('tag shortcuts warn about ignored extra arguments only in development', () => {
  const original = { ...api.CONFIG };
  const originalWarn = console.warn;
  const warnings = [];
  try {
    console.warn = message => warnings.push(message);
    api.configure({ mode: 'dev' });
    const doc = new api.Document();
    doc.h1('Title', 'ignored');
    doc.img('/image.png', 'Alt', 'ignored');
    doc.a('/help', 'Help', 'ignored');
    doc.button('Save', 'ignored');
    doc.input('text', {}, 'ignored');
    doc.textarea({}, 'ignored');
    doc.select([], {}, 'ignored');
    doc.p().br('ignored');
    doc.hr('ignored');
    assert.deepStrictEqual(warnings.map(message => /\] (\w+)\(\)/.exec(message)?.[1]), [
      'h1', 'img', 'a', 'button', 'input', 'textarea', 'select', 'br', 'hr',
    ]);
    assert(warnings.every(message => message.includes('[BuildHTML W_SHORTCUT_ARGUMENT]')));
    warnings.length = 0;
    api.configure({ mode: 'prod' });
    doc.h2('Title', 'ignored');
    doc.button('Save', 'ignored');
    assert.deepStrictEqual(warnings, []);
  } finally {
    console.warn = originalWarn;
    api.configure(original);
  }
});

test('validate reports duplicate ids as errors without mutating the document', () => {
  const doc = new api.Document();
  doc.bodyId('shared');
  doc.div('one').id('shared');
  doc.span('two').id('shared');
  const before = doc.elementCount();

  const result = doc.validate();
  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.errors.length, 2);
  assert(result.errors.every((issue) => issue.code === 'E_DUPLICATE_ID'));
  assert.strictEqual(doc.elementCount(), before);
});

test('validate reports accessibility and undeclared-state warnings', () => {
  const doc = new api.Document();
  doc.h1();
  doc.button();
  doc.create('img');
  doc.label('Email').for('missing-email');
  doc.span().bind('missingState', (value) => value);

  const result = doc.validate();
  assert.strictEqual(result.valid, true);
  assert.deepStrictEqual(
    new Set(result.warnings.map((issue) => issue.code)),
    new Set(['W_EMPTY_HEADING', 'W_EMPTY_BUTTON', 'W_IMAGE_ALT', 'W_LABEL_TARGET', 'W_UNDECLARED_STATE'])
  );
});

test('validate accepts labelled controls, decorative images, declared state, and named buttons', () => {
  const doc = new api.Document();
  doc.states({ email: '' });
  doc.label('Email').for('email');
  doc.input('email').id('email').bindInput('email');
  doc.img('/divider.svg', '');
  doc.button().aria({ label: 'Close' });

  assert.deepStrictEqual(doc.validate(), { valid: true, errors: [], warnings: [] });
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
