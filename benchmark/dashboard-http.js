'use strict';

const http = require('node:http');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { monitorEventLoopDelay, performance, PerformanceObserver } = require('node:perf_hooks');
const { pipeline } = require('node:stream/promises');
const { setTimeout: delayData } = require('node:timers/promises');
const { Document, configure, createFragmentCache, metrics } = require('..');
const { createCachedRenderer, clearCache } = require('../lib/middleware');

const sections = 20;
const rows = Number(process.env.BUILDHTML_DASHBOARD_ROWS || 10000);
const requests = Number(process.env.BUILDHTML_DASHBOARD_REQUESTS || 48);
const concurrency = Number(process.env.BUILDHTML_DASHBOARD_CONCURRENCY || 8);
const dataDelayMs = Number(process.env.BUILDHTML_DASHBOARD_FETCH_MS || 0);
const compareFragments = process.env.BUILDHTML_DASHBOARD_FRAGMENTS === '1';
const compareStale = process.env.BUILDHTML_DASHBOARD_SWR === '1';
const compareBulk = process.env.BUILDHTML_DASHBOARD_BULK === '1';
const compareReactive = process.env.BUILDHTML_DASHBOARD_REACTIVE === '1';
const deferOffscreenTables = process.env.BUILDHTML_DASHBOARD_DEFER_OFFSCREEN === '1';
const reactiveSoakSeconds = Number(process.env.BUILDHTML_DASHBOARD_REACTIVE_SOAK_SECONDS || 0);
const reactiveUpdateRows = Number(process.env.BUILDHTML_DASHBOARD_UPDATE_ROWS || rows);
const soakSeconds = Number(process.env.BUILDHTML_DASHBOARD_SOAK_SECONDS || 0);
const cacheTtlMs = 100;
const staleGraceMs = 1000;
const refreshDelayMs = 100;
const memorySampleIntervalMs = 15000;
const shellHeading = '<h1>Operations dashboard</h1>';
const browserSamples = 100;

function dashboard(includeRows = true, bulkRows = false, reactiveRows = false) {
  const doc = new Document();
  doc.title('Operations dashboard');
  doc.globalCss('.ok', { color: '#13643d' });
  doc.globalCss('.pending', { color: '#7d4c29' });
  if (deferOffscreenTables) {
    // Reserve space for skipped sections so scrolling can reach them before layout.
    const estimatedSectionHeight = (Math.ceil(rows / sections) + 1) * 22 + 48;
    doc.globalCss('body > section', {
      contentVisibility: 'auto',
      containIntrinsicBlockSize: `auto ${estimatedSectionHeight}px`,
    });
  }
  doc.states({ refreshes: 0 });
  const header = doc.create('header');
  header.h1('Operations dashboard');
  header.button('Refresh').id('dashboard-refresh').onClick(function () { State.refreshes++; });
  header.span().id('dashboard-refresh-count').bind('refreshes');
  if (compareBulk) {
    doc.states({ liveServices: [{ id: 'refresh', name: 'Live status' }] });
    doc.create('table').liveList('liveServices', service => ({
      tag: 'tr', children: [{ tag: 'td', text: service.name }],
    }), { containerTag: 'tbody', key: 'id' }).id('dashboard-live-services');
  }
  if (includeRows) appendRows(doc, bulkRows, reactiveRows);
  return doc;
}

/** Append the same dashboard tables after data is ready in either mode. */
function appendRows(doc, bulkRows = false, reactiveRows = false) {
  for (let start = 0; start < rows; start += Math.ceil(rows / sections)) {
    appendPanel(doc, start, bulkRows, reactiveRows);
  }
}

