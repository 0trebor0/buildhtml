# Task Progress

Tasks currently in flight. Completed work is not kept here: what changed and why
is recorded in `CHANGELOG.md`, and the full detail is in git history.

Prune a section when its work reaches a release.

- 2026-09-10 — the 2.0.2 security notes (2,140 lines) were pruned once that
  release shipped. See the `[2.0.2]` changelog section.
- 2026-09-29 — the ten sections covering 2.1.0 (1,139 lines) were pruned when
  `v2.1.0` was tagged: the CSS foundations refactor, the security review and its
  four phases, the API-surface gaps, the validation and release-hardening passes,
  the codebase orientation pass, the README/guide correction, the lib/ review,
  and the note on the client-side error swallows. See the `[2.1.0]` changelog
  section and the commits it references.

No task is currently in flight.

---

# Task: Dev auto-reload as an example

## Objective

Give users browser refresh on save, without changing what the project is. Built
as a recipe in `example/`, not as library API — `lib/` is untouched.

## Why an example rather than a feature

buildhtml's contract is input -> HTML string. It never handles a request, never
owns a server. A `devReloadHandler(req, res)` would have been the first thing in
`lib/` to write headers and hold a socket open, and the first feature about the
development workflow rather than the output.

The 60 lines were not the concern; the on-ramp was. Once a dev endpoint exists,
the next asks are file watching, HMR, a CLI — each easier to justify than the
last, and the end of that path is a framework. As an example it costs nothing to
maintain, ships no new API, and can be promoted later with evidence about the
residual risks rather than guesses.

## Design

No file watcher. The page embeds the id of the process that rendered it and
holds an EventSource open. A restart drops the connection; the browser
reconnects, reads a different id, reloads. Whatever restarts the process was
already watching files, so the library does not have to.

Two bugs were found by red-teaming the design before any code was written:

- **A learned baseline loses a reload.** Taking the id from the first message
  means a restart between render and connect records the NEW id as the baseline
  and never reloads — a stale page with no clue why. Fixed by embedding the id at
  render time.
- **Embedding then causes a reload loop under clustering.** Every reload lands on
  a different worker with a different id. Bounded by a sessionStorage throttle:
  one reload per 3s window, then a console warning naming the likely cause.

Also fixed before implementation: the path match ignores a query string (proxies
and cache-busters append one, and the failure would be a silently dead reload),
and the keepalive interval is cleared on both `close` and `error` — a write to a
destroyed socket reports through an error event rather than throwing, so a
try/catch around the write would not have caught a dead connection.

## Files

- Created: `example/dev-reload.js`
- Created: `test/test-dev-reload-example.js`
- Modified: `test/run-all.js` (registers the suite), `README.md`, `CHANGELOG.md`
- `lib/` unchanged, as instructed.

## Tests

```
node --check example/dev-reload.js test/test-dev-reload-example.js  -> parse
node test/run-all.js                                                -> All 25 suites passed
```

The new suite asserts the opt-in gate, a 404 when disabled, event-stream headers,
the embedded baseline, query-string path matching, fall-through for other URLs,
and a changing id across process loads.

Verified end to end in Chromium, because none of the above proves the thing
actually reloads:

```
no restart    -> page stayed put : true   (no spurious reloads while idle)
after restart -> page reloaded   : true
process id changed               : true
```

## Documented limits

Single process only; ~6 connections per origin on HTTP/1.1, one per open tab; a
CSP restricting `connect-src` blocks it silently. All three are in the README and
in the example's own header, because each fails quietly.

## Open

Promotion to `lib/` remains a decision, not a plan — if it happens, the two lines
to hold are: never a server, only a handler, and never file watching.

---

# Task: Bring the documentation in line with lib/

## Objective

Audit `README.md` and `docs/index.html` against what `lib/` actually exposes and
does, and fix what has drifted. Documentation only — no `lib/` change.

## Method

Name coverage was checked mechanically rather than by reading: enumerate every
non-underscore method on `Document`, `Element` and `Head`, plus every package
export, and search both documents for each.

```
API surface: 318 public names
mentioned nowhere:             0
in README, absent from guide:  0
in guide, absent from README: 62   (README is a summary; the guide is the reference)
```

So nothing is missing by name. The drift was in behaviour, found by reading the
2.1.0 and Unreleased changelog entries back against both documents.

## Found and fixed

- **`fromJSON(def, { callbacks: false })` was undocumented.** A security control
  added in 2.1.0 — it drops every serialized callback in a payload instead of
  screening it — and neither document mentioned the option existed. Now in both,
  with the list of fields it drops verified against `lib/builder.js`.
- **`renderFromJSON()` does not forward that option** (see Risks). Documented
  explicitly in both files so nobody reaches for the convenience wrapper when
  restoring untrusted JSON.
- **The state-value refusal was undocumented.** Both documents said state "must
  be JSON-serializable" without saying that this is now enforced at the call
  site, that the key is left unset, or that the failure surfaces on `validate()`.
  Added to the README state section and the guide's state section, and the two
  `E_CALLBACK_REGISTRATION` descriptions now list state values among the causes.
- **README "At a glance" said 24 suites**; `test/run-all.js` runs 25 since the
  dev-reload suite was added. The other two counts in that row were re-checked
  and are correct: 4 Playwright suites, 31 fuzz properties (verified by running
  the suite, not by counting source lines).
- Guide `data-search` terms extended for the two edited sections, since that
  index is hand-authored and new prose is otherwise unsearchable.

## Checked and found correct — no change

- No deprecated method is taught as current API in either file. The four
  mentions of `createElement`, `renderJSON` and `defineClass` are all explicit
  deprecation notices.
- The `2.0.0` strings in both files are historical and correctly labelled —
  benchmark results measured against that release, and "Since 2.0.0" notes about
  helpers that stopped injecting design values.

## Files

- Modified: `README.md`, `docs/index.html`, `TASK_PROGRESS.md`, `CHANGELOG.md`
- `lib/` unchanged.

## Tests

```
node test/run-all.js            -> All 25 automated suites passed
node test/test-fuzz.js          -> 31 passed, 0 failed
docs/index.html tag balance     -> 3030 open / 3030 close; 39 <section> / 39 </section>
git diff --stat                 -> README.md 14 +/-, docs/index.html 14 +/-
```

`test-readme-examples.js` parses every JavaScript block in the README, so the
added `fromJSON` snippet is covered by the existing suite. The `callbacks: false`
behaviour itself is already asserted in `test/test-security.js`.

The `renderFromJSON` caveat was verified rather than assumed, against a real
`toJSON()` payload:

```
control (no option):               handler present: true
renderFromJSON + callbacks:false:  handler present: true   <- option ignored
doc.fromJSON   + callbacks:false:  handler present: false
```

Not tested: the rendered appearance of the guide (HTML was checked for tag
balance and reviewed, not opened in every browser).

## Risks / open

- **`renderFromJSON(def, setup, options)` silently ignores `callbacks: false`.**
  Its `options` go to the `Document` constructor and are never passed to
  `fromJSON`, so a caller who reads the new documentation for `fromJSON` and
  reaches for the one-shot helper gets callbacks anyway, with no error. This is a
  code gap, not a documentation gap; it is documented as a caveat here and in
  both files rather than fixed, because fixing it changes `lib/` behaviour and is
  outside a documentation task. Flagged for a decision.
- The published benchmark numbers in the README are labelled as measured against
  2.0.0. They are honest as written but have not been re-measured for 2.1.0.
- The README's npm-provenance line still says "1.2.5 yes; 2.0.0 no". Whether
  2.1.0 published with provenance is unverified — `gh` is unavailable here.

---

# Task: Line-by-line project review (2026-10-10)

## Objective and status

Review the project line by line, verify defects, and report findings without changing implementation. Review complete across the 87 tracked files; 17 actionable findings recorded below. TypeScript and Chromium validation could not run because tooling is absent. Remediation was not requested and remains outstanding.

## Repository and inspected files

- Clean main tracking origin/main at start; no other local branches. Public GitHub pulls API returned no open PRs; gh is unavailable.
- All tracked runtime source: index.js, index.mjs, lib/{builder,cache,components,config,css,document,element,head,index,live,metrics,middleware,pools,renderer,shortcuts,template,utils}.js.
- All test files: test/{run-all,browser-fixture,test,test-account-form-example,test-apis-v2,test-auth-interface-browser,test-auth-interface-example,test-bindings,test-browser,test-css,test-dashboard-browser,test-dashboard-example,test-debug,test-dev-reload-example,test-event-shortcuts,test-fuzz,test-internal-functions,test-json,test-middleware,test-module-entry,test-new-apis,test-production-patterns-example,test-public-api,test-readme-examples,test-routing-browser,test-routing-example,test-security,test-spa,test-stream,test-template,test-tutorial}.js.
- All examples: example/{account-form,auth-interface,dashboard,dev-reload,production-patterns,routing,server}.js; all benchmarks: benchmark/{render,runtime-size,scaling}.js; scripts/release-notes.js.
- All declarations and fixture: typescript/{components,config,index,live,metrics,middleware,template}.d.ts, typescript/example.ts, typescript/tsconfig.json.
- Instructions, prose, configuration, and repository templates: AGENTS.md, TASK_PROGRESS.md (existing notes preserved), README.md, docs/index.html, CHANGELOG.md, CONTRIBUTING.md, SECURITY.md, LICENSE, package.json, .gitignore, .npmignore, .github/workflows/{ci,release}.yml, .github/PULL_REQUEST_TEMPLATE.md, .github/ISSUE_TEMPLATE/{bug_report,feature_request,config}.yml. Guide styling/script inspected as source; guide prose/reference reviewed with presentation tags removed for readability. Checks of earlier truncated output were revisited in smaller sections.

## Findings

P1 = address promptly. P2 = correctness, contract, documentation, or verification defect. Reproductions were in-memory Node assertions and vm/DOM stubs; no persisted test or implementation changes.

1. **P1: Inherited head CSS keys can inject a script** — lib/head.js:103. classStyles is a normal object, iterated with for-in. With an enumerable Object.prototype key containing a style close and script tag, even a safe globalCss(body, {margin:0}) call emits that markup when head styles exist. Reproduced a new script tag; prototype restored afterwards. The pollution test in test/test-security.js does not enable head styles and misses this branch. Enumerate own keys and retain validation.
2. **P1: Mixed-case URL attributes bypass live-list sanitization** — lib/live.js:73-76 and :149. Attribute validation accepts HREF/hReF, but URL_ATTRS and the client regex are case-sensitive. Both nodeDefToHtml and _mkEl retain javascript:alert(1) under HREF, which HTML interprets as href. Normalize/classify HTML URL attribute names on both paths; add server/browser cases. Actual browser navigation was not run.
3. **P1: Middleware caches a builder-supplied Document nonce** — lib/middleware.js:18 and :42-51. Only options.nonce selects the bypass. A builder returning new Document({nonce: perRequestNonce}) is still coalesced/cached; two sequential requests built once and returned identical nonce-1 HTML. Document.render's own nonce cache bypass cannot prevent the middleware's unconditional write. Do not cache or share nonce-bearing output across requests.
4. **P2: Dynamic live-list styles omit the CSP nonce** — lib/css.js:639-642. Initial generated tags have the Document nonce, but the runtime-created _bh-live-css style has none. Confirmed by executing its DOM operations against a stub. A strict nonce-only style-src blocks later rules; pass the response nonce to the runtime and test state-driven styling under real CSP. Browser enforcement was not observed here.
5. **P2: CSS canonical ordering changes declaration precedence** — lib/css.js:193-195,:231 (client :623-628). Prefix families miss overlapping shorthands/resets. {color:red, all:unset} becomes all:unset;color:red; {rowGap:4px, gap:20px} becomes gap:20px;row-gap:4px. These reverse which declaration wins. Existing tests cover margin/margin-top only. Preserve order for all overlapping declarations and verify computed styles.
6. **P2: Loop-local template attributes/data never resolve** — lib/template.js:946-965. _deepResolve handles text but not attrs/dataAttrs. In an each user loop, Alice/Bob text resolves while href remains #{user.url}. Resolve content in the current iteration scope, retaining escaping, URL guards, and intentional unresolved tokens.
7. **P2: Outer loop resolution erases nested loop values** — lib/template.js:956-958,:968-971. Recursion reaches an inner loop body before its item variable exists and replaces its token with an empty string. Groups with items one/two render two empty paragraphs. Defer inner interpolation until its own scope exists.
8. **P2: Nested template components ignore registered tags** — lib/template.js:897-899. Top-level components honor options.tag via doc.component; nested ones create div manually. A component registered as article rendered div when nested. Use the same component-creation contract on both paths.
9. **P2: A declarative live-list custom ID stops updates** — lib/builder.js:184-187 and lib/live.js:213,:256. Compilation captures the generated ID before def.id replaces it. Markup renders custom-list, while _cid points to the old ID; _render cannot find the container and stops watchers. Bind to the final ID; consider fluent id changes too.
10. **P2: toJSON snapshots borrow arrays that render clears** — lib/document.js:1268-1269. stateBindings/lifecycle directly reference pooled arrays. A snapshot taken before original.render loses both afterwards: their arrays change from one entry to zero, unlike copied events. Copy serialized descriptors/arrays before recycling can mutate them.
11. **P2: computed is not reactive as documented** — lib/renderer.js:208-217, typescript/index.d.ts:588-593, docs/index.html:1683 (locate the computed reference row). Runtime invokes it once with private element state and registers no watcher; types/guide promise a no-argument callback rerunning as read State keys change. computed(()=>State.count*2) remained 2 after count changed from 1 to 5. Decide the intended public contract and align behavior/docs.
12. **P2: Restored attribute bindings bypass attribute-key restrictions** — lib/builder.js:326-335 and lib/renderer.js:245-255. bindAttr refuses srcdoc/on*; restored stateBindings accept attrName unchecked and compile direct setAttribute. A screened identity callback wrote state markup to iframe srcdoc in vm execution. Applies only with callback restoration enabled; does not bypass callbacks:false or imply callback screening is a sandbox. Enforce classification at restore/compile time, as bindProp already does.
13. **P2: Static benchmark uses a documented no-op class setter** — benchmark/render.js:43,:45. attr(class, ...) is explicitly documented as ineffective in docs/index.html:1172; this is not a defect in that documented runtime contract. The benchmark nevertheless uses it, losing content/items classes that string/React/Preact comparators emit, while validation checks only content/count. Use addClass and verify equivalent markup before reporting output-size comparisons. Published historical measurements were not rerun.
14. **P2: Express SPA buttons capture an unavailable server variable** — example/server.js:209. Callback closes over loop p, which is never serialized. Executed the actual /spa handler with an Express stub and then generated client code: all three clicks reported p is not defined; State.page stayed home. Use existing setStateOnClick or serialized callback context. No real Express server was launched.
15. **P2: Fuzz element counter always misses normal tags** — test/test-fuzz.js:347. The string passed to RegExp uses a single escaped b, which JavaScript interprets as a backspace rather than a word boundary. Confirmed countEl returns 0 for a real script tag, making script/style-specific assertions vacuous. Use a correctly escaped regex boundary and test this helper with known tags; the general countTags checks remain active.
16. **P2: Documentation teaches unsupported/obsolete behavior** — docs/index.html:372-373,:754,:961-962,:845,:1171,:1641-1642 and README.md:1431,:1555. Positional data/aria calls emit neither claimed attribute; bindProp(name,title) is refused; Outputs calls toJSON after render and gets an empty body; html() is a read-only preview, not raw insertion; live-list onMount is advertised but neither mini builder executes it; README claims the guide is installed although package.json/.npmignore exclude it; layout docs warn of duplication although adoption now moves elements. The first three and layout behavior were asserted in Node; packaging verified against the allowlist and recorded 2.0.2 packaging change. Update teaching/reference examples and assert output, not just execution.
17. **P2: Template parsing renames case-sensitive CSS custom properties** — lib/template.js:780-782. _parseCssString camel-cases --brandColor to -BrandColor, which the compiler changes to --brand-color; var(--brandColor) stays unchanged. Reproduced .class{--brand-color:red;color:var(--brandColor);} while the direct CSS API preserves --brandColor. Keep custom property names intact before kebab/camel conversion. An earlier probe message said rejected; the actual rule is renamed, not rejected.

## Verification and boundaries

- Runtime: Node v22.23.2, npm 11.12.1; satisfies engines.node >=18.0.0. No formatter configured; no dependencies installed or changed.
- npm test: exit 0, exact final output All 25 automated suites passed. Includes 31 fuzz properties; documented examples output: 56 README and 62 guide JavaScript blocks parse, 2 quick starts execute, 15 local links resolve, 49 shortcuts documented; tutorial 41 blocks execute and 23 behavioral claims hold.
- node --check: all 61 tracked JavaScript/ESM files, 0 failures. JSON.parse: package.json and typescript/tsconfig.json parse. Guide inline runtime: 1 script parsed with vm.Script.
- npm run test:types: unavailable, tsc is not recognized. npm run test:browser: unavailable, Cannot find module playwright. These are missing-tooling failures, not a passing compiler/browser result.
- git diff --check: no whitespace errors; Git reports normal LF-to-CRLF normalization warning for TASK_PROGRESS.md.
- In-memory probes asserted all implementation/benchmark/test defects and the specified documentation examples. Browser-specific HTML URL/CSP consequences are inferred from reproduced HTML/DOM operations, not observed in Chromium. Type inference, full visual UI, performance, deployment, and other Node versions were not verified.
- Initial sandbox runner failed with helper_unknown_error/setup refresh had errors; escalated execution restored access. No approval rejection occurred.
- Repository-boundary deviation: before its filesystem behavior was inspected, npm test ran three existing suites that create/delete fixtures in os.tmpdir(). Those fixtures are cleaned by the suites; no further such execution occurred after discovery. Subsequent probes stayed in memory/repository. No access to external repository configuration/source was used.
- Trust limitation: callbacks:false only removes callback-bearing fields, not raw html/scripts or payload trustedCss. The documented top-level trustedCss opt-out still bypasses CSS checks; do not represent this option as sanitizing arbitrary page definitions. This is recorded as a contract limitation, not an additional finding based on a sandbox guarantee the library disclaims.

## Changes and completion

- Only TASK_PROGRESS.md modified, to record the required review/evidence. Existing task history preserved. No files created/deleted, source/API changes, persisted tests added/updated, lockfile changes, commits, or pushes.
- CHANGELOG.md inspected and unchanged: review/progress notes do not alter user-visible behavior. No changelog entry required.
- Completed: repository overlap checks, tracked-file review, focused defect reproductions, available automated/syntax checks, findings and limitations.
- Outstanding: remediate findings if authorized; run compiler and real-browser verification with the declared development tooling available. None of the defects was fixed during this review.

---

# Task: Fix the three P1 review findings (2026-10-10)

- Objective: Prevent inherited head CSS injection, mixed-case live-list URL bypasses, and middleware reuse of builder-supplied CSP nonces.
- Status: Regression tests added; head class enumeration restricted to own keys. Remaining implementation changes and verification in progress.
- Inspected: lib/{head,live,middleware,utils,document}.js; test/{security,middleware,fuzz,browser,run-all}.js; package.json, AGENTS.md, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md and related declarations. Existing review context supplies the surrounding source/tests.
- Repository: Clean main at start, no other local branches, public open-PR query returned 0. Existing review record preserved.
- Runtime: Node v22.23.2, npm 11.12.1, compatible with Node >=18. No formatter configured.
- Changed so far: lib/head.js, test/test-security.js, test/test-middleware.js, TASK_PROGRESS.md.
- Tests added: inherited head CSS breakout with real head styles; all seven URL attributes across lowercase/uppercase/mixed casing on SSR and generated DOM runtime; sequential/concurrent builder nonces and waiter rebuild failures.
- Checks after edits: node --check on the three edited JS files -> no output/errors, exit 0.
- Remaining: Verify regressions fail before fixes; fix live-list guards and middleware concurrency; document behavior, update changelog; run focused and full available checks. Keep any test fixtures inside the repository.

## Fix checkpoint

- Implemented: own-key Head.classStyles enumeration; case-insensitive URL classification in live-list SSR and client; in-flight result tracks whether Document has a nonce, excludes nonce output from cache, and rebuilds waiting requests independently.
- Regression baseline verified without file resets: module compilation used git HEAD source in memory. Security suite -> exit 1, 584 passed / 114 failed (head breakout and mixed-case URLs). Middleware -> exit 1, 53 passed / 12 failed (sequential/concurrent nonce reuse and rebuild-error delivery).
- After fixes: test/test-security.js -> 698 passed / 0 failed, exit 0. test/test-middleware.js -> 65 passed / 0 failed, exit 0. New waiter failure is caught by the existing middleware error handler; original non-nonce coalescing and failed-render tests pass.
- Syntax: node --check lib/{head,live,middleware}.js and test/{security,middleware}.js -> no errors, exit 0.
- Documentation: README.md and docs/index.html explain builder-supplied nonce bypass and concurrent rebuilds; CHANGELOG.md has three completed Unreleased Security entries. Initial documentation patch matched the wrong HTML wrapper and was rejected without edits; corrected to the actual div wrapper.
- Changed files: lib/head.js, lib/live.js, lib/middleware.js, test/test-security.js, test/test-middleware.js, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md.
- Remaining: full automated suite with TEMP/TMP pointed inside the repository, documentation syntax checks, final diff review. Compiler/browser tooling remains absent from the initial review environment.

