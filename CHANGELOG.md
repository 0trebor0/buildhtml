# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases from 1.2.5 onward are tagged `v<version>` and published to npm with
[provenance](https://docs.npmjs.com/generating-provenance-statements) from the
`release` workflow. Versions before 1.2.5 were published without tags or release
notes; entries for them are reconstructed from git history and are summaries
rather than complete records.

## [Unreleased]

## [2.1.1] - 2026-12-26

### Fixed

- Template head metadata and nested registered components now use the same
  attribute parser and configured root tag as their documented counterparts.
- Document JSON snapshots preserve raw links, raw head and body markup, and
  inline scripts, while a nonce configured on `Head` protects generated scripts
  and styles on both buffered and streamed output. Raw markup nodes are emitted
  as `{ type: 'raw', content }`; snapshots containing them require this version
  or newer to restore markup correctly. Raw entries remain primitive strings in
  public trees, and serialized raw/text entries honor `if` at either depth.
- Keyframe compilation ignores inherited object properties, and the ESM entry
  point now exposes the declared named `responseCache` through a live proxy.
- Template head metadata resolves variables in direct and prepared templates.
  Lazy streams use one effective nonce, retained ESM cache methods follow cache
  replacement, and serialized element nodes remain valid in `NodeDef`.
- Public body and child arrays remain mutation-safe for raw-markup snapshots,
  including direct mutations and fractional insertion. Class output preserves
  entity-only raw markup.
- Reactive-list server and client paths agree for primitive children and combined
  text/raw HTML, and client CSS ignores inherited declarations. Templates retain
  authored child order, while generated state handlers preserve literal dollar
  tokens in target IDs.

### Performance

- Plain elements defer CSS map allocation and single-class elements avoid a
  separate class set. Recycled elements release references to the previous
  document and nested elements respect the configured pool limit.
- Dashboard benchmarks report GC activity, sample memory during construction
  and collect at least 100 untraced browser updates. Local baseline and comparison
  commands check throughput, p95 latency and memory across three rounds.

- Keyed table lists update simple text cells in place without building a
  replacement DOM row for each item.
- Keyed table rows with property getters use the normal renderer, preserving
  their existing update behavior.
- Simple keyed table rows collect only changed text and class values during
  validation, avoiding a second walk over unchanged cells.

- HTML rendering assembles each subtree in one pass, reducing intermediate
  string allocations for large dashboards.

### Security

- Head-only CSP nonces bypass document and middleware caches, and ordinary HTML
  sanitizes URL attributes even when their names use mixed case.

- Restored attribute bindings now reject markup and inline-event attributes,
  record refusals in validation, and sanitize URL values regardless of name
  casing. The compiler also checks names independently of restoration.
- Reactive list styles created in the browser retain the response nonce,
  allowing later state-driven CSS rules under a nonce-only Content Security Policy.

- Head styles now render only own class definitions, preventing an enumerable
  property on a polluted `Object.prototype` from injecting CSS or script markup.
- Reactive list URL attributes are guarded regardless of attribute-name casing,
  both in server HTML and during browser rebuilds. Uppercase and mixed-case
  `href`, `src`, and the other supported URL attributes no longer bypass checks.
- Cached rendering middleware no longer caches or shares a nonce-bearing
  `Document` returned by its builder. Concurrent waiters rebuild with their own
  request, so a builder-supplied CSP nonce cannot leak into another response.

### Added

- `tbody.bulkRows()` renders static table rows from escaped node definitions
  without allocating an Element for every row and cell. Table live lists support
  `containerTag: 'tbody'` for reactive rows with existing keyed updates.

- `createFragmentCache()` reuses trusted HTML sections across fresh page
  renders with entry and byte limits and optional expiry.

- `renderStream({ loadBody })` sends a page shell before asynchronous data
  loading finishes and signals cancellation when the consumer disconnects.

- Public routes can opt into a stale-while-revalidate grace period through
  `createCachedRenderer()`. Concurrent requests share one background rebuild.

- `TemplateParser.prepare(source)` parses reusable templates once and builds a
  fresh document with each request's variables.
- Response caching supports optional expiry through `cacheTtlMs` and a combined
  UTF-8 HTML byte budget through `cacheMaxBytes`.

- `renderStream({ retainOutput: false })` streams without keeping a copy of
  the completed HTML. The default still makes streamed output available to
  `output()` and `save()`.

- Class compilation and `saveBundle()` can initialize an external controller
  with direct references to authored DOM elements after mount.

- `saveBundle()` exports a same-stem CSS file and links it from the HTML head.
  Its rollback covers HTML, CSS, and JavaScript together.

- Added three runnable hash-navigation bundle examples, from a basic nav through
  route-driven panels to a responsive dashboard with linked project cards.

- `saveBundle()` supports native SVG and MathML trees and authored `:root` CSS.
  HTML body scripts activate in place after mounting, with ordered loading for
  external scripts that omit `async`.

- `saveBundle('public', { filename: 'name' })` accepts a directory directly and
  writes `public/name.html`, `public/name.css`, and `public/name.js`. Directory
  exports default to the stem `index` when `filename` is omitted.

- `saveBundle()` supports the existing hash and History routers, including route
  parameters and browser back/forward navigation. History routes require a host
  fallback to the exported HTML and a stable URL for the module.

- `saveBundle()` preserves stylesheet links, icons, head scripts and trusted
  `rawHead()` markup in the exported HTML. It runs authored `inlineScript()`
  blocks in registration order after mounting the generated page.
  A base URL supplied through `rawHead()` applies to the generated module URL.

- `Document.saveBundle(htmlPath, { filename: 'name' })` writes `name.html` and
  `name.js` in the requested directory. Omitting `filename` retains path-derived
  names; invalid stems are rejected before output is created.
- `Document.saveBundle('public/index.html')` automatically creates directories,
  writes matching HTML/JavaScript files, and wires the module to mount the page.
  It preserves the source tree and supports a custom class export name. The
  compilation walkthrough also supports `--build public/index.html` for export.

- A runnable compilation walkthrough (`node example/compilation.js`) serves the
  same definition as HTML and a browser module, demonstrating bindings, computed
  text, keyed lists, views and destroy/remount. README and guide include commands,
  URLs, browser API instructions and the current routing limitations.

- `Document.compile()` produces HTML or a standalone browser ES module class
  without consuming the source tree or using response caching. Browser classes
  mount native DOM into a supplied target, keep independent reactive state,
  and support explicit destruction/remounting with listener/lifecycle cleanup.
  Class output includes existing bindings, computed text, lists, views, local
  portals, generated CSS and CSP nonces, with clear errors for unsupported
  document-wide features. Type declarations and browser regressions are included.

- Optional `liveList(..., { key: 'id' })` updates reuse rows and compatible
  descendants, preserving editable inputs while updating content and handlers.
  Missing or duplicate keys are rejected instead of associating state with the
  wrong row. Declarative lists and TypeScript options support the same field.

- Documented class-based pages using `class HomePage extends Document`, with
  ESM/CommonJS imports, constructor options, and a fresh instance per render.

- **A dev auto-reload recipe**, as `example/dev-reload.js` and a README section —
  deliberately an example rather than library API. buildhtml renders HTML and
  does not run your server, so keeping that boundary means the reload recipe is
  code you copy and own rather than an endpoint the library serves.

  It uses no file watcher and no dependencies. The page carries the id of the
  process that rendered it and holds an `EventSource` open; whatever restarts
  your process drops the connection, the browser reconnects, sees a different
  id, and reloads. It is off unless `BUILDHTML_DEV_RELOAD=1` is set, and the
  endpoint returns `404` when off.

  Documented limits: it does not work behind more than one process (throttled to
  a console warning rather than a reload loop), each open tab holds one of the
  ~6 connections a browser allows per origin, and a CSP restricting `connect-src`
  blocks it silently.

### Fixed

- Retrying a failed reactive table list no longer leaves duplicate rows or callbacks,
  including when the empty row cannot be serialized.
- Deferred streams wait for asynchronous body builders and report their failures
  through the stream. Disconnected builders retain their elements until they
  finish so late writes cannot affect another page.
- Deferred loaders and body builders that reject without a reason now emit a
  stream error so callers can handle the failure.
- The middleware refresh error counter now excludes failed cold renders.

- `saveBundle()` rejects relative controller imports that resolve to generated
  output paths, accepts existing dotted directories, and retires a previously
  linked optional stylesheet when it becomes obsolete.
- Optional stylesheet cleanup ignores commented-out links and handles case-only
  rebuilds on case-insensitive filesystems.

- Reactive lists keep updating when their container ID is set through `.id()`
  before rendering or compiling.
- Live lists that start with identical generated scripts retain their individual
  targets when renamed.
- Physical and logical sizing declarations retain cascade order in both CSS
  compilers.
- Repeated `.bhtml` CSS properties keep their final position relative to resets.
- Compiled pages clean up and reject mount if initialization removes a requested
  controller element from the mount target.
- Destroying a compiled page removes controller elements moved into existing
  host content.
- Both CSS compilers preserve declaration order for `word-wrap` and
  `overflow-wrap`.
- Repeated template CSS declarations preserve `!important` precedence.
- Server and browser CSS preserve declaration order in rules containing `all`.
- Both CSS compilers preserve cascade order when `font` is mixed with
  `line-height` or `inset` with physical offsets.
- `.bhtml` styles preserve the exact case of CSS custom property names.

- HTML routers and live lists initialize the reactive runtime even when the
  document has no initial state or bindings.

- Reserved the optional bundle stylesheet suffix to avoid cross-bundle overwrites.
  Comments before a base tag preserve asset resolution, and same-tab hash links
  stay on the current page under an asset base.
- External body scripts continue the bundle queue when a mounted ancestor stops
  a load event. Compiled listeners honor inherited native listener options.
- Gap declarations retain author order, loop-local attributes interpolate, and
  invalid keyed lists leave the document tree unchanged.
- Template loops give item and index variables precedence over same-named template
  globals. Interpolation runs once per iteration and leaves inserted values literal.

- Bundle exports preserve CSP metadata before a relocated base tag and keep
  generated element CSS after raw-head styles. Authored body script listeners
  can stop event propagation without stalling the rest of the export's scripts.
- Declarative live lists retain their configured IDs during state updates, and
  nested template loops resolve values in the correct iteration scope.

- Exported stylesheets declare UTF-8, preserving Unicode when authored CSS
  starts with a legacy charset declaration.

- Body scripts in exported bundles retain lifecycle hooks and native load/error
  listeners during activation. Reactive text stays separate from authored script source.

- Bundle exports stage all outputs and restore prior files if replacement fails.
  Competing exports to the same stem are refused, and failed rollback retains
  backups for recovery.

- Bundle CSS is available to external head scripts and precedes raw head markup.
- Bundled head CSS preserves escaped characters and literal backslashes in
  strings containing `</style>`.

- Compiled browser classes append authored nodes directly to the mount target.
  Destroy removes the instance's nodes, listeners and styles and preserves the
  target's existing children. Styles use the owner document's cascade, and
  bundles keep the source HTML/body attributes on the outer document.

- Bundle HTML now declares UTF-8 to match the files written, preventing corrupted
  accented characters and emoji when the source document specifies a legacy
  charset. The source document's charset remains unchanged.

- Generated class listeners retain caller-provided AbortSignals and native signal
  validation while still being removed on destroy. Generated inline scripts are
  separated by semicolons so list/view declaration order cannot break mounting.

- Generated browser classes preserve native constructor identities, static
  methods and prototypes instead of binding constructors such as Array/Event.
  Tag/class document lookups and contains now stay within the instance, with
  live collections and a consistent scoped defaultView. Native template
  children now populate template.content for cloning and insertion.

- JSON snapshots retain binding and lifecycle descriptors after the original
  document renders, so restoring a saved page keeps its interactivity.
- Fixed a test regex that counted zero script/style tags, restoring the affected
  fuzz checks and adding known-tag assertions to prevent vacuous results.

- `computed()` text now updates when the `State` keys it reads change, including
  nested mutations and conditional dependencies. Failures use the existing
  reporter and remain recoverable; removed elements release their watchers.

- **An unserialisable state value failed late, and unattributably.** Every state
  value is serialised into the page, so a circular structure or a `BigInt` can
  never be delivered — but `state()` and `states()` stored one anyway, and
  `render()` then threw a bare `TypeError: Converting circular structure to JSON`
  from inside `JSON.stringify`, naming neither the key nor the element. An
  invalid *callback* on the same document had always been rejected where it was
  registered and recorded against its element.

  Both now behave the same way: the value is refused at the call site, the
  failure is recorded on `validate()`'s registration errors with the key or
  element that carried it, and the render succeeds with that key absent. Each key
  in `states()` is judged on its own, so one bad value no longer costs the rest
  of the object.

- **`Element.clone()` threw on state it could not deep-copy.** The same root
  cause — an unguarded `JSON.parse(JSON.stringify(...))`. `state()` now refuses
  such a value, but `_state` can still arrive through `fromJSON()` or a direct
  assignment, so the copy is handled rather than assumed safe: the clone falls
  back to sharing the reference and records the failure. Sharing the object is a
  lesser wrong than throwing out of a tree operation.

- **`applyShortcuts()` could silently replace a method the class defined.** It
  runs after the class body, so any name collision was won by the shortcut with
  no error. That shipped once: `containerQuery()` was first written as
  `container()`, which `shortcuts.js` also defines, and the class method was
  replaced — surfacing only as a stylesheet rule reading
  `max-width:[object Object]`, because the layout helper had been handed the
  query's arguments. A collision now throws at module load, naming the method.

- Removed an unused `sanitizeFunctionSource` import from `lib/renderer.js`.

### Fixed (documentation)

- The README no longer presents deprecated methods as current API. Its style
  reference listed `display()`, `position()`, `overflow()` and `cursor()`
  alongside live methods, and its JSON example imported and called
  `renderJSON()` — the deprecated alias — while `renderFromJSON()`, the name it
  aliases, appeared nowhere in the file. Both now name the supported call and
  state what is deprecated.
- The HTML guide named `renderJSON()` as the entry point in its document
  definition prose, its JSON API table and its package-exports list, and paired
  it with `renderFromJSON` as an equal in the quick reference. All four now name
  `renderFromJSON()` and mark `renderJSON` as a deprecated alias.
- Corrected the README "At a glance" test counts, which were stale: 24 automated
  suites and 31 fuzz properties, not 23 and 24.

- Documented `fromJSON(def, { callbacks: false })`, the option added in 2.1.0 that
  drops every serialized callback in a payload instead of screening it. Neither
  the README nor the guide mentioned it existed, so the safer way to restore JSON
  you did not produce was undiscoverable. Both now also state that
  `renderFromJSON()` does **not** accept it — its third argument configures the
  `Document` — so untrusted JSON must be restored through `doc.fromJSON()`.

- Documented what happens to a state value that cannot be serialised. Both
  documents said state must be JSON-serializable without saying that this is
  enforced when you set it, that the key is simply left unset, or that the
  failure is retained as an `E_CALLBACK_REGISTRATION` error on `validate()`. The
  two descriptions of that error code now list state values among its causes.

- The README "At a glance" suite count is 25, not 24; the dev-reload suite was
  added after that row was last corrected.

## [2.1.0] - 2026-09-10

> **Security hardening and CSS foundations.** Adds a markup-sink guard for
> `srcdoc`, closes prototype-chain leakage into rendered output, brings the
> reactive `bindStyle` path under the same CSS guards as its server twin, and
> gives `fromJSON()` a mode that drops callbacks instead of screening them. The
> CSS compiler is now a single module, `lib/css.js`, and every emitter routes
> through it.
>
> Two things change on purpose: a `liveList` item's `css` object now compiles to
> a scoped class instead of an inline `style` attribute, and generated class
> names differ from 2.0.x. See "Changed" below.

### Security

- **`srcdoc` was emitted from every static attribute path.** `attr()`,
  `setAttrs()`, builder `attrs`, template attributes and reactive list rows all
  wrote it out HTML-escaped — and escaping is what *delivers* a payload for this
  attribute, because the browser entity-decodes the value and then parses it as
  an HTML document, so `&lt;script&gt;` becomes a live script inside the frame.
  `bindProp()` had always refused it as a markup sink, and both the README and
  the type declarations stated it was refused; only the static paths never
  enforced it. Now refused everywhere, server and client. Raw markup keeps its
  documented homes: `appendUnsafe()`, `raw()` and the builder `html` field.

- **A polluted `Object.prototype` leaked into rendered output.** The library
  iterated caller-supplied objects with `for...in`, which walks the prototype
  chain, so a single pollution from *any* package in the process was rendered as
  an attribute on every element, copied into serialised client state, and
  compiled into every CSS rule — `srcdoc`, `style` and `src` included. Every such
  loop now uses `Object.keys()`. `attr()` additionally refuses `__proto__`,
  `constructor` and `prototype`, which `setAttrs()` already did:
  `attr('__proto__', {…})` previously replaced the attribute bag's prototype and
  rendered every enumerable property on it.

- **`bindStyle()` skipped the guards its server twin applies.** The compiled
  binding ran a raw property-assignment loop — no property-name validation, no
  value sanitisation, and a prototype-chain walk — while `Element.style()` did
  all three. It now routes through a shared applier generated from `lib/css.js`,
  which also closes the `cssText` escape that let a binding replace an element's
  whole declaration block.

- **`Element.pseudo()`, `Element.media()` and `Element.nthChild()` interpolated
  their arguments into a stylesheet without validating them.** An argument
  containing a closing brace ended the rule and one containing `</style>` closed
  the element, so a crafted `nth-child` expression wrote a rule the caller never
  asked for. The document-level equivalents had always validated; only the
  element-level paths were unchecked.

- **`liveList` compiled declarations without validating property names.** The
  style attribute was HTML-escaped at render, so this closed a gap in depth
  rather than a reachable injection.

### Added

- **Nested blocks in `css()`**, at element level and inside a `liveList` row:

  ```javascript
  el.css({
    color: 'red',
    '&:hover': { color: 'blue' },
    '& .child': { margin: '0' },
    '@media (min-width: 40em)': { padding: '8px' },
  });
  ```

  A key beginning with `&` is a selector pattern in which `&` becomes the
  generated class; a key beginning with `@media`, `@supports` or `@container`
  wraps its block in that at-rule. Both **flatten into separate rules** rather
  than emitting native CSS nesting — that is the same output `hover()` and
  `media()` already produce, and it parses in every browser.

  Adding a nested block changes the class, because the class is derived from the
  whole rule set; sharing the base name would let a hover rule apply to elements
  that asked only for the base declarations. An object with no nested keys hashes
  exactly as it did before, so existing class names are unaffected.

  The client runtime understands nesting too. A `liveList` row using `&:hover`
  flattens identically on both sides — `css` means one thing in this library, and
  a row that flattened differently from its server rendering would recreate the
  inconsistency the compiler exists to prevent.

- **`Element.pseudoClass(name, rules)`** — styles for any pseudo-class, and the
  primitive the six named helpers are built from:

  ```javascript
  el.pseudoClass('focus-visible', { outline: '2px solid' });
  el.pseudoClass('nth-of-type(2n+1)', { background: '#eee' });
  el.pseudoClass('not(.disabled)', { cursor: 'pointer' });
  ```

  It exists so the API stops needing a new method per pseudo-class. `:checked`,
  `:focus-visible`, `:nth-of-type()` and `:is()` were previously unreachable
  without adding a seventh named helper, an eighth and a ninth. The name goes
  through the same validation the named helpers already used.

- **`@supports`, `@container` and `@layer`**, at both document and element level:

  - `doc.supports(condition, selectorRules)` / `el.supports(condition, rules)`
  - `doc.containerQuery(query, selectorRules)` / `el.containerQuery(query, rules)`
  - `doc.layer(name, selectorRules?)` — an empty layer still compiles to
    `@layer name{}`, because declaring the name is what fixes its cascade position
  - `doc.layerOrder(...names)` — accepts varargs or an array, and never sorts

  All three route through the same compiler and the same prelude validation as
  `@media`, so a condition cannot be safe at one level and unsafe at the other.
  The container itself is an ordinary `container-type` declaration on an
  ancestor; a query with no container never matches.

  Named `containerQuery`, not `container`, on both prototypes: `container()` is
  an existing layout helper, and because `applyShortcuts()` runs after the class
  body, the clash would not have raised an error — it would have silently
  replaced the query method.

- **`fromJSON(def, { callbacks: false })`** drops every callback-bearing field —
  `events`, `stateBindings`, `computed`, `lifecycle`, `liveList`, `on`, `bind`,
  `onMount`, `onUpdate`, `onDestroy`, `setup` and `oncreateCallbacks` — instead
  of screening them, while still restoring markup, text, attributes, classes and
  CSS. Restoring callbacks from a payload you did not produce is equivalent to
  running its JavaScript in your page: the screening in `builder.js` catches
  malformed source, not hostile source, and a denylist cannot be made to. The
  code comment that claimed otherwise has been corrected, and SECURITY.md now
  states the boundary explicitly.

### Changed

- **A `liveList` item's `css` object now compiles to a scoped class, not an
  inline `style` attribute.** This was the largest inconsistency in the library:
  the same `css: { color: 'red' }` produced a shared class on an element and a
  repeated inline style on every row of a list, so a stylesheet override, a
  `:hover` rule or a class-based test selector silently did not apply inside a
  list. `style` is unchanged and remains the way to ask for an inline attribute.
  The class is computed identically on both sides of the wire, so a row keeps its
  class when the list re-renders; rules minted during a browser rebuild are
  appended to a `<style id="_bh-live-css">` element.

  Markup that relied on reading a row's inline `style` attribute must read the
  class instead. Rendered appearance is unchanged.

- **Identical CSS rules are emitted once.** Rules are held per element in a keyed
  set rather than a concatenated string, so `el.css({color:'red'}).css({color:'red'})`
  stores one rule, and a rule shared between `.css(A).hover(B)` and a plain
  `.css(A)` element is emitted once rather than twice — the renderer previously
  compared whole concatenations and could not see inside one. `element.cssText`
  still reads and writes as the same string.

- **Declaration order no longer changes a generated class name.**
  `{ color, margin }` and `{ margin, color }` now compile to one rule and one
  class. Ordering is canonical *between* property families and preserved *within*
  one, so `{ marginTop, margin }` and `{ margin, marginTop }` stay distinct —
  reordering those would invert which declaration wins the cascade.

- **The scoped class hash is wider: one FNV-1a lane plus three low digits of a
  second, about 47 bits.** A single 32-bit lane collided at the rate the birthday
  bound predicts — 4 collisions over 150,000 distinct declaration blocks, 17 over
  400,000 — and a collision here is two different rules sharing a class name,
  which renders as silently wrong styling with nothing to log.

  The width was chosen by measurement. Cost scales with the number of *distinct*
  rules on a page, and two full lanes (six extra characters) proved too expensive
  at the scale real pages occupy — **+10.1% gzipped at 20 distinct rules, +17.9%
  at 100** — to close a risk near one in a million there. Three digits halve that
  (+4.5% and +7.5%) while keeping collisions at zero through 400,000 rules, where
  a single lane was already failing.

  **Generated class names differ from 2.0.x.** They were never stable API, but a
  snapshot test asserting on one needs updating.

- **A tree too deep to render now reports why.** `renderNode()` recursion
  exhausting the stack surfaced as a bare "Maximum call stack size exceeded"
  from library internals; it now names the cause and states that the document is
  left intact for inspection. No depth cap is imposed — the real ceiling varies
  with platform, Node version and `--stack-size`.

- `Document.save()`, `renderFile()` and `compileFile()` report a failed read or
  write with the path, the library name, and the original error as `cause`.
  They previously propagated a bare `ENOENT` with nothing naming the caller.
  `renderFile()` and `compileFile()` also refuse a non-string path before
  touching the filesystem.

### Removed

- Three test files that no test script ever executed: `test/test-xss-debug.js`
  (a console-only script with no assertions, named as though it were a security
  test), `test/test-server.js`, and `test/example.js`. The behaviour they printed
  is asserted by `test.js`, `test-fuzz.js` and `test-security.js`.

### Deprecated

Each alias still behaves identically and warns once per name in development
mode. All are scheduled for removal in the next major version.

- `Document.globalStyle()` → `Document.globalCss()`
- `Document.createElement()` and `Document.child()` → `Document.create()`
  (`Element.child()` is unaffected)
- `Document.defineClass()` → `Document.sharedClass()` for a class name, or
  `Document.globalCss()` for a raw selector
- `Element.attribute()` → `Element.attr()`
- `renderJSON()` → `renderFromJSON()` — an exact alias, and the only pair in the
  export surface where two names named one function with nothing to tell them
  apart
- `Element.opacity()`, `zIndex()`, `cursor()`, `overflow()`, `display()` and
  `position()` → `Element.style(prop, value)`. Each was a one-property alias that
  saved nothing over the primitive it called, and each stood as an invitation to
  add a seventh for the next property someone wanted. `style()` and `css()`
  already cover every property, including the many these never got around to.

  `size()`, `transition()`, `transform()` and `animate()` are **not** deprecated:
  each builds a composite value or sets more than one property, so they do work
  rather than rename it. `hover()`, `focusCss()`, `active()`, `firstChild()`,
  `lastChild()` and `nthChild()` are also staying — they cover the states most
  pages use, and they now delegate to `pseudoClass()`.

### Internal

- Added `lib/css.js` as the single source of truth for declaration compilation,
  value sanitisation, selector and property validation, the scoped class hash,
  rule de-duplication, and every rule shape — scoped, global, `@media` and
  `@keyframes`. `Element`, `Document`, `Head`, `builder` and `live` all use it,
  so `Document.mediaQuery()` and `Element.media()` now judge a query with the
  same code instead of one validating and the other not. The CSS helpers
  previously exported from `lib/utils.js` now live there.
- The client-side CSS compiler emitted into `_mkEl` is generated from the same
  module as the server implementation, and `test/test-css.js` asserts the two
  mint byte-identical class names over a corpus — the same anti-drift approach
  the URL and attribute-key guards already use.
- `devDependencies` are declared for the first time. `playwright`, `typescript`,
  `react`, `react-dom`, `preact` and `preact-render-to-string` were already
  required by `test:browser`, `test:types` and `benchmark`; only the declaration
  is new, and none of them is a runtime dependency — the published package still
  has zero. CI installs are pinned to exact versions rather than floating majors,
  and the publish job continues to install none of them.

## [2.0.2] - 2026-08-31

> **Security release.** Fixes a set of injection defects across the render path —
> element ids reaching compiled JavaScript, `jsonLd()`, `replaceWith()`, reactive
> URL updates, `bindProp()`, CSP nonce caching, CSS property and selector names,
> and callbacks restored from JSON. Upgrade if you render anything derived from
> untrusted input.
>
> No documented API changed and 2.0.1 code runs unmodified, but three behaviours
> that used to fail now succeed: a `.bhtml` template recovers from a malformed
> tag or an unknown component instead of throwing, `#{}` expands inside attribute
> values, and `build()` renders text passed at document level.

### Security

- **An element id could inject executable JavaScript.** `escapeJsString()`
  escaped `"`, `\`, newlines and the exact sequence `</script`, but not `'` — and
  `bindState()` substitutes an escaped id into the *caller's* function source at
  `__STATE_ID__`, where the surrounding literal is conventionally single-quoted:
  `document.getElementById('__STATE_ID__')`. An id of `x');alert(1);//` closed
  that literal and appended statements that the compiled script then ran. Every
  id reaching the client came through this path, and `id()` accepts any string.

- **An element id could corrupt document parsing.** The same function left `<`
  unescaped, so a value containing `<!--<script>` put the HTML tokenizer into its
  script-data-double-escaped state, in which `</script>` no longer ends the
  element — swallowing the rest of the document as script text. Ids, state keys,
  event names, attribute names and property names all reach the generated script
  through this function.

  Both are fixed together: `escapeJsString()` now escapes `'`, `<`, `>` and the
  U+2028/U+2029 line separators as `\uXXXX`, which is inert inside single-quoted,
  double-quoted and template literals alike and still evaluates to the original
  character.

- **`jsonLd()` could corrupt document parsing.** It escaped only `</`, so
  `<!--<script>` in any schema value survived into its
  `<script type="application/ld+json">` block and triggered the same
  double-escape state. It now uses `safeJsonStringify()`, which escapes every
  `<`; a unicode escape is legal in JSON, so consumers still read the original
  value.

- **`replaceWith()` injected a raw string unescaped.** `append()`, `text()`,
  `before()`, `after()`, `insertAt()` and `prependChild()` all escape a non-Element
  argument, and the renderer emits a non-Element child verbatim — but
  `replaceWith()` stored the string as-is, making it an unannounced
  `appendUnsafe()`. It now escapes, matching every other insertion point.

- **Reactive URL updates re-admitted schemes the server already blocked.** The
  server-side `sanitizeUrl()` was widened to strip the whole C0 range, because
  the URL parser removes tab, LF and CR from an attribute value and then
  reassembles `java\tscript:` into a working `javascript:` URL. The two generated
  client copies — the `bindAttr()` guard and the `_mkEl` list runtime — were
  hand-written regex literals and never got that fix, so any reactive update or
  list rebuild put the bypass straight back. All three are now generated from one
  shared pattern in `utils.js` and cannot drift apart again. Verified through
  Playwright against the resolved `element.href`, not just the page source.

- **`bindProp()` would assign state into an HTML parsing sink.** `bindProp(key,
  'innerHTML')` compiled `el.innerHTML = fn(value)`, turning a state value into
  live markup on every update — the one thing every other binding kind avoids.
  `innerHTML`, `outerHTML` and `srcdoc` are now refused; `href`, `src`, `action`,
  `formAction`, `poster` and `cite` compile behind the same scheme guard a
  rendered `href` gets; and everything else must be one of `value`, `checked`,
  `selected`, `disabled`, `open`, `hidden`, `readOnly`, `required` or
  `textContent`. An unlisted property is refused rather than guessed at, because a
  property that turns out to be a sink is a silent XSS while an unsupported one is
  a visible error. Refusals emit no client code and are reported by `validate()`.
  The compiler enforces this too, so a binding restored from JSON cannot bypass
  it. `bindInput()` is unaffected.

- **A CSP nonce could be served from the response cache.** With both `nonce` and
  `cacheKey` set, `render()` stored the finished page — nonce included — and
  handed it to every later request on that key. The second request's CSP header
  carried a fresh nonce while its markup carried the first one, so either every
  script was blocked or a nonce an attacker had already observed stayed live.
  `render()` now bypasses cache reads and writes whenever a nonce is present, and
  warns in development that the `cacheKey` was ignored. The nonce is deliberately
  not part of the cache key: a unique nonce per response would mean a unique key
  per response, storing one entry per request and never hitting. The middleware
  already behaved this way; `Document.render()` was the inconsistent path.

- **The `_mkEl` list runtime accepted an inline event handler SSR rejected.** Its
  attribute check tested `/^on[a-z]/i` without the optional dash, so `on-click` —
  which is what `attr('onClick')` kebab-cases to — passed on the client and was
  set as a live handler, while the server refused the identical node. Both sides
  now share one pattern.

- **`fromJSON()` did not validate the callbacks it restored.** `toJSON()` emits
  compiled *source strings* for events, computed values, state bindings and
  lifecycle hooks, and `fromJSON()` handed them straight to the client compiler.
  Live functions passed through `sanitizeFunctionSourceString()`; these did not,
  so a JSON document from anywhere could close the generated `<script>` and open
  its own. Every restored callback now clears the same bar as a live one:
  `events[].fn`, `computed`, and each callback-bearing field of `stateBindings`
  are validated, event names and element/target ids are checked, and an event
  `context` (and a `classToggle` `expectedValue`) — both interpolated as bare
  argument expressions rather than quoted strings — is re-parsed and re-serialised
  so it can only be data. A rejected callback is dropped whole, never
  half-registered, and is recorded through `_recordCallbackFailure()` so
  `validate()` reports it. Legitimate round trips are unaffected.

- **CSS property names, selectors and class names were never validated.**
  `sanitizeCssValue()` only ever saw the value half of a declaration, so the
  *name* half reached the stylesheet unfiltered:
  `css({ 'color:red}</style><script>alert(1)</script><style>x': 'y' })` closed
  the `<style>` element and ran script. The same hole existed in `style()` (a
  name could smuggle a second declaration into the attribute),
  `globalCss()`/`globalStyle()`, `sharedClass()`/`Head.addClass()`,
  `defineClass()`, `keyframes()`, `mediaQuery()`, `bodyCss()`, `cssVar()`, and
  the element-scoped `pseudo()`, `hover()`, `media()` and pseudo-class helpers.
  Names, selectors and class names are now validated at every one of those entry
  points. Invalid names are **dropped, never rewritten** — silently deleting the
  `;` from `color;background:url(x)` would emit a declaration the caller never
  wrote. Custom properties (`--brand-color`) and vendor prefixes
  (`-webkit-font-smoothing`) are unaffected, and custom properties now keep their
  exact case, since `--brandColor` and `--brandcolor` are different properties.

- **Compiled CSS restored from JSON was injected verbatim.** An element's
  `cssText` and the head's `globalStyles`, `classStyles` and `styles` are
  already-compiled CSS written into the `<style>` block unescaped — the same
  trust level as `appendUnsafe()`. They are needed for snapshot restoration, so
  they are validated rather than dropped: nothing this library compiles contains
  `<`, which makes the check invisible to a genuine round trip and fatal to a
  tampered one. Pass `trustedCss: true` to `fromJSON()` to restore a snapshot you
  produced yourself without the check. The decision is made once at the top
  level, so an untrusted payload cannot grant itself the exemption per node.

### Changed

- **The published package is the library only.** `docs/`, `example/` and
  `benchmark/` are no longer installed into consumers' `node_modules`. The guide
  is on the docs site and the examples and benchmarks are in the repository,
  which is where people actually read them — the copy in `node_modules` was
  never browsed and cost every install. The package drops from 163.3 kB to
  115.4 kB and 38 files to 30; `docs/` alone was 136 kB unpacked, roughly a
  quarter of the package. `README.md`, `CHANGELOG.md`, `LICENSE` and
  `SECURITY.md` still ship, since npm surfaces them and they are what people
  check on upgrade.

### Fixed

- **The production minifier could duplicate or relocate a protected block.** It
  swapped each `<pre>`, `<code>`, `<script>`, `<style>` and `<textarea>` for a
  `"\x00PRESERVE<n>\x00"` token and substituted them back at the end. The token
  was caller-forgeable: page text containing a literal `\x00PRESERVE0\x00` was not
  a placeholder the minifier had created, but the restore pass could not tell and
  expanded it anyway — so `<p>\x00PRESERVE0\x00</p><pre>x</pre>` emitted the
  `<pre>` twice, once inside the paragraph. Minification now scans the input into
  alternating plain and protected segments and rewrites only the plain ones.
  Nothing is inserted into the string, so there is no token to collide with.

- **The client list runtime stripped quotes CSS needs.** `_mkEl`'s CSS value
  sanitiser was a hand-copied variant that also removed `"` and `'`, so
  `font-family: "Fira Code"` rendered correctly from the server and silently lost
  its quotes the moment a reactive list rebuilt the same node. Both sides now
  share one pattern.

- **A failed `render()` leaked its pooled arrays.** Rendering acquired six pooled
  arrays and recycled them only on the success path, so any throw — a bad node, a
  failing head render, a callback the client compiler choked on — took them out
  of circulation permanently. A handler that failed on every request drained the
  pool and it never refilled. Rendering now runs under `try/finally` and recycles
  each array exactly once on every path. A failed render is also explicitly
  non-destructive: nothing is cached, `_lastRendered` keeps its previous value,
  and the document is left intact so the caller can inspect the tree and render
  again. Only a completed render consumes the document, which is the line
  `renderStream()` already drew.

- **An `Element` could occupy two places in the tree at once.** Inserting an
  element that already had a home only repointed `_parent`; the old slot still
  held it. The render then walked it twice and emitted the same subtree — same
  ids and all — twice over, so `b.append(a.child('span'))` produced two spans.
  `append()`, `before()`, `after()`, `prependChild()`, `insertAt()` and
  `replaceWith()` now detach the element from its previous location first, making
  a move a move rather than a copy. Inserting an element into itself or into its
  own descendant used to recurse until the stack overflowed; both are now
  rejected. Cross-document insertion is rejected rather than silently adopted,
  because the element's id generator, state store and pool belong to its original
  document.

- **`render()` and `renderStream()` kept separate copies of their setup and
  cleanup.** Each assembled the compilation context by hand and each had its own
  recycle sequence, so the two could fall out of step over which arrays were
  pooled. Both now use one context factory and one release helper. The helper is
  idempotent, which the stream path needs: completion, error and abandonment can
  all reach it, and `recycle()` is not idempotent — releasing twice would put one
  array into the pool twice and hand two later renders the same buffer.

- **A build-time lifecycle rejection crashed instead of being recorded.** The
  `catch` for an invalid lifecycle hook in `build()` referenced a `doc` binding
  that only existed inside an unrelated branch, so it threw a `ReferenceError`
  over the original error.


### Added

- **Event listeners accept options.** `on()` and all 26 `on<Event>()` shorthands
  take an optional fourth argument. `once`, `passive` and `capture` are passed to
  `addEventListener`; `preventDefault` and `stopPropagation` compile into the
  generated wrapper and run before your handler.

  ```javascript
  doc.div().onScroll(function () { State.y = window.scrollY; }, undefined, { passive: true });
  doc.form().onSubmit(function () { State.sent = true; }, undefined, { preventDefault: true });
  ```

  `passive` was previously impossible to set, so the `onScroll`, `onTouchstart`,
  `onTouchend` and `onTouchmove` shorthands could only ever produce the
  non-passive listeners browsers warn about on those events.

  The argument is additive and the third slot still means `context`, so every
  existing call keeps its meaning and a handler without options compiles
  byte-identical output. Unknown keys are dropped, values are coerced to
  booleans, and only own properties are read, so neither a crafted value nor a
  polluted `Object.prototype` can reach the generated script. Options serialize
  through `toJSON()` and are re-normalised on the way back in through
  `fromJSON()`.

- **The JSON definition format is now documented.** `build()`, `fromJSON()` and
  `renderJSON()` accept far more keys than the docs listed, so hand-writing a
  JSON page meant reading `lib/builder.js` and `lib/document.js`. The guide now
  carries a complete node-key table, a document-key table, and a separate table
  for the shapes `toJSON()` emits so a snapshot round-trips. It also records the
  interchangeable authored/serialized key pairs — `meta`/`metas`,
  `bodyClass`/`bodyClasses`, `state`/`globalState` — and that `globalStyles`
  takes both the authored `{ selector: rules }` object and the compiled array.

- **The trust boundary for restoring JSON is now stated.** `styles`,
  `globalStyles` in array form, `classStyles` and a node's `cssText` are
  already-compiled CSS written into the `<style>` block verbatim. The guide
  explains that `fromJSON()` rejects any of them containing markup, re-validates
  serialized callback sources, and that `trustedCss: true` opts out for callers
  restoring their own snapshots.

- **The guide gained tutorial sections for portals, slots, reusable templates,
  and document serialization.** `portal()`, `slot()`/`fillSlot()`,
  `template()`/`useTemplate()`, and `toJSON()`/`fromJSON()` previously appeared
  only in reference tables. `append()`/`appendUnsafe()`, `defineClass()` and
  `Element.toString()` were missing from the reference and are now listed, so
  every public method appears in both the docs and the API reference.

- **The `Head` object is now documented.** `setNonce`, `setTitle`, `setCharset`,
  `addRawLink`, `globalCss` and `hasStyles` existed only in the type
  declarations; `doc.head` and all twelve of its methods now appear in the API
  reference.

- **Form fields show both ways to set an attribute.** `attrs` accepts any
  attribute, including ones with a chained setter such as `placeholder`. Both
  forms are documented, along with the two ways their output differs: `attrs` is
  applied before `name`, and a boolean passed through `attrs` serializes as
  `required="true"` where `.required()` emits `required="required"`.

### Fixed

- **A circular JSON definition exhausted the stack.** A node whose `children`
  reached back to an ancestor recursed until Node threw
  `RangeError: Maximum call stack size exceeded` from library internals.
  `build()` and `fromJSON()` now track the current path and refuse a node that
  is already on it, recording the failure like any other rejected input. Only
  the path is tracked, so the same node used twice as a sibling — a legal
  shape — still builds twice. No depth limit was added alongside it: any fixed
  cap would reject trees that render today, and the real ceiling is the JS
  stack, which varies by platform and Node version.

- **Text at document level threw or vanished.** `doc.build('hello')` and
  `doc.build(42)` rendered nothing, and `doc.build({ type: 'text', content })` —
  the shape `toJSON()` emits — threw `parentEl.text is not a function`, because
  `Document` has no `text()` for a top-level text node to land in. All three now
  render their text, escaped, matching what the array form already did.

- **A non-string template source threw from library internals.**
  `renderTemplate(null)` reported `Cannot read properties of null (reading
  'split')`. Every entry point — `parseTemplate`, `compileTemplate`,
  `renderTemplate`, `renderFile` — now raises
  `TypeError: Template source must be a string, received null`.

- **An unregistered component aborted the whole template.** `@Name` in a
  `.bhtml` template resolves a registered component, and an unknown name threw
  out of `renderTemplate()`, losing every line after it — one typo cost the whole
  page. The direct `component()` API still throws, which is right there, but a
  template promises to recover from a malformed line: the line is now dropped,
  reported as `W_TEMPLATE_SYNTAX` in development, and leaves no placeholder
  element behind.

- **A malformed tag name aborted the whole template.** `renderTemplate()`
  promises in the README that the parser "recovers from a malformed line rather
  than throwing", but an uppercase tag — `SPAN` instead of `span`, a plausible
  typo — threw `TypeError: Invalid element tag` out of the call and lost every
  line after it. The tag is now validated during parsing: the offending line
  alone is dropped, its children are still consumed so the rest of the template
  parses at the right depth, and the drop is reported as `W_TEMPLATE_SYNTAX` in
  development.

- **Content silently vanished after a tag.** The selector stops at the first
  invalid character, so `scr<ipt "x"` rendered `<scr></scr>` and discarded the
  rest of the line without a word. The element still renders — that is the
  documented recovery — but the dropped remainder is now reported.

- **An escaped quote truncated an attribute value.** `a(title="say \"hi\"")`
  ended the value at the first `\"`, then parsed the remainder as further
  attributes, so the markup gained a `hi="true"` nobody wrote. Quoted values now
  accept `\"` and `'`. Only those two escapes are unwrapped, so a lone
  backslash — a Windows path in a data attribute, say — is preserved.

- **A colon in an attribute name lost half the attribute.**
  `svg(xlink:href="/x")` parsed as `xlink` plus a separate `:href`, and the
  second half was then dropped as an invalid attribute name — silently losing an
  attribute the library recognises elsewhere (`xlink:href` is in its URL
  attribute set). Attribute names now keep an internal colon, and a namespaced
  URL attribute goes through the same scheme sanitisation as `href`.

- **The inline event-attribute guard refused ordinary words.** It matched any
  attribute beginning with `on` followed by a letter, so `one`, `only`, `once`
  and `online` were dropped as if they were event handlers. The guard now
  excepts exactly those words and stays fail-closed for everything else: an `on`
  name that is not one of them — including an event added to HTML later — is
  still refused. Enumerating the words rather than the ~70 real event names
  matters because this pattern is embedded verbatim into every page that renders
  a reactive list; the fix costs 28 bytes there instead of several hundred.

  Because that parser bug had also been suppressing `on:click`, the inline
  event-attribute guard was widened from `on-?` to `on[-:]?` so the documented
  "no inline `on*` attribute is ever emitted" guarantee does not depend on it.
  No browser honours the colon form, and the same pattern generates the client
  runtime's check, so both sides stay in step.

- **`#{}` interpolation did nothing in attribute values.** `a(href="#{url}")`
  emitted the literal string `#{url}` as the href, so the template read
  correctly and shipped a broken link. Attribute values and data attributes now
  interpolate like quoted text. A token with no matching variable is left in
  place rather than emptied, so an unresolved `#{name}` stays visible instead of
  becoming a blank attribute, and existing templates that contain a literal
  `#{...}` with no matching variable are unaffected. Interpolated values are
  escaped and URL-sanitised exactly like any other attribute value; event
  attributes (`@click="handler"`) are deliberately not interpolated, since they
  name a function rather than carrying content.

### Fixed (documentation)

- **The `defineClass` example taught a form that does nothing.** The guide showed
  `defineClass('.badge', ...)` with a leading dot. `defineClass()` and
  `sharedClass()` take a bare class name; the selector form is rejected, emits no
  CSS, and logs `Ignored invalid CSS name` in development. The example is fixed
  and the guide now states which styling methods take a name and which take a
  selector.

- **The form-field ID sentence named the wrong helper.** It read "`field({ id })`,
  or `attrs.id` on `formGroup()`", implying only `formGroup()` reads `attrs.id`.
  `field()` honours `attrs.id` too, as a fallback when `id` is absent.

- **TypeScript now knows about the `State` global.** Callbacks reference `State`
  by name, but it was never declared, so every reactive handler produced
  `TS2304: Cannot find name 'State'` in a `.ts` file or a `@ts-check` JavaScript
  file — on the library's signature feature. It is declared as a global typed by
  the new exported `BuildHtmlState` interface, which you can merge into from your
  own project to get real key completion:

  ```ts
  declare module '@trebor/buildhtml' {
    interface BuildHtmlState { count: number }
  }
  ```

- **Hover documentation for the methods whose behaviour is not guessable.** 38
  JSDoc blocks covering argument order (`toggleClass`, `classIf`), return shapes
  (`renderFragment` → `{ html, css }`, `wrap` → the new wrapper, `field` →
  `{ group, label, input }`), callbacks that take no arguments (`oncreate`,
  `computed`), the two `dataTable` row shapes, `liveList` returning node
  definitions, the third argument of `component`/`use`, and `render()` consuming
  the document.

### Changed

- **`select()` accepts a plain string or number as an option.** It becomes both
  the value and the label. Previously such an entry fell through the object
  property reads and emitted `<option></option>` — no value, no label, no
  warning. Object options are unchanged, the two forms can be mixed, and nullish
  entries are still skipped.
- `example/server.js` now exits with an explanation and the install command when
  Express is absent, instead of a bare `MODULE_NOT_FOUND` stack. buildhtml keeps
  its zero-dependency, zero-devDependency stance, so Express is still not
  installed for you.

### Fixed

- **Documentation: `component()` and `use()` had the wrong third parameter.** The
  API reference listed both as taking `children?`. `component(name, props,
  overrides)` takes an overrides object whose `tag` replaces the registered tag,
  and `use(fn, props, tag)` takes the wrapper tag name. Neither accepts children,
  so following the reference produced silently ignored output.
- **Documentation: `oncreate` was listed as `fn(State)`.** The callback is
  invoked with no arguments; state is reached through the `State` global inside
  the body. Written as documented, the parameter was always `undefined`.
- **Documentation: `output()` was described as returning the rendered page.** It
  returns the *most recent* render and does not render on its own, so it is `''`
  until `render()` or `save()` has run.

### Added

- **A 21-section tutorial in the guide.** A step-by-step walkthrough of the whole
  API — elements and tag shortcuts, attributes, scoped CSS, layout, forms,
  tables, the head, tree operations, state and every binding kind, events,
  lifecycle, reactive lists, views and routing, components, serving, validation,
  security, and the mistakes that catch people out. It sits in
  `docs/index.html` alongside the reference, so it shares the site's navigation
  and search. Every code block in it is executed by the test suite, and the
  behavioural claims in the prose are asserted, so the documentation cannot
  drift from the library.
- **Reference coverage for the whole public API.** Sixty public methods and
  exports were previously not mentioned anywhere in the guide, including
  `renderFragment`, `portal`, `slot`/`fillSlot`, `bindState`, `computed`, the
  tree helpers, the full event and attribute shortcut lists, and the template and
  router compilers. All are now documented, with the return shape of
  `renderFragment` (`{ html, css }`, not a string), the middleware shape of
  `createCachedRenderer`, the `Document` return of `compileTemplate`, and the
  router and view defaults stated explicitly.

## [2.0.1] - 2026-08-17

> **Security release.** A `javascript:` URL could bypass URL sanitization when
> its scheme was split by a tab, newline, or carriage return. Upgrade if you
> render URLs from untrusted input. No API changed; 2.0.0 code runs unmodified.

### Security

- **`javascript:` URLs could bypass `sanitizeUrl()` when the scheme was split by
  a tab, newline, or carriage return.** The sanitizer stripped control characters
  before checking the protocol, but its strip range excluded `\x09`, `\x0A` and
  `\x0D` — exactly the three characters the URL parser removes from an attribute
  value. `href="java<TAB>script:alert(1)"` therefore passed the check and was
  reassembled by the browser into a working `javascript:` URL. The strip now
  covers the whole C0 range, so the protocol check sees what the browser will
  see. Affected `href`, `src`, `action`, `formaction`, `cite`, `poster` and
  `xlink:href` on all releases up to and including 2.0.0; `vbscript:` and
  `data:text/html` could be split the same way. A literal space is still
  preserved. **Upgrade if you render URLs from untrusted input.**

### Fixed

- **`wrap()` did nothing on a top-level element**, returning it unwrapped. It now
  wraps in place, keeping the element's position among its siblings, and returns
  a wrapper that accepts further configuration and children as it always did for
  nested elements. With this, every tree operation — `wrap()`, `before()`,
  `after()`, `remove()` — behaves the same whether the element sits at the top
  level or inside another element.
- **`before()` and `after()` did nothing on a top-level element**, for the same
  reason as `remove()` below: they resolved siblings only through a parent
  element, which a document-level element does not have. Both now fall back to
  the document body, insert at the correct position, and still escape a string
  sibling. Nested elements were never affected.
- **`remove()` did nothing on a top-level element.** Elements created directly on
  the document (`doc.div()`, `doc.create('div')`) are appended to the document
  body without a parent element, so `remove()` hit its no-parent guard and
  returned silently — no removal, no error, no way for the caller to tell. It now
  falls back to removing the element from the document body. Elements nested
  inside another element were never affected. Calling `remove()` twice remains
  harmless, and it still returns the element for chaining.
- **Documentation: the `toggleClass` and `classIf` argument order was listed
  backwards** in the guide's quick-reference table. Both take the condition
  first — `toggleClass(true, 'active')` — and following the documented order
  applied no class at all. The implementation and TypeScript declarations were
  always correct; only the guide was wrong.
- **`dataTable()` mishandled a non-array `headers` value.** Only truthiness was
  checked, so the value reached the row loop intact: a number, object, or
  boolean threw `TypeError: keys is not iterable`, and — worse — a string spread
  into one column per character, emitting a silently wrong table rather than
  failing. Only an array names columns now; anything else is ignored, and
  `autoHeaders` still applies.

- **TypeScript: `dataTable()` rejected object rows.** `rows` was declared
  `any[][]`, so the object-row form — the one the README documents with
  `autoHeaders` — failed to compile with "Object literal may only specify known
  properties", despite working at runtime since the helper was added. It now
  takes `Array<any[] | Record<string, any>>`, covering both documented shapes.
  Runtime behaviour is unchanged; this is a declaration-only fix.

### Changed

- Benchmarks re-measured against 2.0.0 and the methodology recorded (version,
  command, Node build, hardware, sampling, comparison library versions). The
  published figures previously came from 1.2.5 on different hardware.
- Documentation now states that 2.0.0 was published without a provenance
  attestation, rather than claiming provenance for every release from 1.2.5 on.

## [2.0.0] - 2026-08-17

> **The form and layout helpers no longer add anything you did not pass.**
> If you style `.form-group` or rely on the built-in `gap`, container width, or
> divider colour, your pages will lose that styling on upgrade. See the
> migration notes below. Pin to `1.2.5` if you are not ready to move.

### Breaking changes

- **Form helpers no longer inject class names.** `formGroup()`, `field()`,
  `checkbox()`, and `radio()` added `form-group`, `form-check`,
  `form-radio-group`, and `form-radio` to their wrappers. A rendering library
  should not put selectors in the output the caller never asked for — they
  collide with existing stylesheets and are invisible at the call site. Pass
  `groupClass` to `field()`, or call `addClass()` on the returned element.
- **Layout helpers no longer inject design values.** `grid()`, `flex()`,
  `stack()`, `row()`, and `columns()` no longer default `gap` to `16px`;
  `flex()` no longer emits `flex-direction: row`; `container()` no longer
  defaults to `max-width: 1200px` with `padding: 0 20px`, and no longer centres
  itself with `margin: 0 auto`; `spacer()` no longer defaults to
  `height: 16px`; `divider()` no longer emits a `#e0e0e0` border with `16px 0`
  margin, so a divider given only a `margin` now shows the browser's default
  `<hr>` border. Each helper still emits the display mode it is named for
  (`display: grid`, `display: flex`, `center`'s centring), because that is what
  you asked for by calling it, plus whatever you pass. Supply spacing, sizing,
  and colour yourself with `css()`.
- **`type="text"` is no longer emitted when no type is given.** Applies to
  `input()`, `formGroup()`, and `field()`. A bare `<input>` is already text by
  browser default, so the rendered result is unchanged; only the markup differs.
- **`img()` no longer emits `alt=""` when no alt is given.** An empty `alt` means
  "decorative", which is a claim about the image the caller never made. Pass
  `alt` explicitly — including `''` when the image really is decorative.

Generated IDs are unaffected: `formGroup()`, `field()`, `checkbox()`, and
`radio()` still generate the ID that pairs each `<label for>` with its input,
because the markup cannot express that association without one. The atomic class
names produced by `css()` are also unaffected — they carry styles you requested.

### Fixed

- `select()`, `radio()`, and `dataTable()` no longer throw on a `null` entry
  *inside* the collection they are given. 1.2.5 guarded the collection itself,
  but `typeof null === 'object'`, so a null option or row still reached the
  property reads and threw "Cannot read properties of null". Nullish options are
  now skipped, and a null row renders an empty `<tr>` — which is what an
  `undefined` row already did. `grid()`, `flex()`, and `list()` were already
  tolerant and are unchanged.

### Migration

- Add `groupClass: 'form-group'` to `field()` calls whose wrappers you style, or
  switch those rules to your own class via `addClass()` on the returned `group`.
- Pass the spacing you were relying on: `grid(2, items, '16px')`,
  `spacer('16px')`, `divider({ color: '#e0e0e0', margin: '16px 0' })`. For a
  centred container, `container(fn, '1200px').css({ margin: '0 auto', padding: '0 20px' })`.
- `formGroup()` and `checkbox()` return the wrapper element, and `field()`
  returns `{ group, label, input }`, so any of these can be styled at the call
  site without a class.

## [1.2.5] - 2026-08-05

> **Read the breaking changes below before upgrading.** This is numbered as a
> patch, so `^1.2.4` and `~1.2.4` will pick it up automatically, but the
> supported Node range narrowed and two call patterns that used to work now
> fail. Pin to `1.2.4` if you are on Node 16 or 17, or if you import from
> `lib/` directly.

### Breaking changes

- **Node.js 18 is now the minimum** (was 16). Node 16 reached end-of-life in
  September 2023. CI runs 18, 20, 22, and 24, so the declared floor is the
  lowest version actually tested.
- **Deep imports into `lib/` no longer resolve.** The new `exports` map limits
  the package to its root and six documented subpaths, so
  `require('@trebor/buildhtml/lib/pools')` now throws
  `ERR_PACKAGE_PATH_NOT_EXPORTED`. Use the root export or
  `@trebor/buildhtml/{template,middleware,components,live,config,metrics}`.
  These paths were never documented, but anyone reaching into `lib/` must move.
- **`find()`, `findAll()`, and `closest()` throw on an invalid tag** instead of
  returning `null`/`[]`. `find('SPAN')` could never match anything — tags are
  stored kebab-cased and `create('SPAN')` already threw — so the silent empty
  result hid the mistake. Both now fail the same way.
- **`Metrics.enabled` is read-only.** It derives from `CONFIG.enableMetrics`
  rather than snapshotting it, so assigning to it throws in strict mode. Use
  `configure({ enableMetrics })`.

### Added

- ESM entry point (`index.mjs`) exposing every named export. Node's static
  analysis of CommonJS fails on this package — the `get responseCache()` accessor
  makes the lexer emit a bogus `get` binding and drop everything declared after
  it, so `import { metrics } from '@trebor/buildhtml'` did not work before.
- Subpath exports for `./template`, `./middleware`, `./components`, `./live`,
  `./config`, and `./metrics`, each with its own type declarations, so callers can
  import one area instead of the whole surface.
- `exports` map, `module` field, and `type: "commonjs"` in `package.json`.
- Property-based fuzz tests (`npm test` includes `test-fuzz.js`) covering HTML
  escaping, attribute rendering, URL and CSS sanitisation, JS string embedding,
  JSON embedding, attribute-key and tag-name validation, and the minifier. The
  generator is a seeded PRNG; replay a failure with `BUILDHTML_FUZZ_SEED=<n>`.
- `npm run benchmark:size` reports the client JavaScript each reactive facility
  compiles into a page. Results are published in the README.
- Published benchmark results in the README, with the measurement environment.
- `CONTRIBUTING.md`, `SECURITY.md`, issue and pull request templates.
- Release workflow publishing tagged GitHub Releases and npm packages with
  provenance.

### Changed

- **`renderStream()` now streams.** It previously rendered the entire document
  synchronously into the stream's buffer before returning, so the whole page was
  built before the caller could pipe it and the documented "sends `<head>`
  immediately" behaviour never happened. Rendering is now driven by `_read()`, so
  work happens on demand and a slow consumer applies backpressure instead of
  forcing the whole page into memory.
- CSS values keep quotes. `content: "x"` and `font-family: "Fira Code"` were
  silently corrupted into invalid CSS. Quotes cannot escape a `<style>` block
  (`<` is still stripped) or a style attribute (escaped at render).
- `configure()` rejects a `mode` other than `"dev"` or `"prod"`, and rejects
  numeric options that are not finite and `>= 0`.
- A `LRUCache` limit of `0` now caches nothing instead of one entry.
- Prod minification collapses whitespace between tags to a single space instead
  of deleting it.
- `toJSON()` emits the unescaped title.

### Fixed

- **Pool aliasing corrupted later renders.** An element reachable from two
  parents was recycled once per path, so one object entered the element pool
  twice and was later handed to two live call sites, silently serving wrong
  content on a subsequent request.
- **`NaN`/`Infinity` in numeric config uncapped memory.** Both are `typeof
  "number"`, and every size guard is a `>=` comparison that is false against
  `NaN`, so the element pool and response cache grew without bound.
- `clone()` kept the source element's id on events and bindings, leaving clones
  inert and stacking duplicate listeners on the original.
- `toJSON()` → `fromJSON()` escaped the title again on every round trip.
- `clear()` reset the CSS-variable rule index but left the rule in the head, so a
  second render appended a duplicate `:root` block.
- `metrics.enabled` snapshotted `CONFIG.enableMetrics` at require time, so
  `configure({ enableMetrics: true })` could never turn metrics on.
- `attr('onClick', …)` was rewritten to `on-click` and slipped past the inline
  event-handler guard.
- `renderStream()` did not record `output()`, so `save()` after streaming wrote a
  nearly empty page.
- **A failed cached render was briefly reusable.** `createCachedRenderer` removed
  the in-flight entry from a deferred `.finally()`, so a request arriving between
  the rejection and that microtask awaited the same rejected promise: the builder
  did not re-run and no HTML was served. The entry is now evicted before the
  failing request returns.
- **`toJSON()` and `fromJSON()` were asymmetric.** Nine of thirteen document
  fields were lost on a round trip — `lang`, `charset`, every meta tag, inline
  styles, global styles, shared classes, body classes, body attributes, and
  `oncreate` callbacks. `toJSON()` emitted `metas`, `globalStyles` and
  `classStyles` in shapes `fromJSON()` did not read, and never emitted the
  `<html>`/`<body>` attributes at all. Both sides now agree, and callback sources
  restored from JSON are re-validated rather than trusted.

### Diagnostics

Input that was previously ignored in silence now reports itself in development:

- Malformed `.bhtml` templates: unclosed `(`, invalid `?each`, unknown `?`
  directive, and `:global`/`:class` without braces.
- `validate()` called after `render()` reports `W_VALIDATE_AFTER_RENDER` rather
  than inspecting an empty body and passing.
- `renderFragment()` warns that events, state, and lifecycle hooks are not
  included in the returned fragment.
- `renderStream()` warns when a `cacheKey` is set, which streaming cannot honour.

## [1.2.4] - earlier

Documentation updates.

## [1.2.3] - earlier

Validation, developer experience, documentation, and example improvements.

## [1.2.0] - [1.2.2] - earlier

Library-wide function audit and follow-up fixes.

## [1.1.0] - [1.1.2] - earlier

Client runtime security fixes and the fetch example.

## [1.0.0] - [1.0.7] - earlier

Initial public releases.

[Unreleased]: https://github.com/0trebor0/buildhtml/compare/v2.1.0...HEAD
[2.1.0]: https://github.com/0trebor0/buildhtml/compare/v2.0.2...v2.1.0
[2.0.2]: https://github.com/0trebor0/buildhtml/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/0trebor0/buildhtml/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/0trebor0/buildhtml/compare/v1.2.5...v2.0.0
[1.2.5]: https://github.com/0trebor0/buildhtml/releases/tag/v1.2.5