/** Build one table, optionally assembling its escaped static rows in bulk. */
function appendPanel(doc, start, bulkRows = false, reactiveRows = false) {
  const panel = doc.create('section');
  panel.h2('Service group ' + (start + 1));
  const table = panel.create('table');
  const heading = table.create('thead').create('tr');
  for (const label of ['Service', 'Region', 'Status', 'Requests']) heading.create('th').text(label);
  const end = Math.min(rows, start + Math.ceil(rows / sections));
  const bodyId = 'service-rows-' + start;
  if (reactiveRows) {
    const items = Array.from({ length: end - start }, (_, offset) => {
      const id = start + offset;
      return { id, name: serviceLabel(id), count: id * 17 };
    });
    doc.state(bodyId, items);
    table.liveList(bodyId, row => ({
      tag: 'tr',
      children: [
        { tag: 'td', text: row.name },
        { tag: 'td', text: row.id % 2 ? 'West' : 'East' },
        { tag: 'td', class: row.id % 3 ? 'ok' : 'pending', text: row.id % 3 ? 'Healthy' : 'Pending' },
        { tag: 'td', text: String(row.count) },
      ],
    }), { containerTag: 'tbody', key: 'id' }).id(bodyId);
    return panel;
  }

  const body = table.create('tbody');
  if (compareReactive) body.id(bodyId);
  if (bulkRows) {
    body.bulkRows(Array.from({ length: end - start }, (_, index) => start + index), index => ({
      tag: 'tr',
      children: [
        { tag: 'td', text: serviceLabel(index) },
        { tag: 'td', text: index % 2 ? 'West' : 'East' },
        { tag: 'td', class: index % 3 ? 'ok' : 'pending', text: index % 3 ? 'Healthy' : 'Pending' },
        { tag: 'td', text: String(index * 17) },
      ],
    }));
    return panel;
  }

  for (let index = start; index < end; index++) {
    const name = serviceLabel(index);
    const region = index % 2 ? 'West' : 'East';
    const statusClass = index % 3 ? 'ok' : 'pending';
    const status = index % 3 ? 'Healthy' : 'Pending';
    const count = String(index * 17);
    const row = body.create('tr');
    row.create('td').text(name);
    row.create('td').text(region);
    row.create('td').addClass(statusClass).text(status);
    row.create('td').text(count);
  }
  return panel;
}

/** Include an escape-sensitive label in both paths of the HTML parity run. */
function serviceLabel(index) {
  return (compareBulk || compareReactive) && index === 0 ? `Service <0> & "West's"` : 'Service ' + index;
}