## Final verification and status

- Complete: all three requested P1 fixes and focused regressions. Remaining 14 review findings are outside this request and unchanged. Changes remain uncommitted on main.
- Full regression command: node test/run-all.js (the configured npm test runner), with child TEMP/TMP explicitly verified as C:\Users\rober\Documents\Github\buildhtml. Exit 0: All 25 automated suites passed. Includes security 698 passed / 0 failed; middleware 65 passed / 0 failed; fuzz 31 passed / 0 failed. Temporary fixture files were created inside the repository and cleaned by the existing suites.
- Documentation suite: 56 README and 62 guide JavaScript blocks parse; 2 complete quick starts execute; 15 local links resolve; 49 shortcuts documented. Tutorial: 41 JavaScript blocks execute and 23 documented behaviors hold.
- Final node --check on all 5 changed JS files -> passed. Guide inline script -> 1 parsed; HTML tags balanced and correctly nested. Changed Markdown code fences balanced.
- Final diff verification: mixed CRLF/LF in the new test block caused git diff --check to report CR characters as trailing whitespace. Normalized only that newly added block; repeated syntax and diff checks passed. Original file content/line endings outside the block preserved.
- Browser and TypeScript checks unavailable: local node_modules/playwright and node_modules/typescript are absent (also confirmed during review). No tooling/dependency installs or lockfile changes. Generated browser URL guards are tested by executing _mkEl with a DOM stub; real Chromium/CSP execution and other Node versions were not tested.
- Scope: exactly 9 files modified: lib/head.js, lib/live.js, lib/middleware.js, test/test-security.js, test/test-middleware.js, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. No files created/deleted, public signatures changed, helpers/exported symbols added, or dependencies changed. No formatter configured.
- Error handling: nonce waiter rebuilds run inside the existing middleware try/catch; the new thrown-builder regression proves next receives the error and another request's nonce is never sent. Existing non-nonce cache/coalescing, cache invalidation, and failed-render recovery tests pass.
- TASK_PROGRESS.md current. CHANGELOG.md updated under Unreleased/Security; README and guide describe the expanded nonce behavior.
- Operational assumption follows the documented cache contract: a cache key must include every response-changing input; builders produce fresh Documents per request. Nonce callbacks supplied through options.nonce continue to bypass cache-key evaluation entirely.

---

# Task: Learn project and summarize features (2026-11-22)

- Objective/status: Complete orientation of architecture, supported feature groups, development commands, and recorded limitations. No implementation changes requested.
- Inspected: AGENTS.md; package.json; README.md (overview, feature headings, API index); CONTRIBUTING.md; SECURITY.md; CHANGELOG.md (Unreleased); existing TASK_PROGRESS.md; index.js; index.mjs; lib/index.js; lib/document.js (construction/render path and method locations); lib/renderer.js (renderNode and compileClient); lib/element.js (construction and method index); lib/shortcuts.js (method index); lib/builder.js (restored-callback boundary); lib/template.js (public helpers); lib/middleware.js; lib/config.js; example/account-form.js (opening implementation); test/run-all.js; fixture handling in test/test-template.js, test/test-module-entry.js, and test/test-readme-examples.js; typescript/tsconfig.json; .github/workflows/ci.yml and release.yml.
- Architecture: CommonJS implementation with explicit ESM exports and bundled TypeScript declarations. Document/Element trees compile to HTML, deduplicated CSS, and optional per-page browser code. Additional modules cover templates, JSON builders, components, lists/routers, caching, pools, and metrics.
- Repository: clean main tracking origin/main at start; only main and origin/main visible. gh unavailable; public GitHub pulls API inaccessible through web tool, so current open PRs could not be verified. No commits or pushes performed.
- Validation: Node v20.20.2 satisfies declared >=18; npm 10.8.2. node test/run-all.js -> exit 0, 'All 25 automated suites passed.' TEMP/TMP set to the verified repository root for test fixtures. node --check on all 61 tracked .js/.mjs files -> exit 0, 'Syntax checks passed: 61 JavaScript files'.
- Files changed: TASK_PROGRESS.md only. No files created/deleted, tests added/updated, dependencies installed, or runtime behavior changed. CHANGELOG.md unchanged because this is orientation/internal progress only. No formatter configured.
- Limitations: node_modules absent; TypeScript and Playwright browser checks not run. No manual browser verification or benchmarks. Earlier review findings remain recorded above and were not re-audited or fixed in this task. Callback closures are not serialized; state is public browser data; successful render consumes the document tree.
- Remaining: none for orientation; remediation of historical findings requires a separate requested task.

---

# Task: Class-based Document pages (2026-11-22)

- Objective/status: Document and verify the requested HomePage extends Document pattern. Implementation already supports it; no runtime API changes needed. Focused checks passed; full regression pending.
- Inspected: existing AGENTS.md, package.json, lib/document.js constructor/render/shortcut setup, lib/index.js, index.mjs, typescript/index.d.ts Document declaration, test/test-module-entry.js, test/test-public-api.js opening tests, test/test-readme-examples.js parsing/execution setup, test/run-all.js, README.md creation and TypeScript sections, CHANGELOG.md Unreleased, TASK_PROGRESS.md, CONTRIBUTING.md and CI configuration from orientation.
- Repository: main tracks origin/main; only existing orientation notes were dirty at start and are preserved. No other local/remote-tracking branches visible. Open PR status remains unverified: gh unavailable and public API web access failed during this session. No commit/push.
- Changed: README.md adds an ESM class example, CommonJS alternative, super(options) guidance and consumed-tree lifecycle; test/test-module-entry.js adds package-name ESM import/subclass rendering, escaping, zero-script output, independent-instance and consumed-tree assertions; CHANGELOG.md adds an Unreleased/Added documentation entry; TASK_PROGRESS.md records this work. No created/deleted files or dependencies.
- Checks: Node v20.20.2 meets package >=18. node --check test/test-module-entry.js -> exit 0; node test/test-module-entry.js -> 10 passed, 0 failed; git diff --check -> exit 0 (existing progress-file LF-to-CRLF advisory only).
- Tests added: one focused package-entry regression; its async callback runs inside existing testAsync try/catch. HomePage constructor only builds an in-memory tree with literal values.
- Remaining: full automated runner, Markdown/example verification and final diff review. No formatter configured. TypeScript/Playwright tooling absent; no runtime behavior changed.
- Final verification/status: complete. node test/run-all.js -> exit 0, All 25 automated suites passed (TEMP/TMP contained in repository). Documentation suite: 57 README and 62 guide JavaScript blocks parse, 2 quick starts execute, 15 local links resolve, 49 shortcuts documented. New package-entry suite: 10 passed, 0 failed. node --check test/test-module-entry.js passed. Final diff reviewed; no runtime changes or public signatures changed. README, CHANGELOG and progress Markdown fences checked; git diff --check passed. Browser/TypeScript checks not run because tooling is absent; no additional implementation work remains for the requested subclass example. TASK_PROGRESS.md and CHANGELOG.md are up to date.

---

# Task: Interactive lists and computed values (2026-11-22)

- Objective/status: Implement the first suggested milestone: optional keyed liveList updates and reactive computed text, preserving existing non-keyed lists and computed callback arguments. Work in progress; other suggestions (component-local state, batching, async helpers, browser modules) deferred.
- Inspected: lib/live.js (SSR/mini DOM builder/list compiler), lib/renderer.js (state proxies/computed/init/cleanup), lib/element.js computed registration, lib/document.js liveList delegation, lib/builder.js declarative liveList, typescript/index.d.ts computed/list contracts, typescript/live.d.ts, typescript/example.ts opening typed examples, README.md reactive/list sections, docs/index.html computed/list sections, test/test-bindings.js harness/reactivity/lifecycle/list cases, test/test-browser.js, test/browser-fixture.js, related test locations in test/test.js, test/test-css.js, test/test-internal-functions.js. Existing instructions/package/test setup reviewed earlier in this session.
- Repository: main tracks origin/main; prior documentation/test/progress changes preserved. No other branches visible. Current PR status unverified (gh unavailable; API inaccessible earlier). Node v20.20.2 satisfies >=18. No formatter configured; TypeScript and Playwright not installed.
- Completed: regression cases for computed multi-root/nested/dynamic dependencies, deletion, error recovery, legacy state argument and removal cleanup. Before implementation: 167 passed, 7 failed (regression exit 1). Corrected test IDs to snapshot before render recycles elements. Renderer now collects State reads, maintains current dependency watchers and disposes them on removal; existing error reporter handles calculation failures and dependencies remain recoverable.
- Checks so far: node --check lib/renderer.js and test/test-bindings.js -> exit 0; binding suite -> 174 passed, 0 failed (exit 0).
- Modified this task so far: lib/renderer.js, test/test-bindings.js, TASK_PROGRESS.md. No new files/dependencies or commits.
- Remaining: keyed list implementation/regressions; documentation/declarations/changelog; scoped and full verification. Browser/TypeScript tooling availability remains a verification limitation.
- Debugging follow-up: user requested bug investigation of the current working tree before completion. Baseline full runner passed all 25 suites, but browser review found a multi-match locator in the new browser test and an uncovered comment-node patch path. Corrected the locator; added a comment-bearing row to reproduce the patch failure in Chromium before fixing it. TypeScript check now runs and passes after installing declared development tools locally (8 packages, no package/lockfile changes). Initial sandbox npm access failed with EACCES; approved retry succeeded. Chromium download initially failed with EACCES; approved retry is in progress under .baseline/pw-browsers. All generated caches remain inside the repository.
- Keyed unit regressions: binding suite 196 passed / 0 failed. Replaying the new tests against the original live.js in memory produced 177 passed / 9 failed (exit 1), proving they detect row-replacement and key-validation defects. Runtime patches preserve non-keyed list behavior. Current task also modifies lib/live.js, lib/builder.js, typescript/index.d.ts, typescript/example.ts, README.md, docs/index.html, CHANGELOG.md, test/browser-fixture.js and test/test-browser.js. Existing test/test-module-entry.js changes belong to the preceding class documentation task and are preserved.
- Debugging results: Chromium reproduced keyed comment-node failure (input locator timed out because the row was discarded). Fixed patching to handle all matching non-element nodes, not only text. Re-run test/test-browser.js -> exit 0, browser integration passed including row/input identity, focus, selection, current handlers and comments. Corrected the new browser test's multi-match locator using first().
- Also reproduced and fixed two pre-existing defects: toJSON borrowed pooled binding/lifecycle arrays and descriptors (regression with empty pools: 52 passed / 8 failed before fix, 60 passed / 0 failed after copying descriptors); fuzz countEl used a backspace instead of a regex word boundary (new known-tag assertions failed with actual 0 / expected 1; after correcting escaping, all 31 properties passed). Added tests in test/test-json.js and test/test-fuzz.js; modified lib/document.js, README.md and CHANGELOG.md accordingly. No unrelated historical findings were changed.
- Additional checks: binding suite now 199 passed / 0 failed, covering listener removal, mixed-case URL guards on keyed patches, and declarative key forwarding. Added TypeScript positive key fixture and negative unknown-field fixture. Tooling is now available locally; earlier missing-tool limitation is resolved. No package.json or lockfile changes. A documentation/type-fixture patch matched an incorrect existing label and was rejected for that file; corrected to its actual Unknown label before verification.
- Remaining for current work: all four Chromium suites, full unit regression, final type/syntax/documentation/diff checks, and final summary. Historical findings outside these changes remain in the earlier review; this debugging pass is focused rather than a renewed line-by-line audit.

## Final interactivity/debug verification (2026-11-22)

- Status: complete for the two-feature milestone and focused debugging follow-up. Optional keyed lists and reactive computed text are implemented, documented and tested. Fixed the keyed comment-node failure, JSON snapshot aliasing, and vacuous fuzz element counter; corrected the browser regression selector. Component-local state, batching, async helpers and browser modules remain deferred.
- Final runtime verification: node test/run-all.js -> exit 0, All 25 automated suites passed (bindings 199/0, JSON 60/0, fuzz 31/0). After adding only the final patch-error test, focused node test/test-bindings.js -> 201 passed / 0 failed. Patch-error regression verifies caught DOM failure reporting and recovery on a later state update.
- Browser verification: npm run test:browser -> exit 0, all four Chromium suites passed: core bindings/deep state/lists/portals/routing/security/lifecycle; dashboard views/filter/sort/fetch; routing/back/direct refresh; authentication keyboard/focus/accessibility. New coverage proves keyed SSR adoption, preserved row/input identity, edited value, focus/selection across reorder, updated closures, empty state, comments, and reactive computed text.
- Types: npm run test:types -> exit 0, tsc --project typescript/tsconfig.json --noEmit. Includes valid key and rejected unknown item-key fixtures. Syntax: node --check on all 61 tracked JS/MJS files -> exit 0. Documentation: 58 README and 62 guide JavaScript blocks parse, two quick starts execute, 15 links resolve, 49 shortcuts documented; guide inline script parses. Markdown fences balanced. git diff --check passes (progress file line-ending advisory only). No configured formatter.
- Changed this interactivity/debug work: lib/{builder,document,live,renderer}.js; test/{browser-fixture,test-bindings,test-browser,test-fuzz,test-json}.js; typescript/{index.d.ts,example.ts}; README.md; docs/index.html; CHANGELOG.md; TASK_PROGRESS.md. Prior test/test-module-entry.js/class documentation edits preserved. No tracked files created/deleted, dependencies declared, lockfiles edited, or commits/pushes performed. Installed only declared development tooling; browser/cache/profile files stayed in the repository and transient browser profiles cleaned up.
- Remaining limitations: keyed descendants match by position/tag, not their own keys; removed/filtered rows are discarded. Synchronous in-place array reorder can temporarily expose duplicate keys: documented use of a copied reordered array or list sort option. Computed callbacks must be pure and synchronous and track root State reads. Tested Node 20.20.2 and Chromium only; other supported Node versions and browsers not exercised. Earlier unrelated review findings remain recorded and unresolved; this was not a new exhaustive audit. Open PR status remains unverified.
- TASK_PROGRESS.md and CHANGELOG.md are current. Existing authentication, escaping, URL guards, and callback screening retained; keyed patch URL guards, callback errors, listener cleanup, computed cleanup, and non-keyed regressions pass.

---

# Task: Second current-tree debugging pass (2026-11-22)

- Objective/status: Investigate further bugs in the current working tree while preserving previous uncommitted changes. Two security/CSP defects reproduced and fixed; final regression/doc checks pending.
- Inspected: lib/live.js list compilation; lib/renderer.js state/computed/attribute binding paths; lib/builder.js restored descriptors; lib/element.js bindAttr; lib/utils.js isValidAttrKey; lib/css.js runtime/style applier; test/test-bindings.js runtime harness/attribute cases; test/test-css.js runtime harness; test/browser-fixture.js and test/test-browser.js; README.md and docs/index.html security/CSP references; TASK_PROGRESS.md; test/test-security.js harness; package/test/runtime configuration already reviewed in this session.
- Repository/runtime: main tracks origin/main, no other local or remote-tracking branches visible. Existing 16 modified files preserved. Open PR status remains unverified (gh unavailable; API access failed earlier). Node 20.20.2 satisfies >=18; no formatter configured. No commits or pushes.
- Defect 1: restored attribute descriptors bypassed bindAttr restrictions and URL classification was case-sensitive. Regression before fix: bindings 202 passed / 14 failed. Builder now validates names with existing isValidAttrKey, normalizes accepted names to lowercase and reports refusals through existing registration-error handling. Compiler independently refuses unsafe attribute names and classifies URLs without case sensitivity. After fix: 216 passed / 0 failed. Tests cover srcdoc/SRCDOC/onclick/on-Click, validation reporting, safe URL updates, hostile HREF, and compiler defense when descriptors bypass restoration.
- Defect 2: browser-created list styles had no response nonce. CSS regression before fix: 142 passed / 1 failed. Runtime now captures currentScript.nonce while its script executes and applies it before inserting dynamic styles. After fix: CSS 143 passed / 0 failed. Browser fixture adds a nonce-only CSP response; Chromium test verifies initial red style, a later blue style, correct nonce and zero browser/CSP errors. test/test-browser.js -> exit 0, core integration including nonce-only CSP passed.
- Changed in this pass so far: lib/builder.js, lib/renderer.js, lib/css.js, test/test-bindings.js, test/test-css.js, test/browser-fixture.js, test/test-browser.js, TASK_PROGRESS.md. New tracked paths among earlier changes: lib/css.js and test/test-css.js. No new files or dependencies.
- Syntax after edits: node --check on all edited JS in this pass -> exit 0. Remaining: docs/changelog, focused browser checks for other confirmed defects as needed, full tests/types/syntax/diff verification. Prior unresolved findings are not assumed fixed.
- Documentation updated: README.md and docs/index.html explain restored attribute guards/validation and deferred CSP styles while retaining the callback-denylist caveat. CHANGELOG.md has two new Unreleased/Security entries. Documentation examples -> 58 README / 62 guide blocks parse, two quick starts execute, 15 links resolve and 49 shortcuts documented. git diff --check passes (existing progress line-ending advisory only). No public APIs added or signatures changed; no dependencies/lockfiles touched in this pass.

## Second-pass final status

- Complete: both reproduced attribute-restoration and dynamic-CSP-style defects fixed. All new failure cases pass, including rejected descriptor reporting and nonce retention after currentScript becomes null. No new functions, exported symbols, public signatures, dependencies or configuration options added.
- Full regression: node test/run-all.js -> exit 0, All 25 automated suites passed; bindings 216/0, CSS 143/0, fuzz 31/0, security 698/0. npm run test:browser -> exit 0, all four Chromium suites passed; core includes real nonce-only CSP enforcement and later CSS changes. npm run test:types -> exit 0. node --check on all 61 tracked JS/MJS files -> exit 0. Markdown fences and guide inline script parsed; documentation examples and git diff --check passed. New runtime strings/delimiters reviewed; no formatter configured.
- Final files modified in this pass: lib/builder.js, lib/renderer.js, lib/css.js, test/test-bindings.js, test/test-css.js, test/browser-fixture.js, test/test-browser.js, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. Other current modifications belong to earlier work in this chat and remain intact. No files created/deleted; temporary Chromium profiles cleaned by Playwright. No commits/pushes.
- Limitations: this is a focused debugging pass, not a full re-audit or remediation of the historical review. Remaining template/CSS-ordering/custom-list-ID and other previously recorded findings are unchanged. Callback screening remains a denylist; untrusted definitions must use callbacks:false. Node 20.20.2/Chromium tested; other Node versions and browsers not run. Current open PRs could not be verified. No verification remains pending for these two fixes.
- TASK_PROGRESS.md and CHANGELOG.md are up to date.

---

# Task: HTML and standalone browser-class compilation (2026-11-22)

- Objective/status: Implement approved compile({output:'html'|'class',className?}) plan. Both targets and Chromium integration implemented; declarations/docs/final checks pending. Existing render behavior and previous uncommitted work preserved.
- Inspected: AGENTS.md and supplied rules; package.json scripts/engines; lib/{document,renderer,element,head,live,config,index}.js; existing serialization, attribute guards and CSS runtime; typescript/index.d.ts rendering declarations; test/run-all.js; existing test/browser-fixture.js and test/test-browser.js integration harness; TASK_PROGRESS.md. Existing related checks and conventions reviewed earlier in this chat. Only main/origin/main visible; current PR status remains unverified as previously recorded. Node 20.20.2 meets >=18; no formatter configured.
- Architecture: compiler generates a standalone ES module using native DOM APIs; no browser package import, eval or runtime compilation. Each mounted instance owns a shadow tree containing local html/head/body, a scoped document/window facade and independent State/watchers. Existing compiled runtime reused with scoped event/cleanup hooks. CSS and metadata stay in the shadow tree; title does not change host title. cssVars uses :host. Generated class accepts a per-host CSP nonce at construction.
- Implementation: new lib/compiler.js (called by Document.compile); HTML assembly extracted into Document._renderHtml and reused by render/compile, with pooled-context cleanup and no cache access/body consumption in compile. Live-list/views script classification added for class support; routers/authored inline scripts/head scripts/links/rawHead and native SVG/MathML trees are explicitly refused. Raw body markup retains explicit-unsafe template parsing and rejects script elements on mount.
- Generated API: named class export, mount(target), createElement(tagNameOrNode), destroy(), root and state. mount builds ordinary elements/text with appendChild; existing nodes are reused. Scoped AbortController removes generated listeners, runtime cleanups dispose watchers/lifecycle callbacks, and destroy removes owned DOM/styles. Repeated mount requires destroy first; failure rolls back; remount initializes fresh state.
- Tests added: test/test-compile.js registered in test/run-all.js. Covers both outputs, preserved source/output state, DOM source syntax/text/attrs/classes/CSS, sanitized URLs, invalid class names/options, unsupported features, generated list/view scripts and pooled cleanup after failure. Chromium test imports a served module under CSP and verifies two independent instances, host globals/title untouched, inputs/computed/list updates, CSS vars/dynamic styles, native-node reuse, lifecycle cleanup, detached events disabled, remount and invalid/failing mount cleanup.
- Checks: node --check on all files edited so far -> exit 0. New compiler suite passes. Existing 25 suites passed after initial runtime changes. Core Chromium integration (including compiled modules/isolation/destroy/remount/CSP/error paths) -> exit 0. No dependencies, lockfiles or commits changed.
- Files touched this task so far: new lib/compiler.js and test/test-compile.js; modified lib/document.js, lib/renderer.js, lib/live.js, test/run-all.js, test/browser-fixture.js, test/test-browser.js, TASK_PROGRESS.md. Remaining: TypeScript declarations/fixtures, README/guide/changelog, final tests and review. Earlier unrelated review findings remain out of scope.
- Additional edge-case verification: class instances with no declared state still receive a local State object rather than falling back to host globals. Export aliases keep names such as Object, undefined and State from shadowing runtime globals; exported constructor.name still matches className. Scoped document facades retain their original root across remounts. Browser regressions cover stateless instance isolation and an Object-named module.
- Built-in views now register their unsubscribe with class cleanup; Chromium verifies view switching and portals stay local and detached views stop updating after destroy. Native listener abort and DOM patch transfers retain correct handlers without duplicate registration. HTML compilation explicitly tested against a stale response-cache entry and leaves it untouched.
- Declarations: CompileOptions union and Document.compile(options) added; TypeScript positive/negative fixtures pass. README and guide document both targets, browser mounting/node reuse, source preservation, state/shadow isolation, cleanup/remount, modern-browser/CSP requirements, callback trust boundaries and explicitly unsupported class features. Guide navigation/API table and README suite count updated to 26. CHANGELOG.md updated under Unreleased/Added.
- Latest focused checks: compiler suite and core Chromium integration -> exit 0; npm run test:types -> exit 0. Documentation: 60 README and 64 guide JavaScript blocks parse; two quick starts execute; 15 links resolve; 49 shortcuts documented. git diff --check passes. No formatter configured. Remaining: final full unit/browser/type/syntax/package checks and final review.

