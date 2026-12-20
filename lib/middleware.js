'use strict';

const { Document, getResponseCache } = require('./document');
const { CONFIG } = require('./config');
const { metrics } = require('./metrics');
const { pools } = require('./pools');

const inFlightCache = new Map();

function createCachedRenderer(builderFn, cacheKeyOrFn, options = {}) {
  if (typeof builderFn !== 'function') throw new TypeError('Builder function is required');

  const { staleWhileRevalidateMs = 0 } = options;
  if (!Number.isFinite(staleWhileRevalidateMs) || staleWhileRevalidateMs < 0) {
    throw new TypeError('staleWhileRevalidateMs must be a finite number >= 0');
  }

  return async (req, res, next) => {
    // Tracked so a rejected render can be evicted before this request returns.
    let awaitedKey = null;
    let awaitedPromise = null;
    try {
      const hasNonce = options.nonce && typeof options.nonce === 'function';
      if (hasNonce) {
        const doc = await Promise.resolve(builderFn(req));
        if (!doc || !(doc instanceof Document)) return res.status(500).send('Internal Server Error');
        doc._nonce = options.nonce(req);
        doc.head.setNonce(doc._nonce);
        return res.send(doc.render());
      }
      const key = typeof cacheKeyOrFn === 'function' ? cacheKeyOrFn(req) : cacheKeyOrFn;
      if (key == null || key === '') {
        const doc = await Promise.resolve(builderFn(req));
        if (!doc || !(doc instanceof Document)) return res.status(500).send('Internal Server Error');
        return res.send(doc.render());
      }

      const cache = getResponseCache();
      const stale = staleWhileRevalidateMs ? cache.getStale(key, staleWhileRevalidateMs) : null;
      const cached = stale === null ? cache.get(key) : null;
      if (cached) { metrics.increment('middleware.cache.hit'); return res.send(cached); }
      metrics.increment('middleware.cache.miss');

      let promise = inFlightCache.get(key);
      const sharedRender = !!promise;
      if (!promise) {
        promise = Promise.resolve()
          .then(() => builderFn(req))
          .then((doc) => {
            if (!doc || !(doc instanceof Document)) {
              const err = new Error('Builder must return a Document'); err.status = 500; throw err;
            }
            const hasNonce = !!(doc._nonce || doc.head.nonce);
            return { html: doc.render(), hasNonce };
          });
        inFlightCache.set(key, promise);
        promise
          .then(({ html, hasNonce }) => {
            if (inFlightCache.get(key) !== promise) return;
            if (hasNonce) cache.delete(key);
            else if (getResponseCache() === cache) cache.set(key, html);
          })
          .catch(() => {
            // Stale responses have already been sent. Keep the old entry until its grace period ends.
            metrics.increment('middleware.cache.refreshError');
          })
          .finally(() => {
            if (inFlightCache.get(key) === promise) inFlightCache.delete(key);
          });
      }

      if (stale !== null) {
        metrics.increment('middleware.cache.stale');
        return res.send(stale);
      }

      awaitedKey = key;
      awaitedPromise = promise;
      const rendered = await promise;
      // A builder's nonce is only known after it runs. Waiters must rebuild with
      // their own request rather than receive the first request's nonce.
      if (rendered.hasNonce && sharedRender) {
        const doc = await Promise.resolve(builderFn(req));
        if (!doc || !(doc instanceof Document)) return res.status(500).send('Internal Server Error');
        return res.send(doc.render());
      }
      res.send(rendered.html);
    } catch (err) {
      // The .finally() above settles a microtask after the rejection, so without
      // this a request arriving in that window would await the same rejected
      // promise and inherit the failure instead of rebuilding.
      if (awaitedKey !== null && inFlightCache.get(awaitedKey) === awaitedPromise) {
        inFlightCache.delete(awaitedKey);
      }
      if (err.status === 500) res.status(500).send('Internal Server Error');
      else next(err);
    }
  };
}

function clearCache(pattern) {
  const cache = getResponseCache();
  if (!pattern) { cache.clear(); inFlightCache.clear(); return; }
  for (const [key] of cache.cache) {
    if (String(key).includes(pattern)) cache.delete(key);
  }
  for (const [key] of inFlightCache) {
    if (String(key).includes(pattern)) inFlightCache.delete(key);
  }
}

function getCacheStats() {
  const cache = getResponseCache();
  return {
    cache: { size: cache.size, limit: CONFIG.cacheLimit },
    inFlight: { size: inFlightCache.size },
    pools: { elements: pools.elements.length, arrays: pools.arrays.length },
    metrics: CONFIG.enableMetrics ? metrics.getStats() : null
  };
}

function healthCheck() {
  return { status: 'ok', timestamp: Date.now(), config: { mode: CONFIG.mode, poolSize: CONFIG.poolSize, cacheLimit: CONFIG.cacheLimit }, stats: getCacheStats() };
}

module.exports = { createCachedRenderer, clearCache, getCacheStats, healthCheck, inFlightCache };