function serve(mode) {
  const usesExpiringCache = mode === 'cache-expired' || mode === 'cache-stale';
  configure({ mode: 'prod', enableMetrics: usesExpiringCache, cacheTtlMs: usesExpiringCache ? cacheTtlMs : 0 });
  let builds = 0;
  let panelBuilds = 0;
  let buildMs = 0;
  let peakHeap = 0;
  let peakRss = 0;
  let gcMs = 0;
  let collections = 0;
  /** Accumulate durations without retaining individual GC records during a soak. */
  function recordCollections(entries) {
    for (const entry of entries) {
      collections++;
      gcMs += entry.duration;
    }
  }
  const observer = new PerformanceObserver(list => recordCollections(list.getEntries()));
  const delay = monitorEventLoopDelay({ resolution: 1 });
  const sampleMemory = () => {
    const { heapUsed, rss } = process.memoryUsage();
    peakHeap = Math.max(peakHeap, heapUsed);
    peakRss = Math.max(peakRss, rss);
  };
  const build = () => {
    const start = performance.now();
    const doc = dashboard(true, mode === 'bulk-rows', mode === 'reactive-rows');
    buildMs += performance.now() - start;
    // The tree may already have been released by the response-end sample.
    sampleMemory();
    builds++;
    return doc;
  };
  const cached = createCachedRenderer(
    usesExpiringCache ? async () => {
      await delayData(refreshDelayMs);
      return build();
    } : build,
    request => mode === 'shared-miss' ? request.url : 'dashboard',
    { staleWhileRevalidateMs: mode === 'cache-stale' ? staleGraceMs : 0 },
  );
  const fragment = createFragmentCache();
  const server = http.createServer(async (request, response) => {
    try {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (mode === 'warm-cache' || mode === 'shared-miss' || usesExpiringCache) {
        const adapter = { send: html => response.end(html), status: code => { response.statusCode = code; return adapter; } };
        await cached(request, adapter, error => { throw error; });
      } else if (mode.startsWith('fragment-')) {
        const start = performance.now();
        const doc = dashboard(false);
        builds++;
        doc.p('Request ' + String(builds).padStart(8, '0'));
        for (let offset = 0; offset < rows; offset += Math.ceil(rows / sections)) {
          if (mode === 'fragment-rebuild') {
            appendPanel(doc, offset);
            panelBuilds++;
          } else {
            doc.raw(fragment('services-v1:' + offset, () => {
              const section = new Document();
              try {
                panelBuilds++;
                return appendPanel(section, offset).html();
              } catch (error) {
                throw new Error('Could not build the dashboard panel', { cause: error });
              } finally {
                section.clear();
              }
            }));
          }
        }
        buildMs += performance.now() - start;
        response.end(doc.render());
      } else if (mode === 'stream-async-shell') {
        const start = performance.now();
        const doc = dashboard(false);
        buildMs += performance.now() - start;
        builds++;
        await pipeline(doc.renderStream({
          retainOutput: false,
          async loadBody(signal) {
            // Simulate the same upstream wait as the comparison route.
            try {
              await delayData(dataDelayMs, undefined, { signal });
              return page => {
                const appendStart = performance.now();
                appendRows(page);
                buildMs += performance.now() - appendStart;
              };
            } catch (error) {
              throw new Error('Dashboard data wait failed', { cause: error });
            }
          },
        }), response);
      } else if (mode === 'stream-after-fetch') {
        await delayData(dataDelayMs);
        await pipeline(build().renderStream({ retainOutput: false }), response);
      } else if (mode.startsWith('stream')) {
        await pipeline(build().renderStream({ retainOutput: mode === 'stream-retained' }), response);
      } else {
        response.end(build().render());
      }
    } catch (error) {
      if (!response.headersSent) {
        response.statusCode = 500;
        response.end(error.message);
      } else {
        response.destroy(error);
      }
    } finally {
      sampleMemory();
    }
  });
  server.on('error', error => { console.error(error); process.exitCode = 1; process.disconnect(); });
  server.listen(0, '127.0.0.1', () => process.send(server.address().port));
  process.on('message', message => {
    if (message === 'start') {
      builds = 0;
      panelBuilds = 0;
      buildMs = 0;
      peakHeap = 0;
      peakRss = 0;
      if (mode !== 'warm-cache' && !usesExpiringCache) clearCache();
      metrics.reset();
      observer.observe({ entryTypes: ['gc'] });
      delay.enable();
      sampleMemory();
      process.send('started');
    } else if (message === 'memory') {
      // Sample after collection to separate retained memory from transient allocations.
      globalThis.gc();
      const { heapUsed, rss } = process.memoryUsage();
      process.send({ heapUsed, rss });
    } else if (message === 'stop') {
      delay.disable();
      recordCollections(observer.takeRecords());
      observer.disconnect();
      const counters = metrics.getStats().counters;
      process.send({ builds, panelBuilds, buildMs, peakHeap, peakRss, collections, gcMs, counters,
        loopP99: delay.percentile(99) / 1e6 });
      server.close(() => process.disconnect());
    }
  });
}

function requestDashboard(port, agent, route, slow = false, captureHtml = false) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const request = http.get({ hostname: '127.0.0.1', port, path: route, agent }, response => {
      let first;
      let bytes = 0;
      let tail = '';
      let shell;
      let prefix = '';
      const htmlChunks = captureHtml ? [] : null;
      response.on('error', reject);
      response.on('data', chunk => {
        first ??= performance.now() - start;
        bytes += chunk.length;
        if (htmlChunks) htmlChunks.push(chunk);
        if (dataDelayMs && shell === undefined && prefix.length < 4096) {
          prefix += chunk.subarray(0, 4096 - prefix.length).toString();
          if (prefix.includes(shellHeading)) shell = performance.now() - start;
        }
        tail = (tail + chunk.subarray(-32).toString()).slice(-32);
        if (slow) {
          response.pause();
          setTimeout(() => response.resume(), 5);
        }
      });
      response.on('end', () => {
        if (response.statusCode !== 200 || !tail.endsWith('</html>') || (dataDelayMs && shell === undefined)) {
          reject(new Error('Incomplete dashboard response (HTTP ' + response.statusCode + ')'));
        } else {
          resolve({ first, shell, bytes, total: performance.now() - start, html: htmlChunks && Buffer.concat(htmlChunks).toString('utf8') });
        }
      });
    });
    request.setTimeout(30000, () => request.destroy(new Error('Dashboard request timed out')));
    request.on('error', reject);
  });
}

