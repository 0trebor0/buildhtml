# @trebor/buildhtml

**Server-rendered HTML for Node.js with optional compiled reactivity. No JSX, build step, or runtime dependencies.**

Build a page in Node.js, then render it as HTML, compile it to a browser class,
or export it as an HTML, CSS, and JavaScript bundle. When a rendered page uses
reactive state or browser callbacks, buildhtml generates the JavaScript it needs.

[Tutorial](https://0trebor0.github.io/buildhtml/docs/#tut-the-mental-model) · [Complete guide and API reference](https://0trebor0.github.io/buildhtml/docs/) · [Examples](https://github.com/0trebor0/buildhtml/tree/main/example) · [Report an issue](https://github.com/0trebor0/buildhtml/issues)

## Install

```bash
npm install @trebor/buildhtml
```

Node.js 18+. Works from both CommonJS and ESM.

## A static page

```javascript
const { page } = require('@trebor/buildhtml');

const doc = page('Hello');
doc.h1('Hello world');
doc.p('Rendered on the server.');

console.log(doc.render());
```

461 bytes of HTML, and **zero `<script>` tags**.

## A reactive page

```javascript
const { page } = require('@trebor/buildhtml');

const doc = page('Counter');
doc.states({ count: 0 });

doc.h1().bind('count', (count) => `Count: ${count}`);
doc.button('+1').onClick(function () {
  State.count++;
});

console.log(doc.render());
```

The `onClick` callback is written in your server file but runs in the browser. Assigning to `State.count` updates every binding watching `count`.

## What actually gets sent to the browser

```text
your server JS  →  buildhtml  →  complete HTML  +  optional generated browser JS
```

There is no runtime library to load. Every byte of browser JavaScript is generated per page, from the features that page uses:

| Page | HTML | Browser JS |
|---|---:|---:|
| The static page above | 461 B | **0 B** |
| The counter above | ~5.0 KB | ~4.5 KB |

With `render()` and HTML output from `compile()`, a static page stays static.
Reactive APIs such as `.states()`, `.bind()`, or `.onClick()` add generated code.
`saveBundle()` always emits a browser module because the module mounts the page.

To pass mounted elements directly to an external class, keep the BuildHTML
elements and supply them in constructor argument order:

```javascript
const message = doc.p('Waiting');
const button = doc.button('Mark ready');
doc.saveBundle('public', {
  controller: {
    module: './status-panel.js',
    export: 'StatusPanel',
    elements: [message, button],
  },
});
```

The generated module imports `StatusPanel` and constructs it with the two DOM
elements after mount. The class can add a listener to `button` and update
`message.textContent` directly. No element IDs are needed. The same option works
with `compile({ output: 'class', controller })`. Omit `export` for a default
export. Serve the external module separately, with relative imports resolved
from the generated JavaScript file. Use a different path from the generated
bundle files. Pass authored HTML elements mounted by the
page. If initialization removes a requested element from the mount target,
mount fails and cleans up the page. Template contents, raw HTML and foreign
trees do not supply controller references.
Destroying the page also removes controller elements moved elsewhere within
the mount target.

## Why you might use it

- **Static HTML can ship without JavaScript.** Use `render()` or HTML compilation for static pages that need no browser scripts.
- **Reactive pages ship only what they use.** No framework bundle; the code is generated per page.
- **No build step.** No JSX, no bundler, no transpiler. It's a Node library.
- **Zero runtime dependencies.** One package, nothing transitive.
- **Safe-by-default rendering.** Text and attributes are escaped, URLs sanitized, and inline `on*` attributes are never emitted. Your application still owns its own CSP, authentication, and input validation.

## At a glance

| | |
|---|---|
| Runtime dependencies | none |
| Module formats | CommonJS and ESM, plus six subpath exports |
| TypeScript | declarations bundled (`typescript/*.d.ts`) |
| Node.js | 18+; CI runs 18, 20, 22, 24 |
| Testing | 27 suites, 4 Playwright browser suites, 31 fuzz properties |
| Escaping | text, attributes, CSS values, and JSON context |
| CSP | nonce support for generated `<script>`/`<style>`; no inline `on*` attributes |
| Client runtime | generated per page; static HTML rendering needs no generated JS |
| npm provenance | 1.2.5 yes; 2.0.0 no (published manually) |

## How reactivity works

This is the part that surprises people, so here it is directly.

**Callbacks are serialized as source text.** buildhtml calls `Function.prototype.toString()` on your callback and embeds the resulting source in the page. It never sends the closure.

**That means they capture nothing from your server scope.** A callback can use `State`, its own parameters and locals, and standard browser globals. It cannot see variables from the surrounding server file — those names simply aren't defined in the browser. `doc.validate()` catches this before you ship, reporting `W_CALLBACK_CAPTURE` with the offending variable names.

**So server secrets don't leak through callbacks.** Closing over `const apiKey = …` embeds the *identifier* `apiKey`, never its value; the code then fails in the browser and `validate()` warns. Event handlers must be functions — passing a string is rejected — so you can't accidentally interpolate a secret into one either. The channel that *does* serialize server values is `doc.states({ … })`: those values are written into the page as data, so treat state as public and keep secrets out of it.

**No `eval`, no `new Function`.** Neither appears in the generated output. A callback whose source contains `eval(`, `Function(`, `document.cookie`, `.innerHTML =`, or a `</script>` sequence is refused: the handler is dropped and an error logged rather than emitted, so the page renders without it. Every source is also parsed with `node:vm`, so invalid syntax is caught before it can reach a page. Text that merely *looks* like a script close is escaped, and generated `<script>` tags stay balanced.

**HTML rendering embeds the reactive runtime in a `<script>`** with the page's state and bindings. A response nonce can be applied to generated script and style tags. Bundle exports use an external module and stylesheet.

Each page carries its own generated runtime. A static host can cache the
exported assets with normal HTTP cache headers.

→ [Reactive state and events](#reactive-state-and-events) · [Security](#security) · [Full guide](https://0trebor0.github.io/buildhtml/docs/)

## Quick navigation

- [Create pages and elements](#create-pages-and-elements)
- [Compile HTML or a browser class](#compile-html-or-a-browser-class)
- [Write HTML, CSS, and JavaScript files automatically](#write-html-css-and-javascript-files-automatically)
- [Run the new-feature walkthrough](#run-the-new-feature-walkthrough)
- [Serve HTML with Express](#serve-html-with-express)
- [Generate static files](#generate-static-files)
- [Accessible form fields](#accessible-form-fields)
- [Reactive state and events](#reactive-state-and-events)
- [Client-side fetch](#client-side-fetch)
- [Components](#components)
- [Declarative builder and JSON](#declarative-builder-and-json)
- [Templates](#bhtml-templates)
- [Reactive lists](#reactive-lists)
- [SPA routing](#spa-routing)
- [Export the navigation examples](#export-the-navigation-examples)
- [Complete dashboard example](#complete-dashboard-example)
- [Server-validated account form](#server-validated-account-form)
- [Streaming and caching](#streaming-and-caching)
- [Security](#security)
- [Common mistakes](#common-mistakes)
- [API overview](#api-overview)
- [Higher-level helpers](#higher-level-helpers)
- [Full documentation](#full-documentation)

## Create pages and elements

Use `page()` for sensible defaults:

```javascript
const { page } = require('@trebor/buildhtml');

const doc = page('Dashboard', {
  lang: 'en',
  nonce: 'request-csp-nonce'
});

doc.header((header) => {
  header.h1('Dashboard');
  header.nav()
    .a('/', 'Home')
    .a('/reports', 'Reports');
});

doc.main((main) => {
  main.h2('Today');
  main.p('Everything here is escaped automatically.');
});

const html = doc.render();
```

Use `new Document()` when you want to configure the document manually:

```javascript
const { Document } = require('@trebor/buildhtml');

const doc = new Document();
doc.title('Custom setup').viewport().resetCss().lang('en');
```

### Class-based pages

Extend `Document` to define a page as a class. Call `super()` before using the
inherited page-building methods:

```javascript
import { Document } from '@trebor/buildhtml';

class HomePage extends Document {
  constructor() {
    super();
    this.title('Home');
    this.h1('Hello world');
    this.p('Built with a JavaScript class.');
  }
}

const html = new HomePage().render();
```

Use this import in an `.mjs` file or a project with `"type": "module"`. CommonJS
users can replace it with `const { Document } = require('@trebor/buildhtml');`.
Pass document options to `super(options)` when needed. Each instance owns its
page tree; create a fresh instance for each render because a successful
`render()` consumes that tree. This pattern uses the existing `Document` API.

### Compile HTML or a browser class

Build once, then choose an output without consuming the document:

```javascript
const { Document } = require('@trebor/buildhtml');

const doc = new Document();
doc.title('Home');
doc.states({ count: 0 });
doc.h1('Hello world');
doc.span().bind('count');
doc.button('+1').onClick(function () { State.count++; });

const html = doc.compile({ output: 'html' });
const javascript = doc.compile({ output: 'class', className: 'HomePage' });
```

`compile()` defaults to HTML. Both targets preserve the source tree, bypass the
response cache, and leave `output()` unchanged. Existing `render()` still consumes
the tree. Compile before calling `render()`.

Save `javascript` as `home-page.js` and serve it as an ES module. In the browser:

```javascript
import { HomePage } from './home-page.js';

const page = new HomePage();
page.mount(document.getElementById('app'));

const note = page.createElement('p');
note.textContent = 'Created with native DOM methods.';
page.root.appendChild(note);

// page.createElement(note) returns that same DOM node.
// Call page.destroy() when removing the page.
```

The generated module has no package imports, `eval`, or `new Function`. Ordinary
content uses `createElement`, `createTextNode`, `setAttribute`, and `appendChild`.
Explicit raw HTML paths use a template fragment; script elements in those
fragments are refused at mount time.

Mounting appends the authored nodes directly to `page.root`, the supplied target,
and preserves existing children. Standalone mounts leave host HTML/body attributes
and metadata alone. Bindings, events, computed text, live lists, views, local portals
and lifecycle hooks use independent `page.state`. `State`, `window.State` and
supported document lookups in serialized callbacks refer to the instance. Callback
closure restrictions still apply.

Generated styles, including `cssVars()`, go into the owner document's head and
follow its normal cascade. Use distinct IDs across instances when host selectors
or ID references must distinguish them. For content mounted inside an existing
shadow tree, provide its styling within that tree.

Scoped lookups include `getElementById`, `querySelector(All)`,
`getElementsByTagName(NS)`, `getElementsByClassName`, and `contains`.
Tag/class collections remain live; `document.defaultView` returns the scoped
window. Browser constructors retain their native identity, static methods and
prototypes. Native `<template>` children are placed in the template's `.content`.
The callback's `document.body` is the mount target. Document listeners attach to
that target and can receive events from other content inside it. Other document APIs
can refer to the host document.

`destroy()` runs lifecycle cleanup, disposes watchers/listeners, and removes owned
nodes and styles. It is safe to call twice. Call it before mounting that instance
again; remounting resets its state. Use the cleanup function returned by `onMount()`
for timers and manually managed resources, including nodes you append directly to
the shared target.

For a nonce-based host CSP, use `new HomePage({ nonce: 'host-response-nonce' })`.
The generated class uses this nonce for its styles, including later list styles;
it does not embed the server document's nonce. The host must allow the module URL.

Class names default to `GeneratedPage` and must be valid ASCII JavaScript class
identifiers. Standalone class output rejects URL routers, authored `inlineScript`,
body script elements, external head resources, `rawHead`, native SVG/MathML trees,
and arbitrary `:root` selectors. Use HTML compilation or `saveBundle()` for those
features. Generated classes require Proxy and abortable event listeners.

#### Write HTML, CSS, and JavaScript files automatically

Use `saveBundle()` to create the HTML entry point, stylesheet, and JavaScript
module in one call:

```javascript
const { Document } = require('@trebor/buildhtml');

const doc = new Document();
doc.title('Home').states({ count: 0 });
doc.h1('Hello world');
doc.p().bind('count', count => `Count: ${count}`);
doc.button('+1').onClick(function () { State.count++; });

doc.saveBundle('public/index.html', { className: 'HomePage' });
```

This creates missing parent directories and writes:

```text
public/
  index.html
  index.css
  index.js
```

The HTML links `./index.css` in its head and loads `./index.js` as a module. The module
contains the generated class and mounts it automatically; no handwritten host or
bootstrap is needed. Serve the folder over HTTP with a JavaScript MIME type for
`.js` files and `text/css` for `.css` files. Browser module loading requires HTTP.

To choose the directory and name the output files:

```javascript
doc.saveBundle('public', { className: 'HomePage', filename: 'name' });
// Writes public/name.html, public/name.css, and public/name.js.
```

`filename` is an optional filename stem, without path components or a `.html` or
`.js` extension. Invalid filename characters, trailing dots/spaces and reserved
Windows device names are rejected before writing. It replaces all output stems;
`className` controls the JavaScript export name. Without `filename`, a directory
destination uses `index.html`, `index.css`, and `index.js`. An explicit `.html` path uses its
own stem unless `filename` is supplied. Existing directories can contain dots.
When creating a new dotted directory, end its name with a separator, as in
`public.v2/`.
All files use UTF-8, and the HTML and stylesheet declare UTF-8. The source
document's charset stays unchanged. Use UTF-8 if your server sends an explicit
charset header for either file.
`className` is optional and defaults to `GeneratedPage`. The method
returns the document, preserves its tree, leaves `output()` unchanged, and
replaces existing output files. The exporter stages each file before replacing
any output. If a replacement fails, the exporter restores the
previous files and removes any newly published file that had no predecessor.
Exports to the same stem cannot run concurrently. If rollback itself fails, the
error reports the staging directory containing any remaining backups.

Publishing uses separate filesystem renames, so readers can observe an intermediate
state during publication. If the process is interrupted, check for retained
backups in the `.buildhtml-bundle-*` directory before removing it and retrying.
An existing symbolic link at an output path is replaced by the new file.

The exported HTML preserves stylesheets (`addLink()`), icons (`favicon()`),
head scripts (`addScript()`), and trusted `rawHead()` markup. Head CSS precedes
raw-head style markup, and generated element rules follow it. When both sets of
rules need to sit on opposite sides of a raw-head stylesheet, the export adds
a same-stem `.buildhtml-elements.css` file and links it after the raw markup.
When a later build no longer needs that stylesheet, it removes the previous
bundle's generated linked copy. A commented-out link leaves the file in place.
The `.buildhtml-elements` stem suffix is reserved. Serve this stylesheet with
the other assets. Explicit `<style>` tags passed through `rawHead()` keep their
markup. Inline `style()` attributes stay on the element, and the browser runtime
handles styles it creates after load. After the module mounts the page and
initializes its bindings, each `inlineScript()` block runs as a separate classic
script in registration order. These scripts use the real page globals and DOM.
Serialized callbacks continue to use the instance's reactive `State`. Serve the
referenced resources alongside the bundle or supply URLs that resolve from the
exported document. Put `<base href>` in its own `rawHead()` call before raw scripts
or styles. Leading comments and metadata, including any preceding CSP meta tag, keep their
order when the base is emitted before relative resource links. For example, with
`<base href="/assets/">`, serve the generated assets under `/assets/`. Your CSP must
allow any authored scripts and styles it uses.

Bundles support `hashRouter()` and `historyRouter()`. Hash routes work from the
exported page URL. Both routers initialize their route state, including on HTML
pages with no declared state or bindings. Same-tab fragment links stay on the
current page when it has an asset base. For History routes, configure the host to serve the same
exported HTML for application URLs after API and static asset routes have been
handled. Use a stable base URL for assets so the generated module loads from
nested routes. For example, serve `index.js` and `index.css` under `/assets/` and add
`doc.rawHead('<base href="/assets/">')`. Use application-absolute links such as
`/app/users/42` for History navigation when the asset base differs from the app.

Bundles support authored `:root` CSS and native SVG and MathML trees. Use the
lowercase HTML spellings when building SVG names with uppercase letters in their
DOM spelling, such as `viewbox`, `lineargradient`, and `foreignobject`. The
browser restores the canonical names and namespaces.

For executable body scripts, create an HTML element with `create('script')` and
use `.text(source)` or `.attr('src', url)`. After mounting and initializing the
page, the bundle activates the scripts at their authored positions in tree order.
Lifecycle hooks and `load`/`error` listeners stay attached to the script element.
Executable code comes from the authored script source rather than reactive text.
It waits for external scripts without `async` before continuing to the next script
or `inlineScript()` block. Inline modules and `async` external scripts can finish
later. This runs after parsing, so parser-time behavior such as `document.write()`
and parser-deferred scheduling is unavailable. Data blocks and scripts inside
templates stay inert. Embedded scripts in raw HTML, SVG, and MathML are refused.
`save(path)` remains the rendered-HTML writer. Static bundles refuse document
response nonces because those cannot be safely reused across responses. Use the
manual `compile()`/mount workflow for a host that supplies fresh CSP nonces.
The HTML host preserves the source HTML/body attributes, title and meta tags. The
module mounts authored nodes directly in `#app`. Reserve `app` for the mount target
when choosing IDs for the exported page.

To generate the files from the walkthrough without writing your own Node script:

```bash
node example/compilation.js --build public/index.html
```

This command exports the files and exits; serve the resulting folder with your
static HTTP server. It does not start the walkthrough server.

#### Run the new-feature walkthrough

From this repository's root, run:

```bash
node example/compilation.js
```

No dependency installation or generated files are needed for this example. These
instructions describe the current checkout; publishing an npm release is a
separate step. The complete source is [example/compilation.js](example/compilation.js).
When copying it into an installed-package application, replace `require('..')`
with `require('@trebor/buildhtml')` and use a package build containing `compile()`.

1. Open [http://127.0.0.1:3006/](http://127.0.0.1:3006/). Node serves a small host
   page and the generated `CounterPage` module with a JavaScript content type.
2. Change **Your name**, then click **+1**. `bindInput()` synchronizes the name;
   `bind()` displays state; `computed()` updates the doubled count.
3. Open **Tasks** and click **Done**. `liveList(..., { key: 'id' })` updates the
   existing row. `views()` switches panels inside the instance and retains state.
4. Click **Destroy**, then **Mount**. Owned DOM, listeners and watchers are
   removed, and remounting starts with the original state. Host controls remain.
5. Open [http://127.0.0.1:3006/server](http://127.0.0.1:3006/server) to run the
   same definition as a complete HTML document. Inspect
   [the generated module](http://127.0.0.1:3006/counter-page.js) to see class output.

`CounterDocument` is the Node class extending `Document`; `CounterPage` is its
generated standalone browser class. The server calls both `compile()` targets
before the source is consumed. The browser module imports no buildhtml package.
To inspect the mounted example in the browser console:

```javascript
window.examplePage.state.count = 5;
window.examplePage.root.querySelector('#count').textContent; // 'Count: 5'
```

The generated instance API is:

| API | Use |
|---|---|
| `new CounterPage({ nonce? })` | Create an instance; provide the host response nonce when CSP requires it |
| `instance.mount(target)` | Mount into an `Element` or `ShadowRoot`; returns the instance |
| `instance.state` | Read or mutate reactive state after mounting; state values are browser-visible |
| `instance.root` | The supplied mount target; becomes `null` on destroy |
| `instance.createElement(tagNameOrNode)` | After mounting, create or reuse a native node; it is not appended automatically |
| `parent.appendChild(node)` | Insert or move the returned native node |
| `instance.destroy()` | Run lifecycle cleanup and remove owned DOM/styles/listeners; safe to repeat |

Use `onMount()`'s returned cleanup for timers or manually managed resources.
Scoped document/window listeners preserve caller-provided `AbortSignal`
cancellation and are also removed when the instance is destroyed.
This applies to native `document.addEventListener`/`window.addEventListener`
inside generated callbacks; builder `on()` options are unchanged.

**Routing:** `/server` is an ordinary Node HTTP endpoint in the example. HTML
output and file bundles support the existing [hash/history routing APIs](#spa-routing).
Standalone class compilation supports panel `views()`. The
`Router.route()`/`Router.compile()` API discussed as a possible extension is not
implemented or exported. When using standalone classes for multiple URLs, the
host application owns navigation and switches between instances.

If imports fail, use the HTTP example instead of opening files with `file://`,
and check that the module response has a JavaScript content type. Query
`instance.root` to inspect the target's children. Keep server variables out of serialized callbacks;
call `doc.validate()` before compilation to check for captured identifiers.

### Document options

| Option | Type | Default | Purpose |
|--------|------|---------|---------|
| `lang` | string | `'en'` | Root HTML language when using `page()` |
| `viewport` | boolean | `true` | Set false to omit the viewport meta added by `page()` |
| `resetCss` | boolean | `true` | Set false to omit the reset added by `page()` |
| `nonce` | string | none | CSP nonce for generated inline scripts and styles |
| `cache` | boolean | `false` | Enables document render caching |
| `cacheKey` | string | none | Required stable key when document caching is enabled |

A nonce and the response cache are mutually exclusive: when `nonce` is set,
`render()` neither reads nor writes the cache, and development mode warns that
the `cacheKey` was ignored. A nonce is single-use — serving a cached page would
hand a later request the earlier request's nonce, which no longer matches the CSP
header sent with it. The nonce is deliberately **not** folded into the cache key:
a fresh nonce per response would mean a fresh key per response, storing one entry
per request and never hitting. This matches what the middleware already does when
you pass `options.nonce`.

### Document and Element capabilities

Both objects expose tag shortcuts, but they have different jobs:

| Capability | `Document` | `Element` | Notes |
|------------|:----------:|:---------:|-------|
| Tag shortcuts | Yes | Yes | Creates a body element or a nested child |
| `create(tag)` | Yes | Yes | Creates a body element or a nested child and returns it |
| `build(definition)` | Yes | Yes | Builds into the document body or the element's children |
| `child(tag)` | Yes | Yes | Alias for body creation on a document and nested creation on an element |
| Metadata and global CSS | Yes | No | Head and page-wide configuration |
| `states(initialValues)` | Yes | No | Declares browser state for the page |
| Element attributes and bindings | No | Yes | Configures the returned element |

### Create any HTML element

`create(tag)` accepts a tag name and returns an `Element`. On a `Document`, the new element is added to the body. On an existing `Element`, it becomes a nested child:

```javascript
const { Document } = require('@trebor/buildhtml');

const doc = new Document();
const card = doc.create('section')
  .id('account-card')
  .addClass('card')
  .css({ padding: '20px' });

card.create('h2').text('Account');
card.create('custom-status')
  .attr('role', 'status')
  .text('Ready');

const html = doc.render();
```

Creation aliases:

| Call | Where content is added | Returns |
|------|------------------------|---------|
| `doc.create(tag)` | Document body | `Element` |
| `doc.createElement(tag)` | Document body | `Element` — *deprecated, use `doc.create(tag)`* |
| `doc.child(tag)` | Document body | `Element` — *deprecated, use `doc.create(tag)`* |
| `element.create(tag)` | Inside that element | `Element` |
| `element.child(tag)` | Inside that element | `Element` |

`create()` itself does not contain a separate set of methods. It returns the same chainable `Element` used by shortcuts such as `div()` and `h1()`. Common methods on that returned element include:

| Purpose | Methods |
|---------|---------|
| Content | `text`, `html`, `append`, `appendUnsafe`, `empty` |
| Identity and attributes | `id`, `attr`, `setAttrs`, `data`, `aria` |
| Classes | `addClass`, `removeClass`, `toggleClass`, `classIf`, `classMap` |
| Styling | `css`, `style`, `hover`, `focusCss`, `media`, `transition`, `animate` |
| Nested content | `create`, `child`, `build`, tag shortcuts, form and layout helpers |
| Events | `on`, `onClick`, `onInput`, `onChange`, `onSubmit` and other event shortcuts |
| Reactive state | `bind`, `bindShow`, `bindClass`, `bindAttr`, `bindStyle`, `bindInput` |
| Lifecycle | `onMount`, `onUpdate`, `onDestroy` |
| Tree operations | `before`, `after`, `wrap`, `remove`, `replaceWith`, `clone`, `find`, `findAll` |

Use a tag shortcut when its name is known, such as `doc.h1('Title')`. Use `create(tag)` for dynamic tags, custom elements, or tags without a shortcut. Ordinary text should use `text()` because it escapes content; only pass trusted HTML to `html()` or `appendUnsafe()`.

### Familiar element API

```javascript
const card = doc.section()
  .id('welcome')
  .addClass('card', 'featured')
  .data({ userId: 42 })
  .aria({ label: 'Welcome card' })
  .css({
    padding: '20px',
    borderRadius: '12px',
    backgroundColor: '#0f172a',
    color: '#f8fafc'
  });

card.h2('Welcome');
card.p('Compose elements using normal JavaScript.');
card.a('/start', 'Get started').addClass('button');
```

Shortcuts include semantic tags, headings, forms, tables, lists, media, and layout helpers. Most methods are chainable.

## Serve HTML with Express

```javascript
const express = require('express');
const { page } = require('@trebor/buildhtml');

const app = express();

app.get('/', (req, res) => {
  const doc = page('Home');
  doc.h1('Welcome');
  doc.p('Built for this request.');

  res.type('html').send(doc.render());
});

app.listen(3000);
```

You can also use Node's native HTTP server, Fastify, Hono, Bun, or any server that can send an HTML string.

## Generate static files

Build pages once during startup and serve them as normal static assets:

```javascript
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { page } = require('@trebor/buildhtml');

const publicDir = path.join(__dirname, 'public');
const doc = page('Home');

doc.h1('Generated at server startup');
doc.p('This file can be served without rendering it again.');

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'index.html'), doc.render());

const app = express();
app.use(express.static(publicDir));
app.listen(3000);
```

Generate once when every visitor receives the same page. Render per request when the result depends on authentication, locale, request data, or permissions.

For a larger server, keep HTTP responsibilities separate from page construction:

```text
project/
|-- server.js          # HTTP routes, headers, authentication, responses
|-- ui/
|   |-- dashboard.js   # Page construction
|   |-- components.js  # Reusable server components
|   `-- styles.js      # Theme and shared styles
|-- routes/
|   `-- api.js         # JSON endpoints
|-- public/            # Static assets
`-- tests/             # Render, HTTP, and browser tests
```

BuildHTML constructs UI output; authentication, authorization, request validation, headers, persistence, and API routing remain server responsibilities.

## Accessible form fields

`field(label, options?)` creates a labelled input with a unique ID and returns every useful element:

```javascript
doc.states({ email: '' });

const { group, label, input } = doc.field('Email', {
  type: 'email',
  name: 'email',
  bind: 'email',
  attrs: { autocomplete: 'email', required: true }
});

group.addClass('account-field');
label.addClass('field-label');
input.placeholder('you@example.com');
```

| Option | Type | Purpose |
|--------|------|---------|
| `type` | string | Input type; omitted from the markup when not given |
| `id` | string | Explicit input and label target ID; otherwise generated uniquely |
| `name` | string | Submitted form name |
| `bind` | state key | Adds two-way state binding |
| `groupClass` | string | Wrapper class; no class is added when not given |
| `attrs` | object | Additional input attributes |

`attrs` takes any attribute, including ones that also have a chained setter. Both routes work, so pick whichever reads better:

```javascript
// Everything up front, in the options object.
form.field('Email address', {
  type: 'email',
  name: 'email',
  attrs: { placeholder: 'Type Email', autocomplete: 'email' }
});

// Or set them on the returned input.
const email = form.field('Email address', { type: 'email', name: 'email' });
email.input.placeholder('Type Email').autocomplete('email');
```

The two are equivalent in the browser but not byte-identical, which matters only if you diff rendered HTML against a fixture:

- Attributes from `attrs` are applied before `name`, so they appear earlier in the tag.
- Boolean attributes serialize differently. `attrs: { required: true }` emits `required="true"`, while `.required()` emits `required="required"`. Both are true for a browser.

Multiple fields may bind to the same state key without sharing an HTML ID. Run `doc.validate()` before rendering to catch any explicitly duplicated IDs.

The form and layout helpers build structure only. They add no class, style, or attribute you did not pass — no `form-group` wrapper class, no default `gap`, container width, or divider colour — so nothing collides with your stylesheet. The one exception is the generated ID pairing each `<label for>` with its input, which the markup cannot express without it. Style the elements these helpers return with `addClass()` or `css()`.

## Reactive state and events

Define JSON-serializable state on the document:

```javascript
doc.states({
  name: '',
  open: false,
  progress: 25,
  user: { profile: { name: 'Grace' } },
  tasks: []
});
```

"JSON-serializable" is enforced, not just advised. A value that cannot survive `JSON.stringify` — a circular structure, a `BigInt` — is refused by `state()`, `states()` and `Element.state()` at the call site rather than at render time. The key is left unset, the page still renders, and the failure is retained as an `E_CALLBACK_REGISTRATION` error on `validate()` naming the key. Each key in `states()` is judged on its own, so one bad value does not cost you the rest of the object.

Bind elements to that state:

```javascript
doc.input('text').bindInput('name');
doc.p().bind('name', (name) => `Hello ${name || 'stranger'}`);

doc.button('Toggle').onClick(function () {
  State.open = !State.open;
});

doc.section('Visible panel').bindShow('open');
doc.div().bindStyle('progress', (value) => ({
  width: value + '%'
}));
```

Nested objects and arrays are reactive:

```javascript
doc.button('Update profile').onClick(function () {
  State.user.profile.name = 'Ada';
});

doc.button('Add task').onClick(function () {
  State.tasks.push({ title: 'Ship it', done: false });
});
```

### Computed text

Use `computed()` when text depends on several state keys:

```javascript
doc.states({ price: 10, quantity: 3 });
doc.span().computed(function () {
  return State.price * State.quantity;
});
```

The callback runs in the browser initially and again when a `State` root key it
reads changes, including mutations inside nested objects or arrays. Dependencies
are refreshed after every call, so conditional calculations watch only the keys
they currently read. Keep calculations synchronous and free of state writes.
Errors go to the existing client error reporter; the previous text remains and
a later dependency change can retry. Watchers stop when the element is removed.
The existing callback argument containing per-element state remains available;
reactive dependency tracking uses reads through the `State` global.

### Binding parameters

| Method | Parameters | Result |
|--------|------------|--------|
| `bind(key, fn?)` | `(value, State)` callback | Updates text content |
| `bindShow(key, fn?)` | `(value, State)` callback | Shows or hides the element |
| `bindClass(key, fn)` | `(value, State)` callback | Sets a computed class |
| `bindAttr(key, name, fn)` | `(value, State)` callback | Sets or removes an attribute |
| `bindStyle(key, fn)` | `(value, State)` callback | Applies returned CSS rules |
| `bindProp(key, name, fn?)` | `(value, State)` callback | Assigns a DOM property (restricted list, see below) |
| `bindInput(key)` | state key | Two-way input value binding |
| `on(event, fn, context?, options?)` | browser event callback | Adds an event listener |

`on()` and every `on<Event>()` shorthand take an optional fourth argument:

```javascript
doc.div().onScroll(function () { State.y = window.scrollY; }, undefined, { passive: true });
doc.form().onSubmit(function () { State.sent = true; }, undefined, { preventDefault: true });
```

| Option | Effect |
|--------|--------|
| `once` | Removes the listener after it fires once |
| `passive` | Promises never to call `preventDefault()`. Set it on `scroll`, `wheel` and `touch*` — browsers warn when a listener on those is not passive |
| `capture` | Fires during the capture phase |
| `preventDefault` | Calls `event.preventDefault()` before your handler |
| `stopPropagation` | Calls `event.stopPropagation()` before your handler |

Unknown keys are ignored and values are coerced to booleans, so nothing a caller passes is written into the page as code. Omitting the argument compiles exactly the output it always did.

`bindProp()` accepts a fixed list of properties:

| Group | Properties | Behaviour |
| --- | --- | --- |
| Inert | `value`, `checked`, `selected`, `disabled`, `open`, `hidden`, `readOnly`, `required`, `textContent` | Assigned directly |
| URL | `href`, `src`, `action`, `formAction`, `poster`, `cite` | Assigned behind the same scheme guard a rendered `href` gets |
| Refused | `innerHTML`, `outerHTML`, `srcdoc`, and anything not listed above | No binding is compiled |

`innerHTML`, `outerHTML` and `srcdoc` parse their value as HTML, which would turn
a state value into live markup — so they are refused rather than guarded. Any
property outside the list is refused too, because a property that turns out to be
a sink is a silent XSS while an unsupported one is a visible error. A refused
binding emits no client code and is reported by `validate()`. To render markup
you control, use `appendUnsafe()` at build time.

For common navigation comparisons, use declarative helpers so no server closure is required:

```javascript
doc.states({ activePage: 'overview' });

doc.button('Projects')
  .addClass('nav-item')
  .classWhen('activePage', 'projects', 'active')
  .setStateOnClick('activePage', 'projects');

doc.section('Project content')
  .showWhen('activePage', 'projects');
```

`showWhen(key, value)` controls visibility, `classWhen(key, value, className)` toggles one class without replacing existing classes, and `setStateOnClick(key, value)` safely embeds JSON-serializable values.

Event shortcuts include `.onClick()`, `.onInput()`, `.onChange()`, `.onSubmit()`, `.onKeydown()`, and more.

### Element lifecycle

```javascript
doc.div('Tracked')
  .onMount(function (state) {
    const timer = setInterval(() => console.log(state.count), 1000);

    return function () {
      clearInterval(timer);
    };
  })
  .onUpdate('count', function (value, state) {
    console.log('Count changed:', value);
  })
  .onDestroy(function (state) {
    console.log('Element removed');
  });
```

- `onMount(fn)` runs when the rendered element is available and may return cleanup.
- `onUpdate(key, fn)` runs after the state key changes, not for its initial value.
- `onDestroy(fn)` runs when the element is removed.
- Mount cleanup functions run before destroy hooks.

## Client-side fetch

Use the browser's native `fetch()` inside an event handler:

```javascript
doc.states({
  loading: false,
  message: 'Ready',
  error: ''
});

doc.p('Loading…').bindShow('loading');
doc.p().bind('message');
doc.p().bind('error');

doc.button('Load data').onClick(async function () {
  State.loading = true;
  State.error = '';

  try {
    const response = await fetch('/api/data');
    if (!response.ok) throw new Error('HTTP ' + response.status);

    const data = await response.json();
    State.message = data.message;
  } catch (error) {
    State.error = error.message;
  } finally {
    State.loading = false;
  }
});
```

Fetch automatically when the page loads:

```javascript
doc.oncreate(async function () {
  const response = await fetch('/api/data');
  if (!response.ok) throw new Error('HTTP ' + response.status);

  State.message = (await response.json()).message;
});
```

Serialized browser callbacks cannot capture server variables. Use literal values, `State`, browser APIs, or `data-*` attributes for browser-time configuration.

## Components

Register reusable server-side components:

```javascript
const { components } = require('@trebor/buildhtml');

components.register('Card', (el, props) => {
  el.addClass('card');
  el.h2(props.title);
  el.p(props.body);
}, {
  tag: 'article'
});

doc.component('Card', {
  title: 'Reusable UI',
  body: 'Components produce ordinary server-rendered elements.'
});
```

Use an inline component when global registration is unnecessary:

```javascript
function Badge(el, props) {
  el.addClass('badge').text(props.label);
}

doc.use(Badge, { label: 'New' });
```

Components can be nested and extended. They run on the server and do not create a client component runtime.

## Declarative builder and JSON

Build pages from plain objects:

```javascript
doc.build({
  tag: 'main',
  class: 'container',
  children: [
    { tag: 'h1', text: 'Object-driven UI' },
    {
      tag: 'section',
      css: { padding: '16px', border: '1px solid #ddd' },
      children: [
        { tag: 'p', text: 'Useful for configuration and generated pages.' }
      ]
    }
  ]
});
```

Build into an existing element with the same definition format:

```javascript
const card = doc.section().addClass('card');

card.build([
  { tag: 'h2', text: 'Nested definition' },
  { tag: 'p', text: 'Added inside the card.' }
]);
```

Conditional and repeated nodes are supported:

```javascript
doc.build({
  tag: 'ul',
  children: [
    { tag: 'li', text: 'Admin', if: user.isAdmin },
    {
      each: users,
      itemTemplate: (user) => ({ tag: 'li', text: user.name })
    }
  ]
});
```

Render a complete JSON page directly:

```javascript
const { renderFromJSON } = require('@trebor/buildhtml');

const html = renderFromJSON({
  title: 'Report',
  resetCss: true,
  cssVars: { primary: '#2563eb' },
  body: {
    tag: 'h1',
    text: 'Generated from JSON'
  }
});
```

`renderJSON()` is a deprecated alias for `renderFromJSON()` and behaves identically.

Use `doc.toJSON()` and `doc.fromJSON()` for document serialization and restoration.
Take the snapshot before rendering consumes the tree. Its binding and lifecycle
descriptors remain intact when the source document is rendered afterwards.
Authored raw links, raw head markup, inline scripts, and raw body markup are
preserved alongside normal text and elements.

`fromJSON()` takes a second options argument. `{ callbacks: false }` drops every serialized callback in the payload — events, bindings, computed, lifecycle, `liveList`, `oncreateCallbacks`, and `inlineScripts` — instead of screening them:

```javascript
doc.fromJSON(untrustedDefinition, { callbacks: false });
```

Screening rejects what it recognises as unsafe; dropping means no callback from that payload can reach the page at all. Use it for definitions you did not produce. The decision is made once at the top level and applies to every nested node, so a payload cannot re-enable callbacks for itself. `renderFromJSON()` does not accept this option — its third argument configures the `Document` — so restore untrusted JSON through `doc.fromJSON()` and render the document yourself.

The docs site carries the complete reference: every [node definition key](https://0trebor0.github.io/buildhtml/docs/#builder), every document-level key, which keys `toJSON()` emits versus the ones you author, and the `trustedCss` rule for restoring JSON you did not produce.

## `.bhtml` templates

For a template reused across requests, call `new TemplateParser().prepare(source)`
at startup. It returns a function that accepts fresh variables and builds a fresh
`Document`. Load the source once at startup to avoid request-time file reads.
Preparing skips parsing on subsequent requests. Loops and rendering still run
with each request's variables.

For teams that prefer an indentation-based template syntax:

```text
---
title "Dashboard"
viewport
---

:reset
div#app.container
  h1 "Welcome #{user.name}"

  ?if user.isAdmin
    button "Admin"

  ul
    ?each item in items
      li "#{item}"
```

```javascript
const {
  renderTemplate,
  compileTemplate,
  renderFile,
  compileFile,
  templateEngine
} = require('@trebor/buildhtml');

const html = renderTemplate(source, {
  user: { name: 'Alice', isAdmin: true },
  items: ['A', 'B', 'C']
});
```

| Function | Returns |
|----------|---------|
| `compileTemplate(source, variables?)` | `Document` |
| `renderTemplate(source, variables?)` | HTML string |
| `compileFile(path, variables?)` | `Document` |
| `renderFile(path, variables?)` | HTML string |
| `templateEngine(path, options, callback)` | Express view-engine result |

The direct file helpers are synchronous.

The parser recovers from a malformed line rather than throwing, so a mistake still produces output. In development it reports what it dropped as `W_TEMPLATE_SYNTAX` — an unclosed `(`, an invalid `?each`, an unrecognised `?` directive, a `:global`/`:class` rule without braces, an invalid tag name, or content it could not parse after a tag. Production stays quiet.

`#{}` interpolation works in quoted text, attribute values, and data attributes.
Inside `?each`, item and index names take precedence over template variables of
the same name. Values are interpolated once per iteration, so text inserted from
a variable stays literal. An unresolved token in an attribute stays visible.

## Reactive lists

For large tables, `tbody.bulkRows(rows, renderRow)` appends static rows from
`tr` node definitions. Text values are escaped and scoped CSS is collected
for the page. Use a table's live list for rows that need browser updates:

```javascript
const table = doc.create('table');
table.create('tbody').bulkRows(archivedRows, row => ({
  tag: 'tr',
  children: [{ tag: 'td', text: row.name }],
}));

doc.states({ activeRows });
table.liveList('activeRows', row => ({
  tag: 'tr',
  children: [{ tag: 'td', text: row.name }],
}), { containerTag: 'tbody', key: 'id' });
```

`bulkRows()` returns the tbody. It can skip rows when the callback returns
`null` or `undefined`. Static row definitions are emitted as HTML. For row
events, keyed reuse, and state updates use `liveList()` with a `tbody` container.

`liveList()` server-renders an array and updates it in the browser when watched state changes.
A list can start empty and update when its state key is assigned in the browser.

```javascript
doc.states({
  tasks: [
    { id: 1, title: 'Build page', done: false }
  ],
  view: 'all'
});

const list = doc.liveList('tasks', function (task) {
  return {
    tag: 'li',
    children: [
      { tag: 'span', text: task.title },
      { tag: 'em', text: 'done', if: task.done }
    ]
  };
}, {
  key: 'id',
  filter: function (task, state) {
    if (state.view === 'active') return !task.done;
    if (state.view === 'done') return task.done;
    return true;
  },
  filterKeys: ['view']
});

list.addClass('task-list');
```

### `liveList()` parameters

| Parameter | Type | Purpose |
|-----------|------|---------|
| `stateKey` | string | State array to render and watch |
| `itemFn` | `(item, index) => NodeDef` | Produces each item on the server and browser |
| `options.key` | string | Item field with a unique string or finite number; enables keyed row updates |
| `options.filter` | `(item, State) => boolean` | Optional filter used during SSR and browser updates |
| `options.filterKeys` | string[] | Extra state keys that change filtering |
| `options.sort` | `(a, b, State) => number` | Optional comparator used during SSR and browser updates |
| `options.sortKeys` | string[] | Extra state keys that change ordering |
| `options.empty` | `NodeDef` or string | Declarative content shown when no items remain |

The method returns the list container `Element`. Set its ID with
`list.id('task-list')` before rendering or compiling and browser updates will
target that ID.

Pass `{ key: 'id' }` when each item has a stable `id`. Keyed lists adopt the
server-rendered rows and reuse matching rows during edits and sorting. Their
descendants are patched by position and tag, preserving unchanged input nodes
and user-entered values when the definition does not change their `value`
attribute. Changed event handlers are replaced so they receive current item
data. Reordering restores focus and text selection when a browser move loses
them. A changed tag or child structure may replace descendants; removed or
filtered-out rows are discarded. Without `key`, lists keep the existing full
rebuild behavior.

Keys must be own item fields, unique among visible items. Missing, duplicate,
or invalid keys throw during server construction. Browser updates report
`liveList:key` and retain the displayed rows until valid data arrives. Numeric
`0` and string `'0'` are different keys. The declarative `liveList` definition
accepts the same `key` field.

State notifications are synchronous. To reorder keyed items, assign a reordered
copy (for example, `State.tasks = State.tasks.slice().reverse()`) or use the list's
`sort` option. In-place reordering can expose temporary duplicate keys while an
array method moves its entries.

A `NodeDef` treats `css` and `style` exactly as an element does: `css` compiles to a **scoped class** that every row with the same declarations shares, and `style` becomes an inline `style` attribute. The class name is derived from the declarations themselves and computed the same way on the server and in the browser, so a row keeps its class across a re-render. Rules minted in the browser during a rebuild are appended to a `<style id="_bh-live-css">` element.

## SPA routing

### Export the navigation examples

Run `node example/bundle-navigation.js` from the repository root and serve the
`public` directory over HTTP. The [example source](example/bundle-navigation.js)
builds three independent bundles:

| Page | Shows |
| --- | --- |
| `/navigation/basic/index.html#about` | Hash links and a reactive heading |
| `/navigation/panels/index.html#projects/42` | View panels, active link styling and a route parameter |
| `/navigation/dashboard/index.html#projects` | Responsive sidebar, keyed project cards and linked detail views |

Pass a directory argument to generate the examples somewhere else. Hash navigation
updates the page's browser state without a server request. `saveBundle()` bypasses
buildhtml's server response cache. Configure HTTP caching on the static host for
the exported HTML, CSS, and JavaScript. For project data that changes independently
of the export, fetch it in the browser and update the reactive state.

### Dashboard views without URL routing

Use `doc.views()` when dashboard panels should switch without changing the URL:

```javascript
doc.button('Overview').data({ viewNav: 'overview' });
doc.button('Projects').data({ viewNav: 'projects' });

doc.section('Overview content').data({ view: 'overview' });
doc.section('Project content').data({ view: 'projects' });

doc.views({
  stateKey: 'activePage',
  default: 'overview',
  activeClass: 'active'
});
```

The helper initializes the state key only when it has not already been declared, hides inactive views, toggles the active navigation class, sets `aria-current="page"`, and responds to state changes from any source. Defaults are `[data-view-nav]` for navigation and `[data-view]` for panels; use `navigation` and `viewSelector` to supply custom selectors.

## Complete dashboard example

The runnable [dashboard example](example/dashboard.js) combines responsive layout, reusable server composition, `doc.views()`, reactive filtering and sorting, an accessible empty state, `liveList()`, client `fetch()`, accessible forms, `doc.validate()`, and a zero-dependency Node HTTP server.

Its browser test exercises keyboard navigation and audits duplicate IDs, control names, image alternatives, heading order, and visible focus so the example cannot silently lose its accessibility basics.

```bash
node example/dashboard.js
```

Open `http://127.0.0.1:3000`. The page HTML is generated once when the server starts and then served as a static string; `/api/activity` demonstrates a JSON endpoint consumed from a compiled async click handler.

The automated suite renders and validates this exact file, while the browser test switches views, filters activity, fetches fresh rows, and checks for client errors.

## Server-validated account form

The runnable [account form example](example/account-form.js) shows a separate production pattern: render per request, parse URL-encoded POST bodies with a size limit, return accessible validation errors, escape submitted values, and never place a submitted password back into HTML.

```bash
node example/account-form.js
```

Open `http://127.0.0.1:3001/account`. The automated suite exercises its initial GET, invalid and valid POSTs, escaping, validation status codes, content-type rejection, oversized bodies, missing routes, and unsupported methods. Authentication, authorization, CSRF protection, persistence, and password hashing belong in the surrounding server application.

### Complete authentication interface

```bash
node example/auth-interface.js
```

Open `http://127.0.0.1:3004/auth`. The complete [authentication interface example](example/auth-interface.js) combines sign-in, registration, and account-settings forms with keyboard-accessible view switching, responsive layout, unique labelled fields, appropriate autocomplete values, and visible focus. Its placeholder POST routes deliberately return `501`; connect them to your authenticated server workflows, CSRF protection, rate limiting, validation, persistence, and password hashing.

### Hash routing

Hash routing works on static hosting without server fallback configuration:

```javascript
doc.states({ view: 'home', routeParams: {} });

doc.hashRouter({
  stateKey: 'view',
  default: 'home',
  routes: {
    home: 'home',
    'users/:id': 'user',
    '*': 'not-found'
  },
  navSelector: 'nav a',
  activeStyle: { color: '#2563eb', fontWeight: '700' },
  inactiveStyle: { color: '#64748b' }
});
```

`#users/42` sets:

```javascript
State.view = 'user';
State.routeParams = { id: '42' };
```

### History routing

Use clean URLs and opt links into client navigation with `data-route`:

```javascript
doc.nav()
  .a('/app/', 'Home').attr('data-route', '')
  .a('/app/users/42', 'User').attr('data-route', '');

doc.historyRouter({
  base: '/app',
  stateKey: 'view',
  routes: {
    '/': 'home',
    '/users/:id': 'user',
    '*': 'not-found'
  }
});
```

The History router handles same-origin opted-in links, `pushState()`, route parameters, and back/forward navigation.

Clean URLs require the server to return the same application HTML for direct application-route requests:

```javascript
app.use(express.static('public'));
app.use('/api', apiRouter);

app.use('/app', (req, res, next) => {
  if (req.method !== 'GET' || !req.accepts('html')) return next();
  res.type('html').send(appHtml);
});
```

Register the fallback after static files and API routes.

### Complete routing examples

Run the packaged zero-dependency server:

```bash
node example/routing.js
```

Then open:

- `http://127.0.0.1:3002/hash#users/42` for hash routing.
- `http://127.0.0.1:3002/app/users/42` for History routing and direct-URL fallback.

The complete [routing example](example/routing.js) serves API and static routes before its `/app/*` HTML fallback. Its automated HTTP and browser tests cover route parameters, wildcard routes, hash changes, opted-in History links, direct refreshes, and back navigation.

### Router options

| Option | Hash default | History default | Purpose |
|--------|--------------|-----------------|---------|
| `stateKey` | `'view'` | `'view'` | Receives the matched route value |
| `default` | `'all'` | `'/'` | Used when the hash/path is empty |
| `routes` | none | none | Pattern-to-state map with `:params` and `*` |
| `paramsKey` | `'routeParams'` | `'routeParams'` | Receives decoded parameters |
| `notFound` | `'not-found'` | `'not-found'` | Used when no route matches |
| `navSelector` | none | none | Links receiving active/inactive styles |
| `activeStyle` | none | none | CSS rules for active navigation |
| `inactiveStyle` | none | none | CSS rules for inactive navigation |
| `base` | n/a | `'/'` | Prefix removed before route matching |
| `linkSelector` | n/a | `'a[data-route]'` | Links opted into History navigation |

## Streaming and caching

### Stream a document

`renderStream()` renders on demand and applies real backpressure, but at **top-level body node granularity**: the head goes out first, then one chunk per node in the document body.

For HTTP responses that only need to send the HTML once, use
`renderStream({ retainOutput: false })`. The streamed markup stays the same.
After successful streaming, `output()` is empty and `save()` cannot recover
the streamed page. The default retains the completed output.

To stream a shell during data loading, build the head and shell before calling
`renderStream({ loadBody })`. The loader receives an abort signal and returns a
function that appends the loaded body to the same document. If that function
returns a promise, the stream waits for it before sending the remaining body:

```javascript
doc.h1('Operations dashboard');
const stream = doc.renderStream({
  retainOutput: false,
  async loadBody(signal) {
    const rows = await fetchDashboardRows({ signal });
    return page => page.p(`${rows.length} services loaded`);
  },
});
stream.pipe(res);
```

The head and shell are emitted before the loader runs. Append body content in
the returned function. Use the abort signal to stop pending work on disconnect.
Handle stream errors in your HTTP pipeline because either the loader or the
body builder can fail after the response has started.

That distinction decides whether streaming helps you. A subtree renders in a single call, so a page assembled under one root element emits its whole body as one chunk and streaming gains little over `render()`. Measured on 20,000 paragraphs: wrapped in a root `<div>`, 3 chunks with the first arriving at 81% of total render time; as 20,000 top-level nodes, 20,002 chunks with the first at 10%. Put several top-level nodes in the body if you want incremental delivery.

```javascript
app.get('/', (req, res) => {
  const doc = buildPage();
  res.type('html');
  doc.renderStream().pipe(res);
});
```

Streaming differs from `render()` in three ways, all consequences of sending the head first:

| | `render()` | `renderStream()` |
|---|---|---|
| Scoped `<style>` | in `<head>` | after the body |
| Production minification | applied | not applied |
| Response cache | used | not used — a `cacheKey` is ignored, and warns in development |

The markup is otherwise identical. Use `render()` when you want a cached or minified response, and `renderStream()` when time-to-first-byte matters more.

### Cache Express responses

Use a separate fragment cache when the page must render fresh but some
sections can be shared between requests. Create it once and key each section
by its data version and any relevant display variants.

```javascript
const { createFragmentCache } = require('@trebor/buildhtml');
const fragment = createFragmentCache({ maxBytes: 4 * 1024 * 1024, ttlMs: 5000 });

doc.raw(fragment('overview:' + dataVersion, () => renderOverviewHtml()));
```

The callback returns trusted HTML synchronously. Keep reactive bindings and
generated scoped CSS in the surrounding document. The cache defaults to 128
entries and an 8 MiB UTF-8 budget. A zero TTL disables expiration. Create an
independent cache per use case and share keys only when the rendered content
can be shared safely.

```javascript
const { createCachedRenderer } = require('@trebor/buildhtml');

app.get('/about', createCachedRenderer(
  async (req) => {
    const doc = page('About');
    doc.p('This rendered response is cached.');
    return doc;
  },
  'about-page'
));
```

Use a function for personalized cache keys:

```javascript
app.get('/dashboard', createCachedRenderer(
  (req) => buildDashboard(req.user),
  (req) => `dashboard:${req.user.id}`
));
```

| Parameter | Type | Purpose |
|-----------|------|---------|
| `builderFn` | `(req) => Document \| Promise<Document>` | Builds on a cache miss |
| `cacheKeyOrFn` | string or `(req) => string` | Selects the cache entry; empty skips caching |
| `options.nonce` | `(req) => string` | Supplies a fresh per-response CSP nonce and bypasses rendered HTML caching |
| `options.staleWhileRevalidateMs` | number | For a public cache key, serves expired HTML during this grace period while one refresh runs. Requires a positive `cacheTtlMs` |

Leave stale revalidation disabled for private or permission-dependent responses.
During the grace period, a failed refresh leaves the previous response
available. After the grace period, requests wait for a fresh build.

Concurrent misses for the same key share one build. Include every value that changes the response in the cache key—especially identity, permissions, and locale.

Nonce-enabled responses are rendered for every request, including when the
builder supplies `new Document({ nonce })` or `doc.head.setNonce()`.
Concurrent requests rebuild separately once a builder-supplied nonce is detected.
Reusing cached HTML would reuse its nonce and break the per-response CSP guarantee.

Cache helpers include `clearCache(pattern?)`, `getCacheStats()`, `healthCheck()`, and `resetPools()`.

### Complete caching and CSP example

```bash
node example/production-patterns.js
```

Open `http://127.0.0.1:3003/personalized?user=alice&locale=en` for identity-, permission-, and locale-aware caching, or `http://127.0.0.1:3003/csp` for a fresh nonce shared by the CSP header and generated HTML. The complete [production patterns example](example/production-patterns.js) is exercised by HTTP tests that prove cache isolation and prevent nonce reuse.

### Auto-reloading the browser during development

buildhtml renders HTML; it does not run your server, so browser refresh on save is not something it can do for you. The [dev auto-reload example](example/dev-reload.js) is a recipe to copy into your own dev server — ordinary code on the public API and the Node standard library, with nothing to install:

```bash
BUILDHTML_DEV_RELOAD=1 node --watch example/dev-reload.js
```

There is no file watcher. The page carries the id of the process that rendered it and holds an `EventSource` open to the server. Whatever restarts your process — `node --watch`, nodemon, a container restart — drops that connection; the browser reconnects, sees a different id, and reloads. The restart is the signal, so nothing reads the filesystem and nothing needs to know which files matter to you.

Three limits are worth knowing before you copy it. Reload will not work correctly behind more than one process, because each mints its own id — the example throttles that into a single console warning rather than a reload loop. Each open tab holds one connection, and HTTP/1.1 browsers allow about six per origin. And a Content-Security-Policy that restricts `connect-src` blocks the connection silently.

It is off unless `BUILDHTML_DEV_RELOAD=1` is set, and the endpoint returns `404` when it is off. Never enable it in production.

## Styling

Use scoped element styles:

```javascript
doc.button('Save')
  .css({
    padding: '10px 16px',
    border: '0',
    borderRadius: '8px',
    backgroundColor: '#2563eb',
    color: '#fff'
  })
  .hover({ backgroundColor: '#1d4ed8' })
  .focusCss({ outline: '2px solid #93c5fd' });
```

Or document-level CSS helpers:

```javascript
doc.cssVars({
  primary: '#2563eb',
  radius: '8px'
});

doc.globalCss('body', {
  fontFamily: 'system-ui',
  lineHeight: '1.6'
});

doc.sharedClass('card', {
  padding: '16px',
  borderRadius: 'var(--radius)'
});

doc.mediaQuery('(max-width: 768px)', {
  '.sidebar': { display: 'none' }
});

doc.darkMode({
  body: { backgroundColor: '#0f172a', color: '#f8fafc' }
});
```

### How generated CSS behaves

Three properties the compiler guarantees, worth knowing because they decide what
your output looks like:

**`css()` is scoped, `style()` is inline.** `css()` compiles to a generated class
shared by every element with the same declarations; `style()` sets an inline
`style` attribute on one element. The same rule holds inside a `liveList` row, on
the server and after a browser re-render.

**Class names are deterministic.** A class name is a hash of its declarations, so
the same rules always produce the same name — across elements, across renders,
and across processes. Two consequences: declaration *order* does not change the
name (`{ color, margin }` and `{ margin, color }` are one class), and output is
byte-stable, so it caches and diffs cleanly.

Ordering is canonical *between* property families and preserved *within* one.
`{ marginTop: '5px', margin: 0 }` keeps its order, because reordering it would
invert which declaration wins the cascade.
This also applies to `font` and `lineHeight`, and to `inset` and its physical
offsets `top`, `right`, `bottom`, and `left`.
Physical and logical sizing declarations also keep their relative order,
including their `min-` and `max-` variants.
The `word-wrap` and `overflow-wrap` aliases keep their written order.
Rules that include `all` preserve declaration order because it can reset
properties from multiple families. CSS custom property names are case-sensitive,
including in `.bhtml` templates.
When a template repeats a CSS property, its final value keeps its position
relative to other declarations. An important declaration wins over a later
normal declaration.

**Identical rules are emitted once.** A rule is stored under its class name, so
a thousand components sharing a rule emit it once:

```javascript
for (const row of rows) {
  doc.create('div').css({ padding: '8px' }).hover({ color: '#000' });
}
// 1000 elements -> 2 CSS rules
```

**Validation.** Property names, selectors, pseudo-class arguments and at-rule
preludes are all validated before reaching the stylesheet. Anything that could
end a declaration or close the `<style>` element is **dropped and reported in
development**, never rewritten — silently deleting a `;` would emit a
declaration you did not write. Values are sanitised rather than dropped.

### Nested blocks

`css()` accepts nested blocks beside ordinary declarations:

```javascript
el.css({
  color: 'red',
  '&:hover': { color: 'blue' },
  '& .child': { margin: '0' },
  '&.active': { fontWeight: '700' },
  '@media (min-width: 40em)': { padding: '8px' },
});
```

A key beginning with `&` is a selector pattern in which `&` becomes the generated
class. A key beginning with `@media`, `@supports` or `@container` wraps its block
in that at-rule. Both flatten into separate rules — the same output `hover()` and
`media()` produce — so the result parses everywhere rather than relying on native
CSS nesting.

Nesting works inside a `liveList` row too, and flattens identically on the server
and in the browser.

### Modern at-rules

`@supports`, `@container` and `@layer` compile through the same validated path as
`@media`, at both document and element level:

```javascript
// Feature queries
doc.supports('(display: grid)', { '.layout': { display: 'grid' } });
el.supports('(display: grid)', { display: 'grid' });

// Container queries. The container itself is an ordinary declaration on an
// ancestor; a query with no container simply never matches.
doc.create('div').css({ containerType: 'inline-size' });
doc.containerQuery('(min-width: 20em)', { '.card': { padding: '2rem' } });
el.containerQuery('sidebar (min-width: 20em)', { padding: '2rem' });

// Cascade layers. Declare the order first — earliest name is lowest priority.
doc.layerOrder('reset', 'base', 'components', 'utilities');
doc.layer('base', { body: { margin: '0' } });
doc.layer('utilities');   // declaring an empty layer still fixes its position
```

`containerQuery()` is named that way on both `Document` and `Element` because
`container()` is already a layout helper.

Other helpers include keyframes, print rules, pseudo-elements, transitions, transforms, and element media queries.

## Security

buildhtml is secure by default:

- Text and attribute values are escaped.
- URL helpers sanitize executable protocols.
- Inline `on*` attributes are blocked.
- Event APIs compile to `addEventListener`.
- CSP nonces apply to generated inline scripts and styles, including styles
  created later by reactive list updates.
- Restored attribute bindings use the same attribute-name restrictions and
  case-insensitive URL guards as ordinary bindings. Refused restored names are
  reported by `validate()`.
- State is safely serialized into the document.
- `new Function()` and `eval` are rejected in serialized callbacks.
- Unsafe or malformed element tag names are rejected or normalized.

Raw APIs intentionally bypass normal escaping:

```javascript
doc.raw('<strong>Trusted server HTML only</strong>');
doc.rawHead('<meta name="custom" content="trusted">');
doc.inlineScript('console.log("trusted code")');
doc.inlineStyle('body { color: rebeccapurple; }');
```

Never pass untrusted user input to raw HTML, script, or style APIs.

## Important browser callback rule

Callbacks used by events, bindings, lifecycle hooks, `oncreate()`, and `liveList()` are serialized. Server-side closures do not exist in the browser:

```javascript
// Works: State exists in the browser
doc.states({ count: 0 });
doc.button('+1').onClick(function () {
  State.count++;
});

// Does not work: secret is only a server variable
const secret = 'server only';
doc.button('Bad example').onClick(function () {
  console.log(secret);
});
```

Pass browser-time data through `State`, literal values in the function, or `data-*` attributes.

For per-element server values, pass a JSON-serializable callback context instead of capturing a closure:

```javascript
for (const pageName of ['overview', 'projects', 'account']) {
  doc.button(pageName).onClick(
    function (event, state, element, context) {
      state.activePage = context.page;
    },
    { page: pageName }
  );

  doc.section(pageName).bindShow(
    'activePage',
    function (value, state, context) {
      return value === context.page;
    },
    { page: pageName }
  );
}
```

Binding callbacks receive `(value, State, context)`. Event callbacks receive `(event, State, element, context)`. Context values are safely encoded into the generated page and must be JSON-serializable; never put secrets in them.

`doc.validate()` analyzes serialized event, binding, computed, lifecycle, `liveList()`, and `oncreate` callbacks. A likely server closure produces `W_CALLBACK_CAPTURE` with the callback type and unavailable variable names:

```javascript
const pageName = 'projects';
doc.section('Projects').bindShow('activePage', value => value === pageName);

const result = doc.validate();
// W_CALLBACK_CAPTURE: pageName is unavailable in the browser
```

The analysis is intentionally conservative and reports warnings rather than rejecting the page. Use callback context, `State`, `data-*` attributes, literals, or browser globals to resolve a warning.

Event handlers receive `(event, State, element)`, and `this` is the same browser element:

```javascript
doc.button('Projects')
  .data({ page: 'projects' })
  .onClick(function (event, state, element) {
    state.activePage = element.dataset.page;
  });
```

The handler's optional fourth *parameter* is serialized callback context, supplied as the third *argument* to `on()` and the shorthands — not to be confused with the fourth argument to those, which is [event options](#binding-parameters). While the listener runs synchronously, `event.currentTarget`, `element`, and `this` all refer to its element. The arguments and `this` value are preserved across `await`; because `currentTarget` is owned by the browser's event-dispatch lifecycle, use the explicit `element` argument after awaiting instead of relying on it. `State` is both passed explicitly and available as the browser global for compatibility. Returning `false` has no special meaning; call `event.preventDefault()` and/or `event.stopPropagation()` explicitly, or set them as event options.

In development mode, synchronous errors and rejected promises from events, bindings, computed values, lifecycle hooks, `liveList()`, and `oncreate()` are reported in the browser console. Set `window.BuildHTML.reportClientError` to forward errors to your own monitoring code; it receives `(error, context)` with the callback type, element ID, tag, and state key when relevant.

## Validate before rendering

`doc.validate()` performs a read-only check of the current tree:

```javascript
const result = doc.validate();
if (!result.valid) console.error(result.errors);
for (const warning of result.warnings) console.warn(warning);
```

It detects duplicate IDs and reports warnings for callback captures, empty or skipped headings, unnamed buttons and form controls, images without `alt`, broken label and `aria-labelledby` targets, unsafe URLs, nested interactive elements, bindings using undeclared state keys, caching enabled without a key, and History routing that requires a server fallback. Each diagnostic has a stable `code` and actionable `message`.

`W_VALIDATE_AFTER_RENDER` means `validate()` ran after `render()` had already cleared the body, so it inspected an empty document — call it before rendering. `W_HISTORY_FALLBACK` is a deployment reminder rather than proof that the fallback is missing: a document cannot inspect the HTTP server around it. `W_CACHE_KEY` is emitted only when document caching is enabled but no key was supplied. BuildHTML cannot determine whether a supplied shared key is safe for personalized output, so identity and authorization inputs remain the application’s responsibility.

Callbacks rejected while being registered are retained as `E_CALLBACK_REGISTRATION` errors instead of disappearing after a console message. This includes oversized sources, blocked `eval`/`new Function` patterns, invalid function source, non-serializable callback context, and non-serializable state values (recorded with the callback type `state:<key>`). The diagnostic identifies the callback family, element tag and ID when available, original reason, and the corrective action:

```javascript
doc.button('Unsafe').onClick(function () {
  eval('alert(1)');
});

const result = doc.validate();
// result.valid === false
// result.errors[0].code === 'E_CALLBACK_REGISTRATION'
```

## Common mistakes

- **Building at the wrong level:** `doc.build(definition)` adds nodes to the document body; `element.build(definition)` adds nodes inside that element.
- **Capturing a server variable in a browser callback:** callbacks execute later in the browser. Pass JSON-safe callback context, use `State`, or use declarative helpers such as `showWhen()` and `setStateOnClick()`.
- **Reusing an HTML ID:** state keys may be shared, but IDs must be unique. Run `doc.validate()` and fix every `E_DUPLICATE_ID` before rendering.
- **Using raw content for ordinary text:** use `.text()` or shortcut text arguments. Reserve `appendUnsafe()`, `rawHead()`, and inline scripts for trusted content.
- **Using History routing without a server fallback:** configure the server to return the application HTML for direct application URLs such as `/app/reports`; otherwise refresh and shared links can return 404.
- **Caching personalized output under a shared key:** include identity, permissions, locale, and every response-changing value in the cache key. Authentication and authorization remain server responsibilities.
- **Serializing secrets as callback context:** callback context is embedded in browser-visible HTML. Never include credentials, tokens, or server-only values.

## When to use it

buildhtml is a strong fit for:

- Dashboards and internal tools
- Reports and data-driven pages
- Admin panels
- Server-rendered forms
- Small reactive applications
- Static HTML generation
- Express applications with server-defined pages and browser behavior
- Teams that want one JavaScript language across server rendering and browser behavior

## API overview

### Document

Head and metadata:

```text
title · meta · viewport · charset · favicon · canonical
ogTags · twitterCard · jsonLd · noindex
preload · prefetch · preconnect
addLink · addScript · addStyle
```

Document and body:

```text
lang · htmlAttr · bodyId · bodyClass · bodyAttr · bodyCss
compile · saveBundle · render · renderStream · validate · clear
```

CSS:

```text
resetCss · globalCss · sharedClass
cssVar · cssVars · keyframes · mediaQuery · supports · containerQuery · layer · layerOrder · darkMode · print
```

Data and behavior:

```text
state · states · oncreate · build · fromJSON · toJSON
liveList · views · hashRouter · historyRouter
```

### Elements

Content and attributes:

```text
text · html · id · attr · setAttrs · data · aria
addClass · removeClass · toggleClass · classIf · classMap
```

Style:

```text
css · style · hover · focusCss · active · pseudo · media
transition · transform · animate · pseudoClass · size
```

`opacity()`, `zIndex()`, `cursor()`, `overflow()`, `display()` and `position()` are deprecated one-property aliases over `style()` — use `style(prop, value)` instead. They still work and warn once in development.

Tree operations:

```text
child · build · prependChild · insertAt · before · after
remove · replaceWith · wrap · empty · clone
find · findAll · findById · closest
parent · siblings · nextSibling · prevSibling
```

`find()`, `findAll()`, and `closest()` take a tag name and reject an invalid one with the same `TypeError` as `create()`. `find('SPAN')` could never match — tags are stored kebab-cased — so it raises the mistake instead of returning an empty result.

Browser behavior:

```text
on · onClick · onInput · onChange · onSubmit
bind · bindShow · showWhen · bindClass · classWhen · bindAttr · bindStyle
bindProp · bindInput · bindState
setStateOnClick
onMount · onUpdate · onDestroy
```

### Creation helpers

Container and text shortcuts accept either content or a setup callback. Text is escaped, and the returned element remains chainable:

```javascript
doc.h1('Dashboard');
doc.div('82%').addClass('metric');
doc.section((section) => {
  section.h2('Projects');
  section.p('Four projects are active.');
});
```

Standard HTML shortcuts include:

```text
div · span · section · header · footer · main · nav
article · aside · form · table · thead · tbody · tfoot
tr · th · td · ul · ol · li · h1–h6 · p · a
strong · small · label · caption · legend · em · b · i
button · img · input · select · textarea · details
dialog · pre · code · blockquote · hr · br
```

The complete signature reference, including the `summary()` shortcut:

| Methods | Signature | Returns | Void | Setup callback | Example |
|---------|-----------|---------|:----:|:--------------:|---------|
| `div`, `span`, `section`, `header`, `footer`, `main`, `nav`, `article`, `aside`, `form`, `ul`, `ol`, `table`, `thead`, `tbody`, `tfoot`, `tr`, `details`, `summary`, `dialog`, `pre`, `code`, `blockquote`, `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, `li`, `th`, `td`, `p`, `strong`, `small`, `label`, `caption`, `legend`, `em`, `b`, `i` | `(textOrSetup?)` | `Element` | No | Yes | `doc.h1('Title')` |
| `a` | `(href, text?)` | `Element` | No | No | `doc.a('/help', 'Help')` |
| `button` | `(text?)` | `Element` | No | No | `doc.button('Save')` |
| `img` | `(src, alt?)` | `Element` | Yes | No | `doc.img('/logo.svg', 'Logo')` |
| `input` | `(type?, attrs = {})` | `Element` | Yes | No | `doc.input('email', { required: true })` |
| `textarea` | `(attrs = {})` | `Element` | No | No | `doc.textarea({ name: 'notes' })` |
| `select` | `(options = [], attrs = {})` | `Element` | No | No | `doc.select([{ value: 'en', text: 'English' }])` |
| `hr` | `()` | `Element` | Yes | No | `doc.hr()` |
| `br` | `()` | Parent object | Yes | No | `doc.p('Line one').br().text('Line two')` |

All listed shortcuts are available on both `Document` and `Element`. Except for `br()`, each returns the created child element. Omitted optional arguments are omitted from the markup: `doc.input()` renders `<input>` rather than `<input type="text">`, and `doc.img('/logo.svg')` renders no `alt`. Pass `alt` explicitly on every image — `''` for decorative ones, meaningful text for informative ones.

In development mode, an extra positional argument produces `W_SHORTCUT_ARGUMENT` instead of being silently ignored. Production output remains quiet, and TypeScript rejects the unsupported call before runtime.

### Higher-level helpers

These compose the tag shortcuts into common structures. Like the shortcuts, they exist on both `Document` and `Element`, and they add no class, style, or attribute you did not pass — see [Styling what a helper returns](#styling-what-a-helper-returns).

#### Form helpers

| Method | Signature | Returns | Produces |
|--------|-----------|---------|----------|
| `field` | `(label, options = {})` | `{ group, label, input }` | `<div><label for><input id></div>`, with the label wired to the input |
| `formGroup` | `(label, type?, attrs = {})` | Wrapper `Element` | Same structure as `field`, but only the wrapper is returned |
| `checkbox` | `(name, label, checked = false)` | Wrapper `Element` | `<div><input type="checkbox" name id><label for></div>` |
| `radio` | `(name, options = [])` | Wrapper `Element` | One `<div><input type="radio"><label></div>` per option, inside a wrapper |
| `fieldset` | `(legend?, setupFn?)` | `<fieldset>` `Element` | `<fieldset>` with a `<legend>` when one is given; `setupFn` receives the fieldset |
| `hiddenInput` | `(name, value)` | `Element` | `<input type="hidden">` |

`field()` is the one to reach for: its [options table](#accessible-form-fields) covers `type`, `id`, `name`, `bind`, `groupClass`, and `attrs`, and it hands back all three elements. `radio()` options are `{ value, label, checked }`, falling back to `text` then `value` for the visible label.

Each of these generates the ID pairing `<label for>` with its input unless you supply one. `field()` takes it from `id`, falling back to `attrs.id`; `formGroup()` takes it from `attrs.id`.

#### Layout helpers

| Method | Signature | Returns | Produces |
|--------|-----------|---------|----------|
| `grid` | `(columns?, items?, gap?)` | `Element` | `display: grid`; a number becomes `repeat(n, 1fr)`, a string is used as-is |
| `flex` | `(items?, options = {})` | `Element` | `display: flex`; options are `direction`, `gap`, `align`, `justify`, `wrap` |
| `stack` | `(items?, gap?)` | `Element` | `flex` with `flex-direction: column` |
| `row` | `(items?, gap?)` | `Element` | `flex` with `flex-direction: row` |
| `center` | `(setupFn?)` | `Element` | `flex` centred on both axes; `setupFn` receives the element |
| `container` | `(setupFn?, maxWidth?)` | `Element` | A `<div>` carrying `max-width` when given, and nothing otherwise; centre it yourself with `css({ margin: '0 auto' })` |
| `spacer` | `(height?)` | `Element` | Empty `<div>`, with `height` when given |
| `divider` | `(options = {})` | `<hr>` `Element` | Bare `<hr>`; `color` adds a top border and `margin` sets spacing |
| `columns` | `(count, columnFns = [], gap?)` | `Element` | A grid with one column `<div>` per function |

`grid()`, `flex()`, `stack()`, and `row()` take the same `items` array, and each entry is handled by type: a function is called with a fresh child `<div>`, an `Element` is appended as-is, and anything else is stringified into a `<div>`.

```javascript
doc.grid(3, [
  (cell) => cell.h3('Revenue'),
  (cell) => cell.p('Up 12% this quarter'),
  'Plain text',
], '16px');
```

Prefer the callback form. An element made with `create()` is already attached to the element that created it, so passing one as an item appends it a second time rather than moving it.

Every spacing, sizing, and colour argument above is optional and emits nothing when omitted. `grid(2, items)` produces `display: grid; grid-template-columns: repeat(2, 1fr)` and no `gap`.

#### Data helpers

| Method | Signature | Returns | Produces |
|--------|-----------|---------|----------|
| `list` | `(items, renderer?, tag = 'ul')` | The list `Element` | One `<li>` per item; `renderer(li, item, index)` fills it, otherwise the item is stringified |
| `dataTable` | `(headers?, rows = [], options = {})` | `<table>` `Element` | `<thead>` when headers exist, then a `<tbody>` row per entry |
| `each` | `(items, fn)` | The same element, for chaining | Nothing on its own; `fn(this, item, index)` builds each iteration |
| `when` | `(condition, fn)` | The same element, for chaining | Nothing unless `condition` is truthy, then `fn(this)` runs |

`dataTable()` accepts array rows or object rows. With object rows, `headers` selects and orders the keys; omit `headers` and pass `{ autoHeaders: true }` to take them from the first row. `{ class }` adds a class to the table.

```javascript
doc.dataTable(null, [
  { name: 'Ada', role: 'Engineer' },
  { name: 'Grace', role: 'Admiral' },
], { autoHeaders: true, class: 'data-table' });
```

#### Styling what a helper returns

Helpers return real elements, so style them at the call site with `addClass()`, `css()`, or any other element method. `field()` returns the group, label, and input separately, so each part is reachable:

```javascript
const jobCode = form.field('Job Code', {
  groupClass: 'form-group',
  attrs: { autocomplete: 'off' },
});
jobCode.label.addClass('field-label');
jobCode.input.addClass('field-input').css({ width: '100%' });
```

`formGroup()`, `checkbox()`, and `radio()` return only their wrapper; use `field()` when you need the label and input references, or reach into the wrapper with `find('label')` and `find('input')`.

## TypeScript

Type declarations are included:

```typescript
import {
  Document,
  page,
  components,
  type NodeDef,
  type CSSRules
} from '@trebor/buildhtml';

const doc: Document = page('Typed page');
const rules: CSSRules = { color: '#2563eb' };

doc.h1('TypeScript ready').css(rules);
```

Pass your application state to `page<State>()` for key and value inference across elements, bindings, events, lifecycle hooks, lists, routers, and views:

```typescript
type AppState = {
  activePage: 'overview' | 'projects' | 'account';
  sidebarOpen: boolean;
  count: number;
};

const doc = page<AppState>('Dashboard');
doc.states({ activePage: 'overview', sidebarOpen: false, count: 0 });

doc.span().bind('count', (count, state) => `${count} on ${state.activePage}`);
doc.button('Projects').setStateOnClick('activePage', 'projects');
doc.button('Open menu').onClick(function (_event, state) {
  state.sidebarOpen = true;
});
```

Without a generic argument, state remains intentionally permissive for backward compatibility and JavaScript-style gradual typing.

## Configuration

```javascript
const { configure } = require('@trebor/buildhtml');

configure({
  mode: 'prod',
  debug: false,
  poolSize: 1000,
  cacheLimit: 200,
  maxComputedFnSize: 10000,
  maxEventFnSize: 20000,
  enableMetrics: true
});
```

| Option | Purpose |
|--------|---------|
| `mode` | Development or production behavior — `'dev'` or `'prod'`; any other value is warned about and ignored |
| `debug` | Exposes `window.BuildHTMLDebug.inspect()` in development pages |
| `poolSize` | Maximum reusable object pool size |
| `cacheLimit` | LRU response-cache entry limit |
| `cacheTtlMs` | Response lifetime in milliseconds. Default `0` disables expiry |
| `cacheMaxBytes` | Combined UTF-8 size of cached HTML. Default `0` disables the byte cap |
| `maxComputedFnSize` | Maximum serialized computed callback size |
| `maxEventFnSize` | Maximum serialized event callback size |
| `enableMetrics` | Enables runtime counters and timings |

For browser-side diagnostics during local development:

```javascript
configure({ mode: 'dev', debug: true });
```

After hydration, run `BuildHTMLDebug.inspect()` in the browser console. It returns a defensive snapshot containing registered state keys, element bindings, event listeners, callback counts, serialized callback sources, rejected registration diagnostics, and hydration time. A page containing only a rejected callback still receives the inspector, making missing behavior visible even if `validate()` was skipped. Production pages and pages without `debug: true` do not expose it. Callback source is already present in development HTML, but may contain application logic, so do not enable debug output in production.

## Full documentation

**[Tutorial](https://0trebor0.github.io/buildhtml/docs/#tut-the-mental-model)** — a
step-by-step walkthrough of the whole API in 21 sections, inside the guide: elements and tag shortcuts, attributes, scoped CSS, layout, forms,
tables, the head, tree operations, state and every binding kind, events,
lifecycle, reactive lists, routing, components, serving, validation, and the
mistakes that catch people out. Every code block in it is executed by the test
suite. Start here if you are new.

The complete searchable guide contains detailed parameters, examples, and the compact API reference:

**[Open the complete HTML guide](https://github.com/0trebor0/buildhtml/blob/main/docs/index.html)**

In a repository checkout, open `docs/index.html` directly in a browser for an
offline copy of the searchable guide. The npm package includes this README.

## Tests

```bash
npm test
```

Optional browser and TypeScript checks:

```bash
npm install --no-save --package-lock=false playwright@1 typescript@5
npx playwright install chromium

npm run test:browser
npm run test:types
```

The test suite covers HTML output, escaping and sanitization, state and deep reactivity, bindings, events, lifecycle cleanup, components, templates, JSON round-trips, streaming and backpressure, caching and cache failure recovery, reactive lists, fetch compilation, both routers, and the CommonJS and ESM entry points with every subpath export. Property-based tests generate inputs for the sanitization boundary — HTML escaping, attribute rendering, URL and CSS sanitization, JavaScript and JSON embedding, attribute keys, tag names, the minifier — and for `toJSON()`/`fromJSON()` round trips, from a seeded generator so a failure replays exactly with `BUILDHTML_FUZZ_SEED`. It also parses every JavaScript block in this README and executes the two complete quick-start programs against the package entry point, asserting meaningful rendered output.

## Module formats and entry points

The package ships both module systems. ESM gets an explicit wrapper, so every named export is importable:

```javascript
import { page, Document, metrics } from '@trebor/buildhtml';

const doc = page('Hello');
doc.h1('Hello from ESM');
console.log(doc.render());
```

`responseCache` is available as both a named ESM export and the default export's
live accessor. It forwards named-export operations to the current cache when
configuration changes its entry limit, lifetime, or byte cap:

```javascript
import buildhtml, { responseCache } from '@trebor/buildhtml';

console.log(responseCache.size, buildhtml.responseCache.size);
```

Import a single area when you do not need the whole surface:

```javascript
const { renderTemplate } = require('@trebor/buildhtml/template');
const { createCachedRenderer } = require('@trebor/buildhtml/middleware');
const { components } = require('@trebor/buildhtml/components');
const { compileLiveList } = require('@trebor/buildhtml/live');
const { configure } = require('@trebor/buildhtml/config');
const { metrics } = require('@trebor/buildhtml/metrics');
```

These subpaths and the package root are the supported entry points. Reaching into `lib/` directly is not supported and may change without a major release.

## Benchmarks

Run `npm run benchmark:dashboard` for a loopback HTTP benchmark with a
separate server process for each mode. It reports throughput, first-byte and
total latency, event-loop delay, sampled server memory, render counts, and
errors. It compares uncached responses, cache hits, shared misses, and both
stream retention modes under ordinary and throttled clients. Heap and RSS are
sampled during the workload, including after dashboard construction and response
completion. Shorter peaks can be missed. GC events and their total duration in
milliseconds cover the measured server interval, excluding warmup. Set
`BUILDHTML_DASHBOARD_ROWS`, `BUILDHTML_DASHBOARD_REQUESTS`, and
`BUILDHTML_DASHBOARD_CONCURRENCY` to vary the load.
Set `BUILDHTML_DASHBOARD_FETCH_MS` to compare streaming after a simulated data
wait with sending the dashboard shell during that wait.
Set `BUILDHTML_DASHBOARD_FRAGMENTS=1` to compare rebuilding all tables with
reusing cached tables while rendering a fresh page on every request.
Set `BUILDHTML_DASHBOARD_BULK=1` to compare regular row construction with
uncached `tbody.bulkRows()`. Both pages include a reactive table. The benchmark compares
complete HTTP responses after normalizing the generated client runtime name.
Set `BUILDHTML_DASHBOARD_REACTIVE=1` to compare ordinary and keyed reactive
rows under HTTP load. It verifies the server-rendered table HTML and measures
navigation and updates to every row in two concurrent Chromium pages. Each run
uses at least 100 untraced update measurements across the two pages.
Set `BUILDHTML_DASHBOARD_UPDATE_ROWS` to change only that many leading rows
per update while still checking the values and identity of every row.
Add `BUILDHTML_DASHBOARD_REACTIVE_SOAK_SECONDS` to sustain those updates and
sample Chromium paint events, post-collection JavaScript heap, and DOM counts.
Paint timing starts before the update and ends at the first traced renderer
paint in that tab. It does not measure compositor presentation.
The update percentiles exclude paint-traced rounds. The soak also reports the
range of p95 values from consecutive ten-update windows.
Set `BUILDHTML_DASHBOARD_DEFER_OFFSCREEN=1` with reactive mode to defer
rendering of offscreen dashboard sections with `content-visibility: auto`.
The benchmark reserves an estimated section height for scrolling, retains and
updates all keyed rows, and checks that the last section renders when scrolled
into view.

For a dashboard with similarly sized sections, apply the style to each table
wrapper and replace the estimate with the typical height of one section.

```javascript
doc.globalCss('.dashboard-section', {
  contentVisibility: 'auto',
  containIntrinsicBlockSize: 'auto 20000px',
});
```
Set `BUILDHTML_DASHBOARD_SWR=1` to compare blocking expiry with serving stale
HTML during a simulated refresh. Set `BUILDHTML_DASHBOARD_SOAK_SECONDS` to run
uncached streaming for at least that many seconds. The soak reports server heap
and RSS after explicit garbage collection at 15-second checkpoints. Run one
optional benchmark mode at a time.

```bash
npm run benchmark
```

The benchmark validates renderer output before measuring throughput, latency, HTML size, gzip size, and compiled client-runtime size. Treat raw strings as a lower-bound baseline rather than a feature-equivalent renderer.

### Local dashboard regression checks

Run `npm run benchmark:dashboard -- --baseline` once on an idle machine with
Playwright Chromium installed. After a change, run
`npm run benchmark:dashboard -- --compare` on the same machine. Both commands
use three rounds and take the median of each metric. Use the same Node and
Playwright versions, CPU model, platform, row count, request count and concurrency.
Leave optional benchmark modes off. The baseline lives in the ignored
`.baseline/dashboard.json`. Recording refuses to overwrite an existing file.
Move it aside before intentionally choosing a new reference.

The comparison exits unsuccessfully if throughput falls by **10% or more**,
or if total p95 latency, sampled peak heap or RSS rises by **15% or more**.
It checks buffered responses and slow clients with and without output retention.
The same 15% limit applies to browser update p95. GC measurements are diagnostic.
These checks run locally and do not change CI. Repeat surprising results under
similar load before attributing a difference to the code.

### Published results

Measured against the published 2.0.0 release.

| | |
|---|---|
| Version | buildhtml 2.0.0 (tag `v2.0.0`) |
| Command | `npm run benchmark` |
| Node | v25.6.1 (V8 14.1) |
| Hardware | AMD Ryzen 7 3800XT (8C/16T), 32 GB RAM, Windows 10 x64 |
| Workload | 50-row table page, rendered end to end |
| Sampling | 7 samples, ~250 ms per sample, ~100 ms warmup; median reported |
| Comparisons | react 19.2.8, react-dom 19.2.8, preact 10.29.8, preact-render-to-string 6.7.0 |

Tune with `BENCH_SAMPLES` and `BENCH_ITEMS`. Install `react react-dom preact preact-render-to-string` to reproduce the comparison rows; the benchmark skips them when absent.

| Renderer | median ops/s | median ms | p95 ms | HTML bytes | gzip |
|---|---:|---:|---:|---:|---:|
| Raw string baseline | 34,992 | 0.0286 | 0.0288 | 3,927 | 557 |
| Preact 10.29.8 (string) | 30,093 | 0.0332 | 0.0336 | 3,927 | 557 |
| buildhtml 2.0.0 | 4,814 | 0.2077 | 0.2091 | 3,929 | 565 |
| React 19.2.8 (static) | 2,256 | 0.4432 | 0.6388 | 3,927 | 557 |

All four produce the same page within two bytes.

Reactive compilation, which has no static-renderer equivalent to compare against:

| Renderer | median ops/s | median ms | p95 ms | HTML bytes | gzip |
|---|---:|---:|---:|---:|---:|
| buildhtml 2.0.0 reactive | 6,416 | 0.1559 | 0.1597 | 16,863 | 4,142 |

That page also emits 12,305 bytes of compiled inline JavaScript (3,499 gzip) — the browser code for the bindings it uses.

Read it this way:

- **About 2.1x faster than React** server rendering, for byte-identical output.
- **About 6x slower than Preact's string renderer**, which is a specialist at exactly this and does not build a mutable element tree, validate attribute keys, sanitize URLs, or collect scoped CSS.
- **About 7x slower than raw string concatenation.** **The baseline is not feature-equivalent**: it escapes text, but is otherwise a hardcoded template with no API, no element tree, no attribute validation, no URL sanitization, and no scoped CSS. It marks a lower bound on what JavaScript can do, not something you would ship.

At ~0.21 ms per page a single core renders roughly 4,800 pages per second, so for most applications rendering sits well below database and network time. If you are serving a very high volume of static pages and nothing else, Preact's string renderer or hand-written concatenation will beat it.

Absolute numbers depend on CPU, Node version, power state, and background load; only compare rows from the same run. Two consecutive runs on this machine agreed within ~1% for buildhtml and ~5% for Preact. The ratios are the portable part — earlier figures taken on an Intel i7-11800H showed the same ordering with a faster raw-string baseline, which widened the gap to ~11x.

### Client runtime size by feature

```bash
npm run benchmark:size
```

buildhtml ships no runtime library — every byte of browser JavaScript is generated per page from the features you actually use, so a page pays only for what it touches. There is no shared bundle to cache across pages. Measured in `prod` mode; "vs core" is the delta over a page that declares state but no bindings.

| Feature | bytes | gzip | vs core | gzip Δ |
|---|---:|---:|---:|---:|
| Static page (no reactivity) | 0 | 0 | — | — |
| Core runtime (state only) | 2,847 | 1,059 | — | — |
| + text binding | 3,662 | 1,268 | +815 | +209 |
| + event handler | 3,520 | 1,239 | +673 | +180 |
| + two-way input | 4,276 | 1,376 | +1,429 | +317 |
| + show/hide binding | 3,625 | 1,269 | +778 | +210 |
| + class binding | 3,676 | 1,285 | +829 | +226 |
| + attribute binding | 4,033 | 1,410 | +1,186 | +351 |
| + style binding | 3,742 | 1,301 | +895 | +242 |
| + element state | 3,071 | 1,127 | +224 | +68 |
| + computed | 3,149 | 1,183 | +302 | +124 |
| + lifecycle hooks | 4,140 | 1,395 | +1,293 | +336 |
| + portal | 3,006 | 1,117 | +159 | +58 |
| + oncreate | 3,204 | 1,157 | +357 | +98 |
| + liveList | 5,893 | 2,276 | +3,046 | +1,217 |
| + hash router | 2,988 | 1,121 | +141 | +62 |
| + history router | 4,443 | 1,757 | +1,596 | +698 |
| + views | 3,759 | 1,376 | +912 | +317 |

A fully static page ships **zero** JavaScript. The first reactive feature costs ~1 KB gzipped for the state proxy and cleanup observer; each additional facility is a few hundred bytes. `liveList` is the most expensive because it emits the `_mkEl` DOM builder.

`debug: true` in development adds the inspector and serialized callback sources — a text-binding page grows from 3,825 to 5,081 bytes (1,335 → 1,618 gzip). Production pages never include it.

## Requirements

- Node.js 18 or newer (CI runs 18, 20, 22, and 24)
- CommonJS and ESM
- No runtime dependencies

## Project

- [Changelog](CHANGELOG.md) — release notes, tagged `v<version>` from 1.2.5 onward
- [Contributing](CONTRIBUTING.md) — running the checks, engineering rules, release process
- [Security policy](SECURITY.md) — how to report a vulnerability privately, and what is in scope
- [Report a bug](https://github.com/0trebor0/buildhtml/issues/new/choose)

1.2.5 was published with npm provenance; 2.0.0 was published manually and has no attestation. See [Verifying a release](SECURITY.md#verifying-a-release).

## License

MIT
