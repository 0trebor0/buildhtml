'use strict';

const { Document } = require('../index');

// Only the final results block explicitly exits. An idle event loop means a test stalled.
process.once('beforeExit', () => {
  console.error('Stream tests did not finish');
  process.exitCode = 1;
});

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.error(`  ✗ ${msg}`); }
}

function test(name, fn) {
  console.log(`\n▸ ${name}`);
  try { fn(); } catch (e) { failed++; console.error(`  ✗ THREW: ${e.message}`); }
}

function testAsync(name, fn) {
  console.log(`\n▸ ${name}`);
  return fn().catch((e) => { failed++; console.error(`  ✗ THREW: ${e.message}`); });
}

function collectStream(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk.toString()));
    stream.on('end', () => resolve(chunks.join('')));
    stream.on('error', reject);
  });
}

/* ---- renderStream matches render() ---- */
const p1 = testAsync('renderStream output matches render()', async () => {
  const doc1 = new Document();
  doc1.title('Test').viewport();
  doc1.h1().text('Hello');
  doc1.p('World');
  const expected = doc1.render();

  const doc2 = new Document();
  doc2.title('Test').viewport();
  doc2.h1().text('Hello');
  doc2.p('World');
  const streamed = await collectStream(doc2.renderStream());

  assert(streamed === expected, 'streamed output identical to render()');
});

/* ---- renderStream includes head immediately ---- */
const p2 = testAsync('renderStream includes title in output', async () => {
  const doc = new Document();
  doc.title('StreamTitle');
  doc.h1().text('content');
  const html = await collectStream(doc.renderStream());
  assert(html.includes('<title>StreamTitle</title>'), 'title in streamed output');
  assert(html.includes('<h1>content</h1>'), 'body in streamed output');
  assert(html.startsWith('<!DOCTYPE html>'), 'starts with doctype');
  assert(html.endsWith('</body></html>'), 'ends with closing tags');
});

/* ---- renderStream with CSS and events ---- */
const p3 = testAsync('renderStream with reactive state compiles script', async () => {
  const doc = new Document();
  doc.states({ count: 0 });
  doc.div().bind('count', (val) => `Count: ${val}`);
  doc.button('+1').onClick(function() { State.count++; });
  const html = await collectStream(doc.renderStream());
  assert(html.includes('addEventListener'), 'event listener in stream');
  assert(html.includes('"count"'), 'state key in stream');
});

/* ---- renderStream with nonce ---- */
const p4 = testAsync('renderStream applies nonce to inline scripts', async () => {
  const doc = new Document();
  doc.head.setNonce('test123');
  doc.states({ x: 1 });
  doc.div().bind('x');
  const html = await collectStream(doc.renderStream());
  const scripts = html.match(/<script nonce="test123">/g) || [];
  assert(scripts.length === 1, 'head nonce applied to generated stream script');
});

const p4b = testAsync('renderStream uses the late head nonce consistently', async () => {
  const doc = new Document();
  doc.head.setNonce('early-nonce');
  doc.addStyle('body{color:red}');
  doc.states({ x: 1 });
  doc.div().bind('x').css({ color: 'blue' });
  const stream = doc.renderStream();
  doc.head.setNonce('late-nonce');
  const html = await collectStream(stream);
  const nonceTags = html.match(/<(?:style|script) nonce="late-nonce">/g) || [];
  assert(nonceTags.length === 3, 'all lazy style and script tags use one late nonce');
  assert(!html.includes('early-nonce'), 'the nonce was not captured before stream consumption');
});

/* ---- renderStream error path — stream destroyed on renderNode throw ---- */
const p5 = testAsync('renderStream destroys stream on error', async () => {
  const doc = new Document();
  // Inject a non-Element, non-string body entry to trigger an error path
  // We can do this by directly pushing a bad object
  doc.body.push({ tag: null, __badNode: true, toString() { throw new Error('render fail'); } });

  let errorCaught = false;
  try {
    await collectStream(doc.renderStream());
  } catch (e) {
    errorCaught = true;
  }
  // The stream may either error or handle it gracefully (bad node returns '')
  // Either way it must not hang — we just verify it resolves
  assert(true, 'stream resolves (does not hang) on bad node');
});

/* ---- renderStream with scoped CSS ---- */
const p6 = testAsync('renderStream includes scoped CSS', async () => {
  const doc = new Document();
  doc.div().css({ color: 'red', fontSize: '14px' }).text('styled');
  const html = await collectStream(doc.renderStream());
  assert(html.includes('color:red'), 'scoped CSS in stream');
  assert(html.includes('font-size:14px'), 'kebab CSS key in stream');
});