## Final compilation status

- Complete: approved HTML/browser-class compiler implemented with source preservation, native DOM output, instance-scoped state/DOM/styles, existing interactivity, explicit unsupported-feature errors, mounting/destruction/remounting, modern-browser/CSP documentation and declarations. Existing render() continues to consume its tree; compile() does not alter output() or response caching.
- Final tests: node test/run-all.js -> exit 0, All 26 automated suites passed. New compiler suite includes contextual attribute-coercion failure handling/source preservation and pooled cleanup, in addition to normal output/validation/cache tests. npm run test:browser -> exit 0, all four Chromium suites passed, including actual ES module imports, independent instances, stateless classes, browser-global export names, native node reuse, inputs/computed/lists/views/portals, cleanup/aborted listeners, failure rollback, remount and strict CSP. npm run test:types -> exit 0. node --check on 63 JS/MJS files (including both new files) -> exit 0. Guide HTML nesting, inline script parsing, Markdown fences, new-file whitespace, and git diff --check passed. Documentation: 60 README / 64 guide blocks parse, two quick starts execute, 15 links resolve, 49 shortcuts documented. npm pack --dry-run -> exit 0, new lib/compiler.js included. No formatter configured.
- Created: lib/compiler.js, test/test-compile.js. Modified for this task: lib/document.js, lib/renderer.js, lib/live.js, test/run-all.js, test/browser-fixture.js, test/test-browser.js, typescript/index.d.ts, typescript/example.ts, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. Other working-tree changes predate this task and are preserved. No deletions, dependency/lockfile changes, commits or pushes. No generated modules or temporary browser profiles left untracked.
- Limits: class output uses modern-browser Shadow DOM/Proxy/abortable listeners and was verified in Chromium on Node 20.20.2; other browsers/Node versions not run. Head metadata is local/inert. URL routers, authored inline scripts, external head links/resources, raw head markup, native SVG/MathML trees, and arbitrary :root selectors in head CSS are explicitly rejected. cssVars is supported. Raw body markup uses the existing unsafe path; callback screening remains a denylist and callbacks cannot capture server scope. Timers/manual resources still require mount cleanup. Earlier unrelated review findings and keyed in-place reorder limitation remain unchanged. Current open PRs remain unverified.
- No remaining implementation/checks for the agreed first version. TASK_PROGRESS.md and CHANGELOG.md are current; source syntax, strings and delimiters reviewed.

---

# Task: Debug the current compiler/browser-class implementation (2026-11-22)

- Objective/status: Investigate implemented behavior only; the proposed Router API remains unimplemented. Three compiler compatibility defects reproduced in Chromium and fixed; full regression checks pending.
- Inspected: current lib/compiler.js and test/test-compile.js in full; relevant compiled-page fixtures/probes and mount/destroy checks in test/browser-fixture.js and test/test-browser.js; current README.md/guide compiler contracts; CHANGELOG.md; TASK_PROGRESS.md. Prior instructions and test/runtime setup remain applicable. main tracks origin/main; no other branches visible. Existing changes (including untracked compiler/suite from the earlier task) preserved. Open PR status remains unverified; Node 20.20.2 satisfies >=18; no formatter configured.
- Defect 1: window facade bound constructors as methods, losing static APIs and prototypes (window.Array.isArray, Promise.resolve, Event.prototype) and native identity. Facades now bind callable methods that have no own prototype, preserving constructors.
- Defect 2: getElementsByTagName/getElementsByClassName searched the host document; collections were unrelated to the class's nodes. These and getElementsByTagNameNS now search the local HTML subtree with native live collections. contains checks the local root; defaultView returns the scoped window. Other document APIs remain host-backed: the facade is explicitly documented as incomplete, not a sandbox/full virtual Document.
- Defect 3: native template children were appended to the template element instead of its content fragment. The compiler now emits children into .content; browser regression verifies cloneNode and native fragment insertion.
- Before fixes: core Chromium regression exited 1 with array/event/promise/view/tag/class/live probes all false and template content empty. After fixes: core Chromium integration and compiler suite -> exit 0. Additional assertions preserve native method binding via getComputedStyle, scoped contains, constructor identity, live collection updates and cloneable template content. node --check on all four edited JS files -> exit 0.
- Changed this pass: lib/compiler.js, test/test-compile.js, test/browser-fixture.js, test/test-browser.js, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. No files created/deleted, new public APIs, dependencies, lockfiles, branches, commits or pushes. README/guide now list supported scoped lookups and remaining facade boundary; changelog records completed fixes.
- Remaining: full 26-suite runner, all four browser suites, types/syntax/docs/package checks and final diff review. Other historical findings and documented class-output restrictions remain outside this focused pass.

## Current-compiler debug final status

- Complete for the three reproduced compatibility defects. No Router implementation added. Constructor identity/static/prototype preservation, scoped tag/class/namespace lookups and contains/defaultView, and native template content emission now have focused regression coverage.
- Final verification: node test/run-all.js -> exit 0, All 26 automated suites passed. npm run test:browser -> exit 0, all four Chromium suites passed; new probes confirm constructors, bound native methods, scoped/live collections, local contains/defaultView and cloned template fragments while earlier isolation/cleanup/CSP tests still pass. npm run test:types -> exit 0. node --check across all 63 JS/MJS files (including earlier untracked compiler/suite) -> exit 0. Documentation suite -> 60 README / 64 guide blocks parse, two quick starts execute, 15 links resolve and 49 shortcuts documented. Markdown fences, guide inline script, guide HTML nesting, npm pack --dry-run (compiler included), and git diff --check passed. No formatter configured.
- Final files changed this pass: lib/compiler.js; test/test-compile.js; test/browser-fixture.js; test/test-browser.js; README.md; docs/index.html; CHANGELOG.md; TASK_PROGRESS.md. No new/deleted files, dependencies, lockfile modifications, public API signatures, commits or pushes in this pass. Earlier working-tree changes remain preserved; no transient browser profiles left.
- Limitations: the facade scopes only its documented lookup APIs; other document APIs can still access the host. It remains trusted JavaScript, not a sandbox or full virtual Document. Class-output restrictions and the earlier unresolved review findings are unchanged. Node 20.20.2 and Chromium tested; other runtimes/browsers not run. Open PR status remains unverified. The proposed Router API remains a proposal.
- TASK_PROGRESS.md and CHANGELOG.md are current. No checks or implementation remain pending for this debugging pass.

---

# Task: Debug current features and provide runnable usage instructions (2026-11-22)

- Objective/status: Debug the implemented features and add practical instructions/example for HTML compilation, generated classes, state/computed text, keyed lists, views and cleanup. The proposed Router API is not being implemented. Work in progress.
- Repository: clean main tracking origin/main at d083316 at start; only main/origin/main visible. Previous chat changes were committed externally before this request. gh remains unavailable; current open PR status unverified. Node 20.20.2 satisfies package >=18; local Playwright/Chromium and TypeScript available. No formatter configured.
- Inspected: lib/compiler.js and test/test-compile.js in full; README.md compilation/state/list sections; example/production-patterns.js, test/test-production-patterns-example.js, example/account-form.js server conventions; relevant compiler browser fixtures/tests; test/run-all.js; package.json; CONTRIBUTING.md; AGENTS.md; .gitignore; TASK_PROGRESS.md. Existing API/runtime sources already reviewed earlier in the session.
- Reproduced bug: scoped event registration overwrote supplied AbortSignal, so caller cancellation failed and invalid signals bypassed native validation. Chromium probe before fix reported signal calls=1 (expected 0) and invalidSignal=false (expected true). Updated compiler to preserve supplied signals and register instance cleanup separately; omitted signals still use the instance AbortController. Browser regression now passes, including destroy removal of listeners whose caller never aborts. Existing compiler suite passes. node --check on all changed JS -> exit 0.
- Changed so far: lib/compiler.js, test/browser-fixture.js, test/test-browser.js, TASK_PROGRESS.md. Remaining: runnable compilation walkthrough, automated HTTP/browser coverage, README/guide/changelog instructions, final regression checks. No dependencies, lockfiles, branches, commits or pushes changed.
- Added runnable example/compilation.js: CounterDocument extends Document on Node, compiles one definition into HTML and a CounterPage module, serves a browser host at /, HTML at /server and module at /counter-page.js (default loopback port 3006). Demonstrates name binding, counter/computed text, keyed task updates, views, native mounting and destroy/remount controls. Client errors become visible status messages; server creation/URL/request failures have contextual handling.
- Added test/test-compilation-example.js to the configured runner: both outputs/source preservation, module syntax/MIME, HTTP 404/405, caught URL errors and mocked server-creation failure pass. New core Chromium coverage runs the actual example for both output modes, task identity, reset/cleanup and caught mount/destroy UI failures.
- The first browser run of the new walkthrough exposed a second compiler defect: list then view inline IIFEs were joined only with a newline, causing initialization to call an IIFE result as a function. The host showed Mount failed / intermediate value is not a function; the browser wait timed out. Fixed by inserting semicolon boundaries between generated script fragments. This source-order regression is now exercised by the actual walkthrough. Repeated core Chromium integration -> exit 0, including signals and runnable walkthrough; example HTTP suite -> exit 0. Relevant node --check commands passed after each edit.
- Additional created files: example/compilation.js, test/test-compilation-example.js. Additional modified file: test/run-all.js. No dependencies or lockfiles changed. Remaining: README/guide instructions and changelog, final full checks.
- Usage instructions added to README.md and docs/index.html: exact checkout command/URLs, feature-by-feature interactions, Node CounterDocument versus emitted CounterPage, API table, native createElement/appendChild, state/root console access, cleanup, module MIME/HTTP/shadow-DOM troubleshooting, version/publication distinction, caller-signal semantics and routing boundaries. The proposed Router is explicitly not shipped; existing HTML URL routers and local class views are distinguished. README suite count updated to 27 and guide navigation/search updated. CHANGELOG.md records both confirmed fixes and the completed walkthrough.
- Focused checks after the second fix: example HTTP suite and core Chromium integration pass; documented UI includes success and caught mount/destroy failures. README/guide JavaScript checks: 61 README / 64 guide blocks parse, two quick starts execute, 16 local links resolve and 49 shortcuts documented. Syntax checked after each JS edit; git diff --check passes (line-ending advisories only). Remaining: full 27-suite runner, all browser suites, type/syntax/HTML/package verification and final review.

## Final debug/instructions status

- Complete: fixed caller AbortSignal/native validation handling and generated-script semicolon boundaries. Added a runnable, documented walkthrough of the implemented new features; no proposed Router APIs were added. The walkthrough itself reproduces the former list-before-view mount failure and now passes in both output modes.
- Final checks: node test/run-all.js -> exit 0, All 27 automated suites passed. npm run test:browser -> exit 0, all four Chromium suites passed, including cancellation/invalid signals, cleanup of caller-signaled listeners, live walkthrough UI, keyed identity, computed/name updates, view switching, destroy/remount and caught UI error paths in both class/HTML modes. npm run test:types -> exit 0. node --check on all 65 JS/MJS files -> exit 0. Documentation examples -> 61 README / 64 guide JS blocks parse, two quick starts execute, 16 local links resolve, 49 shortcuts documented. Markdown fences, guide inline script and HTML nesting passed. npm pack --dry-run -> exit 0, compiler included. git diff --check passed (existing LF-to-CRLF advisories only). No formatter configured.
- Created: example/compilation.js and test/test-compilation-example.js. Modified: lib/compiler.js, test/browser-fixture.js, test/test-browser.js, test/run-all.js, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. No deletions, dependency/lockfile changes, commits/pushes or release publication. No transient Chromium profiles or generated output modules left in the working tree.
- Usage: from the repository root run node example/compilation.js, then open http://127.0.0.1:3006/ (class), /server (HTML), or /counter-page.js (source). PORT can override the example port. The host exposes window.examplePage for state/root inspection. Documentation includes the checkout/package distinction, supported methods, scoped event signals, HTTP/MIME/shadow DOM troubleshooting and routing restrictions.
- Limits: tested Node 20.20.2 and Chromium; other runtime/browser versions not run. Generated-class restrictions and incomplete scoped-document facade remain documented. The Router API is still a proposal, historical unrelated review findings remain unresolved, and current open PR status was not verified. No implementation/checks remain pending for this request.
- TASK_PROGRESS.md and CHANGELOG.md are up to date.

---

# Task: Automatically write HTML and JavaScript files (2026-11-22)

- Objective/status: Implement saveBundle(htmlPath, {className?}) to create an HTML host and matching auto-mounting browser module together. Implementation, focused tests and documentation complete; final full verification pending. Previous uncommitted debugging/walkthrough changes preserved.
- Inspected: current lib/document.js compile/save/render conventions; lib/compiler.js generation and exports; typescript/index.d.ts rendering methods and typescript/example.ts fixtures; test/test-compile.js, test/test-browser.js and compilation walkthrough; example/compilation.js; README/guide/changelog; AGENTS.md/package/runtime setup and current git branches/status. main tracks origin/main, only main/origin/main visible; gh/current PR access remains unavailable/unverified. Node 20.20.2 satisfies >=18; no formatter configured.
- Implementation: saveBundle creates parent directories, writes same-stem .js first and .html second, and adds an external module tag plus JS auto-mount code. Both contents compile before I/O, source/output/cache behavior is preserved, and errors retain failed path/code/cause. Host copies escaped title/meta/lang/dir; source IDs/classes remain in the isolated page to avoid bootstrap conflicts. Module URLs encode special filenames. Existing save() behavior is unchanged. Static response nonces are refused rather than reused. Write pairs are not transactional; partial output on filesystem failure is documented.
- Added public method/type declaration only; internal writer is called by that method. Added example CLI --build public/index.html, which writes both files then exits. README and guide include a complete usage snippet, file layout, CLI command, HTTP/MIME requirements, overwrite/preservation/error behavior and static-CSP restrictions. CHANGELOG.md updated under Unreleased/Added.
- Tests updated: test/test-compile.js checks directory creation, both files, module syntax/bootstrap, encoded names, metadata, overwrites, return/source/output behavior, invalid paths/options/class names, unsupported class features, response nonce refusal, mocked JS/HTML EACCES errors and actual CLI success/failure. All test artifacts are in verified repository .baseline fixtures and cleaned afterwards. Chromium loads actual generated files over HTTP, automatically mounts without handwritten bootstrap, exercises counter/computed text/keyed tasks and a filename containing space/#; generated-file handler failure is also tested.
- Focused results: compiler suite -> exit 0; core Chromium integration including automatic file bundles -> exit 0; npm run test:types -> exit 0. JS syntax checks passed after each edit. Documentation checks: 62 README and 65 guide blocks parse, two quick starts execute, 16 links resolve, 49 shortcuts documented; git diff --check passes (line-ending advisories only).
- Files changed this request: lib/compiler.js, lib/document.js, test/test-compile.js, test/test-browser.js, example/compilation.js, typescript/index.d.ts, typescript/example.ts, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. No additional files, dependencies, lockfiles, branches, commits or pushes created. Remaining: full suite/browser/types/syntax/package and final review; earlier unrelated limitations remain.

## Automatic file export final status

- Complete: Document.saveBundle(htmlPath, {className?}) writes a matching HTML host and auto-mounting JS module in one call, creates directories, preserves source/output behavior and reports filesystem errors. The walkthrough supports --build public/index.html and exits after exporting. Existing save() and compile() behavior retained.
- Final verification: node test/run-all.js -> exit 0, All 27 automated suites passed, including real file/CLI generation and mocked write failures. npm run test:browser -> exit 0, all four Chromium suites passed; actual generated files loaded automatically and counter/computed/views/keyed tasks worked over HTTP with encoded filenames. npm run test:types -> exit 0. node --check across all 65 JS/MJS files -> exit 0. Documentation: 62 README / 65 guide blocks parse, two quick starts execute, 16 links resolve and 49 shortcuts documented. Markdown fences, guide script/HTML nesting, npm pack --dry-run (compiler included), and git diff --check passed. New host attribute projection also has an inherited-dir/prototype regression. No formatter configured.
- Changed for this request: lib/compiler.js, lib/document.js, example/compilation.js, test/test-compile.js, test/test-browser.js, typescript/index.d.ts, typescript/example.ts, README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md. Earlier uncommitted debugging/example files preserved. No additional files, dependencies, lockfiles, commits, pushes or package publication. Temporary output fixtures/profile folders cleaned within verified repository paths.
- Limits: exports overwrite their named outputs and are not a two-file transaction; a write failure can leave partial output and is reported with path/code/cause. Exported HTML is a client-rendered host and needs HTTP/module MIME serving; class-output restrictions apply. Static document/head response nonces are explicitly refused. Other browsers/Node versions beyond Chromium/Node 20.20.2 were not tested. Proposed Router and earlier unrelated findings remain unchanged; current PR status unverified.
- TASK_PROGRESS.md and CHANGELOG.md are current. No remaining implementation or verification for this request.

---

# Task: Debug current automatic file export (2026-11-22)

- Objective/status: Debug current file generation and browser output, preserving all previous uncommitted changes. One encoding defect reproduced and fixed; final full checks pending.
- Inspected: lib/compiler.js saveBundle and generation contract; lib/head.js charset emission; test/test-compile.js file/overwrite/failure cases; test/test-browser.js actual bundle delivery; README.md/guide bundle instructions; typescript/index.d.ts bundle declaration; CHANGELOG.md; TASK_PROGRESS.md; current branch/status. Existing instructions and test/runtime setup apply. main tracks origin/main; no other branches visible; PR status remains unverified. Node 20.20.2 meets >=18; no formatter configured.
- Reproduction: saveBundle always writes UTF-8 but copied source charset to host meta. With windows-1252 and title Compilation café + emoji, browser displayed cafÃ© and mojibake emoji. New compiler test and Chromium test both exited 1 before the fix. Host now explicitly declares UTF-8; source doc.head.charset remains unchanged. No encoding behavior changed for render/compile or legacy save().
- Focused results: node test/test-compile.js and core Chromium integration -> exit 0 after fix, including real Unicode decoding without an HTTP charset override. node --check on edited JS passed. README, guide, declaration comment and Unreleased changelog now describe UTF-8 export behavior and server header requirements. An initial malformed patch was rejected before edits; corrected patch stayed within the repository.
- Files modified this pass: lib/compiler.js, test/test-compile.js, test/test-browser.js, README.md, docs/index.html, typescript/index.d.ts, CHANGELOG.md, TASK_PROGRESS.md. No new/deleted files, public signatures, dependencies, lockfiles, commits or pushes. Prior uncommitted changes preserved. Remaining: full 27-suite runner, four browser suites, types/syntax/docs/package checks and final review. Known non-transactional write behavior and historical findings remain documented.

## Bundle encoding debug final status

