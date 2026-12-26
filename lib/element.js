'use strict';

const { toKebab, normalizeTagName, escapeHtml, sanitizeFunctionSource, isValidAttrKey, safeJsonStringify, VOID_ELEMENTS, classifyBindableProp, normalizeEventOptions, warnDeprecated } = require('./utils');
const {
  sanitizeCssValue, canonicalizeDeclarations, warnInvalidCss,
  isValidCssProperty, compileScopedRule, compileNestedRules, RuleSet
} = require('./css');
const { CONFIG } = require('./config');

const rawMarkupIndexes = new WeakMap();
const trackedArrayMethods = new Set([
  'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'copyWithin', 'fill',
]);

/** Coerce an array index exactly as Array.prototype.splice() does. */
function normalizeArrayIndex(index, length) {
  let number = Number(index);
  if (Number.isNaN(number)) number = 0;
  if (!Number.isFinite(number)) return number < 0 ? 0 : length;
  const integer = Math.trunc(number);
  if (integer < 0) return Math.max(length + integer, 0);
  return Math.min(integer, length);
}

function setRawMarkupIndexes(children, positions) {
  if (positions.size === 0) rawMarkupIndexes.delete(children);
  else rawMarkupIndexes.set(children, positions);
}

function shiftRawMarkupIndexes(children, start, removed, inserted) {
  const indexes = rawMarkupIndexes.get(children);
  if (!indexes) return;
  const next = new Set();
  for (const position of indexes) {
    if (position < start) next.add(position);
    else if (position >= start + removed) next.add(position + inserted - removed);
  }
  setRawMarkupIndexes(children, next);
}

/**
 * Keep raw-markup classification synchronized when callers mutate the public
 * body/children arrays directly. The proxy remains an Array and stores only
 * primitive strings or Elements, preserving the public tree contract.
 */
function createChildArray(items = []) {
  const target = [...items];
  const mutators = Object.create(null);
  let proxy;

  mutators.push = (...values) => Array.prototype.push.apply(target, values);
  mutators.pop = () => {
    const index = target.length - 1;
    const value = Array.prototype.pop.call(target);
    discardRawMarkup(proxy, index);
    return value;
  };
  mutators.shift = () => {
    const value = Array.prototype.shift.call(target);
    removeRawMarkup(proxy, 0);
    return value;
  };
  mutators.unshift = (...values) => {
    shiftRawMarkupIndexes(proxy, 0, 0, values.length);
    return Array.prototype.unshift.apply(target, values);
  };
  mutators.splice = (...args) => {
    const start = normalizeArrayIndex(args[0], target.length);
    const removed = args.length === 1
      ? target.length - start
      : Math.min(
        Math.max(Math.trunc(Number.isNaN(Number(args[1])) ? 0 : Number(args[1])) || 0, 0),
        target.length - start
      );
    shiftRawMarkupIndexes(proxy, start, removed, Math.max(args.length - 2, 0));
    return Array.prototype.splice.apply(target, args);
  };
  mutators.reverse = () => {
    const oldLength = target.length;
    const positions = new Set();
    const indexes = rawMarkupIndexes.get(proxy);
    if (indexes) for (const index of indexes) positions.add(oldLength - index - 1);
    Array.prototype.reverse.call(target);
    setRawMarkupIndexes(proxy, positions);
    return proxy;
  };
  mutators.sort = (compareFn) => {
    const pairs = target.map((value, index) => ({
      value,
      raw: isRawMarkup(proxy, index),
    }));
    pairs.sort((left, right) => {
      if (left.value === undefined && right.value === undefined) return 0;
      if (left.value === undefined) return 1;
      if (right.value === undefined) return -1;
      if (compareFn !== undefined) return compareFn(left.value, right.value);
      const a = String(left.value);
      const b = String(right.value);
      return a < b ? -1 : a > b ? 1 : 0;
    });
    for (let index = 0; index < pairs.length; index++) target[index] = pairs[index].value;
    const positions = new Set();
    for (let index = 0; index < pairs.length; index++) {
      if (pairs[index].raw) positions.add(index);
    }
    setRawMarkupIndexes(proxy, positions);
    return proxy;
  };
  mutators.copyWithin = (targetIndex, start, end) => {
    const oldLength = target.length;
    const oldRaw = rawMarkupIndexes.get(proxy) || new Set();
    Array.prototype.copyWithin.call(target, targetIndex, start, end);
    const to = normalizeArrayIndex(targetIndex, oldLength);
    const from = normalizeArrayIndex(start, oldLength);
    const final = end === undefined ? oldLength : normalizeArrayIndex(end, oldLength);
    const next = new Set(oldRaw);
    for (let offset = 0; offset < Math.min(final - from, oldLength - to); offset++) {
      next.delete(to + offset);
      if (oldRaw.has(from + offset)) next.add(to + offset);
    }
    setRawMarkupIndexes(proxy, next);
    return proxy;
  };
  mutators.fill = (value, start = 0, end = target.length) => {
    const from = normalizeArrayIndex(start, target.length);
    const to = normalizeArrayIndex(end, target.length);
    Array.prototype.fill.call(target, value, start, end);
    const indexes = rawMarkupIndexes.get(proxy);
    if (indexes) for (const index of indexes) if (index >= from && index < to) indexes.delete(index);
    if (indexes?.size === 0) rawMarkupIndexes.delete(proxy);
    return proxy;
  };

  proxy = new Proxy(target, {
    get(array, property, receiver) {
      if (typeof property === 'string' && trackedArrayMethods.has(property)) {
        return mutators[property];
      }
      return Reflect.get(array, property, receiver);
    },
    set(array, property, value) {
      if (property === 'length' && typeof value === 'number') {
        const indexes = rawMarkupIndexes.get(proxy);
        if (indexes) {
          for (const index of indexes) if (index >= value) indexes.delete(index);
          if (indexes.size === 0) rawMarkupIndexes.delete(proxy);
        }
      } else if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) {
        discardRawMarkup(proxy, Number(property));
      }
      return Reflect.set(array, property, value);
    },
    deleteProperty(array, property) {
      if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) {
        discardRawMarkup(proxy, Number(property));
      }
      return Reflect.deleteProperty(array, property);
    },
    defineProperty(array, property, descriptor) {
      if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) {
        discardRawMarkup(proxy, Number(property));
      }
      return Reflect.defineProperty(array, property, descriptor);
    },
  });
  return proxy;
}

/**
 * Append trusted markup as a primitive string and privately mark its position.
 * Public body/children arrays retain the historical Element|string contract.
 */
