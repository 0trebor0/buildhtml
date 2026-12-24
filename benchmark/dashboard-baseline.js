'use strict';

/** Local dashboard measurements. Keep machine-specific numbers out of CI. */
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const directory = path.join(__dirname, '..', '.baseline');
const filename = path.join(directory, 'dashboard.json');
const repetitions = 3;
const throughputLimit = 10;
const costLimit = 15;
const maxBaselineBytes = 65536;

/** Return failing metric names, rejecting incomplete or incompatible measurements. */
function compare(baseline, sample) {
  if (!sample.profile || baseline?.profile !== sample.profile) {
    throw new Error('Dashboard profile mismatch. Record a matching baseline.');
  }
  const keys = Object.keys(sample.metrics);
  if (!keys.length || keys.length !== Object.keys(baseline.metrics || {}).length) {
    throw new Error('Dashboard metric set changed');
  }

  const failures = [];
  for (const key of keys) {
    const before = baseline.metrics[key];
    const after = sample.metrics[key];
    if (!Number.isFinite(before) || before <= 0 || !Number.isFinite(after) || after <= 0) {
      throw new Error('Invalid dashboard metric: ' + key);
    }
    // All dashboard metrics have one decimal place. Compare integer tenths at the boundary.
    const beforeTenths = Math.round(before * 10);
    const afterTenths = Math.round(after * 10);
    const slower = key.endsWith('req/s')
      ? afterTenths * 100 <= beforeTenths * (100 - throughputLimit)
      : afterTenths * 100 >= beforeTenths * (100 + costLimit);
    if (slower) failures.push(key);
  }
  return failures;
}

/** Measure fresh servers and browser sessions. Propagate benchmark and I/O failures to the CLI. */
async function runBaseline(action, measure, measureBrowser, workload) {
  try {
    const profile = JSON.stringify({
      node: process.version, platform: process.platform, arch: process.arch,
      cpu: os.cpus()[0]?.model, playwright: require('playwright/package.json').version,
      repetitions, workload,
    });
    let baseline;
    if (action === '--compare') {
      const stats = await fs.lstat(filename);
      if (!stats.isFile() || stats.size > maxBaselineBytes) throw new Error('Invalid dashboard baseline file');
      baseline = JSON.parse(await fs.readFile(filename, 'utf8'));
      if (baseline?.profile !== profile) throw new Error('Dashboard profile mismatch');
    }

    const samples = new Map();
    for (let round = 0; round < repetitions; round++) {
      const runs = [
        await measure('buffered'),
        await measure('stream-retained', true),
        await measure('stream-unretained', true),
      ];
      console.table(runs);
      for (const run of runs) {
        if (run.errors) throw new Error('HTTP errors in ' + run.mode);
        for (const key of ['req/s', 'total p95 ms', 'heap MiB sampled max', 'RSS MiB sampled max']) {
          const name = run.mode + ' ' + key;
          if (!samples.has(name)) samples.set(name, []);
          samples.get(name).push(Number(run[key]));
        }
      }
      const browser = await measureBrowser();
      if (browser['verified updates'] < workload.browserSamples) throw new Error('Incomplete browser sample');
      if (!samples.has('browser p95 ms')) samples.set('browser p95 ms', []);
      samples.get('browser p95 ms').push(Number(browser['update p95 ms']));
    }

    const metrics = {};
    for (const [key, values] of samples) {
      metrics[key] = values.sort((a, b) => a - b)[Math.floor(repetitions / 2)];
    }
    const sample = { profile, metrics };
    const failures = compare(baseline || sample, sample);
    console.table(Object.entries(metrics).map(([metric, current]) => ({
      metric, current, baseline: baseline?.metrics[metric], failed: failures.includes(metric),
    })));
    if (action === '--baseline') {
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(filename, JSON.stringify(sample, null, 2) + '\n', { flag: 'wx' });
    }
    if (failures.length) throw new Error('Dashboard regressions: ' + failures.join(', '));
  } catch (error) {
    throw new Error('Dashboard ' + action + ' failed: ' + error.message, { cause: error });
  }
}

module.exports = { compare, runBaseline };