- Complete for the reproduced encoding defect: exported host charset is UTF-8, matching the written bytes; legacy source charset remains unchanged. No unrelated render/save behavior or public signatures changed.
- Final checks: node test/run-all.js -> exit 0, All 27 automated suites passed. npm run test:browser -> exit 0, all four Chromium suites passed; real generated HTML preserves café and emoji with a windows-1252 source setting and no HTTP charset override. npm run test:types -> exit 0. node --check on all 65 JS/MJS files -> exit 0. Documentation -> 62 README / 65 guide blocks parse, two quick starts execute, 16 links resolve and 49 shortcuts documented. Markdown fences, guide inline script and HTML nesting, npm pack --dry-run (compiler included), and git diff --check passed. No formatter configured.
- Files changed this pass: lib/compiler.js, test/test-compile.js, test/test-browser.js, README.md, docs/index.html, typescript/index.d.ts, CHANGELOG.md, TASK_PROGRESS.md. No new/deleted files, dependencies, lockfiles, commits, pushes or publication. Previous uncommitted changes preserved; test artifacts and browser profiles cleaned within the repository.
- Limits: focused bundle-output debugging, not a complete re-audit; historical findings and non-transactional two-file writes remain unchanged. Hosting servers must not override the exported UTF-8 encoding with a conflicting charset header. Other Node versions/browsers beyond Node 20.20.2/Chromium not run; PR status remains unverified. Proposed Router remains unimplemented.
- TASK_PROGRESS.md and CHANGELOG.md are up to date; no checks or implementation remain pending for this pass.

---

# Task: Custom bundle filename (2026-11-22)

- Objective/status: Complete. User confirmed filename: 'name' must rename both outputs to name.html/name.js in htmlPath's directory. Implementation, documentation and regression checks complete.
- Inspected: lib/compiler.js saveBundle; test/test-compile.js bundle cases; test/test-browser.js real bundle HTTP integration; typescript/index.d.ts and typescript/example.ts; README.md, docs/index.html, CHANGELOG.md, TASK_PROGRESS.md, package.json and git status/branches. Clean main at a80f393 initially tracks origin/main; no overlapping local branches visible. Current open PR status remains unverified (gh unavailable). Node 20.20.2 satisfies declared >=18; no formatter configured.
- Changed: lib/compiler.js adds the requested filename option, preserves default path-derived names and rejects invalid stems before I/O. No directory override or overwrite-policy change. typescript/index.d.ts and typescript/example.ts declare/exercise the option and reject a numeric value. test/test-compile.js covers both renamed files, encoded module URL, class export, source preservation and invalid stems without output. test/test-browser.js loads a renamed bundle and exercises its interactions. README.md/docs/index.html explain naming, validation and defaults; CHANGELOG.md records the API addition. TASK_PROGRESS.md tracks this task. No other files created/deleted or dependencies changed.
- Checks so far: new filename success test failed before implementation with AssertionError: filename overrides both output stems (exit 1), then node test/test-compile.js passed (exit 0). node --check lib/compiler.js and test/test-browser.js passed. npm run test:types passed (exit 0), including positive option and expected numeric-option rejection.
- Final checks: node test/run-all.js -> exit 0, All 27 automated suites passed. npm run test:browser -> exit 0, all four Chromium suites passed including interactive renamed bundles. npm run test:types -> exit 0. node --check on all 65 tracked JS/MJS files -> exit 0. Documentation suite: 63 README / 66 guide JavaScript blocks parse, 2 quick starts execute, 16 links resolve and 49 shortcuts documented. git diff --check -> exit 0 (line-ending advisories only). No formatter configured.
- Verification issue/resolution: first standalone docs check used the default system TEMP and failed with EPERM resolving C:\Users\robert. Assessed the test's temporary-file location and reran with TEMP/TMP set to the repository; docs and full runner passed. Subsequent checks used repository-contained fixtures.
- Limits: existing files at selected names are still overwritten; writes remain nontransactional. Only Node 20.20.2 and Chromium tested; current open PR status unverified. No remaining task work, dependencies/lockfile changes, commits or pushes. TASK_PROGRESS.md and CHANGELOG.md are current.

---

# Task: Plan full-feature saveBundle support (2026-11-22)

- Objective/status: Planning only, as requested. Identify current feature gaps and propose compatible bundle support; no implementation changes made.
- Inspected: lib/compiler.js class runtime/restrictions and bundle writer; lib/document.js head/script APIs, routing registration and HTML assembly; lib/head.js resource ordering; lib/renderer.js client compilation and portals; lib/live.js router hooks; test/test-compile.js current contracts; README.md, package.json and current progress/changelog. Git is clean main at 0dd9ecb tracking origin/main before this planning update, with no other local branches visible. Remote open PR status unverified.
- Findings: saveBundle always compiles the isolated shadow-root class. It explicitly refuses head resources/rawHead, routers/authored inline scripts, script nodes, native SVG/MathML and arbitrary :root CSS. Server-only request handling/cache/stream APIs cannot execute in static browser files. Arbitrary trusted scripts require native document/global semantics that the scoped class facade cannot promise.
- Proposed plan: retain existing class behavior and add an explicit full-page bundle mode using existing HTML/client render data. Preserve real head/body markup, styles, resources and script ordering; emit generated browser behavior to the paired JS file without parsing rendered HTML to extract it. Keep authored script tags/data blocks and their execution semantics. Verify all existing browser features through actual file exports, including routers, head resources, raw markup, namespaces, CSS, state/bindings/lists/views/fetch/lifecycle/portals. Preserve filename/className defaults and existing validation/security checks; document static hosting, History fallback and CSP boundaries.
- Changed files: TASK_PROGRESS.md only. No tests added/run because application code is unchanged; planning file reviewed and git diff --check passed (exit 0, line-ending advisory only). CHANGELOG.md requires no entry for planning-only work. Remaining: user review of plan, then implementation and focused regression/browser/type/docs checks. No commits/pushes performed.

## Revised next-fix plan: mount only authored elements

- Confirmed requirement: generated classes append authored elements directly into the supplied mount target. No generated html/head/body elements, extra host div or Shadow DOM. saveBundle keeps one outer HTML document with a real head/body and #app; its module mounts the authored elements into #app. This supersedes the earlier proposal to introduce a page mode; no new mode option is needed for this fix.
- Inspection/status: re-read lib/compiler.js mount/destroy, style creation, DOM/head generation and scoped document initialization. main remains 0dd9ecb tracking origin/main, with only this planning file modified. Implementation has not started; remote open PR status remains unverified.
- Step 1: replace the synthetic document/shadow host with direct insertion, retaining ownership references for every inserted top-level node. Keep public mount/createElement/destroy and saveBundle filenames/return contracts; root becomes the supplied target. This changes the existing DOM/isolation contract and requires documentation and test updates.
- Step 2: target real ownerDocument.head for generated styles/resources and bundle metadata, with explicit ownership for cleanup. In standalone class mounts, avoid inserting synthetic document metadata or silently changing host metadata. Decide/document mapping for existing html/body attributes when mounting into a host; preserve true html/body attributes in the exported outer file.
- Step 3: adapt internal selectors, bindings, lists, views, portals and lifecycle tracking to the mounted elements. destroy must remove only instance-owned nodes/styles/listeners, preserve pre-existing target children and support remount. Handle failed mounts through the existing cleanup/error path. Keep per-instance state; cover collisions and document/listener semantics explicitly because Shadow DOM isolation is removed.
- Step 4: add focused compiler and Chromium tests for exact direct-child structure, absence of synthetic wrappers/shadow roots, existing target content, multiple mounts, cleanup/remount/failure cleanup and current interactive features. Keep filename/encoding/type/export regressions. Full feature parity remains the broader follow-up: routing, head resources/authored scripts, namespaces and global CSS need individual compatibility checks rather than merely removing refusal checks.
- Step 5: update README.md, docs/index.html, relevant TypeScript comments and CHANGELOG.md with the new DOM contract and style-isolation limitations. Run focused tests, all 27 automated suites, four browser suites, TypeScript and changed-JS syntax checks, then update this progress file with actual results.
- This session: TASK_PROGRESS.md only changed; no application code/tests/dependencies changed. No tests run for this planning-only revision; git diff --check passed with a line-ending advisory only. CHANGELOG.md unchanged because no behavior has shipped. Plan recorded; implementation intentionally deferred to the next fix. No commits/pushes performed.

## Project status check (2026-11-23)

- Reviewed README.md, CONTRIBUTING.md, package.json, CHANGELOG.md, this progress log, the CI workflow, lib/index.js, lib/compiler.js, and the test runner and compiler/browser coverage. At the start, `main` was clean at `a2c1716`, matched local `origin/main`, and was 10 commits past the latest local tag, `v2.1.0`. Current remote PR and publication status were not verified.
- The direct-mount plan remains pending. The generated class still mounts a synthetic document inside a shadow host. Next, cover direct children and instance-owned cleanup in compiler and Chromium regression tests, then implement direct mounting and document the change in isolation. Broader bundle feature parity remains a follow-up.
- On Node 26.13.1, `node test/run-all.js` initially stopped at `test-compilation-example.js` with loopback `EACCES`. With loopback access, it exited 0: `All 27 automated suites passed.` Temporary test files stayed in the repository. `node --check` passed for lib/compiler.js, test/test-compile.js and test/test-browser.js. Node 26 meets the package's >=18 requirement and is outside the current CI matrix. Chromium and TypeScript were not rerun because local development dependencies are absent.
- Only TASK_PROGRESS.md changed. No tests were added or changed, and no changelog entry was needed for this status check. `git diff --check` passed.

## Direct-mount implementation (2026-11-23)

- Implemented the recorded plan in `lib/compiler.js`. The target is `root`, authored nodes are appended through a transient fragment, and cleanup tracks mounted nodes and head content. Instance lookups filter by ownership. Bundles keep HTML/body attributes on the outer document. Standalone class styles and variables use the shared document cascade; callback document listeners attach to the supplied target.
- Inspected `AGENTS.md`, `lib/{compiler,document,renderer,live,css}.js`, `test/{test-compile,test-browser,browser-fixture,run-all}.js`, `example/compilation.js`, `package.json`, the CI workflow and the updated documentation. No overlapping local branches. Remote PR status unverified.
- Updated `test/test-compile.js`, `test/test-browser.js` and `test/browser-fixture.js` for direct children, shared-target state and lookups, ownership, failed initialization and bundle shell attributes. Updated `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md` and this file. No files created or deleted and no declared dependency changes.
- The added compiler assertion failed on the prior output (`the generated class uses the supplied target directly`) and passed after implementation. The first Chromium run reached the bundle assertion, which expected `#count` to be the direct child of `#app`; the source authors a `main` containing `#count`. Corrected the test to assert `#app > main`. The initial npm and Chromium download attempts hit sandbox DNS `ENOTFOUND`; approved retries installed the existing tools in repository-local ignored directories.
- Complete. Final `node test/run-all.js` exited 0 (`All 27 automated suites passed.`). `npm run test:browser` exited 0 (core integrations, dashboard, routing, authentication). `npm run test:types`, `npm pack --dry-run`, `node --check` on all four changed JavaScript files and `git diff --check` passed. Checked on Node 26.13.1 and Chromium 151. No manual browser pass or additional runtime versions tested.
- Remaining follow-up: full bundle feature parity. Existing class-output restrictions remain. Shared targets receive shared document events and document styles follow the host cascade. Targets inside an existing shadow tree need styles in that tree. No commit, push or publication performed.

## Bundle head resources and authored scripts (2026-11-23)

- Complete for the first bundle parity step. `saveBundle()` emits stylesheet links, icons, external scripts and trusted raw-head markup in the outer head. Authored `inlineScript()` blocks run separately as classic scripts in registration order after generated mounting and binding initialization. Standalone class compilation keeps its previous restrictions. Router registration is tracked so both URL routers still fail before output is created.
- Inspected `lib/{compiler,document,head,live,index}.js`, `test/{test-compile,test-browser,run-all}.js`, `package.json`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and `typescript/index.d.ts`. Started on clean `main` at `a1920cb`, matching local `origin/main`, with no overlapping local branches. Current remote PR status unverified.
- Changed `lib/{compiler,document,live}.js`, `test/{test-compile,test-browser}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md` and `TASK_PROGRESS.md`. No files created or deleted and no dependencies changed. Compiler tests cover head output and script order, and verify router refusal leaves no files. Chromium tests cover applied CSS, raw metadata, icon link, external and raw script ordering, early mounted binding values, and native classic globals/currentScript.
- Reproduced the previous `Class output does not support external stylesheets, head links/scripts, or rawHead()` failure with the new focused test. After implementation, `node test/test-compile.js` passed. Final checks on Node 26.13.1 and Chromium 151: all 27 automated suites passed, all four Chromium suites passed, TypeScript and syntax checks on all five changed JS files passed, documentation examples parsed (63 README and 66 guide blocks), and `npm pack --dry-run` and `git diff --check` passed.
- No manual browser pass or other runtime versions tested. Bundled authored scripts use native page globals, while generated callbacks keep instance-local state. Body script nodes, URL routers, native SVG/MathML and arbitrary root CSS remain follow-up work. No commits, pushes or publication performed.

## Debug bundle head CSS and script failures (2026-11-23)

- Reproduced missing head CSS in Chromium: a parser-loaded head script observed an empty custom property (`'' !== 'ready'`) because CSS was added only after module mount. The order also let earlier authored head CSS override a later `rawHead()` style. Export now places authored CSS before head scripts through `Head.render()`, keeps body element CSS on mount, and escapes CSS end-tag sequences for HTML output. Separately mounted instances of the exported class retain their CSS.
- Inspected the pending bundle diff, `lib/{compiler,document,head,css,utils,live}.js`, and the related test and documentation sections. No overlapping local branches; current remote PR status remains unverified. This pass changed `lib/compiler.js`, `test/{test-compile,test-browser}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md` and this file. Existing pending changes in `lib/document.js` and `lib/live.js` were preserved. No new/deleted files or dependency changes.
- Updated compiler and browser regressions for head CSS order and quoted CSS text containing a literal style end tag. The browser regression also throws in an authored classic script and expects the native error while later scripts and reactive bindings continue. Final result on Node 26.13.1 and Chromium 151: all 27 automated suites and all four Chromium suites passed. Compiler tests, `node --check` on the edited JS files, TypeScript, `npm pack --dry-run` and `git diff --check` passed. Documentation examples parsed (63 README and 66 guide blocks). No manual browser pass or other runtimes tested. No commits or pushes.

## Debug escaped CSS in bundle output (2026-11-23)

- Complete. Reviewed the existing bundle CSS serializer in `lib/compiler.js`, browser and compiler regressions, `CHANGELOG.md`, and this progress log. `main` matches local `origin/main`; no overlapping local branches. Remote PR status remains unverified. Preserved pending work.
- Reproduced in Chromium: a CSS string containing an already-escaped `</STYLE>` displayed the literal text `\3c /STYLE>` after export. When preserving the HTML style boundary, the serializer now replaces the existing escape for `<` and keeps preceding literal backslashes. Chromium regression covers both odd and even backslash counts.
- Modified `lib/compiler.js`, `test/test-browser.js`, `CHANGELOG.md`, and `TASK_PROGRESS.md`. No new or deleted files. On Node 26.13.1 and Chromium 151, all 27 automated suites and all four browser suites passed. Focused compiler test, syntax checks on both changed JavaScript files, TypeScript, package dry run, and `git diff --check` passed. No manual pass, other runtimes, commits, or pushes.

## Debug base URLs in exported bundles (2026-11-23)

- Reviewed `lib/compiler.js`, the bundle browser fixture, documentation checks, README, guide and changelog. No overlapping local branches; remote PR status unverified. Preserved pending implementation changes.
- Reproduced an empty mount (`0 !== 1` authored root) after adding `<base href="/bundle-assets/">` to the bundle fixture. The browser resolves the module's relative URL against the base. Serving the same generated file at `/bundle-assets/home%20%23page.js` restored mounting and interactivity. Added explicit coverage of the resolved URL and documented the hosting requirement. Runtime output and browser URL semantics are unchanged.
- Changed `test/test-browser.js`, `README.md`, `docs/index.html`, `CHANGELOG.md` and `TASK_PROGRESS.md`. No new or deleted files. All four Chromium suites, changed-JS syntax, TypeScript, package dry run and `git diff --check` passed. The first automated run flagged the guide's literal `href` example as a link; encoded the example's quotes. Final rerun: all 27 automated suites passed. Verified on Node 26.13.1 and Chromium 151. No manual browser pass, other runtimes, commits or pushes.

## Export bundles with URL routing (2026-11-23)

- Reviewed `lib/{compiler,document,live}.js`, compiler and browser tests, README, guide, declarations, changelog and package scripts. Started from `main` at `a1920cb` matching local `origin/main` with existing pending bundle changes, which were preserved. No overlapping local branches visible; current remote PR status unverified.
- Both existing router generators now register bundle-capable scripts. The exported module initializes routers against instance-local state and document lookups before running authored classic scripts. Standalone class compilation still rejects URL routers, and HTML rendering uses its existing path.
- Updated `lib/{compiler,document,live}.js`, `test/{test-compile,test-browser}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md`, and this file. No files created or deleted and no dependency changes. Compiler and Chromium regressions cover export and standalone refusal, hash routes, decoded parameters, History links and back/forward, direct refresh via an HTML fallback and stable asset base, and wildcard routes.
- The new compiler test failed before the fix with `routers and authored inlineScript() are unsupported` and then passed. The first Chromium run found a missing `Document` import in the fixture; added the import. Final checks on Node 26.13.1 and Chromium 151: all 27 automated suites, all four Chromium suites, changed-JS syntax checks, TypeScript and `git diff --check` passed. No manual browser pass, other runtimes, commits or pushes.

## Accept a directory as a bundle destination (2026-11-23)

- Reviewed `lib/{compiler,document}.js`, the compilation example, compiler and browser tests, README, guide, declarations, type fixture, and changelog. `main` still matches local `origin/main`; no overlapping local branches. Remote PR status unverified. Preserved pending bundle work.
- `saveBundle('public', { filename: 'name' })` now writes `public/name.html` and `public/name.js`. Omitting `filename` uses `index`. Explicit HTML paths retain stem-based behavior. An extensionless path or one ending with a separator is a directory destination; a trailing separator disambiguates dotted directory names.
- Changed `lib/{compiler,document}.js`, `test/{test-compile,test-browser}.js`, `typescript/{index.d.ts,example.ts}`, `README.md`, `docs/index.html`, `CHANGELOG.md` and this file. No new or deleted files or declared dependency changes. Tests cover custom and default stems, dotted directories, invalid inputs, compatibility with explicit HTML paths, and browser loading of a renamed directory export.
- New focused assertion initially failed with `The HTML output path must end in .html.` The focused suite then exposed the CLI's old diagnostic assertion, which was updated for the destination wording. Final verification on Node 26.13.1 and Chromium 151: all 27 automated suites and four Chromium suites passed. Focused compiler tests, changed-JS syntax checks, TypeScript, package dry run and `git diff --check` passed. No manual browser pass, other runtime versions, commits or pushes.

## Bundle body scripts, SVG/MathML and root CSS (2026-11-23)

- Reviewed `lib/{compiler,renderer,document,element,utils}.js`, the compiler/browser fixtures, package scripts, README, guide, declarations and changelog. No overlapping local branches. Remote PR status unverified. Preserved the pending bundle changes.
- Bundles activate authored HTML scripts in place after initialization and wait for non-async external scripts. SVG and MathML trees use the native fragment parser; reactive lookups still find their nodes. Bundle head CSS accepts authored `:root` rules. Standalone class restrictions remain. Two-file write behavior is a separate open decision.
- Changed `lib/{compiler,renderer}.js`, `test/{test-compile,test-browser}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md`, and this file. No new or deleted files or dependency changes. The new compiler test first failed on unsupported `:root` CSS. Browser work found a selector matching both bootstrap and user modules, then reproduced a stall from waiting for a `load` event on an inline module. The selector now targets the bootstrap tag, and inline modules proceed asynchronously. The focused Chromium run passed after those fixes.
- Updated regressions also cover classic/external-module ordering, importing the generated class from a body module, inert data and template scripts, namespace and canonical-name parsing, safe SVG URL attributes, SVG bindings, and both raw and structured root styles. Final checks on Node 26.13.1 and Chromium 151: all 27 automated suites and all four Chromium suites passed. Focused compiler tests, changed-JS syntax checks, TypeScript, package dry run and `git diff --check` passed. No manual browser pass, other runtime versions, commits or pushes.

## Stage and roll back bundle file replacements (2026-11-23)

- Reviewed `lib/compiler.js`, `test/test-compile.js`, bundle documentation and declarations, changelog, package scripts and current worktree. No overlapping local branches. Remote PR status unverified. Preserved prior bundle edits.
- Reproduced the original partial export: forcing the HTML write to fail left `index.js`. `saveBundle()` now stages both files in a same-directory, per-stem exclusive staging directory, backs up existing files before replacing them, and reverses completed replacements on failure. Failed rollback retains recovery files and reports their location. Readers can observe intermediate states during the independent renames. Abrupt interruption can require manual recovery. Successful export replaces an existing output symlink with the new file.
- Changed `lib/compiler.js`, `test/test-compile.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md` and this file. No files created or deleted and no dependency declaration changes. New fault injection covers both staging writes, first-time and existing-pair publication failure, retry, competing exports, and failed rollback with backup retention.
- Complete on Node 26.13.1 and Chromium 151. All 27 automated suites and all four Chromium suites passed. Focused compiler tests, changed-JS syntax checks, TypeScript, package dry run and `git diff --check` passed. No manual browser pass, process-kill test, other runtime versions, commits or pushes.

## Full regression and body-script lifecycle debug (2026-11-23)

