'use strict';

const { createFragmentCache } = require('./cache');
const { Document, getResponseCache } = require('./document');
const { Element } = require('./element');
const { Head } = require('./head');
const { CONFIG, configure } = require('./config');
const { Metrics, metrics } = require('./metrics');
const { components } = require('./components');
const { resetPools } = require('./pools');
const { warnDeprecated } = require('./utils');
const { createCachedRenderer, clearCache, getCacheStats, healthCheck } = require('./middleware');
const { compileLiveList, compileHashRouter, compileHistoryRouter, compileViews } = require('./live');
const {
  TemplateParser, parseTemplate, renderTemplate, compileTemplate,
  renderFile, compileFile, templateEngine
} = require('./template');

/** Convenience factory: creates a Document with title, viewport, resetCss, and lang pre-applied. */
function page(title, options = {}) {
  const doc = new Document(options);
  if (title) doc.title(title);
  if (options.viewport !== false) doc.viewport();
  if (options.resetCss !== false) doc.resetCss();
  doc.lang(options.lang || 'en');
  return doc;
}

/**
 * Build and render a full page from a plain JSON/object definition.
 * Returns an HTML string.
 *
 *   renderFromJSON({ title: 'Home', body: [{ tag: 'h1', text: 'Hello' }] })
 */
function renderFromJSON(def, setup, options = {}) {
  if (typeof setup === 'object' && setup !== null && !Array.isArray(setup)) {
    options = setup;
    setup = null;
  }
  const doc = new Document(options);
  doc.fromJSON(def);
  if (typeof setup === 'function') setup(doc);
  return doc.render();
}

/**
 * @deprecated Use renderFromJSON().
 *
 * An exact alias, and the only pair in the export surface where two names name
 * one function with nothing to tell them apart — a reader meeting `renderJSON`
 * has to go and check whether it differs.
 */
function renderJSON(def, setup, options = {}) {
  warnDeprecated('renderJSON()', 'renderFromJSON()');
  return renderFromJSON(def, setup, options);
}

module.exports = {
  // Core
  Document,
  page,
  renderFromJSON,
  renderJSON,
  Element,
  Head,
  CONFIG,
  configure,

  // Components
  components,

  // Templates
  TemplateParser,
  parseTemplate,
  renderTemplate,
  compileTemplate,
  renderFile,
  compileFile,
  templateEngine,

  // Middleware
  createCachedRenderer,
  createFragmentCache,
  clearCache,
  get responseCache() { return getResponseCache(); },
  getCacheStats,
  resetPools,
  healthCheck,

  // Metrics
  Metrics,
  metrics,

  // SPA compilation
  compileLiveList,
  compileHashRouter,
  compileHistoryRouter,
  compileViews,
};
