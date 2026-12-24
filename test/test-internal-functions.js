'use strict';

const assert = require('assert');
const {
  Document, TemplateParser, components, configure, CONFIG
} = require('..');
const { buildNodes } = require('../lib/builder');
const { minHTML, findFreeVariables } = require('../lib/utils');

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

console.log('\n▸ Internal function and branch coverage');

test('buildNodes handles arrays, single definitions, and skipped nodes', () => {
  const doc = new Document();
  const arrayResult = buildNodes(doc, [
    { tag: 'h1', text: 'one' },
    null,
    { tag: 'p', text: 'two' }
  ]);
  const singleResult = buildNodes(doc, { tag: 'aside', text: 'single' });
  assert.strictEqual(arrayResult.length, 2);
  assert.strictEqual(singleResult.length, 1);
  const html = doc.render();
  assert(html.includes('one'));
  assert(html.includes('two'));
  assert(html.includes('single'));
});

test('renderStream read callback is callable and stream remains consumable', () => {
  const doc = new Document();
  doc.p('stream body');
  const stream = doc.renderStream();
  stream._read(0);
  const chunks = [];
  let chunk;
  while ((chunk = stream.read()) !== null) chunks.push(chunk);
  assert(Buffer.concat(chunks).toString().includes('stream body'));
});

test('toJSON serializes oncreate callbacks', () => {
  const doc = new Document();
  doc.oncreate(function () { State.ready = true; });
  const json = doc.toJSON();
  assert.strictEqual(json.oncreateCallbacks.length, 1);
  assert(json.oncreateCallbacks[0].includes('State.ready'));
});

test('template compiler builds nested components', () => {
  components.clear();
  components.register('NestedAudit', (el, props) => {
    el.addClass('nested-audit').text(props.label);
  });
  try {
    const doc = new TemplateParser().compile([
      'section',
      '  @NestedAudit(label="inside")'
    ].join('\n'));
    const html = doc.render();
    assert(html.includes('<section>'));
    assert(html.includes('nested-audit'));
    assert(html.includes('inside'));
  } finally {
    components.clear();
  }
});

test('template deep resolution covers nested conditional branches in loops', () => {
  const source = [
    'ul',
    '  ?each user in users',
    '    ?if user.active',
    '      li',
    '        span "#{user.name}"',
    '    ?else',
    '      li',
    '        em "inactive #{user.name}"'
  ].join('\n');
  const html = new TemplateParser().compile(source, {
    users: [
      { name: 'Ada', active: true },
      { name: 'Lin', active: false }
    ]
  }).render();
  assert(html.includes('<span>Ada</span>'));
  assert(html.includes('<em>inactive Lin</em>'));
});

test('template deep resolver interpolates explicit false branches', () => {
  const parser = new TemplateParser();
  const resolved = parser._deepResolve({
    type: 'conditional',
    trueBranch: [{ type: 'element', text: '#{name} true' }],
    falseBranch: [{ type: 'element', text: '#{name} false' }]
  }, { name: 'Ada' });
  assert.strictEqual(resolved.trueBranch[0].text, 'Ada true');
  assert.strictEqual(resolved.falseBranch[0].text, 'Ada false');
});

test('template strict equality and inequality conditions trim operands', () => {
  const parser = new TemplateParser();
  const equal = parser.compile([
    '?if role === "admin"',
    '  p "allowed"'
  ].join('\n'), { role: 'admin' }).render();
  const unequal = parser.compile([
    '?if role !== "guest"',
    '  p "member"'
  ].join('\n'), { role: 'admin' }).render();
  assert(equal.includes('allowed'));
  assert(unequal.includes('member'));
});

test('minHTML preserves whitespace-sensitive element contents', () => {
  const originalMode = CONFIG.mode;
  try {
    configure({ mode: 'prod' });
    const source = [
      '<div>  outer  </div>',
      '<pre>  keep  pre\n spacing </pre>',
      '<code>  keep code  </code>',
      '<script>  keep script  </script>',
      '<style>  keep style  </style>',
      '<textarea>  keep textarea  </textarea>'
    ].join('  ');
    const html = minHTML(source);
    assert(html.includes('<pre>  keep  pre\n spacing </pre>'));
    assert(html.includes('<code>  keep code  </code>'));
    assert(html.includes('<script>  keep script  </script>'));
    assert(html.includes('<style>  keep style  </style>'));
    assert(html.includes('<textarea>  keep textarea  </textarea>'));
    assert(!html.includes('</div>  <pre>'));
  } finally {
    configure({ mode: originalMode });
  }
});