- Reviewed the pending bundle diff, compiler build/activation and publication paths, test runner, browser fixture, compiler regressions, README, guide, and changelog. `main` matches local `origin/main`; no overlapping local branches. Remote PR status unverified. Preserved prior edits.
- Reproduced a missing load callback (`null !== 'true'`) in Chromium. Activation replaced the node after buildhtml had attached listeners and run mount hooks. The same script element now survives activation. It remains inert during initialization, and only authored script text or the authored URL is activated. The regression checks mount data, native load listeners, ordering and that reactive text never runs as script code.
- This pass changed `lib/compiler.js`, `test/test-browser.js`, `README.md`, `CHANGELOG.md`, and `TASK_PROGRESS.md`. No new/deleted files or dependency changes. Final verification on Node 26.13.1 and Chromium 151: all 27 automated suites and all four browser suites passed, along with TypeScript, focused compiler tests, changed-JS syntax, package dry run and `git diff --check`. No manual pass, process-kill test, other runtime versions, commits or pushes.

## Save navigation examples and export a linked stylesheet (2026-11-23)

- Reviewed `lib/{compiler,document,head,live}.js`, the compilation example, compiler and Chromium tests, package scripts, README, guide, declarations, and changelog. Started on clean `main` at `14d00b4`, matching local `origin/main`; no overlapping local branches visible, remote PR status unverified.
- Created `example/bundle-navigation.js` with basic, panels, and responsive dashboard demos. Chromium reproduced a card-grid bug (`0 !== 3` direct children) in the dashboard. The example now applies the grid class to the container returned by `liveList()`. Updated CLI and Chromium tests for all examples, deep links, project fallbacks, back navigation, and mobile layout.
- `saveBundle()` now writes and rolls back HTML, CSS and JS together. Collected static CSS goes in the stylesheet linked from the head. Standalone `compile({ output: 'class' })` retains its style behavior. Standalone base tags are placed before relative resources. Raw-head style markup and runtime CSS remain where authored or generated. Tests cover encoded stylesheet links, matching files, CSS outside HTML and JS, availability to head scripts, nested History URLs, and restoration of earlier CSS on publish failure.
- Modified `lib/{compiler,document,head}.js`, `example/compilation.js`, `test/{test-browser,test-compile}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md`, and this log. No deletions or dependency changes. Final full run on Node 26.13.1 and Chromium 151 passed all 27 automated suites and all four Chromium suites. Changed-JS syntax, focused compiler suite, TypeScript, package dry run, and `git diff --check` passed. No manual browser pass, process interruption test, other runtime versions, commits or pushes.

## Check README against current bundle behavior (2026-11-23)

- Compared the README's rendering, compilation, bundle, routing, styling, cache, testing and distribution claims with the current implementation, new examples, declarations, CI, and npm package manifest. The package dry run contains `README.md` and `lib/compiler.js`, with no `docs/index.html` entry.
- Updated README to distinguish static HTML rendering from bundle mounting, describe stylesheet placement and runtime styles, document static-host caching and server cache bypass, link the navigation example source, and correct where the offline guide is available. README and this log are the only files modified in this pass. Changelog already records the new bundle and examples. No new tests for the docs-only edits.
- `node test/test-readme-examples.js` exited 0 after the README edits: 63 README and 66 guide JavaScript blocks parse, 2 quick starts execute, 17 local links resolve, and 49 shortcuts are documented. `git diff --check` passed. No npm publication verified.

## Debug stylesheet encoding and synchronize the guide (2026-11-23)

- Reviewed `lib/{compiler,head}.js`, `test/{test-browser,test-compile}.js`, README, HTML guide, changelog, package scripts and current Git status. No overlapping local branches. Remote PR status unverified. Preserved pending stylesheet and navigation example changes.
- Chromium reproduced a linked stylesheet with `@charset "windows-1252"` displaying mojibake for `café` and emoji. Export now writes an explicit UTF-8 stylesheet declaration and replaces an authored leading charset. Compiler assertion verifies the header and the browser regression verifies the rendered Unicode.
- Updated README and `docs/index.html` to match the HTML/CSS/JS export, render-versus-bundle scripts, standalone restrictions, script lifecycle, cache, and runnable navigation examples. This pass changed `lib/compiler.js`, both compiler/browser tests, both documentation files, `CHANGELOG.md` and this file. No new files, deletions, or dependency changes in this pass.
- All 27 automated suites, all four Chromium suites, TypeScript, syntax checks on all three edited JS files, package dry run, and `git diff --check` passed. The final guide-only edits then passed focused documentation checks: 129 JavaScript blocks parsed, two quick starts ran, 17 local links resolved, and 41 tutorial blocks executed. Verified on Node 26.13.1 and Chromium 151. No manual pass, other runtime versions, commits or pushes.

## Run every file under test/ (2026-11-23)

- Inventoried all 33 JavaScript files and matched them against `test/run-all.js` and the browser script in `package.json`. The only support files are `test/run-all.js` (executed by `npm test`) and `test/browser-fixture.js` (started and stopped by `test/test-browser.js`). No overlapping local branches; remote PR status unverified.
- On Node 26.13.1 and Chromium 151, `node --check` passed for all 33 files, `npm test` reported all 27 automated suites passed, all four Chromium suites passed, and `npm run test:types` exited 0. Extended fuzzing with seed 1304699241 and 20,000 inputs per property where configurable reported 31 passed, 0 failed. `git diff --check` passed.
- No failures reproduced. No code or test changes and no new changelog entry. Only this progress log changed in this pass. Existing pending changes preserved. Other runtimes and browsers were outside this run.

## Review buildhtml at 246efd2 (2026-11-23)

- Reviewed the bundle compiler, head renderer, HTML rendering path, declarative list builder, template loop handling, relevant README sections, and compiler/browser/template tests. Started on clean `main` matching local `origin/main`; no overlapping local branches. Remote PR status unverified.
- Chromium reproduced three bundle issues. A standalone base hoisted ahead of a raw-head `base-uri 'none'` policy took effect, while HTML rendering blocked it. Equal-specificity raw-head CSS versus element CSS produced blue in the bundle and red in HTML. A body script load callback stopping immediate propagation left later `inlineScript()` code unrun even though the external script ran.
- Node probes confirmed two longstanding defects. An inner loop with populated data rendered `<p></p><p></p>`. A declarative list with an explicit ID emitted `named-list` in markup but a different generated `_cid` in the client runtime.
- `npm test` passed all 27 suites, the four Chromium suites passed, TypeScript passed, and `git diff --check` passed. Targeted probes used Node 26.13.1 and Chromium 151. Only `TASK_PROGRESS.md` changed. No persisted tests, implementation fixes, or changelog entries for this review. No commits or pushes.

## Fix all five review findings (2026-11-23)

- Re-read the compiler and head assembly, live-list builder/runtime, template loop construction, browser/compiler/template suites, README, guide, declarations, and changelog. No overlapping local branches. Remote PR status unverified. Preserved the existing review notes.
- Fixed bundle base-tag ordering by preserving preceding metadata, including CSP. Preserved CSS cascade by placing generated element styles after raw-head styles. Bundles create and stage a linked `.elements.css` only when both head and element styles need separate positions. Attached internal body-script completion listeners before authored listeners. Declarative lists use the configured ID when generating client code, and nested loops interpolate in their own scope.
- Changed `lib/{builder,compiler,live,template}.js`, `test/{test-browser,test-compile,test-template}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md` and this file. No new/deleted files or dependency changes. Added regression coverage for all five issues and rollback with the optional stylesheet. The new nested-loop check failed before the fix; the earlier Chromium/Node review probes demonstrated the other four failures.
- Final checks passed on Node 26.13.1 and Chromium 151: all 27 automated suites and four browser suites, focused compiler and template checks (175 template assertions passed), TypeScript, syntax checks on all seven edited JavaScript files, package dry run, and `git diff --check`. No manual browser pass, other runtime versions, commits or pushes.

## Review the pending fixes (2026-11-23)

- Inspected the current diff, compiler asset naming, base placement, script completion, declarative list IDs and template loop scope. Reviewed the relevant README, compiler/browser/template tests, branch status and progress notes. Remote PR status unverified.
- Reproduced one artifact collision in Node: a `report` bundle with split CSS links `report.elements.css`; exporting a separate `report.elements` bundle replaced its contents. Their writer locks are per stem and do not detect the shared destination.
- Reproduced two browser defects in a loopback Chromium fixture. A comment before a standalone base made CSS request `/route/base.css` while JavaScript requested `/assets/base.js`, leaving the mounted page unstyled. An ancestor capture listener stopping a script load event let the body script run but prevented the subsequent inline block.
- Focused compiler tests passed, template tests reported 175 passed, and `git diff --check` passed. The targeted Chromium probes reproduced the findings. Full browser and automated suites were not repeated for this review. Only this log changed. No implementation changes, new persisted tests, changelog entry, commits or pushes in this pass.

## Continue the code review (2026-11-23)

- Inspected the current branch and pending changes, hash routing in `lib/live.js`, loop parsing/building in `lib/template.js`, CSS ordering in `lib/css.js`, template tests, and related README guidance. No overlapping local branches. Remote PR status unverified.
- Chromium confirmed a hash-only navigation link on `/hash.html` with a base of `/assets/` navigates to `/assets/#about` and receives a 404 despite the bundle working before the click. Chromium also confirmed that `css({ rowGap: '4px', gap: '20px' })` yields a `4px` computed row gap, while writing those declarations directly in that order yields `20px`.
- Node confirmed that a template loop resolves link text to `Docs` but emits literal interpolation tokens in both `href` and `data-key`. This is separate from the nested-loop text fix.
- Targeted Node and loopback Chromium probes completed on Node 26.13.1 and Chromium 151; `git diff --check` passed. Full suites were not rerun in this pass. Only this progress log was edited. No code, persisted tests, or changelog changes. Pending fixes preserved.

## File-by-file review against the previous full audit (2026-11-23)

- Inventoried 92 tracked files and compared the working tree against `ca20872`, the recorded 87-file line-by-line review. The comparison identified 31 changed or added files and 61 unchanged files. Reviewed changed runtime code in `lib/{builder,compiler,css,document,head,live,middleware,renderer,template}.js`, related tests and fixtures, both new example scripts, types, README/guide, and changelog. Also inspected the release workflow and release-notes script. Unchanged files retain the earlier manual review baseline. No overlapping local branches; remote PR status unverified.
- New findings: a nonce set via `doc.head.setNonce()` is cached and reused by middleware (two requests received `first-response`, one build); direct mixed-case URL attributes are sanitized by browser-class compilation but not ordinary HTML rendering; keyed-list validation throws after appending an empty container; and compiled callbacks lose inherited native event options (Chromium counted one callback after abort versus zero with native registration).
- Verified the findings using in-memory Node and Chromium probes. On Node 26.13.1 and Chromium 151, all 27 automated suites, all four browser suites, TypeScript, syntax checks for all 66 tracked JavaScript files, JSON parsing of package and TypeScript config, package dry run and `git diff --check` passed. No new persisted tests or runtime changes. Only this progress log was edited; no changelog entry needed for review-only work. Prior pending changes preserved.

## Fix the ten remaining review findings (2026-11-23)

- Re-read the affected compiler, HTML renderer, caching middleware, Document, live lists/routers, template and CSS paths, the focused tests and browser fixtures, and related README/guide/types/changelog. No overlapping local branches; remote PR status unverified. Started with prior five fixes and review notes pending and preserved them.
- Head-only nonces now bypass document caching and middleware result reuse, and mixed-case URL attributes are sanitized in normal HTML. Optional bundle CSS uses reserved `.buildhtml-elements.css` names. Leading comments preserve base-tag placement, fragment links stay on the current page under an asset base, and the bundle observes script completion before ancestor listeners. Compiled listeners read inherited options. Gap declaration order is shared across compilers, loops resolve attribute and data tokens, and keyed lists validate before adding a container.
- This pass changed `lib/{compiler,css,document,live,middleware,renderer,template}.js`, `test/{browser-fixture,test-bindings,test-browser,test-compile,test-css,test-middleware,test-security,test-template,test}.js`, `README.md`, `docs/index.html`, `typescript/index.d.ts`, `CHANGELOG.md`, and this file. No new/deleted files or dependency changes. Added or strengthened regressions for all ten findings. The first Chromium repair attempt timed out because script load did not reach a window capture listener. Document capture resolved it. The first full automated run found two hash-router mocks without document listeners. Updated the mocks and retained their route assertions.
- Final verification on Node 26.13.1 and Chromium 151: `npm test` passed all 27 suites, all four Chromium suites passed, TypeScript passed, all 17 changed JavaScript files passed syntax checks, package dry run and `git diff --check` passed. Documentation checked 129 JavaScript blocks and 17 local links. No manual browser pass, additional runtime versions, commits, or pushes.

## Follow-up review and template scope regression (2026-11-23)

- Inspected the pending fixes and reviewed `lib/template.js`, `test/test-template.js` and the associated docs, with focused comparison of linked stylesheet naming and script-event handling. No overlapping local branches; remote PR status unverified.
- Reproduced a scope error where the parser substituted a same-named template global for a `?each` item or index before evaluating the loop. The new regression failed (`179 passed, 1 failed`). Parsing now defers loop-local substitutions, and variables outside the loop retain their earlier values. Focused results: `180 passed, 0 failed`.
- Changed `lib/template.js`, `test/test-template.js`, `README.md`, `docs/index.html`, `CHANGELOG.md` and this file. Prior fixes preserved. No new files, deletions, or dependencies. All 27 automated suites, four Chromium suites, TypeScript, syntax checks on all 17 changed JavaScript files, package dry run, and `git diff --check` passed on Node 26.13.1 and Chromium 151. No manual browser pass, other runtimes, commits, or pushes.

## Debug repeat interpolation in template loops (2026-11-23)

- Reviewed the pending diff status and loop parsing/building in `lib/template.js`, `test/test-template.js`, and the README/guide/changelog. No overlapping local branches; remote PR status unverified. Prior pending work preserved.
- Reproduced double interpolation in loop text, links, and data attributes: template-variable contents containing a placeholder were interpreted again while building the iteration. The regression failed with 180 passed, 1 failed. Parsing now defers all loop-body interpolation until the iteration scope is available. The regression then passed (181 passed, 0 failed).
- Changed `lib/template.js`, `test/test-template.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this file. No new/deleted files or dependencies. All 27 automated suites, four Chromium suites, TypeScript, changed JavaScript syntax, package dry run, and `git diff --check` passed on Node 26.13.1 and Chromium 151. No manual browser pass, other runtimes, commits or pushes.

## Commit-readiness review and reactive initialization fix (2026-11-23)

- Reviewed pending Git changes and the HTML render context, client compiler, live list/router setup, VM integration tests, and related README, guide and changelog. `main` matches local `origin/main`; no overlapping local branches. Remote PR status unverified. Preserved all previous fixes.
- Added focused HTML startup regressions that initially failed with `State is not defined` for routers and `watchState is not defined` for an initially unset live list. The render context now requests the reactive runtime when a router or list is registered. Both startup cases passed after the fix (`201 passed, 0 failed` in `test/test.js`).
- This pass changed `lib/document.js`, `lib/renderer.js`, `test/test.js`, `README.md`, `docs/index.html`, `CHANGELOG.md` and this file. No files created or deleted. No declared dependency changes. Full final run on Node 26.13.1 and Chromium 151 passed all 27 automated suites, all four Chromium suites, TypeScript, syntax for all 17 changed JS files, package dry run and `git diff --check`. Extended fuzzing at 20,000 inputs per configurable property with seed 1304699241 passed all 31 properties.
- The reviewed changes are ready to commit based on these checks. No manual browser pass or other Node/browser versions were run. Left the worktree uncommitted and did not push.

## Review committed project at 7e86595 (2026-11-27)

- Started clean on `main` matching local `origin/main`; no overlapping local branches. Remote PR status unverified. Reviewed the latest commit summary and focused paths in `lib/{live,css,template}.js`, plus test and package commands.
- Node probes confirmed three outstanding findings: renaming a fluent live-list container leaves a stale compiled ID; canonical ordering moves `all:unset` before an earlier `color:red`; `.bhtml` renames `--brandColor` to `--brand-color` while preserving the original reference. The latter two are related to older CSS review notes.
- On Node 26.13.1, all 27 automated suites, four Chromium suites, TypeScript, `git show --check`, and `git diff --check` passed. Only this log changed. No runtime or test edits, changelog entry, commits, or pushes. Other runtime versions were not tested.

## Fix the live-list and CSS review findings (2026-11-27)

- Resolved the final live-list container ID when emitting scripts for HTML, streams, and compiled classes or bundles. Preserved author declaration order for rules containing CSS `all` in both CSS compilers and preserved custom property case in `.bhtml` parsing.
- Inspected and modified `lib/{compiler,css,document,live,template}.js`, `test/test-{browser,compile,css,stream,template}.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Also inspected `lib/{builder,element,pools,utils}.js`, `test/{run-all,test-readme-examples}.js`, and `package.json`. No new or deleted files, dependencies, or public API changes. No overlapping local branches. Remote PR status remains unverified.
- Regressions cover fluent list IDs in HTML, streaming, generated classes, and a bundle that updates in Chromium. CSS tests cover both reset orders in both compilers. The template test checks the emitted custom property and its reference.
- On Node 26.13.1, all 27 automated suites, four Chromium suites, TypeScript, `node --check` on all ten changed JavaScript files, package dry run, and `git diff --check` passed. After the guide edit, the documentation check passed 129 JavaScript blocks, two quick starts, 17 links, and 49 documented shortcuts. Manual browser testing and additional runtime versions were outside verification. Work remains uncommitted and unpushed.

## Follow-up CSS ordering review (2026-11-27)


- Reviewed live-list script registration and emission in `lib/{builder,compiler,document,element,live}.js` and declaration ordering and parsing in `lib/{css,template}.js`. Inspected the CSS tests, README, changelog, and existing progress log. Local `main` matches local `origin/main`. No overlapping local branches. Remote PR status unverified.
- Before the fix, probes emitted `font:16px serif;line-height:2;` and `inset:0;top:10px;` for inputs written in the opposite order. Grouped `line-height` with `font` and physical offsets with `inset` in both compilers. Added assertions for shorthand-first and longhand-first order in server and browser compiler output.
- This pass modified `lib/css.js`, `test/test-css.js`, `README.md`, `CHANGELOG.md`, and this file. Prior pending changes remain packaged with the same worktree. No files created or deleted and no API or dependency changes.
- Node 26.13.1: focused CSS suite returned 157 passed, 0 failed. Both JavaScript syntax checks, all 27 automated suites, all four Chromium suites, TypeScript, documentation examples, and `git diff --check` passed. Manual browser testing and other Node versions were outside this pass. Work remains uncommitted and unpushed.

## Compiler requirement for external JavaScript classes

- A separate browser JavaScript class must receive direct references to the BuildHTML elements it uses after the page mounts. The generated integration should use the nodes the compiler already creates, so neither the generated handoff nor the external class needs `document.getElementById()` or a selector lookup for those elements.
- Inspected `lib/compiler.js` and `README.md`. The compiler already generates local node references, and automatic bundles mount before activating authored body scripts. The API for declaring which nodes to pass, compiler-managed initialization, and regression coverage remain open.
- Updated only this progress log. No runtime, test, or changelog changes for this requirement note.

## Review direct element references

- Reviewed `lib/compiler.js`, `lib/document.js`, `lib/renderer.js`, `typescript/index.d.ts`, `test/test-browser.js`, and `README.md`. Local `main` matches the local remote-tracking branch, with no overlapping local branches. Remote PR status remains unverified.
- Compiled HTML elements are created as local variables inside `_build()`. Mounting appends the fragment and calls `_initialize()`, which has no access to those locals. Bundles activate authored body scripts after mount but have no declaration or handoff for external classes. The bundle host lookup and existing reactive runtime lookups are separate uses to account for if selector removal applies beyond the external-class handoff. Raw, template, foreign, and dynamic nodes have distinct creation or attachment paths.
- Updated only this log. `node --check lib/compiler.js` and `git diff --check` passed. No behavior or test changes. Browser suites were not rerun for this review.

## Implement compiler-managed external classes

- Added the optional `controller` setting to `compile({ output: 'class' })` and `saveBundle()`. The generated module imports the class and invokes its constructor after mount with the requested nodes in array order. The handoff uses the generated DOM references without IDs or selectors. The existing host and reactive runtime lookups remain separate.
- Inspected `lib/{compiler,document,renderer}.js`, `test/test-{browser,compile,readme-examples}.js`, `typescript/{index.d.ts,example.ts}`, `README.md`, `docs/index.html`, and the changelog. This pass modified `lib/compiler.js`, `test/test-browser.js`, `test/test-compile.js`, `typescript/index.d.ts`, `typescript/example.ts`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No files added or deleted and no dependency changes. Remote PR status unverified.
- Added compiler regressions for argument order, default exports, HTML-output refusal, empty element lists, and foreign document elements. The Chromium bundle fixture verifies a named export receives two mounted elements without IDs and handles a click. The TypeScript example exercises both public entry points.
- Node 26.13.1: all 27 automated suites, four Chromium suites, TypeScript, syntax for the three touched JavaScript files, and `git diff --check` passed. Documentation validation parsed 130 blocks and resolved 17 links. Standalone class output was checked by the compiler suite. No manual browser testing or additional runtime versions. The module must be served separately, and references are limited to mounted authored HTML nodes.