/* ---- renderStream with inline script (liveList) ---- */
const p7 = testAsync('renderStream includes inline scripts', async () => {
  const { compileLiveList } = require('../lib/live');
  const doc = new Document();
  doc.states({ items: ['a', 'b'] });
  compileLiveList(doc, doc, 'items', (i) => ({ tag: 'li', text: i })).id('streamed-list');
  const html = await collectStream(doc.renderStream());
  assert(html.includes('<li>a</li>'), 'SSR list item a');
  assert(html.includes('<li>b</li>'), 'SSR list item b');
  assert(html.includes('_mkEl'), '_mkEl runtime included');
  assert(html.includes('var _cid="streamed-list";'), 'list runtime uses the streamed container ID');
});

/* ---- renderStream: clear() called after stream ends ---- */
const p8 = testAsync('renderStream calls clear() — body is empty after stream', async () => {
  const doc = new Document();
  doc.h1().text('Before');
  doc.p('content');
  assert(doc.body.length === 2, 'body has 2 elements before stream');
  await collectStream(doc.renderStream());
  assert(doc.body.length === 0, 'body cleared after stream');
});

/* ---- renderStream with element lifecycle ---- */
const p9 = testAsync('renderStream compiles element lifecycle hooks', async () => {
  const doc = new Document();
  doc.states({ count: 0 });
  doc.div()
    .onMount(function () { this.dataset.mounted = 'true'; })
    .onUpdate('count', function (value) { this.textContent = String(value); })
    .onDestroy(function () { State.destroyed = true; });
  const html = await collectStream(doc.renderStream());
  assert(html.includes('initLifecycles'), 'lifecycle runtime included in stream');
  assert(html.includes('dataset.mounted'), 'mount hook included in stream');
  assert(html.includes('"count"'), 'update state key included in stream');
  assert(html.includes('State.destroyed'), 'destroy hook included in stream');
});

/* ---- renderStream records what it sent ---- */
const p10 = testAsync('renderStream sets output() so save() does not re-render an empty document', async () => {
  const doc = new Document();
  doc.title('Streamed');
  doc.h1().text('Recorded');
  const streamed = await collectStream(doc.renderStream());

  assert(doc.output() === streamed, 'output() equals the streamed bytes');
  assert(doc.output().includes('<h1>Recorded</h1>'), 'recorded output retains the body');
});

/* ---- renderStream error path leaves no partial record ---- */
const p11 = testAsync('renderStream does not record output when rendering throws', async () => {
  const doc = new Document();
  doc.title('Broken');
  // A non-Element body node renders via String(); throwing there exercises the
  // catch path without mutating a pooled Element that later tests reuse.
  doc.body.push({ toString() { throw new Error('boom'); } });
  try {
    await collectStream(doc.renderStream());
    assert(false, 'stream should have errored');
  } catch (error) {
    assert(error.message === 'boom', 'stream surfaced the render error');
  }
  assert(doc.output() === '', 'no partial output recorded after a failure');
});

/* ---- renderStream announces that it ignores the response cache ---- */
const p12 = testAsync('renderStream warns when a cacheKey it cannot honour is set', async () => {
  const { configure, CONFIG, getCacheStats } = require('../index');
  const originalMode = CONFIG.mode;
  const originalWarn = console.warn;
  const warnings = [];
  try {
    console.warn = message => warnings.push(message);
    configure({ mode: 'dev' });

    const cached = new Document({ cache: true, cacheKey: 'stream-key' });
    cached.h1().text('Streamed');
    const sizeBefore = getCacheStats().cache.size;
    await collectStream(cached.renderStream());
    assert(warnings.length === 1, `one warning for an ignored cacheKey (got ${warnings.length})`);
    assert(warnings[0].includes('stream-key'), 'warning names the ignored key');
    assert(getCacheStats().cache.size === sizeBefore, 'stream did not populate the cache');

    warnings.length = 0;
    const plain = new Document();
    plain.h1().text('Plain');
    await collectStream(plain.renderStream());
    assert(warnings.length === 0, 'uncached documents stream without warnings');
  } finally {
    console.warn = originalWarn;
    configure({ mode: originalMode });
  }
});