/** Compare local performance at the agreed inclusive limits. */
test('dashboard checks detect regressions at the boundary and reject incompatible results', () => {
  const { compare } = require('../benchmark/dashboard-baseline');
  const baseline = { profile: 'local', metrics: {
    'buffered req/s': 100, 'slow heap MiB': 100, 'browser p95 ms': 100,
  } };
  const sample = { profile: 'local', metrics: {
    'buffered req/s': 91, 'slow heap MiB': 114, 'browser p95 ms': 114,
  } };

  assert.deepStrictEqual(compare(baseline, sample), []);
  sample.metrics = { 'buffered req/s': 90, 'slow heap MiB': 115, 'browser p95 ms': 115 };
  assert.strictEqual(compare(baseline, sample).length, 3);
  baseline.metrics['buffered req/s'] = 19;
  sample.metrics['buffered req/s'] = 17.1;
  assert(compare(baseline, sample).includes('buffered req/s'), 'decimal rate exactly 10% lower fails');
  assert.throws(() => compare({ ...baseline, profile: 'other' }, sample), /profile/);
  assert.throws(() => compare({ ...baseline, metrics: {} }, sample), /metric/);
  sample.metrics['browser p95 ms'] = NaN;
  assert.throws(() => compare(baseline, sample), /metric/);
});

/** Plain cells and single-class cells should not need hashed collections. */
test('class and CSS indexes are lazy and stay independent across clones', () => {
  const doc = new Document();
  const cell = doc.create('td');
  assert.strictEqual(cell._cssRules.rules, null);
  assert.strictEqual(cell.cssText, '');
  assert.deepStrictEqual([...cell._cssRules.entries()], []);
  cell.addClass('ok ok').removeClass('missing');
  assert.strictEqual(cell._classSet, null);
  assert(cell.hasClass('ok'));

  const copy = cell.clone();
  copy.addClass('extra ok').removeClass('ok').addClass('extra');
  assert.deepStrictEqual(copy._classes, ['extra']);
  assert.deepStrictEqual(cell._classes, ['ok']);
  cell.removeClass('ok').css({ color: 'red' });
  assert(!cell.hasClass('ok'));
  assert.strictEqual(cell._cssRules.size, 1);
  assert.strictEqual(copy.cssText, '');
  doc.clear();
});

/** Descendants can fill the pool before their ancestors return from recursion. */
test('recycling nested elements respects the cap and releases document references', () => {
  const { pools, resetPools } = require('../lib/pools');
  const original = CONFIG.poolSize;
  try {
    configure({ poolSize: 1 });
    resetPools();
    const doc = new Document();
    doc.div().span().addClass('one two').css({ color: 'blue' });
    doc.render();
    assert.strictEqual(pools.elements.length, 1);
    const element = pools.elements[0];
    assert.strictEqual(element._document, null);
    assert.strictEqual(element._stateStore, null);
    assert.strictEqual(element._ridGen, null);

    const next = new Document();
    const reused = next.div();
    assert.strictEqual(reused, element);
    assert.strictEqual(reused._document, next);
    assert.strictEqual(reused.cssText, '');
    assert(!reused.hasClass('one'));
    assert(reused.id().attrs.id);
    next.clear();
  } finally {
    configure({ poolSize: original });
    resetPools();
  }
});

test('the element pool and response cache stay within their configured bounds', () => {
  const { pools, resetPools } = require('../lib/pools');
  const api = require('..');
  const original = { ...CONFIG };
  try {
    configure({ poolSize: 25, cacheLimit: 10 });
    resetPools();

    // The invariant, not the input validation: whatever the traffic, neither
    // store may exceed its limit. An uncapped guard is how a NaN limit leaked.
    let maxPool = 0;
    for (let i = 0; i < 500; i++) {
      const doc = new Document();
      doc.title('bounded ' + i);
      const wrapper = doc.div();
      for (let j = 0; j < 6; j++) wrapper.child('span').text('cell ' + j);
      doc.render();
      maxPool = Math.max(maxPool, pools.elements.length);
      assert(pools.elements.length <= CONFIG.poolSize,
        `pool ${pools.elements.length} exceeds poolSize ${CONFIG.poolSize} at iteration ${i}`);
    }
    assert(maxPool > 0, 'elements were actually pooled during the run');

    let maxCache = 0;
    for (let i = 0; i < 200; i++) {
      const doc = new Document({ cache: true, cacheKey: 'bound-key-' + i });
      doc.p('cached ' + i);
      doc.render();
      maxCache = Math.max(maxCache, api.responseCache.size);
      assert(api.responseCache.size <= CONFIG.cacheLimit,
        `cache ${api.responseCache.size} exceeds cacheLimit ${CONFIG.cacheLimit} at iteration ${i}`);
    }
    assert(maxCache === CONFIG.cacheLimit, 'cache actually filled to its limit before evicting');
  } finally {
    configure(original);
    resetPools();
    api.clearCache();
  }
});