## Line-by-line review of pending changes

- Reviewed the diff in all 16 changed files: `lib/{compiler,css,document,live,template}.js`, `test/test-{browser,compile,css,stream,template}.js`, `typescript/{example.ts,index.d.ts}`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Cross-checked `lib/{builder,element}.js`. Local `main` matches local `origin/main`; remote PR status is unverified. Unchanged repository lines were outside this pass.
- Node and Chromium probes reproduced four findings: identical live-list script source resolves both renamed lists to the second ID; CSS sorting turns an authored 40px width into 20px when `inline-size` overrides `width`; repeated template declarations overwrite earlier object values without moving their position, so `color:red;all:unset;color:blue` becomes `color:blue;all:unset`; and an `onMount()` hook that removes an authored node causes the external controller to receive a detached reference.
- Review only. This log changed, with no implementation, persisted test, or changelog changes.
- On Node 26.13.1, all 27 automated suites, four Chromium suites, TypeScript, syntax checks on all ten changed JavaScript files, and `git diff --check` passed. The four review probes remain open despite the green suites. No commit or push.

## Fix the four line-by-line review findings

- Reviewed the affected paths in `lib/{compiler,css,document,live,template}.js`, live-list registration in `lib/builder.js`, lifecycle callbacks in `lib/renderer.js`, related tests and documentation. Local `main` matches local `origin/main`; no overlapping local branches. Remote PR status remains unverified.
- Live-list script metadata now follows registration order instead of script text. Physical and logical sizing properties retain author order within each of the regular, minimum, and maximum sizing groups in both compilers. Repeated template declarations keep their last position across CSS blocks. Controller construction rejects requested nodes removed from the mount target during initialization and uses the mount failure cleanup.
- This pass modified `lib/{compiler,css,document,live,template}.js`, `test/test-{browser,compile,css,template}.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No added or deleted files or dependencies. Prior work preserved.
- Added regressions for matching list scripts with distinct final IDs in HTML and class output, CSS sizing order in both compilers, repeated declarations in single and multiple template CSS blocks, and Chromium mount rollback before construction when a controller element is removed.
- Node 26.13.1: focused compiler checks passed and templates reported 184 passed, 0 failed. All 27 automated suites, four Chromium suites, TypeScript, syntax checks of all ten pending JavaScript files, documentation examples, and `git diff --check` passed. Other Node and browser versions and manual UI verification were outside this pass. Work remains uncommitted and unpushed.

## Review the four latest fixes

- Inspected `lib/{compiler,css,document,live,template}.js` and `test/test-{browser,compile,css,template}.js` around registration, declaration ordering, and controller mount cleanup. Local `main` matches local `origin/main`; remote PR status remains unverified.
- Reproduced three adjacent cases in Chromium. Sorting `word-wrap:normal;overflow-wrap:anywhere` reverses the alias declarations and computes `normal` instead of `anywhere`. Repeated `.bhtml` declarations discard an earlier important value, computing blue instead of red for `color:red !important;color:blue`. A controller node moved by a mount hook under an existing host child passes the containment check and remains connected after `destroy()`.
- Review only. Updated this log, with no runtime changes, persisted test changes, or changelog entry.
- All 27 automated suites, four Chromium suites, TypeScript, syntax checks of all ten pending JavaScript files, documentation examples, and `git diff --check` passed. The three targeted probes above expose behavior the existing tests miss.

## Fix the wrapping, template priority, and controller cleanup findings

- Reviewed `lib/{compiler,css,template}.js`, focused tests, README, guide, and changelog. Local `main` matches local `origin/main`; no overlapping local branches. Remote PR status remains unverified.
- Grouped `word-wrap` with `overflow-wrap` in both CSS compilers. Template CSS preserves the winning important declaration and the position of any later important replacement. Compiled controllers register cleanup for referenced elements before lifecycle initialization. Cleanup removes reparented nodes outside the original page subtrees, while existing teardown handles nodes still in those subtrees.
- Modified `lib/{compiler,css,template}.js`, `test/test-{browser,css,template}.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No added or deleted files or dependencies. Added assertions for both alias orders, template priority and reset ordering, and a Chromium controller whose node moves into existing host content before destruction.
- On Node 26.13.1, the focused template suite reported 186 passed, 0 failed. All 27 automated suites, four Chromium suites, TypeScript, documentation checks, changed JavaScript syntax checks, and `git diff --check` passed. After the final cleanup refinement, compiler syntax and focused compiler and Chromium integration checks passed again. No manual UI testing or additional runtime versions. Work remains uncommitted and unpushed.

## Review saveBundle output and controller options

- Reviewed `lib/compiler.js` and the compiler tests for destination validation, controller imports, startup, staged publishing, and rollback. Started clean at `c2bf0b4`, matching local `origin/main`. No other local branches. Remote PR status unverified.
- Reproduced three findings with repository-local fixtures: an external `./index.js` controller is replaced with the generated module that imports itself; an existing `site.v2` directory is rejected without a trailing separator; and rebuilding a bundle that no longer needs split CSS leaves its previous optional stylesheet behind.
- Confirmed `elements: []` is rejected by the current contract before publishing. Existing compiler tests assert the requirement. No behavior change or new persisted tests.
- Compiler syntax, focused compiler suite, TypeScript, and `git diff --check` passed on Node 26.13.1. Browser and full automated suites were not rerun for this review. Only this log changed. No changelog entry, commit, or push.

## Fix the saveBundle review findings

- Reviewed `lib/compiler.js`, `test/test-compile.js`, `README.md`, `docs/index.html`, and `CHANGELOG.md`. Started with only the prior review log pending on `main`, matching local `origin/main`. Remote PR status unverified.
- Relative controller imports are resolved against the generated module path and rejected before writes if they collide with a bundle output. Existing dotted directories are accepted. A previous regular optional stylesheet is retired through the existing backup and rollback flow when the previous HTML links it and the new bundle does not need it. Unlinked files are preserved.
- Modified `lib/compiler.js`, `test/test-compile.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Added regressions for direct and normalized controller collisions, dotted directories, successful retirement, rollback restoration, and preservation of unlinked CSS. The empty controller array contract remains as reviewed. No new dependencies or files.
- On Node 26.13.1, compiler syntax and focused compiler checks passed, as did all 27 automated suites, four Chromium suites, TypeScript, the documentation examples, and `git diff --check`. Focused compiler and syntax checks were repeated after narrowing the previous-file check. Deployment-specific URL mappings and other operating systems were not tested. No commit or push.

## Review saveBundle stylesheet retirement

- Reviewed the pending diff in `lib/compiler.js`, `test/test-compile.js`, `README.md`, `docs/index.html`, and `CHANGELOG.md`, focusing on controller path protection, directory classification, and stylesheet rollback. Local `main` matches local `origin/main`; remote PR status unverified.
- Repository-local probes reproduced two retirement findings. A link-shaped string inside an old HTML comment deletes an authored stylesheet that was never linked. On the Windows workspace, rebuilding `Index` as `index` leaves the optional stylesheet because the case-insensitive filesystem resolves the files but the exact HTML comparison misses the old link spelling.
- Compiler and test syntax checks, the focused compiler suite, and `git diff --check` passed. Full automated and browser suites were not rerun. Only this log changed, with no implementation, persisted tests, or changelog changes. No commit or push.

## Fix stylesheet retirement ownership and case matching

- Reviewed `lib/compiler.js`, body attribute generation in `lib/document.js`, `test/test-compile.js`, README, and changelog. The previous pending changes remain on `main`, matching local `origin/main`. Remote PR status unverified.
- Stylesheet retirement now ignores commented links and requires the previous generated bundle structure, including a terminal stylesheet link whose stem matches the module. A case-only difference is accepted when both stylesheet paths identify the same regular file. The check conservatively preserves output if the previous markup does not match the generated structure.
- This pass changed `lib/compiler.js`, `test/test-compile.js`, `README.md`, `CHANGELOG.md`, and this log. Added regressions for a commented-out link with a generated-shaped body, and a case-only rebuild. No files added or deleted and no dependency changes.
- Node 26.13.1: both JavaScript syntax checks, the focused compiler suite, all 27 automated suites, four Chromium suites, TypeScript, documentation examples, and `git diff --check` passed. The case-only regression ran on Windows. Other operating systems and manually reformatted generated HTML were outside verification. No commit or push.
## SSR optimization plan review (2026-12-01)

- Compared the supplied plan with `lib/{cache,document,metrics,middleware,renderer,template,utils}.js`, `benchmark/{render,scaling}.js`, and `package.json`. Local `main` matches local `origin/main` at `16b9419`; remote PR status unverified.
- Prioritized a native HTTP baseline, followed by a variable-independent template preparation experiment and an opt-in stream mode that avoids retaining output. Existing single-flight, bounded response LRU, backpressure, and single-pass escaping should be reused. Worker and networking policy remains at the application and deployment layer.
- `node benchmark/scaling.js` completed on Node 26.13.1, Windows x64. Five-sample medians included 15.17 ms for 10,000 siblings, 74.22 ms for 50,000, and 20,000-element stream first-chunk/total times of 4.96/5.64 ms wrapped and 1.29/23.37 ms flat. These are local render measurements, without HTTP concurrency or a soak test.
- Review only. This log was the only file changed; no tests or changelog entry were added. Full test suites were outside this review. `git diff --check` passed.

## Dashboard HTTP load and lower-retention streaming (2026-12-01)

- Reviewed the benchmark scripts, `lib/{document,renderer,middleware,template,metrics,cache}.js`, `test/test-stream.js`, TypeScript, README, guide, package scripts, and changelog. Local `main` and `origin/main` both point to `16b9419`. Remote PR status unverified.
- Added `benchmark/dashboard-http.js` and `npm run benchmark:dashboard`. Native Node HTTP drives concurrent waves against a separate server process with native timing and memory sampling. The workload represents reactive operations dashboards rendered as 20 tables and compares uncached, cached, coalesced, and streamed responses.
- Added opt-in `renderStream({ retainOutput: false })` to avoid collecting and joining emitted chunks. The default preserves output retention and existing backpressure behavior. Updated `package.json`, `lib/document.js`, `test/test-stream.js`, `typescript/{index.d.ts,example.ts}`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Added a regression verifying identical streamed markup, empty output, and document cleanup. No dependencies or lockfile changes.
- On Node 26.13.1 Windows x64, syntax checks for the three changed or added JavaScript files, package JSON parsing, 45 focused stream checks, all 27 automated suites, four Chromium suites, TypeScript, documentation examples, and `git diff --check` passed.
- The 10,000-row run used 48 requests per mode at concurrency 8 with zero errors. Buffered 22.3 req/s, shared misses 134.1 req/s with 6 builds, warm cache 808.3 req/s with no measured builds. Slow clients sampled 811.5 MiB heap with retention and 408.9 MiB without. Normal streaming throughput was approximately 22 req/s with either mode. This is a local workload comparison, not a production capacity or soak result. Template preparation and new cache policies remain unimplemented because this dashboard uses the builder and existing cache modes.
- The first 20,000-row run stopped at the response-size assertion because generated reactive IDs grew when the process counter crossed a base-36 boundary. Assigned explicit IDs to the benchmark controls so both workloads compare identical payload sizes. Rechecked benchmark syntax and whitespace before rerunning both loads.
- Final loopback benchmarks completed with zero errors in every mode. At 10,000 rows (867,014 bytes, 48 requests per mode, concurrency 8), buffered/shared-miss/warm-cache throughput was 21.2/126.4/808.9 req/s with p95 totals of 377.0/84.1/12.7 ms. At 20,000 rows (1,743,690 bytes, 32 requests per mode, concurrency 4), throughput was 9.9/36.0/380.5 req/s with p95 totals of 405.6/133.2/15.1 ms. Throttled 20,000-row streams sampled 1,602.4 MiB peak heap with retention and 403.9 MiB without at 4.6 and 4.2 req/s. Sampled peaks vary with GC and are not direct measurements of bytes retained by the option. More hosts, Node versions, and long-duration load remain unverified. No commit or push.

## Prepared templates and response cache limits (2026-12-01)

- Inspected `lib/{cache,config,document,middleware,template,index}.js`, entry points and typings, relevant tests and docs. Local `main` matches local `origin/main` at `16b9419`; remote PR status unverified.
- Added explicit startup preparation through `TemplateParser.prepare(source)` with a fresh document and variables for every build. Added opt-in `cacheTtlMs` and `cacheMaxBytes`, preserving entry limits, lazy expiry, existing coalescing, and nonce handling. Each zero disables its respective optional limit. No dependencies or files added in this pass.
- Modified `lib/{cache,config,document,template}.js`, `test/test-{internal-functions,template}.js`, `typescript/index.d.ts`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Added parity checks for independent variables, loops, and empty multiline text, plus fake-clock cache expiry, UTF-8 budget eviction, and oversized replacement. The first cache test run failed due to a fixture-scoped import; fixed the test and reran it (22 passed, 0 failed).
- All 27 automated suites, four Chromium suites, TypeScript, JavaScript syntax, documentation, and `git diff --check` passed. On Node 26.13.1 Windows, a local 10,000-row template probe produced identical HTML in both paths. Median compile/build/render over nine timed iterations was 42.57/38.89 ms ordinary/prepared for a loop-driven source and 49.54/40.52 ms for the expanded source. An initial loop-only probe did not show a gain, so treat these as workload-specific single-host measurements. No new HTTP load or soak run. Fragment caching, stale-while-revalidate, async data-first streaming, and deployment-level parallelism were outside this tranche. No commit or push.

## Public response stale-while-revalidate (2026-12-01)

- Read the updated `AGENTS.md` and inspected `lib/{cache,config,document,middleware}.js`, middleware tests, public types, configuration guide, README, and changelog. Local `main` matches local `origin/main` at `16b9419`; remote PR status was unverified. Preserved the pending user edit to `AGENTS.md`.
- Added opt-in `staleWhileRevalidateMs` to the existing middleware. During the grace period it serves expired HTML while sharing one refresh per key. A failed refresh retains the old response until the grace period ends. A refresh that generates a nonce drops the old entry. Cache clearing and policy changes prevent a pending refresh from repopulating an invalidated cache.
- Modified `lib/cache.js`, `lib/middleware.js`, `test/test-middleware.js`, `typescript/index.d.ts`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No files added or deleted and no dependency changes. Added a fake-clock regression covering concurrent stale delivery, failed refresh, successful retry, and grace-period cutoff.
- On Node 26.13.1, all three changed JavaScript files passed syntax checks. Focused middleware checks returned 74 passed, 0 failed. All 27 automated suites, four Chromium suites, TypeScript, documentation examples, and `git diff --check` passed. No configured formatter was found. No dedicated stale HTTP load or soak test was run. Fragment caching and async shell streaming remain pending. No commit or push.

## Profile and optimize fresh dashboard rendering (2026-12-01)

- Read the updated repository rules and inspected `benchmark/dashboard-http.js`, `lib/{renderer,document,element,pools,css,utils,compiler}.js`, the stream tests, and the changelog. Local `main` matches local `origin/main`; remote PR status unverified. Preserved the existing `AGENTS.md` change.
- Native Node CPU profiling over 20 fresh 20,000-row dashboards reported mean document construction of 48.18 ms and render/cleanup of 45.48 ms. Garbage collection and `renderNode` dominated sampled time. The renderer now shares a markup array within each top-level subtree and joins once, with separate slices for foreign markup capture when compiling bundles.
- Paired in-process A/B against the committed renderer measured 39.03 ms versus 32.52 ms median render/cleanup across 20 runs per variant, with matching normalized HTML. The initial exact-byte comparison differed only in the generated runtime namespace, which the repeat normalized. These are local results, outside production concurrency and soak.
- Modified `lib/renderer.js`, `test/test-stream.js`, `CHANGELOG.md`, and this log. Added a mixed-child ordering and escaping regression. Syntax checks passed and the stream suite reported 46 passed, 0 failed. No files added or deleted in this pass and no dependency changes.
- Node 26.13.1: all 27 automated suites, all four Chromium suites, TypeScript, documentation examples, and `git diff --check` passed. The 20,000-row HTTP benchmark completed at concurrency 4 and 32 requests per mode with zero errors. Uncached buffered throughput was 11.4 req/s with p95 356.1 ms, versus the earlier separate run's 9.9 req/s and 405.6 ms. The earlier run was not a paired HTTP control. Async shell streaming, fragment caching, stale-specific load, and a long soak remain pending. No commit or push.
## Async dashboard shell streaming

- Inspected `lib/document.js`, `lib/renderer.js`, `benchmark/dashboard-http.js`, `test/test-stream.js`, package scripts, TypeScript definitions, and documentation. Local `main` matches the local remote-tracking branch. Existing work preserved.
- Added `renderStream({ loadBody })`. It sends the existing shell, awaits the loader with a cancellation signal, and lets the returned synchronous builder append the deferred body. Tests cover shell delivery, loader rejection, and disconnect cancellation. The first focused run exposed read re-entry during the wait. The pending-body guard resolved it.
- Modified `lib/document.js`, `benchmark/dashboard-http.js`, `test/test-stream.js`, `typescript/index.d.ts`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No new files or dependencies in this pass.
- Node 26.13.1 on Windows x64: 50 focused checks, 27 automated suites, four Chromium suites, TypeScript, JavaScript syntax, documentation examples, and diff checks passed.
- HTTP comparison used 20,000 rows, 32 requests per mode, four concurrent clients, and a simulated 300 ms upstream delay. Shell p95 was 608.3 ms after data versus 2.2 ms with async streaming. Full response p95 was 648.7 versus 690.1 ms. Both modes returned 1,743,690 bytes per response and zero errors. Browser paint time, real upstream I/O, and sustained load remain unmeasured.

## Dashboard fragment caching

- Inspected `lib/{cache,element,document,index}.js`, `index.mjs`, middleware and package entry tests, types, docs, and `benchmark/dashboard-http.js`. Local `main` matches the local remote-tracking branch. Preserved prior pending changes.
- Added `createFragmentCache()` with an isolated LRU, positive entry and byte budgets, and optional TTL. The returned function caches trusted synchronous HTML. The benchmark rebuilds the page and a request counter for each response, with table fragments either freshly rendered or served from a warm cache.
- Modified `lib/cache.js`, `lib/index.js`, `index.mjs`, `typescript/index.d.ts`, `test/test-internal-functions.js`, `test/test-module-entry.js`, `benchmark/dashboard-http.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No files added, deleted, or dependencies changed in this pass.
- Added coverage for cache hits, versioned keys, empty results, LRU eviction, TTL, byte limits, render failure and retry, raw HTML integration, and both package entry points. Focused tests returned 23 and 10 passed, with zero failures. All six changed JavaScript/ESM files passed syntax checks.
- Node 26.13.1 on Windows x64, 20,000 rows, 64 requests per mode, four concurrent clients. Rebuilding every panel delivered 10.7 req/s at p95 386.9 ms. Warm fragments delivered 109.1 req/s at p95 39.2 ms. Each mode built 64 pages and returned 1,743,713 bytes per response with zero errors. Panel builds fell from 1,280 to zero during measurement. Cold fragment throughput, changing data, browser paint, and sustained load remain unmeasured.
- All 27 automated suites, four Chromium suites, TypeScript, and documentation checks passed. The initial diff check flagged new carriage returns in the mixed-ending CommonJS entry file. Corrected the affected lines, then reran entry syntax, all 10 entry checks, and `git diff --check` successfully. No commit or push.
## Stale-cache load and dashboard memory soak

- Inspected `benchmark/dashboard-http.js`, `lib/{middleware,metrics,cache,document}.js`, middleware and stream regressions, package scripts, and README. Local `main` matches its local remote-tracking branch. Preserved prior pending changes.
- Extended the existing benchmark with an expiry comparison using the same TTL and simulated refresh delay in both modes, and a duration-based uncached streaming soak. The soak samples server memory after explicit garbage collection before load, at intervals, and after the last wave. Peak memory remains sampled after requests.
- Changed `benchmark/dashboard-http.js`, `README.md`, and this log. No runtime, test, dependency, or changelog changes in this pass. Benchmark syntax and `git diff --check` passed before the runs.
- On Node 26.13.1 Windows x64, 384 requests per expiry mode at concurrency four returned 1,743,690 bytes each with zero HTTP errors. With 100 ms TTL, 100 ms simulated refresh delay and a 1,000 ms stale window, blocking expiry delivered 130.8 req/s and 193.9 ms total p95. Stale revalidation delivered 279.8 req/s and 20.0 ms p95, serving 191 stale hits with zero refresh errors. Builds recorded during each run were 10 and 4.
- The 90.3-second uncached streaming soak completed 1,196 fresh 20,000-row dashboards at 13.2 req/s, p95 316.6 ms, and zero errors. Post-GC heap measurements were 7.0, 6.8, 6.8, 6.9, 7.0, 6.9, and 6.9 MiB. Post-GC RSS ranged from 405.4 to 875.8 MiB and finished at 587.5 MiB. Sampled pre-collection peaks were 675.4 MiB heap and 880.9 MiB RSS. No retained heap growth was observed during this run. Production capacity and multi-hour stability remain unverified.
- After both runs, focused middleware (74 checks), streaming (50 checks), documentation examples (132 JavaScript blocks and 17 links), benchmark syntax, and `git diff --check` passed. Full suites and TypeScript were not rerun for this benchmark-only pass. No commit or push.
## Bulk table row prototype