function rawMarkup(children, html) {
  let indexes = rawMarkupIndexes.get(children);
  if (!indexes) rawMarkupIndexes.set(children, indexes = new Set());
  indexes.add(children.length);
  children.push(String(html));
}

/** Return whether the child at an array index was inserted as trusted markup. */
function isRawMarkup(children, index) {
  return rawMarkupIndexes.get(children)?.has(index) === true;
}

/** Forget raw positions for an array that was cleared or recycled. */
function clearRawMarkup(children) {
  rawMarkupIndexes.delete(children);
}

/** Remove one array position and shift later raw positions left. */
function removeRawMarkup(children, index) {
  const indexes = rawMarkupIndexes.get(children);
  if (!indexes) return;
  indexes.delete(index);
  const shifted = [...indexes];
  indexes.clear();
  for (const position of shifted) {
    if (position > index) indexes.add(position - 1);
    else indexes.add(position);
  }
  if (indexes.size === 0) rawMarkupIndexes.delete(children);
}

/** Remove only the raw classification at a replaced array position. */
function discardRawMarkup(children, index) {
  const indexes = rawMarkupIndexes.get(children);
  if (!indexes) return;
  indexes.delete(index);
  if (indexes.size === 0) rawMarkupIndexes.delete(children);
}

class Element {
  constructor(tag, ridGen, stateStore) {
    this.tag = normalizeTagName(tag);
    this.attrs = {};
    this.children = createChildArray();
    this.events = [];
    this._cssRules = new RuleSet();
    this._state = null;
    this.hydrate = false;
    this._computed = null;
    this._ridGen = ridGen;
    this._stateStore = stateStore;
    this._document = null;
    this._stateBindings = [];
    this._lifecycle = [];
    this._classes = [];
    this._classSet = null;
    this._parent = null;
    this._slots = null;
    this._portalTarget = null;
    this._inlineStyles = null;
    this._pooled = false;
  }

  /* ---- Compiled CSS ----
   *
   * Rules are held in a keyed RuleSet, not a concatenated string, so an
   * identical rule added twice is stored once and the renderer can de-duplicate
   * one rule at a time instead of comparing whole concatenations.
   *
   * `cssText` stays a plain string property to every caller — `toJSON()`,
   * `clone()`, the pools reset and `renderFragment()` all still read and write
   * it — because the accessors project the rule map onto the same string the
   * property always held.
   */
  get cssText() { return this._cssRules.toString(); }

  set cssText(value) {
    this._cssRules.clear();
    // A pre-compiled string from JSON or a direct assignment cannot be split
    // back into rules reliably, so it is kept whole under a content key.
    if (value) this._cssRules.addRaw(String(value));
  }

  /* ==== TREE BUILDING ==== */

  child(tag) {
    if (!this._document) throw new Error('[Element] Cannot create child: no document');
    const ch = this._document._poolElement(tag);
    ch._parent = this;
    this.children.push(ch);
    return ch;
  }

  create(tag) { return this.child(tag); }

  build(defs) {
    const { buildNode } = require('./builder');
    const definitions = Array.isArray(defs) ? defs : [defs];
    for (const def of definitions) {
      if (def != null) buildNode(this, def);
    }
    return this;
  }

  /* ---- Tree ownership ----
   *
   * An Element occupies one position at a time. Inserting one that already sat
   * somewhere used to leave it in BOTH places: the old slot still held it and
   * only _parent was repointed, so the render walked it twice and emitted the
   * same subtree — with the same ids — twice over. Every insertion point now
   * detaches first, which makes a move a move rather than a copy.
   */

  /** Remove from wherever it currently lives, without clearing _document. */
  _detach() {
    const siblings = this._siblingList();
    if (siblings) {
      const idx = siblings.indexOf(this);
      if (idx >= 0) {
        siblings.splice(idx, 1);
      }
    }
    this._parent = null;
    return this;
  }

  /** True when `el` is this element or one of its ancestors. */
  _containsSelfOrAncestor(el) {
    for (let node = this; node; node = node._parent) {
      if (node === el) return true;
    }
    return false;
  }

  /**
   * Prepare `child` for insertion under this element. Returns false when the
   * insertion would build a cycle — self-insertion or moving an ancestor into
   * its own descendant, both of which used to render as a stack overflow.
   */
  _adopt(child) {
    if (!(child instanceof Element)) return true;
    if (this._containsSelfOrAncestor(child)) {
      if (CONFIG.mode === 'dev') {
        console.error(`[Element] Ignored insertion of <${child.tag}> into itself or its own descendant.`);
      }
      return false;
    }
    // Cross-document moves are rejected rather than adopted: the element's id
    // generator, state store and pool all belong to its original document, and
    // silently rehoming those is a larger change than a tree move should make.
    if (child._document && this._document && child._document !== this._document) {
      if (CONFIG.mode === 'dev') {
        console.error(`[Element] Ignored insertion of <${child.tag}> from a different document.`);
      }
      return false;
    }
    child._detach();
    child._parent = this;
    return true;
  }

  append(c) {
    if (c == null) return this;
    if (c instanceof Element) {
      if (!this._adopt(c)) return this;
      this.children.push(c);
      return this;
    }
    this.children.push(escapeHtml(c));
    return this;
  }

  appendUnsafe(html) {
    if (html != null) rawMarkup(this.children, html);
    return this;
  }

  text(c) {
    if (c != null) this.children.push(escapeHtml(c));
    return this;
  }

  set textContent(c) {
    if (c != null) {
      clearRawMarkup(this.children);
      this.children.length = 0;
      this.children.push(escapeHtml(c));
    }
  }

  // A top-level element created by Document.create() lives in document.body and
  // has no _parent, so the sibling list has to be resolved from whichever of the
  // two actually holds it. Without this these silently did nothing.
  _siblingList() {
    if (this._parent) return this._parent.children;
    return this._document ? this._document.body : null;
  }

  /**
   * Shared by before()/after(): detach an existing sibling from its old home and
   * resolve the insertion index afterwards. Order matters — detaching first can
   * shift this element's own index when both live in the same list, and reading
   * the index before the splice would insert at the wrong place.
   */
  _insertSibling(sibling, offset) {
    if (!this._siblingList()) return this;
    if (sibling instanceof Element) {
      if (this._containsSelfOrAncestor(sibling)) {
        if (CONFIG.mode === 'dev') {
          console.error(`[Element] Ignored inserting <${sibling.tag}> next to itself or its own descendant.`);
        }
        return this;
      }
      if (sibling._document && this._document && sibling._document !== this._document) {
        if (CONFIG.mode === 'dev') {
          console.error(`[Element] Ignored inserting <${sibling.tag}> from a different document.`);
        }
        return this;
      }
      sibling._detach();
      sibling._parent = this._parent;
    }
    const siblings = this._siblingList();
    const idx = siblings.indexOf(this);
    if (idx >= 0) {
      siblings.splice(idx + offset, 0, sibling instanceof Element ? sibling : escapeHtml(sibling));
    } else if (sibling instanceof Element) {
      sibling._parent = null;
    }
    return this;
  }

