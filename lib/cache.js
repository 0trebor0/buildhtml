'use strict';

const { metrics } = require('./metrics');

class LRUCache {
  constructor(limit, ttlMs = 0, maxBytes = 0) {
    this.limit = limit;
    this.ttlMs = ttlMs;
    this.maxBytes = maxBytes;
    this.bytes = 0;
    this.cache = new Map();
  }
  get(key) {
    if (!this.has(key)) { metrics.increment('cache.miss'); return null; }
    metrics.increment('cache.hit');
    const v = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, v);
    return v.value;
  }

  /** Read expired HTML within the caller's grace period, without renewing it. */
  getStale(key, graceMs) {
    const entry = this.cache.get(key);
    if (!entry?.expires) return null;

    const age = Date.now() - entry.expires;
    if (age < 0 || age >= graceMs) return null;
    return entry.value;
  }

  set(key, value) {
    // A limit of 0 cannot hold an entry. Without this the evict-then-insert below
    // leaves exactly one entry, so "no caching" silently became "cache one page".
    if (this.limit <= 0) return;
    const bytes = this.maxBytes ? Buffer.byteLength(value) : 0;
    this.delete(key);
    if (this.maxBytes && bytes > this.maxBytes) return;
    while (this.cache.size >= this.limit || (this.maxBytes && this.bytes + bytes > this.maxBytes)) {
      this.delete(this.cache.keys().next().value);
      metrics.increment('cache.eviction');
    }
    this.cache.set(key, { value, bytes, expires: this.ttlMs ? Date.now() + this.ttlMs : 0 });
    this.bytes += bytes;
    metrics.increment('cache.set');
  }
  clear() { this.cache.clear(); this.bytes = 0; }
  delete(key) {
    const entry = this.cache.get(key);
    if (!entry) return false;
    this.bytes -= entry.bytes;
    return this.cache.delete(key);
  }
  has(key) {
    const entry = this.cache.get(key);
    if (!entry) return false;
    if (!entry.expires || entry.expires > Date.now()) return true;
    this.delete(key);
    return false;
  }
  get size() { return this.cache.size; }
}

/**
 * Create an isolated cache for trusted HTML strings. A render failure leaves the
 * key available for retry and is reported with its original cause.
 */
function createFragmentCache({ limit = 128, maxBytes = 8 * 1024 * 1024, ttlMs = 0 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(maxBytes) || maxBytes < 1
    || !Number.isSafeInteger(ttlMs) || ttlMs < 0) {
    throw new TypeError('Fragment cache requires positive integer limit and maxBytes, and nonnegative integer ttlMs');
  }

  const cache = new LRUCache(limit, ttlMs, maxBytes);

  /** Return cached markup or synchronously render and store a missing fragment. */
  return function renderFragment(key, render) {
    if (typeof key !== 'string' || !key || typeof render !== 'function') {
      throw new TypeError('A fragment requires a nonempty string key and a render function');
    }

    const cached = cache.get(key);
    if (cached !== null) return cached;

    let html;
    try {
      html = render();
    } catch (error) {
      throw new Error('Could not render cached fragment', { cause: error });
    }
    if (typeof html !== 'string') throw new TypeError('A fragment render function must return an HTML string');

    cache.set(key, html);
    return html;
  };
}

module.exports = { LRUCache, createFragmentCache };