- Reviewed `benchmark/dashboard-http.js`, the shared escaping helper in `lib/utils.js`, the renderer, `Element.appendUnsafe()`, and the README. Local `main` matches its local remote-tracking branch. Preserved pending work.
- Added an opt-in benchmark mode that assembles escaped static row HTML per table while retaining the normal document, table headers, and reactive controls. Each route still constructs a fresh page. The comparison checks complete HTTP response HTML with only the randomized client runtime identifier normalized. One label contains quotes, an ampersand, and angle brackets to exercise escaping.
- Updated `benchmark/dashboard-http.js`, `README.md`, and this log. No new files or dependencies, no production API or changelog changes.
- Both Windows/Node 26.13.1 runs used 20,000 rows and 64 requests per mode. Complete HTML parity passed and every measured response was 1,743,728 bytes. Four concurrent clients: 12.5 to 58.6 req/s, p95 328.7 to 69.4 ms, average build 43.7 to 9.8 ms. Eight clients: 12.8 to 58.4 req/s, p95 624.1 to 135.2 ms, average build 42.2 to 10.1 ms. No HTTP errors. This prototype covers static rows; row-specific reactive behavior, browser paint, and longer bulk runs remain unmeasured.
- Benchmark syntax, documentation examples, all seven default benchmark smoke modes, and `git diff --check` passed. Full automated and browser suites and TypeScript were outside this benchmark-only pass. The work remains uncommitted.
## Public bulk table rows and reactive table sections