  before(sibling) { return this._insertSibling(sibling, 0); }

  after(sibling) { return this._insertSibling(sibling, 1); }

  wrap(tag) {
    if (!this._document) return this;
    const siblings = this._siblingList();
    if (!siblings) return this;
    const wrapper = this._document._poolElement(tag);
    // Null for a body-level element, which is what a document-level wrapper has.
    wrapper._parent = this._parent;
    const idx = siblings.indexOf(this);
    if (idx >= 0) {
      siblings[idx] = wrapper;
      wrapper.children.push(this);
      this._parent = wrapper;
    }
    return wrapper;
  }

  remove() {
    if (this._parent) {
      const idx = this._parent.children.indexOf(this);
      if (idx >= 0) {
        this._parent.children.splice(idx, 1);
      }
      this._parent = null;
      return this;
    }
    // Document.create() appends to document.body without setting _parent, so a
    // top-level element reached neither branch and remove() silently did
    // nothing — with no error to tell the caller it had not worked.
    if (this._document) {
      const idx = this._document.body.indexOf(this);
      if (idx >= 0) {
        this._document.body.splice(idx, 1);
      }
    }
    return this;
  }

  empty() {
    clearRawMarkup(this.children);
    this.children.length = 0;
    return this;
  }

  clone() {
    if (!this._document) throw new Error('[Element] Cannot clone: no document');
    const el = this._document._poolElement(this.tag);
    for (const k of Object.keys(this.attrs)) el.attrs[k] = this.attrs[k];
    if (el.attrs.id) el.attrs.id = this._ridGen();
    el._classes = [...this._classes];
    el._classSet = this._classSet ? new Set(this._classSet) : null;
    // Copied rule by rule, not as flattened text: a clone that collapsed its
    // rules into one raw entry would stop de-duplicating against the original,
    // and every clone of a styled element would re-emit rules already in the page.
    for (const [key, css] of this._cssRules.entries()) el._cssRules.add(key, css);
    el._inlineStyles = this._inlineStyles ? { ...this._inlineStyles } : null;
    // Object state is deep-copied so a clone does not share mutable state with
    // its source. state() refuses values that cannot be serialised, but _state
    // can still arrive through fromJSON() or a direct assignment, so a failed
    // copy falls back to sharing the reference — a lesser wrong than throwing
    // out of a tree operation.
    el._state = this._state;
    if (this._state !== null && typeof this._state === 'object') {
      try {
        el._state = JSON.parse(JSON.stringify(this._state));
      } catch (err) {
        this._recordCallbackFailure('clone:state', err);
        if (CONFIG.mode === 'dev') {
          console.error(`[Element] Could not deep-copy state while cloning <${this.tag}>; the clone shares it:`, err.message);
        }
      }
    }
    el.hydrate = this.hydrate;
    el._portalTarget = this._portalTarget;
    // Handlers and bindings address their element by id at hydration time, so they
    // must follow the clone's regenerated id — otherwise every clone re-registers
    // against the source element, leaving the clones inert.
    if (this.events.length > 0) el.events = this.events.map(e => ({ ...e, id: el.attrs.id }));
    if (this._stateBindings.length > 0) el._stateBindings = this._stateBindings.map(b => ({ ...b, id: el.attrs.id }));
    if (this._lifecycle.length > 0) el._lifecycle = this._lifecycle.map(h => ({ ...h, id: el.attrs.id }));
    if (this._computed) el._computed = this._computed;
    for (const [index, child] of this.children.entries()) {
      if (child instanceof Element) {
        const cloned = child.clone();
        cloned._parent = el;
        el.children.push(cloned);
      } else {
        if (isRawMarkup(this.children, index)) rawMarkup(el.children, child);
        else el.children.push(child);
      }
    }
    return el;
  }

  find(tag) {
    const target = normalizeTagName(tag);
    for (const child of this.children) {
      if (child instanceof Element) {
        if (child.tag === target) return child;
        const found = child.find(tag);
        if (found) return found;
      }
    }
    return null;
  }

  findById(id) {
    for (const child of this.children) {
      if (child instanceof Element) {
        if (child.attrs.id === id) return child;
        const found = child.findById(id);
        if (found) return found;
      }
    }
    return null;
  }

