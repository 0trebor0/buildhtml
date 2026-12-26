'use strict';

const { CONFIG } = require('./config');
const { metrics } = require('./metrics');
const { Element, clearRawMarkup } = require('./element');
const { normalizeTagName } = require('./utils');

const pools = { elements: [], arrays: [], objects: [] };

function getPooled(type, ...args) {
  const pool = pools[type];
  if (pool && pool.length > 0) {
    const item = pool.pop();
    metrics.increment('pool.reuse.' + type);
    if (type === 'elements') resetElement(item, ...args);
    else if (type === 'arrays') item.length = 0;
    return item;
  }
  metrics.increment('pool.new.' + type);
  switch (type) {
    case 'elements': {
      const [tag, ridGen, stateStore, document] = args;
      const el = new Element(tag, ridGen, stateStore);
      el._document = document;
      return el;
    }
    case 'arrays': return [];
    case 'objects': return {};
    default: return null;
  }
}

function recycle(type, item) {
  const pool = pools[type];
  if (!pool || pool.length >= CONFIG.poolSize) return;
  if (type === 'elements' && item instanceof Element) {
    // An element reachable from two parents is walked once per path. Pooling it
    // twice hands one object to two future call sites, which then overwrite each
    // other's tag and children. Marking before recursing also stops a cycle.
    if (item._pooled) return;
    item._pooled = true;
    for (const child of item.children) {
      if (child instanceof Element) recycle('elements', child);
    }
    // A child can take the last available slot while its parent is being visited.
    if (pool.length >= CONFIG.poolSize) {
      item._pooled = false;
      return;
    }
    // Otherwise an idle pool keeps entire documents and retained stream output alive.
    item._document = null;
    item._stateStore = null;
    item._ridGen = null;
    clearRawMarkup(item.children);
    item.children.length = 0;
    item.events.length = 0;
    item._stateBindings.length = 0;
    item._lifecycle.length = 0;
    item._classes.length = 0;
    item._classSet = null;
    item._cssRules.clear();
    item._state = null;
    item._computed = null;
    item._parent = null;
    item._slots = null;
    item._portalTarget = null;
    item._inlineStyles = null;
    for (const key in item.attrs) delete item.attrs[key];
    pool.push(item);
  } else if (type === 'arrays' && Array.isArray(item)) {
    item.length = 0;
    pool.push(item);
  }
}

function resetElement(el, tag, ridGen, stateStore, document) {
  el._pooled = false;
  el.tag = normalizeTagName(tag);
  el._ridGen = ridGen;
  el._stateStore = stateStore;
  el._document = document;
  // Clear attrs (reuse object)
  for (const key in el.attrs) delete el.attrs[key];
  if (!el.attrs) el.attrs = {};
  // Reset arrays (reuse existing)
  if (el.children) {
    clearRawMarkup(el.children);
    el.children.length = 0;
  } else el.children = [];
  if (el.events) el.events.length = 0; else el.events = [];
  if (el._stateBindings) el._stateBindings.length = 0; else el._stateBindings = [];
  if (el._lifecycle) el._lifecycle.length = 0; else el._lifecycle = [];
  if (el._classes) el._classes.length = 0; else el._classes = [];
  el._classSet = null;
  el._cssRules.clear();
  el._state = null;
  el.hydrate = false;
  el._computed = null;
  el._parent = null;
  el._slots = null;
  el._portalTarget = null;
  el._inlineStyles = null;
}

function resetPools() {
  pools.elements.length = 0;
  pools.arrays.length = 0;
  pools.objects.length = 0;
}

module.exports = { pools, getPooled, recycle, resetPools };