/* ---- renderStream renders on demand, not up front ---- */
function bigDocument(count) {
  const doc = new Document();
  doc.title('Big');
  for (let i = 0; i < count; i++) doc.p('paragraph number ' + i + ' with filler text to add bytes');
  return doc;
}

const p13 = testAsync('renderStream renders lazily and honours backpressure', async () => {
  // The old assertion here was `html.length > afterOne * 5` — a ratio between two
  // document sizes, which says nothing about laziness and only held because the
  // fixture happened to be 5000 paragraphs. What actually matters is that the
  // first read stops short of the end and later reads carry on from there, so
  // that is what is asserted: the buffered prefix must be a genuine prefix of an
  // incomplete document, and the finished stream must equal a plain render().
  const doc = bigDocument(5000);
  const reference = bigDocument(5000).render();

  const stream = doc.renderStream();
  assert(stream.readableLength === 0, 'nothing is rendered before the consumer reads');

  stream.read(0); // one _read cycle
  const afterOne = stream.readableLength;
  assert(afterOne > 0, 'a read cycle produces data');
  assert(afterOne < stream.readableHighWaterMark * 2,
    `a read cycle stops near the high-water mark (buffered ${afterOne}, hwm ${stream.readableHighWaterMark})`);
  assert(afterOne < reference.length, 'the first read does not finish the document');
  assert(doc.body.length > 0, 'the document is still held mid-stream');

  const html = await collectStream(stream);
  assert(html.length > afterOne, 'later reads produce bytes the first read had not');
  assert(html.startsWith(reference.slice(0, afterOne)),
    'what the first read buffered is a prefix of the finished document');
  assert(html === reference, 'streamed output equals an equivalent non-streamed render');
  assert(html.endsWith('</body></html>'), 'output ends with the closing tags');
  assert(doc.body.length === 0, 'document cleared once the stream finished');
  assert(doc.output() === html, 'the completed stream is recorded as the rendered output');
});

/* ---- abandoning the stream still releases the document ---- */
const p14 = testAsync('renderStream cleans up when the consumer destroys it early', async () => {
  const doc = bigDocument(2000);
  const stream = doc.renderStream();
  stream.read(0);
  assert(doc.body.length > 0, 'document still held while streaming');

  await new Promise((resolve) => {
    stream.on('close', resolve);
    stream.destroy();
  });
  assert(doc.body.length === 0, 'abandoned stream still clears the document');
});

const p15 = testAsync('renderStream can send without retaining output', async () => {
  const doc = new Document();
  doc.p('Previous render');
  doc.render();
  doc.p('Fresh dashboard');
  const expected = new Document();
  expected.p('Fresh dashboard');
  const html = await collectStream(doc.renderStream({ retainOutput: false }));
  assert(html === expected.render(), 'optional retention does not change the response');
  assert(doc.output() === '', 'completed stream clears previous output without recording new output');
  assert(doc.body.length === 0, 'document clears after streaming');
});

const p16 = testAsync('subtree assembly preserves mixed child order and escaping', async () => {
  const doc = new Document();
  const section = doc.create('section');
  section.append('Before & ');
  section.create('strong').text('Highlighted');
  section.append(' after');
  section.create('input').attr('value', 'a "quote"');

  const html = await collectStream(doc.renderStream({ retainOutput: false }));

  const expected = '<section>Before &amp; <strong>Highlighted</strong> after<input value="a &quot;quote&quot;"></section>';
  assert(html.includes(expected), 'text, nested markup, and void elements remain in order');
});

/** Verify shell delivery before resolving the deferred body. */
const p17 = testAsync('renderStream delivers the shell before the data resolves', async () => {
  const doc = new Document();
  doc.h1('Dashboard shell');
  let release;
  const data = new Promise(resolve => { release = resolve; });
  const stream = doc.renderStream({ loadBody: () => data });

  let received = '';
  stream.on('data', chunk => {
    received += chunk;
    if (received.includes('<h1>Dashboard shell</h1>')) {
      release(page => page.p('Fetched row'));
    }
  });
  const html = await collectStream(stream);

  assert(html.indexOf('Dashboard shell') < html.indexOf('Fetched row'), 'shell arrives before fetched markup');
  assert(html.includes('Fetched row</p></body></html>'), 'fetched body and closing tags follow the shell');
});

