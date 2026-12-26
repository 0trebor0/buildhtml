// ESM entry point.
//
// Node infers named exports from CommonJS by static analysis, and that analysis
// fails on this package: the `get responseCache()` accessor in lib/index.js makes
// the lexer emit a bogus `get` binding and drop everything declared after it
// (metrics, Metrics, getCacheStats, healthCheck, resetPools and the compile*
// helpers). Re-exporting explicitly is what makes `import { metrics }` work.
//
// The CommonJS `responseCache` accessor can return a new cache after a policy
// change. This stable ESM proxy forwards every operation to the current cache,
// avoiding a named binding that would otherwise freeze the first instance.

import buildhtml from './index.js';

export const {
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
} = buildhtml;

export const responseCache = new Proxy({}, {
  get(_target, property) {
    const cache = buildhtml.responseCache;
    const value = Reflect.get(cache, property, cache);
    if (typeof value !== 'function') return value;
    return (...args) => {
      const current = buildhtml.responseCache;
      return Reflect.apply(Reflect.get(current, property, current), current, args);
    };
  },
});

export default buildhtml;