  findAll(tag) {
    const target = normalizeTagName(tag);
    const results = [];
    const walk = (el) => {
      for (const child of el.children) {
        if (child instanceof Element) {
          if (child.tag === target) results.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return results;
  }

  closest(tag) {
    const target = normalizeTagName(tag);
    let current = this._parent;
    while (current) {
      if (current.tag === target) return current;
      current = current._parent;
    }
    return null;
  }

  html() {
    const { renderNode } = require('./renderer');
    const ctx = { events: [], states: [], styles: [], seenCss: new Set(), computed: [], stateBindings: [], lifecycles: [], portals: [], oncreates: [], globalState: {} };
    return renderNode(this, ctx);
  }

  /* ==== ATTRIBUTES ==== */

  attr(key, value) {
    const name = toKebab(key);
    // setAttrs() has always refused these three; attr() did not, so
    // attr('__proto__', {...}) replaced the prototype of this element's attrs
    // object and every enumerable property on it was then rendered as an
    // attribute. One guard on one of two twin paths is how that survived.
    if (name === '__proto__' || name === 'constructor' || name === 'prototype') return this;
    this.attrs[name] = value;
    return this;
  }

  /** @deprecated Use attr(). */
  attribute(key, value) {
    warnDeprecated('Element.attribute()', 'Element.attr()');
    return this.attr(key, value);
  }

  id(v) {
    this.attrs.id = v || this._ridGen();
    return this;
  }

  setAttrs(obj) {
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        this.attrs[toKebab(k)] = obj[k];
      }
    }
    return this;
  }

  data(obj) {
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) this.attrs['data-' + toKebab(k)] = obj[k];
    }
    return this;
  }

  aria(obj) {
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) this.attrs['aria-' + toKebab(k)] = obj[k];
    }
    return this;
  }

  /* ---- Attribute Shortcuts ---- */
  href(url) { return this.attr('href', url); }
  src(url) { return this.attr('src', url); }
  type(t) { return this.attr('type', t); }
  placeholder(t) { return this.attr('placeholder', t); }
  value(v) { return this.attr('value', v); }
  name(n) { return this.attr('name', n); }
  role(r) { return this.attr('role', r); }
  for(id) { return this.attr('for', id); }
  title(t) { return this.attr('title', t); }
  tabindex(n) { return this.attr('tabindex', n); }
  action(url) { return this.attr('action', url); }
  method(m) { return this.attr('method', m); }
  target(t) { return this.attr('target', t); }
  rel(r) { return this.attr('rel', r); }
  alt(a) { return this.attr('alt', a); }
  width(w) { return this.attr('width', w); }
  height(h) { return this.attr('height', h); }
  min(v) { return this.attr('min', v); }
  max(v) { return this.attr('max', v); }
  step(v) { return this.attr('step', v); }
  pattern(p) { return this.attr('pattern', p); }
  required(v = true) { if (v) this.attrs.required = 'required'; else delete this.attrs.required; return this; }
  readonly(v = true) { if (v) this.attrs.readonly = 'readonly'; else delete this.attrs.readonly; return this; }
  autofocus(v = true) { if (v) this.attrs.autofocus = 'autofocus'; else delete this.attrs.autofocus; return this; }
  autocomplete(v) { return this.attr('autocomplete', v || 'off'); }
  multiple(v = true) { if (v) this.attrs.multiple = 'multiple'; else delete this.attrs.multiple; return this; }
  checked(v = true) { if (v) this.attrs.checked = 'checked'; else delete this.attrs.checked; return this; }
  selected(v = true) { if (v) this.attrs.selected = 'selected'; else delete this.attrs.selected; return this; }

  disabled(v = true) {
    if (v) this.attrs.disabled = 'disabled';
    else delete this.attrs.disabled;
    return this;
  }

  hidden(v = true) {
    if (v) this.attrs.hidden = 'hidden';
    else delete this.attrs.hidden;
    return this;
  }

  contentEditable(v = true) {
    this.attrs.contenteditable = v ? 'true' : 'false';
    return this;
  }

  draggable(v = true) {
    this.attrs.draggable = v ? 'true' : 'false';
    return this;
  }

  /* ==== CSS / CLASSES ==== */

  /**
   * Scoped CSS. Accepts nested blocks beside ordinary declarations:
   *
   *   el.css({
   *     color: 'red',
   *     '&:hover': { color: 'blue' },
   *     '& .child': { margin: '0' },
   *     '@media (min-width: 40em)': { padding: '8px' },
   *   })
   *
   * Nested blocks flatten into separate rules sharing this element's generated
   * class — the same output `hover()` and `media()` produce — so the result
   * parses in every browser rather than depending on native CSS nesting.
   */
  css(s) {
    if (!s || typeof s !== 'object') return this;
    const rule = compileNestedRules(s, { prefix: 'c', onInvalid: (k) => warnInvalidCss('css', k) });
    if (!rule) return this;
    if (CONFIG.mode === 'dev' && this._document && this._document._cssRegistry) {
      const reg = this._document._cssRegistry;
      if (reg.has(rule.className) && reg.get(rule.className) !== rule.declarations) {
        console.warn(`[css] Hash collision: class "${rule.className}" maps to two different CSS strings.\n  Existing: ${reg.get(rule.className)}\n  New:      ${rule.declarations}`);
      } else {
        reg.set(rule.className, rule.declarations);
      }
    }
    this._addClassName(rule.className);
    for (const [key, css] of rule.rules) this._cssRules.add(key, css);
    return this;
  }

  style(prop, value) {
    if (!this._inlineStyles) this._inlineStyles = {};
    // The style attribute is HTML-escaped at render, so a property name cannot
    // introduce markup here — but "color:red;pointer-events" as a name would
    // still smuggle a second declaration into the attribute. Validate the same
    // way as css() so neither path accepts a name that is really a declaration.
    if (typeof prop === 'object') {
      for (const [name, declValue] of canonicalizeDeclarations(prop, (k) => warnInvalidCss('style', k))) {
        this._inlineStyles[name] = declValue;
      }
    } else if (prop && value != null) {
      const name = typeof prop === 'string' && prop.startsWith('--') ? prop : toKebab(prop);
      if (isValidCssProperty(name)) this._inlineStyles[name] = sanitizeCssValue(value);
      else warnInvalidCss('style', prop);
    }
    const parts = [];
    for (const k of Object.keys(this._inlineStyles)) parts.push(`${k}:${this._inlineStyles[k]}`);
    if (parts.length) this.attrs.style = parts.join(';') + ';';
    return this;
  }

  addClass(...names) {
    for (const n of names) {
      if (n && typeof n === 'string') {
        for (const p of n.split(' ')) { if (p) this._addClassName(p); }
      }
    }
    return this;
  }

  removeClass(...names) {
    for (const n of names) {
      if (n && typeof n === 'string') {
        for (const p of n.split(' ')) {
          if (p && this.hasClass(p)) {
            this._classSet?.delete(p);
            const idx = this._classes.indexOf(p);
            if (idx >= 0) this._classes.splice(idx, 1);
          }
        }
      }
    }
    return this;
  }

  toggleClass(condition, name) {
    if (!name) return this;
    if (condition) this._addClassName(name);
    else this.removeClass(name);
    return this;
  }

  classIf(condition, trueClass, falseClass) {
    if (condition && trueClass) this._addClassName(trueClass);
    else if (!condition && falseClass) this._addClassName(falseClass);
    return this;
  }

  classMap(map) {
    if (map && typeof map === 'object') {
      for (const k of Object.keys(map)) { if (map[k]) this._addClassName(k); }
    }
    return this;
  }

  hasClass(name) { return this._classSet ? this._classSet.has(name) : this._classes.includes(name); }

  _addClassName(name) {
    if (this.hasClass(name)) return;
    // One class needs only the ordered array. Index additional names for fast lookups.
    if (this._classes.length && !this._classSet) this._classSet = new Set(this._classes);
    this._classSet?.add(name);
    this._classes.push(name);
  }

  /* ==== SLOTS ==== */

  slot(name = 'default') {
    if (!this._slots) this._slots = {};
    if (!this.attrs.id) this.id();
    this._slots[name] = this.attrs.id;
    this.attr('data-slot', name);
    return this;
  }

  fillSlot(name, contentFn) {
    const slotEl = this._findSlot(name);
    if (slotEl && typeof contentFn === 'function') contentFn(slotEl);
    return this;
  }

  _findSlot(name) {
    for (const child of this.children) {
      if (child instanceof Element) {
        if (child.attrs['data-slot'] === name) return child;
        const found = child._findSlot(name);
        if (found) return found;
      }
    }
    return null;
  }

  /* ==== PORTAL ==== */

  portal(targetId) {
    if (typeof targetId !== 'string' || !targetId) return this;
    if (!this.attrs.id) this.id();
    this._portalTarget = targetId;
    this.hydrate = true;
    return this;
  }

  /* ==== STATE & EVENTS ==== */

  _recordCallbackFailure(callbackType, error) {
    if (this._document && typeof this._document._recordCallbackFailure === 'function') {
      this._document._recordCallbackFailure(callbackType, error, this);
    }
  }

  bind(stateKey, templateFn = (val) => val, context) {
    if (!this.attrs.id) this.id();
    try {
      const fnSource = typeof templateFn === 'function'
        ? sanitizeFunctionSource(templateFn, CONFIG.maxComputedFnSize)
        : '(val) => val';
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'text', context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:text', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bind function:', err.message);
    }
    return this;
  }

  /** Reactively show/hide this element. fn(val) => truthy = visible. */
  bindShow(stateKey, fn = (val) => val, context) {
    if (!this.attrs.id) this.id();
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'show', context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:show', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindShow function:', err.message);
    }
    return this;
  }

  /** Show this element when State[stateKey] strictly equals expectedValue. */
  showWhen(stateKey, expectedValue) {
    if (!this.attrs.id) this.id();
    try {
      const expected = safeJsonStringify(expectedValue);
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: `function(value){return Object.is(value,${expected});}`, bindType: 'show' });
      this.hydrate = true;
    } catch (err) {
      if (CONFIG.mode === 'dev') console.error('[Element] showWhen value must be JSON-serializable:', err.message);
    }
    return this;
  }

  /** Reactively set className. fn(val) => string of classes. */
  bindClass(stateKey, fn, context) {
    if (!this.attrs.id) this.id();
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'class', context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:class', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindClass function:', err.message);
    }
    return this;
  }

  /** Toggle one class when State[stateKey] strictly equals expectedValue. */
  classWhen(stateKey, expectedValue, className) {
    if (typeof className !== 'string' || !className.trim() || /\s/.test(className.trim())) {
      if (CONFIG.mode === 'dev') console.error('[Element] classWhen requires one non-empty class name.');
      return this;
    }
    if (!this.attrs.id) this.id();
    try {
      this._stateBindings.push({
        stateKey, id: this.attrs.id, bindType: 'classToggle',
        expectedValue: safeJsonStringify(expectedValue), className: className.trim()
      });
      this.hydrate = true;
    } catch (err) {
      if (CONFIG.mode === 'dev') console.error('[Element] classWhen value must be JSON-serializable:', err.message);
    }
    return this;
  }

  /** Reactively set an attribute. fn(val) => string | null (null removes the attribute). */
  bindAttr(stateKey, attrName, fn = (val) => val, context) {
    const safeAttrName = toKebab(attrName);
    if (!isValidAttrKey(safeAttrName)) {
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindAttr attribute name:', attrName);
      return this;
    }
    if (!this.attrs.id) this.id();
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'attr', attrName: safeAttrName, context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:attr', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindAttr function:', err.message);
    }
    return this;
  }

  /** Reactively apply inline styles. fn(val) => { prop: value } object. */
  bindStyle(stateKey, fn, context) {
    if (!this.attrs.id) this.id();
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._stateBindings.push({ stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'style', context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:style', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindStyle function:', err.message);
    }
    return this;
  }

  /** Reactively set a DOM property (e.g. 'value', 'checked', 'innerHTML'). fn(val) => value. */
  bindProp(stateKey, prop, fn = (val) => val, context) {
    if (!this.attrs.id) this.id();
    try {
      // Refused before the callback is even compiled, so a rejected binding
      // contributes no client code at all. innerHTML/outerHTML/srcdoc would
      // parse a state value as markup; anything outside the allowlist is refused
      // rather than guessed at, because a property that turns out to be a sink is
      // a silent XSS while an unsupported one is a visible error.
      const kind = classifyBindableProp(prop);
      if (kind === 'markup') {
        throw new Error(`bindProp cannot bind "${prop}": it parses its value as HTML. Use bind() for text, or set the markup with appendUnsafe() at build time.`);
      }
      if (kind === 'unknown') {
        throw new Error(`bindProp does not support the property "${prop}". Supported: value, checked, selected, disabled, open, hidden, readOnly, required, textContent, href, src, action, formAction, poster, cite.`);
      }
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._stateBindings.push({
        stateKey, id: this.attrs.id, templateFn: fnSource, bindType: 'prop', prop,
        // Tells the compiler to emit the URL scheme guard around the assignment.
        propIsUrl: kind === 'url',
        context: safeJsonStringify(context)
      });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('binding:prop', err);
      if (CONFIG.mode === 'dev') console.error('[Element] Invalid bindProp function:', err.message);
    }
    return this;
  }

  /**
   * Two-way input binding: syncs State[stateKey] → input.value AND input changes → State[stateKey].
   * Equivalent to calling bindProp(stateKey, 'value') + on('input', ...) together.
   */
  bindInput(stateKey) {
    this.bindProp(stateKey, 'value');
    if (!this.attrs.id) this.id();
    // Hardcoded trusted source — cannot use sanitizeFunctionSource because that blocks new Function()
    this.events.push({ event: 'input', id: this.attrs.id, fn: `function(){State[${safeJsonStringify(stateKey)}]=this.value;}` });
    this.hydrate = true;
    return this;
  }

  state(v) {
    // Rejected at the call site, as an invalid callback is. The value is
    // serialised into the page at render time, so an unserialisable one used to
    // be stored happily and then take the whole render down with a bare
    // JSON.stringify TypeError that named neither this element nor the value.
    // An element built outside a document has nothing to record against.
    const doc = this._document;
    if (doc && !doc._acceptStateValue('state', v, this)) return this;

    if (!this.attrs.id) this.id();
    this._state = v;
    this._stateStore[this.attrs.id] = v;
    this.hydrate = true;
    return this;
  }

  computed(fn) {
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxComputedFnSize);
      this._computed = fnSource;
      if (!this.attrs.id) this.id();
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure('computed', err);
      if (CONFIG.mode === 'dev') console.error('Invalid computed function:', err);
    }
    return this;
  }

  on(ev, fn, context, options) {
    try {
      // Store source string now — prevents fn.toString() override at render time
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxEventFnSize);
      if (!this.attrs.id) this.id();
      this.events.push({
        event: ev, id: this.attrs.id, fn: fnSource,
        context: safeJsonStringify(context),
        options: normalizeEventOptions(options)
      });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure(`event:${ev}`, err);
      if (CONFIG.mode === 'dev') console.error('Invalid event handler:', err.message);
    }
    return this;
  }

  bindState(target, ev, fn, context) {
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxEventFnSize);
      if (!this.attrs.id) this.id();
      if (!target.attrs.id) target.id();
      this.events.push({ event: ev, id: this.attrs.id, targetId: target.attrs.id, fn: fnSource, context: safeJsonStringify(context) });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure(`event:${ev}`, err);
      if (CONFIG.mode === 'dev') console.error('Invalid state binding:', err.message);
    }
    return this;
  }

  /** Set a state value on click without serializing a user callback. */
  setStateOnClick(stateKey, value) {
    try {
      if (!this.attrs.id) this.id();
      const fnSource = `function(){State[${safeJsonStringify(stateKey)}]=${safeJsonStringify(value)};}`;
      this.events.push({ event: 'click', id: this.attrs.id, fn: fnSource });
      this.hydrate = true;
    } catch (err) {
      if (CONFIG.mode === 'dev') console.error('[Element] setStateOnClick value must be JSON-serializable:', err.message);
    }
    return this;
  }

  _addLifecycle(type, stateKey, fn) {
    try {
      const fnSource = sanitizeFunctionSource(fn, CONFIG.maxEventFnSize);
      if (!this.attrs.id) this.id();
      this._lifecycle.push({ type, stateKey, id: this.attrs.id, fn: fnSource });
      this.hydrate = true;
    } catch (err) {
      this._recordCallbackFailure(`lifecycle:${type}`, err);
      if (CONFIG.mode === 'dev') console.error(`[Element] Invalid on${type} function:`, err.message);
    }
    return this;
  }

  /** Run once after this DOM element is mounted. A returned function runs during destroy. */
  onMount(fn) { return this._addLifecycle('mount', null, fn); }

  /** Run whenever the named root state key changes after mount. */
  onUpdate(stateKey, fn) {
    if (typeof stateKey !== 'string' || !stateKey) {
      if (CONFIG.mode === 'dev') console.error('[Element] onUpdate requires a non-empty state key.');
      return this;
    }
    return this._addLifecycle('update', stateKey, fn);
  }

  /** Run once after this DOM element is removed. */
  onDestroy(fn) { return this._addLifecycle('destroy', null, fn); }

  /* ---- Event Shorthands ---- */
  onClick(fn, context, options) { return this.on('click', fn, context, options); }
  onChange(fn, context, options) { return this.on('change', fn, context, options); }
  onInput(fn, context, options) { return this.on('input', fn, context, options); }
  onSubmit(fn, context, options) { return this.on('submit', fn, context, options); }
  onKeydown(fn, context, options) { return this.on('keydown', fn, context, options); }
  onKeyup(fn, context, options) { return this.on('keyup', fn, context, options); }
  onKeypress(fn, context, options) { return this.on('keypress', fn, context, options); }
  onFocus(fn, context, options) { return this.on('focus', fn, context, options); }
  onBlur(fn, context, options) { return this.on('blur', fn, context, options); }
  onMouseenter(fn, context, options) { return this.on('mouseenter', fn, context, options); }
  onMouseleave(fn, context, options) { return this.on('mouseleave', fn, context, options); }
  onMousedown(fn, context, options) { return this.on('mousedown', fn, context, options); }
  onMouseup(fn, context, options) { return this.on('mouseup', fn, context, options); }
  onMousemove(fn, context, options) { return this.on('mousemove', fn, context, options); }
  onDblclick(fn, context, options) { return this.on('dblclick', fn, context, options); }
  onContextmenu(fn, context, options) { return this.on('contextmenu', fn, context, options); }
  onScroll(fn, context, options) { return this.on('scroll', fn, context, options); }
  onLoad(fn, context, options) { return this.on('load', fn, context, options); }
  onError(fn, context, options) { return this.on('error', fn, context, options); }
  onDragstart(fn, context, options) { return this.on('dragstart', fn, context, options); }
  onDragend(fn, context, options) { return this.on('dragend', fn, context, options); }
  onDragover(fn, context, options) { return this.on('dragover', fn, context, options); }
  onDrop(fn, context, options) { return this.on('drop', fn, context, options); }
  onTouchstart(fn, context, options) { return this.on('touchstart', fn, context, options); }
  onTouchend(fn, context, options) { return this.on('touchend', fn, context, options); }
  onTouchmove(fn, context, options) { return this.on('touchmove', fn, context, options); }

  /* ==== VISIBILITY / STATE TOGGLES ==== */

  show() { delete this.attrs.hidden; return this; }
  hide() { this.attrs.hidden = 'hidden'; return this; }
  enable() { delete this.attrs.disabled; return this; }
  disable() { this.attrs.disabled = 'disabled'; return this; }
  focus() { this.attrs.autofocus = 'autofocus'; return this; }

  /* ==== ADDITIONAL TREE MANIPULATION ==== */

  /** Replace this element in its parent with another element */
  replaceWith(other) {
    const siblings = this._siblingList();
    if (!siblings) return other;
    if (other instanceof Element) {
      if (other === this) return other;
      if (this._containsSelfOrAncestor(other)) {
        if (CONFIG.mode === 'dev') {
          console.error(`[Element] Ignored replacing <${this.tag}> with its own ancestor.`);
        }
        return other;
      }
      if (other._document && this._document && other._document !== this._document) {
        if (CONFIG.mode === 'dev') {
          console.error(`[Element] Ignored replacing <${this.tag}> with an element from a different document.`);
        }
        return other;
      }
      other._detach();
    }
    // Resolved after the detach, which can shift this element's index.
    const list = this._siblingList();
    const idx = list.indexOf(this);
    if (idx >= 0) {
      if (other instanceof Element) {
        other._parent = this._parent;
        list[idx] = other;
      } else {
        // A non-Element replacement is text, and text is escaped. This was the
        // only insertion point that stored the raw string: append(), text(),
        // before(), after(), insertAt() and prependChild() all escape, and
        // renderNode() emits a non-Element child verbatim — so a string here was
        // an unannounced appendUnsafe().
        discardRawMarkup(list, idx);
        list[idx] = escapeHtml(other);
      }
      this._parent = null;
    }
    return other;
  }

  /** Insert child at the beginning */
  prependChild(child) {
    if (child instanceof Element) {
      if (!this._adopt(child)) return this;
      this.children.unshift(child);
      return this;
    }
    this.children.unshift(escapeHtml(child));
    return this;
  }

  /** Insert child at a specific index */
  insertAt(index, child) {
    if (child instanceof Element) {
      // _adopt() may remove the child from this very list, so clamp afterwards.
      if (!this._adopt(child)) return this;
      const clamped = normalizeArrayIndex(index, this.children.length);
      this.children.splice(clamped, 0, child);
      return this;
    }
    const clamped = normalizeArrayIndex(index, this.children.length);
    this.children.splice(clamped, 0, escapeHtml(child));
    return this;
  }

  /** Number of children */
  childCount() { return this.children.length; }

  /** Get parent element */
  parent() { return this._parent; }

  /** Position in parent's children array */
  index() {
    if (!this._parent) return -1;
    return this._parent.children.indexOf(this);
  }

  /** Get all sibling elements (excluding self) */
  siblings() {
    if (!this._parent) return [];
    return this._parent.children.filter(c => c !== this && c instanceof Element);
  }

  /** Next sibling element */
  nextSibling() {
    if (!this._parent) return null;
    const idx = this._parent.children.indexOf(this);
    for (let i = idx + 1; i < this._parent.children.length; i++) {
      if (this._parent.children[i] instanceof Element) return this._parent.children[i];
    }
    return null;
  }

  /** Previous sibling element */
  prevSibling() {
    if (!this._parent) return null;
    const idx = this._parent.children.indexOf(this);
    for (let i = idx - 1; i >= 0; i--) {
      if (this._parent.children[i] instanceof Element) return this._parent.children[i];
    }
    return null;
  }

  /** Check if this is a void/self-closing element */
  isVoid() { return VOID_ELEMENTS.has(this.tag); }

  /** Alias for html() */
  toString() { return this.html(); }

  /** Tooltip — sets title + aria-describedby */
  tooltip(text) {
    if (!this.attrs.id) this.id();
    this.attrs.title = text;
    this.attrs['aria-describedby'] = this.attrs.id + '-tip';
    return this;
  }

  /* ==== CSS PSEUDO-CLASS & RESPONSIVE ==== */

  /**
   * Styles for any pseudo-class — the primitive the named helpers below are
   * built from.
   *
   *   el.pseudoClass('hover', { color: 'blue' })
   *   el.pseudoClass('focus-visible', { outline: '2px solid' })
   *   el.pseudoClass('nth-of-type(2n+1)', { background: '#eee' })
   *   el.pseudoClass('not(.disabled)', { cursor: 'pointer' })
   *
   * This exists so the API stops needing a new method per pseudo-class. The six
   * named helpers cover the states most pages use and are staying; anything
   * else — `:checked`, `:focus-visible`, `:nth-of-type()`, `:is()` — is reachable
   * here rather than by adding a seventh, an eighth and a ninth method.
   *
   * The name is validated as an identifier plus an optional argument, the same
   * check every helper below already goes through.
   */
  pseudoClass(name, rules) { return this._pseudoClass(name, rules); }

  /** :hover styles */
  hover(rules) { return this._pseudoClass('hover', rules); }

  /** :focus styles (CSS, not event) */
  focusCss(rules) { return this._pseudoClass('focus', rules); }

  /** :active styles */
  active(rules) { return this._pseudoClass('active', rules); }

  /** :first-child styles */
  firstChild(rules) { return this._pseudoClass('first-child', rules); }

  /** :last-child styles */
  lastChild(rules) { return this._pseudoClass('last-child', rules); }

  /** :nth-child(n) styles */
  nthChild(n, rules) { return this._pseudoClass(`nth-child(${n})`, rules); }

  /** ::before / ::after pseudo-element */
  pseudo(which, rules) {
    if (!rules || typeof rules !== 'object') return this;
    const rule = compileScopedRule(rules, {
      prefix: 'p', pseudoElement: which, onInvalid: (k) => warnInvalidCss('pseudo', k),
    });
    // A rejected pseudo-element name is reported rather than emitted: `which` is
    // interpolated straight into the rule, so an unchecked one wrote arbitrary
    // stylesheet text — up to and including "}</style>".
    if (!rule) { warnInvalidCss('pseudo', which); return this; }
    this._addClassName(rule.className);
    this._cssRules.add(rule.className, rule.css);
    return this;
  }

  /** @media query scoped to this element */
  media(query, rules) {
    if (!rules || typeof rules !== 'object') return this;
    const rule = compileScopedRule(rules, {
      prefix: 'm', media: query, onInvalid: (k) => warnInvalidCss('media', k),
    });
    // Document.mediaQuery() has always validated its query; this path did not,
    // so the same argument was safe at document level and unsafe at element level.
    if (!rule) { warnInvalidCss('media', query); return this; }
    this._addClassName(rule.className);
    this._cssRules.add(rule.className, rule.css);
    return this;
  }

  /**
   * @supports block scoped to this element.
   *   el.supports('(display: grid)', { display: 'grid' })
   */
  supports(condition, rules) {
    if (!rules || typeof rules !== 'object') return this;
    const rule = compileScopedRule(rules, {
      prefix: 's', supports: condition, onInvalid: (k) => warnInvalidCss('supports', k),
    });
    if (!rule) { warnInvalidCss('supports', condition); return this; }
    this._addClassName(rule.className);
    this._cssRules.add(rule.className, rule.css);
    return this;
  }

  /**
   * @container block scoped to this element.
   *   el.containerQuery('(min-width: 20em)', { padding: '2rem' })
   *   el.containerQuery('sidebar (min-width: 20em)', { padding: '2rem' })
   *
   * Named `containerQuery` rather than `container` because `container()` is
   * already a layout helper on this prototype — and because `applyShortcuts()`
   * runs after the class body, a clash would not have been an error, it would
   * have silently replaced this method.
   *
   * A container query resolves against the nearest ancestor that declares
   * `container-type`, which is an ordinary declaration — set it with
   * `css({ containerType: 'inline-size' })` on that ancestor. Nothing here can
   * check that it exists, and a query with no container simply never matches.
   */
  containerQuery(query, rules) {
    if (!rules || typeof rules !== 'object') return this;
    const rule = compileScopedRule(rules, {
      prefix: 'q', container: query, onInvalid: (k) => warnInvalidCss('container', k),
    });
    if (!rule) { warnInvalidCss('container', query); return this; }
    this._addClassName(rule.className);
    this._cssRules.add(rule.className, rule.css);
    return this;
  }

  /** CSS transition shorthand */
  transition(props) {
    if (typeof props === 'string') return this.style('transition', props);
    if (props && typeof props === 'object') {
      const { property = 'all', duration = '0.3s', timing = 'ease', delay = '0s' } = props;
      return this.style('transition', `${property} ${duration} ${timing} ${delay}`);
    }
    return this;
  }

  /** CSS transform shorthand */
  transform(value) { return this.style('transform', value); }

  /** Link to a keyframe animation */
  animate(keyframeName, options = {}) {
    if (!options || typeof options !== 'object') options = {};
    const { duration = '1s', timing = 'ease', delay = '0s', iterations = '1', direction = 'normal', fillMode = 'none' } = options;
    return this.style('animation', `${keyframeName} ${duration} ${timing} ${delay} ${iterations} ${direction} ${fillMode}`);
  }

  /* ---- CSS property shorthands ---- */
  /* Six one-property aliases over style(), each saving nothing over the
   * primitive it calls — `opacity(0.5)` against `style('opacity', 0.5)` — while
   * standing as an invitation to add a seventh for the next property someone
   * wants. That is the growth this deprecation stops; `style()` and `css()`
   * already cover every property, including the ones these never got around to.
   *
   * `size()`, `transition()`, `transform()` and `animate()` below are NOT
   * deprecated: each builds a composite value or sets more than one property,
   * so they are doing work rather than renaming it.
   */

  /** @deprecated Use style('opacity', n). */
  opacity(n) { warnDeprecated('Element.opacity()', "Element.style('opacity', n)"); return this.style('opacity', String(n)); }
  /** @deprecated Use style('z-index', n). */
  zIndex(n) { warnDeprecated('Element.zIndex()', "Element.style('z-index', n)"); return this.style('z-index', String(n)); }
  /** @deprecated Use style('cursor', type). */
  cursor(type) { warnDeprecated('Element.cursor()', "Element.style('cursor', type)"); return this.style('cursor', type); }
  /** @deprecated Use style('overflow', value). */
  overflow(value) { warnDeprecated('Element.overflow()', "Element.style('overflow', value)"); return this.style('overflow', value); }
  /** @deprecated Use style('display', value). */
  display(value) { warnDeprecated('Element.display()', "Element.style('display', value)"); return this.style('display', value); }
  /** @deprecated Use style('position', value). */
  position(value) { warnDeprecated('Element.position()', "Element.style('position', value)"); return this.style('position', value); }
  size(w, h) { this.style('width', w); if (h != null) this.style('height', h); else this.style('height', w); return this; }

  /* ==== FORM VALIDATION ATTRIBUTES ==== */
  minLength(n) { return this.attr('minlength', n); }
  maxLength(n) { return this.attr('maxlength', n); }
  accept(types) { return this.attr('accept', types); }
  rows(n) { return this.attr('rows', n); }
  cols(n) { return this.attr('cols', n); }

  /* ---- Internal pseudo-class helper ---- */
  _pseudoClass(pseudo, rules) {
    if (!rules || typeof rules !== 'object') return this;
    const rule = compileScopedRule(rules, {
      prefix: 'h', pseudo, onInvalid: (k) => warnInvalidCss('pseudo-class', k),
    });
    // Reached from hover/focusCss/active/firstChild/lastChild and, with a caller
    // supplied argument, nthChild(n) — where `n` was interpolated unchecked.
    if (!rule) { warnInvalidCss('pseudo-class', pseudo); return this; }
    this._addClassName(rule.className);
    this._cssRules.add(rule.className, rule.css);
    return this;
  }

  /* ==== SPA COMPILATION ==== */

  /** Append static tr definitions to a tbody without creating Element objects per row. */
  bulkRows(rows, renderRow) {
    if (this.tag !== 'tbody' || !Array.isArray(rows) || typeof renderRow !== 'function') {
      throw new TypeError('[bulkRows] Requires a tbody, an array, and a row renderer');
    }

    const { nodeDefToHtml } = require('./live');
    const rules = new RuleSet();
    const markup = [];
    try {
      for (let index = 0; index < rows.length; index++) {
        const row = renderRow(rows[index], index);
        if (row == null) continue;
        if (row.tag !== 'tr') throw new TypeError('The row renderer must return a tr definition');
        markup.push(nodeDefToHtml(row, rules));
      }
      this.appendUnsafe(markup.join(''));
      for (const [key, css] of rules.entries()) this._cssRules.add(key, css);
      return this;
    } catch (error) {
      throw new Error('[bulkRows] Could not render table rows: ' + error.message, { cause: error });
    }
  }

  /**
   * Compile a reactive list as a child of this element.
   * itemFn(item, index) must return a NodeDef plain object.
   */
  liveList(stateKey, itemFn, options = {}) {
    if (!this._document) throw new Error('[Element] liveList requires a document');
    const { compileLiveList } = require('./live');
    return compileLiveList(this._document, this, stateKey, itemFn, options);
  }

  /* ==== COMPONENT SYSTEM ==== */

  component(name, props = {}, overrides = {}) {
    const { components, applyComponent } = require('./components');
    const { fn, options } = components.get(name);
    const tag = overrides.tag || options.tag || 'div';
    const el = this.child(tag);
    applyComponent(el, fn, props);
    return el;
  }

  use(componentFn, props = {}, tag = 'div') {
    const { applyComponent } = require('./components');
    const el = this.child(tag);
    applyComponent(el, componentFn, props);
    return el;
  }

  /**
   * Render this element (and its children) to a static HTML+CSS fragment.
   * Use this to pre-build reusable chunks (navbars, footers, etc.) once at
   * server startup, then inject them into every request with doc.stamp().
   *
   * @returns {{ html: string, css: string }}
   */
  renderFragment() {
    const { renderNode } = require('./renderer');
    const ctx = {
      events: [], states: [], styles: [], seenCss: new Set(),
      computed: [], stateBindings: [], lifecycles: [], oncreates: [], globalState: {}
    };
    const html = renderNode(this, ctx);
    // A fragment carries only markup and CSS, so anything that needs hydration is
    // dropped here. Warn instead of silently emitting elements whose handlers were
    // collected into ctx and then discarded.
    if (CONFIG.mode === 'dev' &&
      (ctx.events.length > 0 || ctx.stateBindings.length > 0 || ctx.states.length > 0 ||
       ctx.lifecycles.length > 0 || ctx.computed.length > 0)) {
      console.warn('[Element] renderFragment() returns static HTML and CSS only; events, state, bindings, and lifecycle hooks on this subtree are not included in the fragment. Build interactive markup on the document instead.');
    }
    return { html, css: ctx.styles.join('') };
  }
}

// Apply shared shortcuts (tag helpers, form helpers, layout helpers, data helpers, each/when)
const { applyShortcuts } = require('./shortcuts');
applyShortcuts(Element.prototype, 'child');

module.exports = {
  Element,
  createChildArray,
  rawMarkup,
  isRawMarkup,
  clearRawMarkup,
};