test('documents built alternately never share a pooled element', () => {
  const { resetPools } = require('../lib/pools');
  try {
    resetPools();
    // Two generations: the second reuses objects recycled by the first, which is
    // when aliasing would show up as one document rendering another's content.
    for (let generation = 0; generation < 2; generation++) {
      const a = new Document();
      const b = new Document();
      const c = new Document();
      const rootA = a.div().addClass('doc-a');
      const rootB = b.div().addClass('doc-b');
      const rootC = c.div().addClass('doc-c');

      for (let i = 0; i < 15; i++) {
        rootA.child('span').text(`a${i}`);
        rootB.child('em').text(`b${i}`);
        rootC.child('strong').text(`c${i}`);
      }

      const htmlA = a.render();
      const htmlB = b.render();
      const htmlC = c.render();

      for (const [label, html, foreign] of [
        ['A', htmlA, ['b0', 'c0', 'doc-b', 'doc-c']],
        ['B', htmlB, ['a0', 'c0', 'doc-a', 'doc-c']],
        ['C', htmlC, ['a0', 'b0', 'doc-a', 'doc-b']],
      ]) {
        for (const alien of foreign) {
          assert(!html.includes(alien), `generation ${generation}: document ${label} leaked foreign content "${alien}"`);
        }
      }

      assert(htmlA.includes('<span>a14</span>'), `generation ${generation}: document A intact`);
      assert(htmlB.includes('<em>b14</em>'), `generation ${generation}: document B intact`);
      assert(htmlC.includes('<strong>c14</strong>'), `generation ${generation}: document C intact`);
      assert.strictEqual((htmlA.match(/<span>/g) || []).length, 15, 'A kept all its children');
      assert.strictEqual((htmlB.match(/<em>/g) || []).length, 15, 'B kept all its children');
      assert.strictEqual((htmlC.match(/<strong>/g) || []).length, 15, 'C kept all its children');
    }
  } finally {
    resetPools();
  }
});

test('LRUCache treats a zero limit as no caching', () => {
  const { LRUCache } = require('../lib/cache');
  const none = new LRUCache(0);
  none.set('a', 1);
  none.set('b', 2);
  assert.strictEqual(none.size, 0);
  assert.strictEqual(none.get('a'), null);

  const two = new LRUCache(2);
  two.set('a', 1); two.set('b', 2); two.set('c', 3);
  assert.strictEqual(two.size, 2);
  assert.strictEqual(two.has('a'), false, 'oldest entry evicted');
  assert.strictEqual(two.has('c'), true);
});

test('response cache bounds encoded bytes and expires entries', () => {
  const original = { ...CONFIG };
  const now = Date.now;
  try {
    let clock = 100;
    Date.now = () => clock;
    configure({ cacheLimit: 4, cacheTtlMs: 10, cacheMaxBytes: 5 });
    const cache = require('..').responseCache;
    cache.set('a', 'éé');
    cache.set('b', 'x');
    assert.strictEqual(cache.get('a'), 'éé');
    cache.set('c', 'z');
    assert.strictEqual(cache.has('b'), false, 'byte limit evicts the least recently used entry');
    assert.strictEqual(cache.get('c'), 'z');
    cache.set('a', 'too large');
    assert.strictEqual(cache.has('a'), false, 'an oversized replacement invalidates the old value');
    clock += 10;
    assert.strictEqual(cache.get('c'), null);
    assert.strictEqual(cache.size, 0);
  } finally {
    Date.now = now;
    configure(original);
  }
});