async function measure(mode, slow = false) {
  const server = fork(__filename, [mode], soakSeconds ? { execArgv: ['--expose-gc'] } : undefined);
  const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });
  try {
    const exited = once(server, 'exit').then(([code]) => { throw new Error('Benchmark server exited: ' + code); });
    const nextMessage = async () => (await Promise.race([once(server, 'message'), exited]))[0];
    const port = await nextMessage();
    const [warmup] = await Promise.all(Array.from({ length: concurrency }, (_, index) =>
      requestDashboard(port, agent, '/warmup', false, (compareBulk || compareReactive) && index === 0)));
    server.send('start');
    await nextMessage();
    const memory = [];
    if (soakSeconds) {
      server.send('memory');
      memory.push({ seconds: 0, ...(await nextMessage()) });
    }
    const samples = [];
    let errors = 0;
    const start = performance.now();
    let nextMemorySample = memorySampleIntervalMs;
    for (let offset = 0; soakSeconds ? performance.now() - start < soakSeconds * 1000 : offset < requests; offset += concurrency) {
      const batchSize = soakSeconds ? concurrency : Math.min(concurrency, requests - offset);
      await Promise.all(Array.from({ length: batchSize }, async () => {
        try {
          samples.push(await requestDashboard(port, agent, '/wave/' + offset, slow));
        } catch (error) {
          errors++;
          console.error(mode, error.message);
        }
      }));
      const elapsed = performance.now() - start;
      if (soakSeconds && elapsed >= nextMemorySample && elapsed < soakSeconds * 1000) {
        server.send('memory');
        memory.push({ seconds: elapsed / 1000, ...(await nextMessage()) });
        nextMemorySample += memorySampleIntervalMs;
      }
    }
    const elapsed = performance.now() - start;
    if (soakSeconds) {
      server.send('memory');
      memory.push({ seconds: elapsed / 1000, ...(await nextMessage()) });
    }
    server.send('stop');
    const stats = await nextMessage();
    if (!samples.length) throw new Error('No successful responses for ' + mode);
    if (!samples.every(sample => sample.bytes === samples[0].bytes)) {
      throw new Error('Response sizes differ within ' + mode);
    }
    if (errors) process.exitCode = 1;
    const percentile = (key, quantile) => samples.map(sample => sample[key]).sort((a, b) => a - b)[Math.ceil(samples.length * quantile) - 1];
    const mb = bytes => (bytes / 1024 / 1024).toFixed(1);
    if (soakSeconds) console.table(memory.map(sample => ({
      seconds: sample.seconds.toFixed(1),
      'heap MiB after GC': mb(sample.heapUsed),
      'RSS MiB after GC': mb(sample.rss),
    })));
    return {
      ...((compareBulk || compareReactive) ? { html: warmup.html } : {}),
      mode: slow ? mode + ' slow client' : mode,
      'req/s': (samples.length * 1000 / elapsed).toFixed(1),
      'TTFB p95 ms': percentile('first', .95).toFixed(1),
      ...(dataDelayMs ? { 'shell p95 ms': percentile('shell', .95).toFixed(1) } : {}),
      'total p50 ms': percentile('total', .50).toFixed(1),
      'total p95 ms': percentile('total', .95).toFixed(1),
      'total p99 ms': percentile('total', .99).toFixed(1),
      'loop p99 ms': stats.loopP99.toFixed(1),
      'heap MiB sampled max': mb(stats.peakHeap),
      'RSS MiB sampled max': mb(stats.peakRss),
      'GC events': stats.collections,
      'GC ms': stats.gcMs.toFixed(1),
      'builds': stats.builds,
      ...(soakSeconds ? { 'successful requests': samples.length, 'elapsed s': (elapsed / 1000).toFixed(1) } : {}),
      ...(compareStale ? {
        'fresh hits': stats.counters['middleware.cache.hit'] || 0,
        'stale hits': stats.counters['middleware.cache.stale'] || 0,
        'refresh errors': stats.counters['middleware.cache.refreshError'] || 0,
      } : {}),
      ...(mode.startsWith('fragment-') ? { 'panels built': stats.panelBuilds } : {}),
      'build avg ms': stats.builds ? (stats.buildMs / stats.builds).toFixed(1) : '—',
      'bytes': samples[0].bytes,
      errors,
    };
  } finally {
    agent.destroy();
    if (server.connected) server.kill();
  }
}