- Reviewed `lib/{element,live,builder,shortcuts,renderer}.js`, TypeScript definitions, public and Chromium tests, docs, and the existing dashboard benchmark. Local `main` matches local `origin/main`. Prior pending changes remain in the worktree.
- Added `tbody.bulkRows()` for static row definitions with escaped HTML and collected scoped CSS. Added `table.liveList(..., { containerTag: 'tbody' })` with keyed updates and declarative forwarding. The live renderer and bulk renderer share the row serializer. The HTTP benchmark now exercises the public API and includes the same small reactive table in both modes.
- Modified `lib/{element,live,builder}.js`, `typescript/index.d.ts`, `test/test-{public-api,browser}.js`, `benchmark/dashboard-http.js`, `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. No files added or deleted in this pass. Added tests for escaping parity, failed-batch rollback, and keyed reactive updates beside static bulk rows.
- Windows x64, Node 26.13.1, 20,000 static rows, one reactive table row, 64 requests per mode, four concurrent clients. Complete HTTP HTML matched after normalizing the generated runtime identifier. All responses contained 1,753,488 bytes with zero errors. Regular versus bulk throughput was 12.5 versus 23.5 req/s. p95 was 332.5 versus 170.8 ms, build mean 43.6 versus 34.7 ms, and sampled heap peaks 539.4 versus 89.5 MiB. This did not measure a 20,000-row reactive update, browser paint, or a bulk-specific soak.
- All 28 focused public API checks, 27 automated suites, four Chromium suites, TypeScript, JavaScript syntax, documentation examples, and `git diff --check` passed. No commit or push.
## 20,000 reactive dashboard rows (2026-12-01)

- Read the updated `AGENTS.md` and reviewed the dashboard benchmark, live list and state runtime, browser fixture conventions, package scripts, and README. Local `main` matches local `origin/main`. A remote PR check was unavailable in this session. Preserved prior edits and left this tracked progress file unstaged.
- Added optional reactive benchmark coverage in `benchmark/dashboard-http.js` and documented it in `README.md`. Uses keyed state in every table, compares the complete server-rendered table markup against ordinary rows, and checks every count and DOM row identity after each parallel browser update. No runtime or changelog changes. The earlier bulk-pass syntax check was the available baseline; the updated rule arrived after the first benchmark edit.
- Ran the benchmark twice on Windows x64, Node 26.13.1. Each HTTP run used 20,000 rows, 32 requests per mode, and four concurrent clients. Exact table HTML parity passed both times with zero HTTP errors. Ordinary rows delivered 11.5–13.0 req/s at p95 307.6–388.1 ms; reactive rows delivered 18.4–18.5 req/s at p95 222.5–228.4 ms. Payloads were 1,744,195 and 3,099,996 bytes respectively because the reactive response carries state and scripts.
- Two Chromium pages navigated concurrently and reached DOMContentLoaded in 605.1–688.2 ms across the runs. Ten full-grid updates per run passed value and row identity checks. Median update time was 425.3–430.1 ms and per-run p95 was 447.7–449.5 ms. Browser paint, mixed browser/HTTP traffic, upstream data, and longer-duration results were outside this measurement.
- Benchmark syntax, the two benchmark runs, documentation checks (133 snippets and 17 links), and `git diff --check` passed. Full unrelated suites and TypeScript were not rerun for this benchmark-only change. No commit or push.
## Faster keyed reactive table updates

- Reviewed the updated repository rules, `lib/live.js` client builder and keyed patching, `test/test-browser.js`, the existing dashboard benchmark, and the changelog. Local `main` matches local `origin/main`; remote PR access was unavailable. Baseline syntax checks passed for `lib/live.js`, `test/test-browser.js`, and `benchmark/dashboard-http.js`. Prior measured browser update medians were 425.3–430.1 ms.
- Added an in-place patch path for keyed table rows consisting of simple text cells and optional single class names. The path checks the whole row before writing and falls back to the normal reconciler for attributes, events, or nested markup. The existing document script registry installs the updater once even if the document contains many tables.
- Changed `lib/live.js`, `test/test-browser.js`, `CHANGELOG.md`, and this log. No API, format, or dependency changes. Added browser coverage for text and class updates, preserved text and cell identity, rich-node fallback and cleanup, and sharing the updater across lists. No new files.
- Final paired-workload repeats used Node 26.13.1 on Windows, 20,000 reactive rows, 32 requests per HTTP mode, four HTTP clients, and two concurrent Chromium tabs for five updates each. Exact SSR table HTML matched the ordinary builder in both runs. The browser verified every updated count and original keyed row node across all 20 updates. Median updates were 131.6–134.8 ms and per-run p95 was 155.0–157.8 ms. Reactive HTTP throughput was 18.5–18.8 req/s at p95 214.2–223.6 ms with zero errors. The response was 3,103,394 bytes versus 3,099,996 bytes before the change because it includes the shared updater and new calls. Browser paint, sustained load, and accelerated performance for rich cells were not measured.
- Changed JavaScript syntax, four Chromium suites, the modified Chromium suite a second time, all 27 automated suites, TypeScript, documentation checks, and `git diff --check` passed. The final diff was reviewed. The tracked progress log remains unstaged. No commit or push.
## Soak 20,000 reactive rows with browser paint and memory measurements

- Reviewed the updated repository rules, reactive dashboard benchmark, middleware and keyed update paths from the preceding work, and benchmark docs. Local main matches the local remote-tracking branch. Baseline benchmark syntax and diff checks passed. No remote PR review was verified.
- Added timed reactive soak mode to the existing benchmark. It validates all row values and keyed DOM identities after each update across two tabs, times renderer paint using Chromium trace markers, and reports JavaScript heap and DOM counters after explicit GC at checkpoints. The HTTP phase still compares the full server-rendered table HTML against the regular builder.
- Changed `benchmark/dashboard-http.js`, `README.md`, and this log. No production, test-suite, dependency or changelog edits. The 3.5-second 20,000-row smoke run passed exact SSR table parity, 20 identity-checked updates, and paint tracing in both tabs. The 90-second run follows the same path.
- The full Windows x64/Node 26.13.1 run completed a 90.1-second browser soak with 532 verified full-row updates across two Chromium tabs. Update p50/p95 was 90.9/277.7 ms. Twelve actual renderer paint samples yielded 263.7 ms median update-to-paint and 333.4 ms maximum. Post-GC heap started at 9.82–9.83 MiB per tab, was 21.90 MiB in both tabs at 15.1 through 75.5 seconds, and finished at 21.91 MiB. Chromium reported 180,363 DOM nodes and two listeners per tab at every checkpoint. All row counts and every keyed DOM identity matched after each update.
- The separate four-client HTTP phase verified exact table HTML parity, with 32 requests per mode. Reactive output was 3,103,394 bytes, 18.4 req/s, and 219.2 ms p95, with zero errors. Browser navigation reached DOMContentLoaded in 304.7 and 378.5 ms. Renderer paint tracing does not measure compositor presentation, and total browser process memory, production traffic, and multi-hour results remain outside verification.
- Benchmark syntax, both local runs, controlled missing trace marker and failed memory-command probes, documentation examples, and `git diff --check` passed. Full suites and TypeScript were outside this benchmark-only pass. The tracked progress log remains unstaged. No commit or push.
## Review and debug keyed table updates

- Reviewed the existing reactive soak harness and keyed table update paths in `benchmark/dashboard-http.js`, `lib/live.js`, and `test/test-browser.js`, along with the changelog and current repository rules. Local main matches the local remote-tracking branch. Before editing, benchmark, runtime, and browser test syntax plus the diff check passed. Remote PR status was not verified.
- Reproduced an accessor-backed cell returning `After:4` in the browser where the regular renderer returns `After:2`. The fast path now inspects property descriptors before reading values and falls back for accessor-backed definitions. The focused fixture checks that the updated cell returns `After:2`.
- Changed `lib/live.js`, `test/test-browser.js`, `CHANGELOG.md`, and this log. No new files, dependencies, or benchmark edits.
- The focused Chromium regression passed three times after the fix, including after the final guard for row tags and array slots. All four Chromium suites, all 27 automated suites, TypeScript, JavaScript syntax, documentation, and `git diff --check` passed. The browser fixture failed before the fix with `After:4`; after the fix it passed with `After:2`.
- The 15-second local reactive soak verified 80 full updates and exact SSR table parity. After the final guard refinement, the same 20,000-row HTTP test at concurrency four and 32 requests per mode passed parity again with zero errors. Reactive throughput was 18.3 req/s and p95 221.4 ms. Two browser tabs verified ten full updates with preserved original rows, 148.9 ms median and 169.3 ms p95. This is slower in separate runs than the prior 131.6–134.8 ms median but still well below the original 425–430 ms. The 90-second soak was not repeated. No commit or push.
## Compare sparse and full keyed dashboard updates

- Inspected the reactive browser benchmark, keyed text row patcher, adjacent browser regressions, README, and the updated repository rules. Baseline syntax passed for the benchmark, renderer and browser test before edits. Diff check also passed. Local main matches the local remote-tracking branch; open remote PRs could not be verified.
- Added a configurable workload that changes only the leading 1, 100, or all 20,000 rows. It still checks all rendered values and all keyed row identities after each update. The 1- and 100-row cases exercise one 1,000-row table section; the full case exercises all 20.
- Captured pre-change medians/p95 of 5.7/6.6 ms (one), 5.9/7.9 ms (100), and 153.2/220.8 ms (all), with two tabs and ten verified updates per case. Initial optimization measurements were mixed, so the final pass also removed temporary event maps and simplified the descriptor checks. The reconciler still validates row definitions and falls back for richer rows and getters.
- Modified only `lib/live.js`, `benchmark/dashboard-http.js`, `test/test-browser.js`, `README.md`, `CHANGELOG.md`, and this log for this pass. The added browser assertion checks that setting the same text and class causes zero DOM mutations. Earlier work preserved.
- Windows x64, Node 26.13.1. Final medians/p95 were 5.1/7.8 ms (one row), 5.5/9.4 ms (100 rows), and 129.3/239.0 ms (all 20,000). Each case had ten updates across two tabs. Medians improved while sampled p95 rose in all three cases. Each case repeated exact SSR table parity and verified all cell values and row identities. The 32-request HTTP modes at concurrency four completed without errors and reactive HTTP p95 was 215.0–223.7 ms. These are short runs; longer tail-latency and paint measurements for the change are pending.
- Benchmark, live renderer, and browser test syntax passed. All 27 automated suites, four Chromium suites, a repeat of the modified browser suite, TypeScript, documentation, and `git diff --check` passed. No new public API or dependencies. The tracked progress log remains unstaged. No commit or push.
## Longer sparse-update tail, paint, and memory comparison

- Reviewed the reactive benchmark, trace and memory sampling, keyed patcher, README, and repository rules. Baseline syntax and diff checks passed. Local main matches its local remote-tracking branch. Remote PR access was not verified. Earlier changes were preserved.
- Benchmark-only diagnostics separate paint-traced updates from normal latency samples and report successive ten-update windows. With ten samples, nearest-rank p95 is the maximum. The extended runs still compare exact SSR table HTML and check every row object and displayed count after each update.
- Modified `benchmark/dashboard-http.js`, `README.md`, and this log. A temporary repository-local preload reconstructs the previous updater in memory for control runs without replacing the working implementation. It will be removed after the comparison. No runtime, dependency, or changelog changes.
- Current implementation, Node 26.13.1 Windows x64, two Chromium tabs with 20,000 rows each. The 1/100/20,000-row cases ran 60.0/60.0/90.2 seconds and verified 3,556/3,412/466 updates. Untraced p50/p95 in ms was 3.4/5.3, 3.5/5.4, and 115.9/150.8. Median renderer paint was 26.1/27.7/309.4 ms with maxima 33.5/31.6/334.9 ms, from 8/8/12 paint traces. Post-GC JavaScript heap plateaued after warmup. Final per-tab readings were 16.64/17.58, 16.65/17.60, and 19.31/19.83 MiB. Every tab stayed at 180,363 DOM nodes and two listeners. Exact HTTP table parity and all browser values and row identities passed for every case. HTTP runs had zero errors.
- The previous updater ran in a temporary in-memory preload, using the recorded function with normalized line endings. Separate 30-second controls verified 1,664/1,610/158 updates with exact table HTML parity and zero HTTP errors. The control p50/p95 was 4.2/6.5 ms, 4.2/6.9 ms, and 127.1/154.9 ms. Median paint was 24.9/28.0/322.0 ms with four traces each. Current-implementation ten-update maxima varied from 3.3–272.1, 3.3–332.8, and 114.6–210.9 ms, even though the overall p95 was lower than control in all three cases. The original short-run rise was not reproduced. The exact cause of individual untraced slow rounds remains unknown. Separate run lengths, limited paint samples, absence of compositor timing, and no multi-hour run limit the comparison.
- Syntax checks for the benchmark and temporary preload, all six performance runs, documentation checks, and `git diff --check` passed. The temporary preload was removed after measurement. Full unrelated suites and TypeScript were outside this benchmark-only pass. No commit or push.
## Defer offscreen dashboard rendering

- Reviewed the current reactive dashboard benchmark, renderer paint trace, browser soak checks, keyed update path and repository rules. Baseline benchmark syntax and diff checks passed. Local main matches the local remote-tracking branch; remote PR access was not verified. Preserved prior changes.
- Added an opt-in dashboard style that uses `content-visibility: auto` and reserves an estimated block size for each table section. BuildHTML still emits and updates all rows. The benchmark checks that an offscreen row resumes rendering after scrolling. This is scoped to the dashboard benchmark, with no BuildHTML runtime or public API changes.
- Modified `benchmark/dashboard-http.js`, `README.md`, and this log. Added runtime verification for skip-and-resume rendering. The short 20,000-row Chromium smoke passed table HTML parity and 30 full-grid identity/value checks. Its two paint samples were 150.8–154.4 ms. The matching 60-, 60-, and 90-second soaks are running.
- Final Windows x64/Node 26.13.1 soaks ran 60.0/60.0/90.0 seconds in two Chromium tabs, completing 6,070/5,830/1,130 verified updates. Exact HTML table parity, all row identities and values, and scroll-to-resume checks passed. The separate 32-request HTTP runs at concurrency four completed with zero errors.
- Median update-to-renderer-paint was 12.3/6.7/111.9 ms for 1/100/20,000 rows versus 26.1/27.7/309.4 ms in the preceding matched-duration runs. Sampled maxima were 169.5/10.9/372.0 ms, so the improvement is in medians. JavaScript update p50/p95 was 3.4/4.8, 3.5/5.1, and 90.1/137.9 ms. Compositor presentation and multi-hour behavior remain unmeasured.
- Post-GC heap stabilized at 16.64 MiB per tab for sparse cases and 29.92 MiB for full updates. The full case retained about 10 MiB more per tab than the earlier run after warmup. Each tab stayed at 180,363 DOM nodes and two listeners. Total Chromium process memory was outside verification.
- Benchmark syntax, short smoke, all three full runs, documentation examples, and `git diff --check` passed. No full regression suites or TypeScript rerun for the benchmark-only pass. The changelog needed no entry. No commit or push; the tracked progress file remains unstaged.
## Publish dashboard performance work

- Verified local and remote `main` matched at `16b9419` before committing. GitHub reported no branch protection, branch rules, or open pull requests targeting main. No CODEOWNERS file was found.
- Ran syntax checks for the changed JavaScript and ESM files, all 27 automated suites, all four Chromium suites, TypeScript, documentation examples, and unstaged and staged diff checks. All passed. Git noted that the new benchmark file's LF endings will be converted to CRLF on a future Windows checkout.
- Committed the 25 dashboard performance files and pushed `a1311e1ca68ab4bbddf00378eca74893fdf7d028` to `origin/main`. Local and remote-tracking tips matched after the push. `AGENTS.md` and this tracked working log remain unstaged.

## 2026-12-24 — Review of a1311e1

- Review complete. Inspected AGENTS.md, this log, package.json, README.md, index.mjs, typescript/index.d.ts, lib/{builder,cache,config,document,element,index,live,metrics,middleware,renderer,template}.js and test/{run-all,test-readme-examples,test-stream}.js. Local and remote main match. Initial remote access failed, then read-only lookup succeeded with no other branch or PR heads advertised.
- Before editing, Node 26.13.1 met the declared minimum. All 19 changed JS/MJS files passed node --check. node test/run-all.js reported all 27 suites passed with TEMP and TMP scoped to the repository. Local tsc --project typescript/tsconfig.json --noEmit exited 0 without diagnostics. git diff --check was clean. No separate lint or Markdown build configured.
- In-memory probes reproduced duplicate rows after retrying an invalid tbody list, lost content from an async body builder (the guide requires synchronous appends), and a refreshError metric on a cold failure. Fixes remain open. No browser or performance runs.
- Only TASK_PROGRESS.md appended. Removed the test-generated node-compile-cache directory. No source, test or changelog changes required for review.

## 2026-12-24 — Correct list retries, deferred streaming and cache metrics

- In progress. Inspected AGENTS.md, package.json, README.md, docs/index.html, CHANGELOG.md, this log, typescript/index.d.ts, lib/{live,element,document,middleware,metrics}.js, test/{run-all,test-public-api,test-middleware,test-stream,test-readme-examples}.js, browser launch settings and benchmark scripts. Local and remote main match a1311e1. Read-only retry showed no other branches or PR heads. Preserving existing edits.
- Baseline on Node 26.13.1 (>=18): six JS syntax checks and git diff --check clean. Stream 50, middleware 74 and public API 28 passed with zero failures. Documentation check passed 68 README and 66 guide blocks. No configured formatter or lint script.
- Added regression checks in test/test-public-api.js and test/test-middleware.js. Syntax passed. Before fixes, public API failed 1 assertion (one leftover tbody) and middleware failed 2 assertions (cold failure inflated refresh count).
- Updated lib/live.js to stage initial markup before attaching the container and callbacks. Updated lib/middleware.js to count only failed stale refreshes. Syntax passed and public API 29/29, middleware 77/77 and stream 50/50 passed.
- Selected async builder support with synchronous fast path after user delegated the choice. New test/test-stream.js regression parsed and failed twice within the suite (missing last paragraph and leftover body).
- Updated lib/document.js to await thenables and discard late writes after cancellation. Added rejection and cancellation tests. Focused suites passed 29/77/54 with zero failures. Default Chromium lookup failed both inside and outside the sandbox. Setting PLAYWRIGHT_BROWSERS_PATH to the existing .baseline/chromium resolved it. All four browser scripts passed in the sandbox.
- Updated README.md, docs/index.html and CHANGELOG.md. Documentation checks passed. All four default benchmarks passed. The extra stale run finished 48 requests before expiry. Rerunning 400 requests exercised 177 stale hits with zero errors. Inspection of lib/pools.js and a local cancellation probe showed a pending builder could mutate a recycled element on a different page. Extending cancellation coverage before final reruns.
- The new isolation assertion initially missed the issue when concurrent streams reused the pool. Running it last with available pool space reproduced the failure (54 passed, 1 failed). Delayed element recycling until builder settlement in lib/document.js and updated CHANGELOG.md. Public API 29, middleware 77 and stream 55 passed with no failures. An async builder ignoring cancellation holds its nodes until it settles.
- Complete. Final node --check on six changed JS files, node test/run-all.js (all 27 suites), local tsc --project typescript/tsconfig.json --noEmit (exit 0), four Chromium scripts and git diff --check passed. All regression cases passed at least twice. No manual browser session.
- Final benchmark/render.js, scaling.js, runtime-size.js and dashboard-http.js exited 0. Windows x64, Node 26.13.1, 10,000 rows, concurrency 8, 48 requests per default mode, zero HTTP errors. Warm cache 596.2 req/s. With 50 ms simulated wait, early shell p95 2.3 ms versus 335.5 ms after fetch, total p95 364.6 versus 349.4 ms. Stale mode 183/400 stale hits, zero refresh errors. Exact reactive table parity and 10 full updates across 2 tabs passed (57.4/62.5 ms p50/p95). No long soak or pre-change speed comparison.
- TASK_PROGRESS.md tracked and appended, CHANGELOG.md updated. No dependencies, schema, signatures, staging or commits changed. AGENTS.md changes predate this work.

## 2026-12-24 — Review uncommitted fixes

- Review complete. Inspected the preceding change set, test/run-all.js, lib/utils.js and typescript/index.d.ts. Remote retry confirmed main at a1311e1 with no other branch or PR heads. Only this tracked log appended. No implementation, test or changelog changes.
- Node 26.13.1. Focused public API, middleware and stream suites passed 29/77/55. All six changed JS syntax checks, 27 automated suites, local tsc --noEmit with typescript/tsconfig.json and git diff --check passed. Browser and performance suites were not repeated during review.
- Separate in-memory probes reproduced three open findings. A reasonless rejection closed without error or end. A BigInt in empty row content threw during serialization and retry left two containers and two callbacks. An intentionally stalled cancellation test exited 0 before the results summary. No fixes applied.

## 2026-12-24 — Remaining stream and list edge cases

- Baseline on Node 26.13.1 (>=18). Local and remote main a1311e1, no other advertised branch or PR heads. Reviewed AGENTS.md, package.json, lib/{document,live,utils,element}.js, test/{run-all,test-stream,test-public-api}.js, CHANGELOG.md and this log. Existing changes preserved.
- Five node --check runs and git diff --check clean. Public API 29, middleware 77 and stream 55 passed. No separate lint, formatter or build script. Plan to reproduce all three issues then repeat focused tests, automated, browser and performance runs.
- Added cases in test/test-public-api.js and test/test-stream.js. Both parsed. Before fixes the public API suite had 1 failure (leftover tbody), stream had 3 failures (two missing errors and child exit status). The isolated stalled child exited 0 without a summary.
- Updated lib/live.js to serialize list settings before registration, lib/document.js to convert missing rejection reasons to stream errors, and test/test-stream.js to flag an incomplete suite at beforeExit. Updated CHANGELOG.md. Focused runs passed 30/77/60 with no failures. Stalled child now reports "Stream tests did not finish" and exits 1.
- Complete. All new regressions passed at least twice. Six changed JS files passed node --check. node test/run-all.js reported all 27 suites passed. TypeScript --noEmit, all four headless Chromium suites using .baseline/chromium, and git diff --check passed. No manual browser session.
- Render, scaling, runtime size and dashboard HTTP benchmarks exited 0. Static 6,798/s, reactive 7,632/s. At 10,000 rows and concurrency 8, default buffered 20.5 req/s, warm cache 619.5 req/s. Zero HTTP errors. With 50 ms simulated fetch, early shell p95 3.2 ms versus 363.8 ms after fetch. Stale mode 159/400 stale hits, no refresh errors. SSR table parity passed and 10 full updates in two tabs measured 64.2/66.7 ms p50/p95. Some results were slower than the preceding run. No controlled attribution or prolonged soak.
- Only the five files named above plus tracked TASK_PROGRESS.md changed in this pass. No dependency or API signature changes. No staging, commit or push.

## 2026-12-24 — Follow-up review and performance investigation

- Complete. Reviewed the uncommitted implementation and tests from the two preceding fixes, benchmark/{render,dashboard-http}.js, AGENTS.md, package.json and this log. Main a1311e1 still matched the remote with no other refs advertised for branches or PRs. Only tracked TASK_PROGRESS.md appended. No code, tests or changelog changes.
- The reported single-run drop coincided with declines for raw strings (5.3%), React (3.7%) and Preact (10.0%). Static and default buffered rendering bypass the changed deferred error handler and list compilation. The dashboard p95 is the slowest of ten JS updates, excluding paint.
- Node 26.13.1, Windows x64. In-memory module hooks verified the preceding lib/live.js and lib/document.js against earlier Git blob prefixes ddd6741 and c786eba, current 9c958c5 and 59525cd. Eight fresh runs in ABBA BAAB order, A previous and B current. Both loaded with LF for the comparison. Default render and reactive dashboard benchmarks used 50 and 10,000 rows respectively. All eight passed SSR parity and 80 total browser updates.
- Medians A to B: static 7,291 to 7,227.5/s, reactive 8,266.5 to 7,998.5/s, reactive dashboard 36.4 to 36.2 req/s, browser p50 62.5 to 62.65 ms and median of short p95s 67.35 to 75.4 ms. Paired in-process isolation swapping only compileLiveList with native CRLF (32 pairs x 800 renders each version after warmup) gave 122.06 to 121.73 microseconds per render. Current won 18 pairs. Normalized dashboard HTML including scripts matched exactly.
- Eight additional instrumented default buffered runs (48 requests at concurrency 8) measured 23.95 to 24.1 median req/s, 22.3–25.5 overall, zero HTTP errors. GC events totaled 579–678 ms per batch, with more GC time in slower batches. This is correlation. Earlier runs lacked GC traces and machine-load data, so the original cause cannot be pinned down. No repeatable large slowdown from the last patch.
- All six changed JS and both benchmark syntax checks passed. node test/run-all.js reported all 27 suites passed, TypeScript --noEmit and four Chromium suites passed, git diff --check clean. No long-duration soak. No staging, commit or push.

## 2026-12-24 — Allocation, slow clients and local performance comparisons

- Approved three-stage plan and local failures for 10% throughput or 15% latency/memory regressions. CI unchanged. Local and remote main match a1311e1. No other advertised heads or PRs. Preserving prior changes.
- Reviewed AGENTS.md, this log, CHANGELOG.md, README.md, .gitignore, package.json, workflow settings, benchmark scripts, lib/{element,pools,css,document,live,renderer}.js, test/{test-internal-functions,test-css,test-stream,run-all}.js. Node 26.13.1 meets >=18. Before edits six relevant JS syntax checks, all 27 suites and git diff --check passed. No configured formatter or linter.
- Plan: instrument current code and record local medians, reduce per-element allocation and retained references, rerun and compare. Browser benchmark previously used ten samples.
- Added benchmark/dashboard-baseline.js and updated benchmark/dashboard-http.js and test/test-internal-functions.js. The threshold test failed before the helper existed and then passed (24 total). Both benchmark files parsed. Measuring three rounds before runtime edits, 100 untraced updates per round plus HTTP GC and memory samples. Baseline target .baseline/dashboard.json is ignored, created exclusively.
- Pre-change local baseline completed with zero HTTP failures. Median sampled heap MiB buffered 323.0, slow retained 1469.0 and slow unretained 1165.6. Browser p95 77.2 ms. Two new internal tests reproduced eager collections and pool overflow (2 elements at limit 1) before runtime changes, 24 passed and 2 failed.
- Updated lib/css.js, lib/element.js and lib/pools.js to defer the CSS map and class set, release document references in recycled elements and recheck capacity after recursive visits. Syntax, all 26 internal cases and all 27 automated suites passed. Comparison in progress.
- First comparison passed all 13 metrics. README.md and CHANGELOG.md describe local checks and allocation changes. A mismatched concurrency profile exited 1. An additional boundary case reproduced a floating point miss at 19 to 17.1 req/s (25 passed, 1 failed). Comparing integer tenths fixed it (26 passed). Added a browser sample count check and stopped tracing beyond the requested soak interval. Documentation checks passed 68 README/66 guide blocks. Final reruns pending.
- Complete. Final --compare exited 0 on all 13 metrics against the original baseline. Across three rounds of 10,000 rows, 48 requests and concurrency 8, buffered throughput rose 22.6 to 29.6 req/s, total p95 356.3 to 272.8 ms. Median sampled peak heap MiB buffered/slow retained/slow unretained 323/1469/1165.6 to 281.9/824.9/782.4. Corresponding GC duration totals per batch (median ms) 643.8/709.5/660 to 457/425.6/413.5. Browser p95 77.2 to 69.1 ms. Sampling can miss peaks, and short runs do not establish long-term retention.
- Verified 12 JS syntax checks, 26 internal tests repeatedly, all 27 automated suites, TypeScript --noEmit and four headless Chromium suites with .baseline/chromium. Four performance scripts exited 0, static 8,882/s, reactive 8,559/s. Extra async-shell, stale (181/400 stale hits) and reactive dashboard modes passed, zero HTTP errors, table HTML parity and 100 full browser updates passed. No manual UI run or long soak. git diff --check clean except the Git LF-to-CRLF notice for benchmark/dashboard-http.js.
- Files for this pass: lib/{css,element,pools}.js, benchmark/{dashboard-http,dashboard-baseline}.js, test/test-internal-functions.js, README.md, CHANGELOG.md, tracked TASK_PROGRESS.md and ignored .baseline/dashboard.json. No dependency, CI, serialized application data or public API changes. No staging, commit or push.

## 2026-12-26 — Learn the project

- Objective: establish repository-specific facts and conventions for future work.
- Status: complete.
- Inspected `AGENTS.md`, `TASK_PROGRESS.md`, `package.json`, `README.md`,
  `CONTRIBUTING.md`, `.gitignore`, `.npmignore`, `index.js`, `index.mjs`,
  `lib/index.js`, `lib/document.js`, `lib/renderer.js`, `lib/builder.js`,
  `test/run-all.js`, and `test/test-public-api.js`; also checked tracked hidden
  files, lockfiles, Git state, and local Node/npm versions.
- Confirmed a zero-runtime-dependency CommonJS Node.js library with an explicit
  ESM wrapper, 27 standard-library test suites, separate browser/type checks,
  hand-authored documentation, and no configured linter or formatter.
- Modified `AGENTS.md` and this tracked progress file. Filled project facts and
  added conventions for module boundaries, exports, tests, security validation,
  and the package's server-rendering boundary. No runtime, API, dependency,
  generated-file, or changelog changes.
- Baseline `npm.cmd test` completed with exit code 0 on Node 26.13.1. The project
  declares Node `>=18.0.0`; no lockfile or tracked GitHub workflow/policy files
  are present. Remote branch protection remains unverified.
- Final `git diff --check` passed and the complete diff was reviewed. A second
  `npm.cmd test` run reported `All 27 automated suites passed.` with exit 0.
  No behavior tests were added or updated for this documentation-only task.

## 2026-12-26 — Full project review

- Objective: review the entire project for actionable correctness, compatibility,
  security, and test gaps without changing implementation.
- Status: complete. Inspected all production modules in `lib/`, package entry
  points and exports, public declarations, registered tests, project
  documentation, and relevant examples and benchmarks. Existing edits to
  `AGENTS.md` and this log were preserved.
- Verified six actionable findings locally: `.bhtml` `meta(...)` calls a missing
  parser method; document JSON snapshots omit supported head, script, and raw-body
  content; `head.setNonce()` is not applied to generated reactive scripts; nested
  template components ignore registered tags; keyframe compilation consumes
  inherited properties; and TypeScript declares an ESM `responseCache` export that
  does not exist.
- Only this progress log was updated for the review. No runtime, test, type,
  dependency, or changelog files changed. No fixes or persisted regressions were
  added.
- Node 26.13.1: `node test/run-all.js` reported all 27 suites passed, the
  TypeScript declaration check exited 0, and syntax checks for runtime modules and
  entry points exited 0. Each of the six findings was reproduced locally.
  Playwright browser suites were not rerun. Final `git diff --check` passed and
  the review remains read-only.

## 2026-12-26 — Fix the six project review findings

- Objective: fix every finding from the 2026-12-26 full project review.
- Status: complete. Inspected the affected parser, document, CSS, ESM, declaration,
  test, and documentation paths. Existing work in `AGENTS.md` and prior progress
  entries was preserved.
- Template head metadata now uses the existing attribute parser, and nested
  registered components use the configured tag. Document JSON snapshots retain
  raw links, raw head markup, authored inline scripts, and marked raw text/body
  nodes; `callbacks: false` drops restored inline scripts. `Head` nonces now
  consistently protect buffered and streamed generated output. Keyframes enumerate
  own stops, and the ESM named `responseCache` export is a live proxy matching the
  bundled declaration.
- Modified `lib/{builder,css,document,element,shortcuts,template}.js`, `index.mjs`,
  `typescript/index.d.ts`, `test/test-{css,json,module-entry,stream,template}.js`,
  `README.md`, `docs/index.html`, `CHANGELOG.md`, and this log. Added regressions
  for all six findings, `br()` raw snapshot retention, nonce override consistency,
  cache replacement, and the inline-script callback opt-out.
- Serialized output format changed for explicitly raw body nodes: snapshots now
  emit `{ type: 'raw', content }`, which older buildhtml versions do not restore
  as raw markup. Normal text nodes and existing element definitions are unchanged.
- Before production edits, the regressions failed: template 190/2, JSON 60/8, CSS
  169/2, module entry 10/1, and stream 59/1. After the first fix pass, all focused
  suites passed twice. The JSON suite then passed twice at 71/0 after the final
  security assertion.
- Node 26.13.1: every changed JavaScript/ESM file passed `node --check`; `npm test`
  reported all 27 automated suites passed; `npm run test:types` and
  `node test/test-readme-examples.js` exited 0; final `git diff --check` passed.
  `npm run test:browser` was attempted but could not start because the Playwright
  Chromium executable is not installed (`npx playwright install` is required).
- No dependency, package lock, production server, generated release artifact, or
  public API signature changes. The named ESM export now matches the existing
  declaration and CommonJS surface. No commit or push. Real-browser verification
  remains uncompleted in this environment.

## 2026-12-26 — Re-review and follow-up fixes

- Objective: review the pending six-finding fix and repair any introduced
  regressions before completion.
- Status: complete. The read-only follow-up review reproduced four defects:
  lazy streams could mix nonce values, retained ESM cache methods targeted a
  replaced cache, direct/prepared template metadata did not interpolate, and
  `NodeDef.type` excluded serialized element nodes.
- Modified `lib/{document,template}.js`, `index.mjs`, `typescript/index.d.ts`,
  `test/test-{module-entry,stream,template}.js`, `typescript/example.ts`,
  `CHANGELOG.md`, and this log. Existing first-pass files were preserved.
- Added regressions for a nonce changed after stream creation, a destructured
  cache setter retained across policy replacement, direct and prepared dynamic
  metadata, and the runtime `{ type: 'element' }` snapshot shape. The second
  review's four focused cases failed before the fixes.
- Node 26.13.1: every changed JavaScript/ESM file passed syntax checks; the four
  focused suites and declaration check passed twice. The full `npm test` run
  reported all 27 suites passed, `npm run test:types` exited 0, documentation
  examples passed, and `git diff --check` passed.
- Playwright Chromium suites remain unrun because the browser executable is not
  installed. No dependencies were installed, and no runtime or external service
  was contacted. No commit or push.

## 2026-12-26 — Final pending-patch review

- Objective: review the complete pending patch without modifying production code.
- Status: complete, with two actionable findings. The raw-markup marker currently
  boxes body and child strings, changing the public `Element.children` and
  `Document.body` value types despite declarations that promise primitive
  strings. The new serialized raw-node branches also return before the common
  `if` condition, so `{ type: 'raw', if: false }` is emitted.
- Both findings were reproduced locally. `typeof doc.body[0]` became `object`
  after `doc.raw('<b>x</b>')`, strict equality to the authored string was false,
  and `build({ type: 'raw', content: '<b>VISIBLE</b>', if: false })` rendered the
  gated markup. Production code was not changed.
- Existing validation remains green: `npm.cmd test` reports all 27 suites passed,
  `npm.cmd run test:types` exits 0, and `git diff --check` passes. Focused
  raw-node probes confirmed the regressions. Browser suites were not run.

## 2026-12-26 — Fix primitive raw-node and conditional regressions

- Objective: preserve the public primitive-string tree contract while retaining
  raw-markup snapshot fidelity, and make serialized raw/text nodes honor `if`.
- Status: complete. Raw markup is now stored as a primitive string. Private
  WeakMap metadata records its array position and follows insertion, removal,
  movement, replacement, cloning, clearing, and element-pool reuse. `Element` and
  document `build()` paths apply `if` before serialized raw/text shortcuts.
- Modified `lib/{builder,document,element,pools}.js`, `test/test-json.js`,
  `CHANGELOG.md`, and this log. Added regressions for public primitive identity,
  identical raw/text occurrence disambiguation, nested and top-level conditions,
  insertion shifts, document-level movement, and clone preservation.
- Node 26.13.1: changed JavaScript syntax checks passed. The expanded JSON suite
  passed twice at 88/0; the full `npm test` run reported all 27 suites passed;
  `npm run test:types` and documentation examples exited 0; `git diff --check`
  passed. No browser suites were run because the Playwright Chromium executable
  remains unavailable. No dependencies or public signatures changed.

## 2026-12-26 — Full project bug audit

- Objective: review the committed project for high-confidence bugs after the raw
  node fixes, without changing production code.
- Status: complete, with eight actionable findings. Public direct mutations can
  stale raw-index metadata; fractional `insertAt()` indexes are shifted using
  different coercion than `splice()`; class/bundle compilation mistakes
  entity-only raw markup for text; live-list client rebuilds discard `text` when
  `html` is also present; live-list primitive children crash instead of rendering;
  client CSS compilation consumes polluted prototypes; `.bhtml` child content
  order moves text/raw HTML before elements; and replacement strings containing
  `$` tokens corrupt state-target IDs.
- Reviewed the production runtime, entry points, declarations, registered test
  structure, and relevant documentation at commit `1467edd`. All eight findings
  were reproduced with read-only local probes or generated-runtime checks.
- `npm test` reported all 27 registered suites passed and `npm run test:types`
  exited 0. `git diff --check` passed. Browser suites were unavailable because
  the Playwright Chromium executable is not installed; browser-facing results
  were verified from generated code and isolated runtime probes.
- No production, test, type, dependency, or changelog files changed during this
  review. This progress entry is the only worktree change.

## 2026-12-26 — Fix all full-audit findings

- Objective: fix the eight bugs reproduced by the 2026-12-26 full project audit.
- Status: complete. Public body/child arrays are mutation-aware proxies that keep
  raw-markup positions synchronized through direct assignment, standard array
  mutators, tree operations, cloning, clearing, and pooling. Fractional insertion
  uses splice-compatible integer coercion. Class compilation uses the explicit
  raw marker instead of inferring markup from `<`.
- Live-list SSR/client builders now share primitive-child behavior and append
  `text`, raw `html`, and child nodes in the same order. Generated CSS compiles
  own declarations only. Template text/raw nodes remain in authored order.
  `bindState()` replacements containing `$` are inserted literally. The public
  `NodeDef.children` type accepts string, number, and boolean children.
- Modified `lib/{compiler,css,element,live,renderer,template}.js`,
  `typescript/{example.ts,index.d.ts}`, `test/test-{bindings,compile,css,json,template}.js`,
  `CHANGELOG.md`, and this log. Added focused regressions for all eight findings.
  Before production edits, the regressions failed in JSON, compiler, bindings,
  CSS, template, and declaration checks as recorded by the failed focused runs.
- Node 26.13.1: affected JavaScript/ESM syntax checks passed; focused suites passed
  twice, including 100 JSON assertions and the expanded live-list, template, CSS,
  compiler, and type regressions. Full `npm test` reported all 27 suites passed,
  `npm run test:types` and documentation examples exited 0, and `git diff --check`
  passed. Playwright browser execution remains unavailable because Chromium is
  not installed.
- No dependency, package lock, production API signature, or generated release
  artifact changed. `NodeDef.children` is a compatible type widening, and the
  public arrays remain real JavaScript Arrays (`Array.isArray(...) === true`).
  No commit or push.

## 2026-12-26 — Extensive verification matrix

- Objective: run repeated automated, type, security, fuzz, packaging, browser,
  and performance checks on the pending work.
- Status: complete within the available environment. Worktree was clean at start
  of the matrix aside from the pending audit-fix patch; no source changes were
  made during the runs. Final `git diff --check` passed.
- Node 26.13.1 / npm 11.20.0 Windows x64. `npm test` passed three consecutive
  runs with all 27 suites each. `npm run test:types` passed twice, and the
  documentation/example suite passed. The fuzz suite passed once with 20,000
  iterations, then three seeded runs of 10,000 iterations each (seeds
  1304699241, 8675309, and 42424242).
- Three stress rounds passed for `test-security.js` (700 assertions per round),
  `test-compile.js`, `test-stream.js` (62 assertions per round), and
  `test-module-entry.js` (11 assertions per round). `npm pack --dry-run` exited 0
  without creating a release artifact.
- All declared benchmarks exited 0: render, runtime size, scaling, and
  dashboard HTTP. The 10,000-row dashboard run used 48 requests per mode and
  concurrency 8 with zero HTTP errors; buffered, retained/unretained streams,
  warm cache, shared miss, and both slow-client modes completed.
- `npm run test:browser` could not start because the Playwright Chromium
  executable is not installed. No browser binary or dependency was downloaded.
  Browser validation remains the only uncompleted stage.