/** Verify reuse, key isolation, eviction, expiry, and retry after a failed build. */
test('fragment caching reuses bounded HTML and retries failed renders', () => {
  const { createFragmentCache, Document } = require('..');
  const originalNow = Date.now;
  const failure = new Error('Fragment unavailable');
  let clock = 100;

  try {
    Date.now = () => clock;
    const fragment = createFragmentCache({ limit: 2, maxBytes: 32, ttlMs: 10 });
    const page = new Document();
    const html = page.p('A & B').html();
    page.clear();

    assert.strictEqual(fragment('panel:v1', () => html), html);
    assert.strictEqual(fragment('panel:v1', () => { throw failure; }), html);
    assert.strictEqual(fragment('panel:v2', () => 'Second version'), 'Second version');
    assert.strictEqual(fragment('empty', () => ''), '');
    assert.strictEqual(fragment('empty', () => { throw failure; }), '');
    assert.strictEqual(fragment('panel:v1', () => 'Evicted'), 'Evicted');

    clock += 10;
    assert.throws(() => fragment('panel:v1', () => { throw failure; }), error => error.cause === failure);
    assert.throws(() => fragment('panel:v1', () => undefined), /HTML string/);
    const output = new Document().raw(fragment('panel:v1', () => html)).render();
    assert(output.includes('<p>A &amp; B</p>'));

    const tiny = createFragmentCache({ maxBytes: 3 });
    assert.strictEqual(tiny('wide', () => 'éé'), 'éé');
    assert.strictEqual(tiny('wide', () => 'ok'), 'ok', 'over-budget fragments are rendered without being stored');
  } finally {
    Date.now = originalNow;
  }
});

test('minHTML keeps whitespace that separates adjacent elements', () => {
  assert.strictEqual(minHTML('<span>a</span> <span>b</span>'), '<span>a</span> <span>b</span>');
  assert.strictEqual(minHTML('<p>x</p>\n\n  <p>y</p>'), '<p>x</p> <p>y</p>');
  assert.strictEqual(minHTML('<b>a</b><i>b</i>'), '<b>a</b><i>b</i>');
});

test('prod rendering does not join adjacent inline elements', () => {
  const originalMode = CONFIG.mode;
  try {
    configure({ mode: 'prod' });
    const doc = new Document();
    const paragraph = doc.p();
    paragraph.child('span').text('Hello');
    paragraph.append(' ');
    paragraph.child('span').text('World');
    const html = doc.render();
    assert(html.includes('<span>Hello</span> <span>World</span>'));
    assert(!html.includes('<span>Hello</span><span>World</span>'));
  } finally {
    configure({ mode: originalMode });
  }
});

test('document validation reports heading, form, URL, ARIA, and nesting mistakes', () => {
  const doc = new Document();
  doc.h1('Dashboard');
  doc.h3('Skipped level');
  doc.input('email').id('unlabelled');
  doc.a('javascript:alert(1)', 'Unsafe');
  doc.div('Named elsewhere').aria({ labelledby: 'missing-label' });
  doc.button('Outer').button('Inner');

  const codes = new Set(doc.validate().warnings.map((issue) => issue.code));
  for (const code of ['W_HEADING_ORDER', 'W_CONTROL_LABEL', 'W_UNSAFE_URL', 'W_ARIA_TARGET', 'W_NESTED_INTERACTIVE']) {
    assert(codes.has(code), `validation should report ${code}`);
  }
});

test('document validation accepts accessible controls and sequential headings', () => {
  const doc = new Document();
  doc.h1('Dashboard');
  doc.h2('Account');
  doc.label((label) => label.input('email'));
  doc.input('search').aria({ label: 'Search' });
  doc.a('/account', 'Account');

  assert.deepStrictEqual(doc.validate(), { valid: true, errors: [], warnings: [] });
});

test('document validation reports ineffective caching and History fallback requirements', () => {
  const doc = new Document({ cache: true });
  doc.historyRouter({ base: '/app' });
  const warnings = doc.validate().warnings;
  assert.deepStrictEqual(
    warnings.map((issue) => issue.code).sort(),
    ['W_CACHE_KEY', 'W_HISTORY_FALLBACK']
  );
  assert(warnings.find((issue) => issue.code === 'W_HISTORY_FALLBACK').message.includes('/app'));

  const configured = new Document({ cache: true, cacheKey: 'public-home' });
  configured.hashRouter();
  assert.deepStrictEqual(configured.validate(), { valid: true, errors: [], warnings: [] });
});

test('free-variable analysis detects captures and accepts browser callback patterns', () => {
  assert.deepStrictEqual(findFreeVariables('(value) => value === pageName'), ['pageName']);
  assert.deepStrictEqual(findFreeVariables('(value) => `${prefix}: ${value}`'), ['prefix']);
  assert.deepStrictEqual(findFreeVariables('(value) => /ready|done/gi.test(value)'), []);
  assert.deepStrictEqual(
    findFreeVariables('async function(event, state, element, context){const response=await fetch(context.url);state.items=await response.json();element.dataset.ready=String(response.ok);}'),
    []
  );
  assert.deepStrictEqual(
    findFreeVariables('(items) => items.map(item => ({ id: item.id, label: String(item.label) }))'),
    []
  );
});