/** Compare complete HTTP HTML after replacing the generated runtime identifier. */
function normalizeDashboardHtml(html) {
  const runtime = /<script>\(function\(\)\{var (_ssr[a-z0-9]+)=/.exec(html);
  if (!runtime) throw new Error('Dashboard client runtime was not found in the HTML.');
  return html.slice(0, runtime.index) + html.slice(runtime.index).replaceAll(runtime[1], '_ssrDashboard');
}

/** Measure the first Chromium Paint event after an update marker on each renderer thread. */
async function finishPaintTrace(session, events, labels, timeout) {
  try {
    const complete = once(session, 'Tracing.tracingComplete', { signal: AbortSignal.timeout(timeout) });
    await Promise.all([complete, session.send('Tracing.end')]);
    return labels.map(label => {
      const marker = events.find(event => event.name === 'TimeStamp' && event.args?.data?.message === label);
      if (!marker) throw new Error('Chromium did not trace update marker ' + label);
      const paint = events.find(event => event.name === 'Paint' && event.pid === marker.pid
        && event.tid === marker.tid && event.ts >= marker.ts);
      if (!paint) throw new Error('Chromium did not trace a paint after ' + label);
      return (paint.ts - marker.ts) / 1000;
    });
  } catch (error) {
    throw new Error('Could not measure Chromium paint: ' + error.message, { cause: error });
  }
}

/** Read retained JS heap and DOM counts after collection in each page target. */
async function sampleBrowserMemory(sessions, elapsed) {
  try {
    const samples = await Promise.all(sessions.map(async (session, index) => {
      await session.send('HeapProfiler.collectGarbage');
      const [{ usedSize }, dom] = await Promise.all([
        session.send('Runtime.getHeapUsage'),
        session.send('Memory.getDOMCounters'),
      ]);
      return {
        seconds: (elapsed / 1000).toFixed(1),
        tab: index + 1,
        'JS heap MiB after GC': (usedSize / 1024 / 1024).toFixed(2),
        'DOM nodes': dom.nodes,
        'DOM listeners': dom.jsEventListeners,
      };
    }));
    console.table(samples);
  } catch (error) {
    throw new Error('Could not sample Chromium memory: ' + error.message, { cause: error });
  }
}

/** Measure navigation and all-row updates across two Chromium pages. */
async function measureReactiveBrowser() {
  const { chromium } = require('playwright');
  const server = fork(__filename, ['reactive-rows']);
  const pageCount = 2;
  const timeout = 30000;
  let browser;

  try {
    const port = await Promise.race([
      once(server, 'message', { signal: AbortSignal.timeout(timeout) }).then(([address]) => address),
      once(server, 'exit', { signal: AbortSignal.timeout(timeout) }).then(([code]) => {
        throw new Error('Reactive benchmark server exited: ' + code);
      }),
    ]);
    browser = await chromium.launch({ headless: true, timeout });
    const pages = await Promise.all(Array.from({ length: pageCount }, () => browser.newPage()));
    const errors = [];
    const load = await Promise.all(pages.map(async page => {
      page.on('pageerror', error => errors.push(error.message));
      const start = performance.now();
      const response = await page.goto('http://127.0.0.1:' + port, { waitUntil: 'domcontentloaded', timeout });
      if (!response?.ok()) throw new Error('Could not load the reactive dashboard');
      return performance.now() - start;
    }));

    await Promise.all(pages.map(page => page.evaluate(expectedRows => {
      const bodies = Array.from(document.querySelectorAll('tbody[id^="service-rows-"]'));
      const original = bodies.flatMap(body => Array.from(body.rows));
      if (original.length !== expectedRows || !original.every((row, index) =>
        Number(row.cells[3].textContent) === index * 17)) {
        throw new Error('Hydrated dashboard rows do not match the initial data');
      }
      window.dashboardBenchmarkRows = original;
    }, rows)));

    const updates = [];
    const tracedUpdates = [];
    const paintTimes = [];
    const tracing = reactiveSoakSeconds ? await browser.newBrowserCDPSession() : null;
    const sessions = reactiveSoakSeconds
      ? await Promise.all(pages.map(page => page.context().newCDPSession(page))) : [];
    if (tracing) await sampleBrowserMemory(sessions, 0);
    const soakStart = performance.now();
    let nextCheckpoint = 0;
    for (let round = 1; updates.length < browserSamples || (reactiveSoakSeconds
      && performance.now() - soakStart < reactiveSoakSeconds * 1000); round++) {
      const elapsed = performance.now() - soakStart;
      const samplePaint = tracing && elapsed < reactiveSoakSeconds * 1000 && elapsed >= nextCheckpoint;
      const events = [];
      const labels = samplePaint ? pages.map((_, index) => 'dashboard-update-' + round + '-' + index) : [];
      if (samplePaint) {
        tracing.on('Tracing.dataCollected', ({ value }) => events.push(...value));
        await tracing.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
      }

      const roundUpdates = await Promise.all(pages.map((page, index) => page.evaluate(async ({ increment, label, updateRows }) => {
        const bodies = Array.from(document.querySelectorAll('tbody[id^="service-rows-"]'));
        if (label) console.timeStamp(label);
        const start = performance.now();
        for (const body of bodies) {
          const items = window.State[body.id];
          if (items[0].id >= updateRows) break;
          window.State[body.id] = items.map(row => ({
            id: row.id, name: row.name, count: row.count + (row.id < updateRows ? 1 : 0),
          }));
        }
        const elapsed = performance.now() - start;
        if (label) {
          // Give Chromium a rendering turn before validating the resulting DOM.
          await Promise.race([
            new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Paint frame timed out')), 5000)),
          ]);
        }

        // Validate after timing so assertions do not inflate update latency.
        const rendered = bodies.flatMap(body => Array.from(body.rows));
        const original = window.dashboardBenchmarkRows;
        if (rendered.length !== original.length || !rendered.every((row, index) =>
          row === original[index]
          && Number(row.cells[3].textContent) === index * 17 + (index < updateRows ? increment : 0))) {
          throw new Error('Reactive update changed row identity or returned incorrect values');
        }
        return elapsed;
      }, { increment: round, label: labels[index], updateRows: reactiveUpdateRows })));
      if (samplePaint) {
        tracedUpdates.push(...roundUpdates);
        paintTimes.push(...await finishPaintTrace(tracing, events, labels, timeout));
        tracing.removeAllListeners('Tracing.dataCollected');
        if (elapsed > 0 && nextCheckpoint > 0) await sampleBrowserMemory(sessions, elapsed);
        nextCheckpoint += memorySampleIntervalMs;
      } else {
        updates.push(...roundUpdates);
      }
    }
    const soakElapsed = performance.now() - soakStart;
    if (tracing) await sampleBrowserMemory(sessions, soakElapsed);
    if (deferOffscreenTables) {
      // Verify the last updated row can be reached once the browser needs it.
      await Promise.all(pages.map(async page => {
        const cell = page.locator('tbody[id^="service-rows-"] > tr > td:last-child').last();
        const offscreen = await cell.evaluate(node => !node.checkVisibility({ contentVisibilityAuto: true }));
        await cell.scrollIntoViewIfNeeded({ timeout });
        const visible = await cell.evaluate(node => node.checkVisibility({ contentVisibilityAuto: true }));
        if ((rows >= sections && !offscreen) || !visible) {
          throw new Error('Offscreen table rows did not defer and resume rendering as expected');
        }
      }));
    }
    if (errors.length) throw new Error('Reactive dashboard browser error: ' + errors.join(', '));

    // With ten samples nearest-rank p95 is the maximum, so show its variation
    // across successive ten-update windows alongside the full-run percentile.
    const shortWindowSize = 10;
    const shortP95 = [];
    for (let offset = 0; offset + shortWindowSize <= updates.length; offset += shortWindowSize) {
      shortP95.push(Math.max(...updates.slice(offset, offset + shortWindowSize)));
    }
    const sorted = updates.sort((a, b) => a - b);
    if (!sorted.length) throw new Error('No untraced browser updates were measured.');
    const result = {
      'browser pages': pageCount,
      'DOMContentLoaded ms': load.map(value => value.toFixed(1)).join(', '),
      'verified updates': updates.length + tracedUpdates.length,
      'rows changed per update': reactiveUpdateRows,
      'update p50 ms': sorted[Math.ceil(sorted.length * .50) - 1].toFixed(1),
      'update p95 ms': sorted[Math.ceil(sorted.length * .95) - 1].toFixed(1),
      'update min ms': sorted[0].toFixed(1),
      ...(paintTimes.length ? {
        'soak seconds': (soakElapsed / 1000).toFixed(1),
        'untraced samples': updates.length,
        'ten-update p95 min–max ms': shortP95.length
          ? Math.min(...shortP95).toFixed(1) + '–' + Math.max(...shortP95).toFixed(1) : '—',
        'traced update max ms': Math.max(...tracedUpdates).toFixed(1),
        'paint samples': paintTimes.length,
        'update to paint p50 ms': paintTimes.slice().sort((a, b) => a - b)[Math.ceil(paintTimes.length * .50) - 1].toFixed(1),
        'update to paint max ms': Math.max(...paintTimes).toFixed(1),
      } : {}),
    };
    console.table([result]);
    return result;
  } catch (error) {
    throw new Error('Reactive browser benchmark failed: ' + error.message, { cause: error });
  } finally {
    if (browser) await browser.close();
    if (server.connected) server.kill();
  }
}

async function main() {
  if (![rows, requests, concurrency].every(value => Number.isSafeInteger(value) && value > 0)) {
    throw new Error('Rows, requests, and concurrency must be positive integers.');
  }
  console.log(`Node ${process.version} ${process.platform} ${process.arch}, ${rows} rows, ${requests} requests per mode, concurrency ${concurrency}`);
  if (!Number.isSafeInteger(dataDelayMs) || dataDelayMs < 0) throw new Error('Fetch delay must be a nonnegative integer.');
  if (!Number.isSafeInteger(soakSeconds) || soakSeconds < 0) throw new Error('Soak duration must be a nonnegative integer.');
  if (!Number.isSafeInteger(reactiveSoakSeconds) || reactiveSoakSeconds < 0
    || (reactiveSoakSeconds && !compareReactive)) {
    throw new Error('Reactive soak duration must be a nonnegative integer and requires reactive benchmark mode.');
  }
  if (!Number.isSafeInteger(reactiveUpdateRows) || reactiveUpdateRows < 1 || reactiveUpdateRows > rows) {
    throw new Error('Update row count must be a positive integer no larger than the dashboard row count.');
  }
  if (deferOffscreenTables && !compareReactive) throw new Error('Offscreen table rendering requires reactive benchmark mode.');
  if ([Boolean(dataDelayMs), compareFragments, compareStale, compareBulk, compareReactive, Boolean(soakSeconds)].filter(Boolean).length > 1) {
    throw new Error('Select one optional dashboard benchmark mode per run.');
  }
  if (process.argv[2] === '--baseline' || process.argv[2] === '--compare') {
    if (compareReactive || compareBulk || compareFragments || compareStale || dataDelayMs || soakSeconds
      || deferOffscreenTables || reactiveUpdateRows !== rows) {
      throw new Error('Use the standard dashboard workload for local baselines.');
    }
    const { runBaseline } = require('./dashboard-baseline');
    return runBaseline(process.argv[2], measure, measureReactiveBrowser, {
      rows, requests, concurrency, browserSamples,
    });
  }
  if (compareReactive) {
    const { html: standardHtml, ...standard } = await measure('buffered');
    const { html: reactiveHtml, ...reactive } = await measure('reactive-rows');
    const sectionsMarkup = html => html.slice(html.indexOf('<section>'), html.lastIndexOf('</section>') + '</section>'.length);
    if (!standardHtml.includes('<section>') || sectionsMarkup(standardHtml) !== sectionsMarkup(reactiveHtml)) {
      throw new Error('Reactive server-rendered table HTML differs from the regular builder.');
    }
    console.log('Exact SSR table HTML parity passed. The reactive response also includes state and scripts.');
    console.table([standard, reactive]);
    await measureReactiveBrowser();
    return;
  }
  if (compareBulk) {
    const { html: standardHtml, ...standard } = await measure('buffered');
    const { html: bulkHtml, ...bulk } = await measure('bulk-rows');
    if (standard.bytes !== bulk.bytes || normalizeDashboardHtml(standardHtml) !== normalizeDashboardHtml(bulkHtml)) {
      throw new Error('Bulk rows changed the dashboard HTML.');
    }
    console.log('HTML parity passed, including escaped text and the client runtime. Only the generated runtime name was normalized.');
    console.table([standard, bulk]);
    return;
  }
  if (soakSeconds) {
    console.log(`Uncached streaming soak for at least ${soakSeconds} seconds at concurrency ${concurrency}`);
    console.table([await measure('stream-unretained')]);
    return;
  }
  if (compareStale) {
    console.log(`Cache TTL ${cacheTtlMs} ms, stale grace ${staleGraceMs} ms, simulated refresh wait ${refreshDelayMs} ms`);
    const blocking = await measure('cache-expired');
    const stale = await measure('cache-stale');
    if (stale['stale hits'] === 0) throw new Error('No stale responses were exercised. Increase the request count.');
    if (blocking.bytes !== stale.bytes) throw new Error('Stale caching changed the dashboard response size.');
    console.table([blocking, stale]);
    return;
  }
  if (compareFragments) {
    const rebuilt = await measure('fragment-rebuild');
    const reused = await measure('fragment-cached');
    if (rebuilt.bytes !== reused.bytes) throw new Error('Fragment caching changed the dashboard response size.');
    console.table([rebuilt, reused]);
    return;
  }
  if (dataDelayMs) {
    console.log(`Simulated upstream data wait: ${dataDelayMs} ms`);
    const waiting = await measure('stream-after-fetch');
    const early = await measure('stream-async-shell');
    if (waiting.bytes !== early.bytes) throw new Error('Async shell changed the dashboard response size.');
    console.table([waiting, early]);
    return;
  }
  const results = [];
  for (const mode of ['buffered', 'stream-retained', 'stream-unretained', 'warm-cache', 'shared-miss']) {
    results.push(await measure(mode));
  }
  for (const mode of ['stream-retained', 'stream-unretained']) results.push(await measure(mode, true));
  const bufferedBytes = results[0].bytes;
  if (!results.filter(result => !result.mode.startsWith('stream')).every(result => result.bytes === bufferedBytes)) {
    throw new Error('Cached and uncached buffered dashboard sizes differ.');
  }
  const streamed = results.filter(result => result.mode.startsWith('stream'));
  if (!streamed.every(result => result.bytes === streamed[0].bytes)) {
    throw new Error('Streamed dashboard sizes differ between modes.');
  }
  console.table(results);
}

if (process.argv[2] && !['--baseline', '--compare'].includes(process.argv[2])) {
  serve(process.argv[2]);
} else {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