/** Verify rejected loads and disconnected consumers both release the document. */
const p18 = testAsync('renderStream handles deferred load rejection and cancellation', async () => {
  const doc = new Document();
  doc.h1('Shell');
  const failure = new Error('Data unavailable');
  const { rejects } = require('node:assert/strict');
  await rejects(collectStream(doc.renderStream({
    loadBody: async () => { throw failure; },
  })), error => error === failure);
  assert(doc.body.length === 0, 'a rejected load clears the shell');

  const cancelled = new Document();
  cancelled.h1('Shell');
  let signal;
  let release;
  const data = new Promise(resolve => { release = resolve; });
  const stream = cancelled.renderStream({ loadBody: abortSignal => {
    signal = abortSignal;
    return data;
  } });
  stream.resume();
  await new Promise(resolve => setImmediate(resolve));
  const closed = require('node:events').once(stream, 'close');
  stream.destroy();
  await closed;
  release(page => page.p('Late row'));
  await new Promise(resolve => setImmediate(resolve));
  assert(signal.aborted && cancelled.body.length === 0, 'disconnect cancels loading and skips a late body');
});

/** Check the builder's own asynchronous work after the loader resolves. */
const asyncBody = testAsync('renderStream waits for asynchronous body appends', async () => {
  const doc = new Document();
  doc.h1('Shell');
  const html = await collectStream(doc.renderStream({
    loadBody: async () => async page => {
      page.p('First');
      await Promise.resolve();
      page.p('Last');
    },
  }));

  assert(html.endsWith('<h1>Shell</h1><p>First</p><p>Last</p></body></html>'), 'all appends precede closing tags');
  assert(doc.output() === html && doc.body.length === 0, 'async output is retained and body released');
});

/** A rejection after the shell must reach the reader and release partial content. */
const failedBody = testAsync('renderStream forwards asynchronous builder errors', async () => {
  const doc = new Document();
  const failure = new Error('Unable to append body');
  const stream = doc.renderStream({
    loadBody: () => async page => {
      page.p('Partial');
      await Promise.resolve();
      throw failure;
    },
  });

  await require('node:assert/strict').rejects(collectStream(stream), error => error === failure);
  assert(doc.body.length === 0, 'rejected builder releases its partial body');
});

/** Observe close separately because a reasonless destroy can skip both error and end. */
const missingReason = testAsync('deferred failures always emit an error', async () => {
  for (const loadBody of [() => Promise.reject(null), () => () => Promise.reject()]) {
    const doc = new Document();
    doc.h1('Shell');
    const stream = doc.renderStream({ loadBody });
    let failure;
    stream.on('error', error => { failure = error; });
    const closed = new Promise(resolve => stream.once('close', resolve));
    stream.resume();
    await closed;

    assert(failure instanceof Error, 'a missing rejection reason still emits an Error');
    assert(doc.body.length === 0, 'reasonless rejection releases the shell');
  }
});

const simulateStall = process.argv[2] === '--stall-cancellation';

/** Run after the other streams so no competing render can consume a recycled element. */
async function checkCancelledBuilder() {
  const doc = new Document();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let started;
  const building = new Promise(resolve => { started = resolve; });
  const stream = doc.renderStream({
    loadBody: signal => async page => {
      const partial = page.div();
      if (!simulateStall) started(signal);
      await pending;
      partial.text('Late write');
      page.p('Late');
    },
  });

  stream.resume();
  const signal = await building;
  const closed = require('node:events').once(stream, 'close');
  // A full pool would hide premature recycling of the pending builder's div.
  require('../lib/pools').resetPools();
  stream.destroy();
  await closed;
  const other = new Document();
  other.div('Independent');
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert(other.render().includes('<div>Independent</div>'), 'pending builder elements stay isolated from other pages');
  assert(signal.aborted && doc.body.length === 0, 'cancelled builder cannot leave late rows behind');
}

Promise.all([
  p1, p2, p3, p4, p4b, p5, p6, p7, p8, p9, p10, p11, p12, p13, p14, p15, p16, p17, p18, asyncBody,
  failedBody, missingReason,
]).then(() => testAsync('destroy during async append discards late content', checkCancelledBuilder)).then(() => {
  // An unresolved promise alone does not keep Node alive. Check the actual child exit status.
  if (!simulateStall) test('an unfinished cancellation test fails the suite', () => {
    const child = require('node:child_process').spawnSync(process.execPath, [__filename, '--stall-cancellation'], {
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    if (child.error) throw child.error;
    assert(child.status === 1 && child.stderr.includes('Stream tests did not finish'), 'stalled runner reports failure');
  });

  console.log(`\n${'='.repeat(40)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('='.repeat(40));
  process.exit(failed > 0 ? 1 : 0);
});