test('document validation identifies captured server variables with callback context', () => {
  const pageName = 'projects';
  const doc = new Document();
  doc.states({ activePage: 'overview' });
  doc.section('Projects').bindShow('activePage', (value) => value === pageName);
  doc.button('Safe').onClick(function (_event, state, _element, context) {
    state.activePage = context.page;
  }, { page: pageName });

  const captures = doc.validate().warnings.filter((issue) => issue.code === 'W_CALLBACK_CAPTURE');
  assert.strictEqual(captures.length, 1);
  assert.deepStrictEqual(captures[0].variables, ['pageName']);
  assert.strictEqual(captures[0].callbackType, 'binding:show');
});

test('document validation checks event, lifecycle, computed, and oncreate sources', () => {
  const serverValue = 'server-only';
  const doc = new Document();
  doc.button('Captured event').onClick(() => console.log(serverValue));
  doc.div('Captured lifecycle').onMount(() => console.log(serverValue));
  doc.span().computed(() => serverValue);
  doc.oncreate(() => console.log(serverValue));

  const types = new Set(doc.validate().warnings
    .filter((issue) => issue.code === 'W_CALLBACK_CAPTURE')
    .map((issue) => issue.callbackType));
  assert.deepStrictEqual(types, new Set(['event:click', 'lifecycle:mount', 'computed', 'oncreate']));
});

test('document validation checks liveList item, filter, and sort callbacks', () => {
  const prefix = 'server';
  const allowedTeam = 'Platform';
  const sortDirection = 1;
  const doc = new Document();
  doc.states({ items: [{ label: 'One', team: 'Platform' }] });
  doc.liveList('items', (item) => ({ tag: 'span', text: prefix + item.label }), {
    filter: (item) => item.team === allowedTeam,
    sort: (a, b) => sortDirection * a.label.localeCompare(b.label),
  });

  const captures = doc.validate().warnings.filter((issue) => issue.code === 'W_CALLBACK_CAPTURE');
  assert.deepStrictEqual(captures.map((issue) => issue.callbackType).sort(), ['liveList:filter', 'liveList:item', 'liveList:sort']);
  assert.deepStrictEqual(captures.flatMap((issue) => issue.variables).sort(), ['allowedTeam', 'prefix', 'sortDirection']);
});

test('document validation retains rejected callback registration failures', () => {
  const original = { ...CONFIG };
  try {
    configure({ mode: 'prod', maxEventFnSize: 80, maxComputedFnSize: 80 });
    const doc = new Document();
    doc.states({ items: [], filteredItems: [] });
    doc.button('Unsafe').id('unsafe-event').onClick(function () { eval('alert(1)'); });
    doc.span().bind('value', function (value) {
      return `This intentionally oversized binding callback keeps repeating its value: ${value}:${value}:${value}:${value}`;
    });
    doc.oncreate(function () { return new Function('return 1')(); });
    doc.div().computed(function () { return eval('1'); });
    doc.section('Lifecycle').onMount(function () { return new Function('return 1')(); });
    doc.liveList('items', function (item) { return eval('item'); });
    doc.liveList('filteredItems', function (item) { return { tag: 'span', text: item }; }, {
      filter: function (item) { return eval('item'); },
    });

    const result = doc.validate();
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.length, 7);
    assert(result.errors.every((issue) => issue.code === 'E_CALLBACK_REGISTRATION'));
    assert.deepStrictEqual(
      result.errors.map((issue) => issue.callbackType).sort(),
      ['binding:text', 'computed', 'event:click', 'lifecycle:mount', 'liveList:filter', 'liveList:item', 'oncreate']
    );
    const eventFailure = result.errors.find((issue) => issue.callbackType === 'event:click');
    assert.strictEqual(eventFailure.id, 'unsafe-event');
    assert.strictEqual(eventFailure.tag, 'button');
    assert(eventFailure.reason.includes('dangerous'));
    assert(eventFailure.message.includes('configured size limit'));

    doc.clear();
    assert.deepStrictEqual(doc.validate(), { valid: true, errors: [], warnings: [] });
  } finally {
    configure(original);
  }
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
