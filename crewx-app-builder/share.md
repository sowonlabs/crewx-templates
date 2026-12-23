# Make an App that can be shared

Pages: `crewx skill crewx-app-builder share`, with no `.md`. A path that starts with `apps/`, `docs/` or `packages/` is in the CrewX repository: take code from there. Examples here use made-up documents.

## What sharing does

A person presses your App's share button. The CrewX Host opens its share sheet for one markdown document of your App, the person reads what goes up and presses **Share**, and gets a public link, `https://app.sowonai.com/t/<shareId>`. Anyone who opens the link, on a phone or a PC and without logging in, sees that document **in your App's own screen**, read-only. To make that happen the App screen file, `ui/index.html`, goes up with the document and runs on the receiver's device. A share button therefore means a public link: the whole document goes up as it is, so what your App writes into the document is what becomes public, and the sheet shows the person the full text first. A screen that only prints the raw markdown text is not a view mode. The receiver must see what your App draws for that document: the table, the schedule, the cards. An App without a view mode is still shared, but the receiver gets the Host's basic viewer (rendered markdown). A shared link is one of the places your App runs: [hosts](hosts.md).

| You build | Section |
|---|---|
| The App keeps its documents as markdown files | [Save documents with the file tools](#save-documents-with-the-file-tools) |
| The manifest says the App has a view mode | [Opt in](#opt-in) |
| The screen draws one document, read-only | [View mode](#view-mode) |
| `ui/index.html` loads nothing from outside | [One file](#one-file) |
| A button that starts the share | [The share button](#the-share-button) |
| A smaller screen file for a heavy App (optional) | [Heavy Apps: a light view file](#heavy-apps-a-light-view-file-optional) |
| Proof | [Test it](#test-it), [Checklist](#checklist) |

## Save documents with the file tools

Three Host tools read and write the App's markdown. Only the App's screen can call them: they are not in an agent's tool list, and an agent reads the same files from the workspace.

| Tool | Input | Result |
|---|---|---|
| `crewx_files_list` | `{ prefix?, after? }` | `{ items: [{ ref, version, bytes, modifiedAt }], next }`, sorted by `ref`, 200 to a page. `prefix` is a folder such as `workouts/`. Pass `next` back as `after` |
| `crewx_files_read` | `{ ref }` | `{ ref, text, version }` |
| `crewx_files_write` | `{ ref, text, expectedVersion }` | `{ ref, version }` |

`version` is `sha256:` plus 64 lowercase hex: the SHA-256 of the file's bytes, which for text is the UTF-8 text. `expectedVersion: null` creates the file and fails if it exists. A version string replaces the file only if it still has that version. The text is at most 256 KiB. A failed call returns `isError: true`, and the code is `structuredContent.error.code`:

| Code | Means |
|---|---|
| `DOCUMENT_CHANGED` | The conflict code: `expectedVersion` does not match the file (or it is `null` and the file exists). Read again for the new `version`, keep the person's unsaved text, and write only when the person decides to replace the newer file. [Screen](screen.md#the-document-the-file-tools) |
| `INVALID_REF` | The `ref` or an argument breaks the rules below, or a symbolic link lies on the path |
| `FILE_NOT_FOUND` | No such file |
| `TOO_LARGE` | The text is over 256 KiB |
| `IO_ERROR` | The file could not be read or written |
| `FILE_BUSY` | Another process holds the file: retry shortly. The desktop sends it; the phone does not |
| `FILES_UNAVAILABLE` | The Host cannot serve files to this window, for example an App that is not open in a conversation |

The file tools are listed in `tools/list` by default. `crewx_docs_share` is listed by default too. An operator turns sharing off with `CREWX_RESULT_SHARE=0` (any value other than absent or `1`, including an empty one, also turns it off). That removes `crewx_docs_share` only, not the file tools. Not every host lists every tool ([hosts](hosts.md#capabilities-by-host)), and an [older CrewX](compat.md) needs the variable set. So check `tools/list` before you use them, and keep the App working when one is missing.

A `server.ts` that writes a document uses `appFiles(this)` from `@crewx/sdk/app`, not `node:fs`. It gives `list`, `read` and `write` with the same refs, errors and `sha256:` versions as these tools, and a lock that holds across the App's processes. The Host sets `CREWX_APP_FILES_ROOT` to the App's document folder, and `appFiles()` reads it. The screen keeps calling the tools.

Call them through the MCP App client the screen already has. Workout Log's `toolCall()` in `apps/workout-log/ui/index.html` does this over its own bridge; with the ext-apps `app` object it is:

```js
// One call to a Host tool. A failure throws an error that carries the Host's code.
async function fileCall(name, args) {
  const result = await app.callServerTool({ name, arguments: args });
  if (result.isError) throw Object.assign(new Error(name), { code: result.structuredContent?.error?.code ?? 'IO_ERROR' });
  return result.structuredContent;
}

const ref = 'workouts/2026-10-05-w_demo_1.md';
const { text, version } = await fileCall('crewx_files_read', { ref });
await fileCall('crewx_files_write', { ref, text: `${text}\n- one more line\n`, expectedVersion: version });
```

`@crewx/sdk/app-ui` (`packages/sdk/src/app-ui/index.ts`) wraps the same calls as `readFile(app, { ref })`, `writeFile(app, { ref, text, expectedVersion })` and `share(app, { ref })`. A failure throws `CrewxAppToolError` with `.code`. Travel Planner imports it in the CrewX repository, where it resolves from the workspace SDK. If the SDK version you build with does not export `./app-ui` (`npm view @crewx/sdk exports`), use `fileCall` as above. `listFiles()` returns the Host's shape, `{ items, next }`, where each item is `{ ref, version, bytes, modifiedAt }` and `next` is `null` on the last page. Read the page with `listFiles()`, or with `fileCall('crewx_files_list', …)` as Workout Log does, and pass `next` back as `after`.

### The ref

A `ref` is the document's name inside the App's file root.

| Rule | Detail |
|---|---|
| Form | Normalized to NFC. One to three parts joined with `/`, such as `workouts/2026-10-05-w_demo_1.md` |
| Each part | A Unicode letter or digit first, then letters, digits, combining marks, `_` and `-`. At most 100 characters. Korean names are fine |
| The last part | A name of that form, then `.md`. No other dot in it |
| Whole ref | At most 200 characters. No `..`, leading `/`, `\`, empty part, space or other extension: `INVALID_REF` |

A name that is NFD on a Mac disk is read as the same file, and the Host returns and stores the NFC name.

### Where the files live

Without a declaration the root is `docs/apps/<appId>/` in the workspace, where `<appId>` is the manifest `name`. Workout Log does this, and `workouts/2026-10-05-w_demo_1.md` is `docs/apps/workout-log/workouts/2026-10-05-w_demo_1.md`.

An App whose `server.ts` writes its documents with `node:fs` is **desktop-only**: it must set `_meta["dev.crewx"].desktopOnly` to `true` ([manifest](manifest.md#desktoponly)), and the phone then refuses to install it. A shared link can still show its documents, read-only. Prefer moving its storage to `crewx_files_*`, which the desktop and the phone both serve. The phone keeps its own copy of the files: a document written on the desktop does not appear there by itself. Travel Planner (`apps/travel-map`) keeps `docs/trips/<trip>.md` through its own `server.ts`. So the file tools read the same files, it declares the folder inside `_meta["dev.crewx"]` ([Opt in](#opt-in) shows where):

```json
"files": { "root": "docs/trips" }
```

| `files.root` rule | |
|---|---|
| Who may declare it | An App whose folder is in this workspace (you wrote it here, under `apps/`), and the Apps that ship with CrewX. An App installed from the market always gets `docs/apps/<appId>/`, whatever it declares |
| Shape | Exactly `{ "root": "<folder>" }`, a path inside the workspace, with `/` between parts |
| Depth | Two to four parts. A top-level folder alone (`docs`) is refused: it would hold every file of the workspace |
| First part | Not `.git`, `.crewx`, `node_modules`, `apps` or `skills`, in any letter case |
| Each part | The ref rule's name form: a letter or digit first, then letters, digits, combining marks, `_` and `-`. No `.`, no space. At most 100 characters. At most 200 in all. No `..`, no leading `/` or `~` |

A root that breaks a rule rejects the whole App with `MANIFEST_INVALID`, at `files.root` or `files`.

## Opt in

```json
"_meta": {
  "dev.crewx": {
    "entry": "ui/index.html",
    "files": { "root": "docs/trips" },
    "share": { "view": true }
  }
}
```

That is an excerpt of `manifest.json`: `files` and `share` sit inside `_meta["dev.crewx"]`, next to `entry`, `surfaces`, `size` and the other keys, and `files` is only for an App that declares its own folder. `"share": { "view": true }` says: this App has a view mode, so the receiver gets the App's screen. Without it a document of the App can still be shared, and the receiver gets the Host's basic viewer. Only two shapes are valid: `{ "view": true }` and `{ "view": true, "entry": "<file>" }` ([Heavy Apps](#heavy-apps-a-light-view-file-optional)). Each of these rejects the App (`MANIFEST_INVALID`, rule `share-shape`): `view: false`, `{}`, `entry` alone, any other key.

An App installed from the market is always shown in the basic viewer, with or without the opt-in (stage 1 of markdown share). The share sheet says which viewer the receiver gets (**View mode: Shown in the app screen** or **Shown in the standard view**), and gives a reason when it is the basic one:

| Sheet line (English) | Cause | Fix |
|---|---|---|
| This app came from the marketplace, so it will use the standard view. | Installed from the market | None |
| This app supports the standard view only. | No `share` in the manifest | Opt in |
| This app screen uses other files, so it will use the standard view. | The screen file loads something from outside | [One file](#one-file) |
| This App's view-only screen file was not found, so it shows in the basic view. | The screen file, or the file `share.entry` names, is missing or can't be read | Build it, or fix the path |

## View mode

When a shared link is opened, your `ui/index.html` runs in a frame on the receiving page, and that page plays the Host. In its `ui/initialize` answer, `hostContext["dev.crewx"]` is:

```json
{ "mode": "view", "ref": "workouts/2026-10-05-w_demo_1.md", "share": { "shareId": "…", "revision": 1 } }
```

The desktop Host sends `dev.crewx` too, as `{ "mode": "edit", "ref": "…" }`, when it opens the App for one document ([single-document mode](screen.md#single-document-mode)). So test `mode === "view"`, never just whether `dev.crewx` is there. `hostContext.locale` is the language to draw in. Read it, with English as the fallback.

The receiving page shows its title and a loading cover until your App reads the document. That read, `crewx_files_read` for `ref` with a success answer, is the ready signal. If the frame has not loaded 20 seconds after the page made it, or has not read the document 8 seconds after `load`, the page removes your screen, shows the basic viewer and does not come back. So read first, and keep work that takes long until after the read.

This is Travel Planner's start (`apps/travel-map/ui/app.js`, `main()` and `openView()`), trimmed. Workout Log does the same by hand in `connect()` and `loadView()` of `apps/workout-log/ui/index.html`.

```js
async function main() {
  await app.connect(); // ui/initialize, then ui/notifications/initialized
  const context = app.getHostContext() || {};
  ui.locale = String(context.locale || '').toLowerCase().startsWith('ko') ? 'ko' : 'en';
  const dev = context['dev.crewx'];
  if (dev?.mode === 'view') {
    ui.viewOnly = true;
    await openView(dev.ref); // the first call after the handshake
    return;                  // nothing of edit mode starts
  }
  // edit mode continues here: tools/list, state, size notices
}

async function openView(ref) {
  try {
    if (typeof ref !== 'string' || !ref.endsWith('.md')) throw new Error('the host gave no document');
    const file = await readFile(app, { ref }); // crewx_files_read, from @crewx/sdk/app-ui
    Object.assign(state, viewScreenState(file.text, ref.slice(0, -3), file.version)); // a browser-only parser
  } catch (error) {
    ui.viewFailed = true; // the screen draws one line: copy('viewFailed')
  }
  render();
}
```

What a view does:

1. **Reads one document and draws it.** Read `ref` with `crewx_files_read` right after `ui/initialize`. Parse it in the browser: a module the bundle pulls in must not import `node:` modules. Draw what the App normally draws for this document, and make it work at 360 px wide first: the receiver is usually on a phone.
2. **Hides what does not belong.** No edit, create, delete or save control. No switch to another document, trip, workout or list. No local file path. No "tell the conversation" line. No control that leaves the frame. Show a checkbox as a mark, not as an input.
3. **Calls nothing else.** No tool of the App's own `server.ts`, no `crewx_files_write`, no `crewx_docs_share`, no `updateModelContext`, no `openLink`. Travel Planner sends only `ui/initialize`, `ui/notifications/initialized` and the read. Workout Log adds one `tools/list`.
4. **Makes no outside request.** No map tiles, photos, web fonts, scripts or `fetch`. Draw without them: a plain background where a map tile would be, nothing where a photo would be.
5. **Shows an outside link as plain text.** The frame cannot open one.
6. **Fails with one line.** If the read fails or the text is not a document your App reads, draw one localized line, such as "This trip can't be opened", and nothing else: no control, no path, no error code, no stack. Cover a missing `ref`, `FILE_NOT_FOUND`, `READ_ONLY` and a broken document.

The receiving page answers like this (the captured exchange is in `docs/result-share/view-host-conformance/README.md`):

| Request from your App | Answer |
|---|---|
| `ui/initialize` | The Host's usual answer plus `hostContext["dev.crewx"]`. It may leave out capabilities a view doesn't need, such as `updateModelContext` |
| `tools/list` | `crewx_files_list` and `crewx_files_read` only |
| `crewx_files_read` of the shared `ref` | `{ ref, text, version }` |
| `crewx_files_read` of another `ref` | `FILE_NOT_FOUND` |
| `crewx_files_list` | The shared document, when it is under the `prefix` |
| Any other `tools/call` | An error, `READ_ONLY` |
| Any other request | JSON-RPC error `-32601` |
| A notification | Ignored. `ping` gets `{}` |

The frame is `<iframe sandbox="allow-scripts">` with a Content-Security-Policy, so the page runs with an opaque origin:

| It does | Result in the frame |
|---|---|
| `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie` | May throw. Wrap each use, or don't use them in a view |
| `fetch`, XHR, WebSocket, `EventSource`, beacons | Blocked (`connect-src 'none'`) |
| `alert`, `confirm`, `prompt`, a form submit | Do nothing |
| `window.open`, `target="_blank"`, leaving the page | Blocked |
| An image or media file by URL | Only `data:` and `blob:` load |
| A font by URL | Only `data:` loads |
| A script or style from a file | Scripts run inline, from `blob:` or from `data:`. Styles run inline only |

## One file

The screen file that goes up must load nothing from outside itself. If it does, the App still shares, but the receiver gets the basic viewer, and the sheet says "This app screen uses other files".

The check reads the HTML, the `<style>` blocks, `style=""` attributes and the script text. It counts these as outside:

- `<script src>` and `<link href>`, also `<base href>`, `<img src|srcset>`, `<source>`, `<video src|poster>`, `<audio>`, `<track>`, `<iframe src>`, `<embed>`, `<object data>`, `<input type="image" src>`, and SVG `<image href>` and `<use href>`
- CSS `url(…)` and `@import`
- `import … from`, `export … from` and `import("…")` in a script

An empty value, `#fragment`, `data:`, `blob:` and `about:blank` stay inside. A plain `<a href>`, a form target, and URL text inside the bundle (a string such as `"https://map.example.com/"`, `new URL(…)` or a template for a tile address) are not references and do not count. The scan reads text, it does not run the script: a string or comment that never ends counts as outside.

Make the file with the build the `note-pad` example and `apps/travel-map/build.mjs` use: bundle `ui/app.js` with esbuild as an IIFE, inline the result into `ui/index.source.html`, and write `ui/index.html`. [Quickstart](quickstart.md) walks through it. Keep the screen file under 16 MiB, or it is shared as markdown with no reason on the sheet. Inline images and fonts as `data:` URLs only when a view needs them, and mind the size: [Heavy Apps](#heavy-apps-a-light-view-file-optional).

## The share button

The button is part of the App's own screen. It is never in view mode, and it is shown only while `tools/list` has `crewx_docs_share`. This is Travel Planner (`apps/travel-map/ui/app.js`, `main()` and `shareTrip()`), trimmed:

```js
// in edit mode, after tools/list
ui.shareTool = (tools.tools || []).some(tool => tool.name === 'crewx_docs_share');
```

```js
import { share } from '@crewx/sdk/app-ui';

// The sheet tells the person how these ended, so the App adds no line.
const SHEET_ANSWERED = ['SHARE_CANCELLED', 'FILE_NOT_FOUND', 'TOO_LARGE', 'SHARE_NOT_LOGGED_IN', 'SHARE_LIMIT', 'SHARE_UNAVAILABLE'];

async function shareTrip() {
  if (ui.sharing || ui.viewOnly || !state.trip) return;
  ui.sharing = true; // the button is off while the sheet is open
  render();
  try {
    await share(app, { ref: `${state.trip.id}.md` }); // resolves when the sheet closes
  } catch (error) {
    const code = error?.code;
    if (SHEET_ANSWERED.includes(code)) return;
    showShareLine(copy(code === 'SHARE_BUSY' ? 'shareBusy' : 'shareFailed'));
  } finally {
    ui.sharing = false;
    render();
  }
}
```

Every call opens the Host sheet. Nothing is uploaded until the person presses **Share** on it. The sheet shows the title, the App, the view mode, the full text (with a way to read the original) and then the link. Sharing the same App and `ref` again keeps the link, replaces the content and raises `revision`. Only one sheet is open in the Host at a time. A sheet left open closes after 10 minutes with `SHARE_CANCELLED`, and while it is open the Host sends a progress note every 20 seconds.

On success `share()` returns `{ shareId, url, revision, status: "active", viewer: "app" | "markdown" }`. The sheet already shows the link, so the App adds nothing. The `ref` must be a file that exists: Workout Log reads it first and writes it when it is missing (`shareWorkout()`), then shares.

| Code | Who answers | The App |
|---|---|---|
| `SHARE_CANCELLED` | The sheet: cancelled, closed, or 10 minutes passed | Nothing |
| `FILE_NOT_FOUND`, `TOO_LARGE` (over 256 KiB) | The sheet | Nothing |
| `SHARE_NOT_LOGGED_IN`, `SHARE_LIMIT`, `SHARE_UNAVAILABLE` | The sheet: the person signs in there; a limit or an outage shows there | Nothing |
| `SHARE_BUSY` | A sheet for another document is already open in this Host | One line: "Another share sheet is open" |
| `INVALID_REF`, a transport error, anything else | Nobody | One generic line: "Could not share this trip" |

The call waits for the person, so its wait is long. `share()` allows 20 minutes per call and extends the wait on each progress note. An App that calls `tools/call` itself must wait 10 minutes or more: the MCP SDK's default is 60 seconds, which ends the call while the sheet is still open. This is what `share()` sends:

```js
await app.callServerTool(
  { name: 'crewx_docs_share', arguments: { ref } },
  { timeout: 20 * 60 * 1000, resetTimeoutOnProgress: true, onprogress: () => {} }, // onprogress makes the SDK send a progress token
);
```

Workout Log has its own bridge and calls the tool with a 20 minute timeout (`SHARE_TIMEOUT_MS`).

## Heavy Apps: a light view file (optional)

The receiver's phone downloads your screen file before anything shows. The target is **5 seconds from opening the link to the first App screen** (`md-share-ready`), measured in the lab. If your screen file is too big for that, bundle a smaller one for the view and point the manifest at it:

```json
"share": { "view": true, "entry": "ui/view.html" }
```

The file at `entry` goes up instead of `ui/index.html`. The App's normal screen is not uploaded. Its rules are the same as for the normal file: the [View mode](#view-mode) rules and the [One file](#one-file) rule. `entry` is a path inside the App folder: one to three parts, each starting with an ASCII letter or digit and then only ASCII letters, digits, `.`, `_` and `-`, ending in `.html`, at most 200 characters. If the file is not there, the share goes out with the basic viewer, and the sheet says so. It never falls back to `ui/index.html`.

Add a second bundle to `build.mjs`. Its entry file imports only what the view needs: the read, the parser and the drawing, not the editor, the engine or a large library.

```js
// build.mjs: one bundle per screen, each inlined into its own page
import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const screens = [
  { script: 'ui/app.js',  source: 'ui/index.source.html', output: 'ui/index.html' },
  { script: 'ui/view.js', source: 'ui/view.source.html',  output: 'ui/view.html' },
];
for (const screen of screens) {
  const bundle = await build({ entryPoints: [screen.script], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2022'], minify: true });
  const code = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const source = await readFile(screen.source, 'utf8');
  await writeFile(screen.output, source.replace('<script data-app></script>', () => `<script data-app>${code}</script>`), 'utf8');
}
```

This is `apps/travel-map/build.mjs` with a loop. The `() =>` matters: a replacement string would treat `$&` in the bundle as a pattern.

**Measure it** in the CrewX repository, with a made-up document, never a real one:

```bash
node docs/result-share/load-time/measure.mjs --app apps/<id> --doc <made-up.md> --ref <its ref> --runs 3
node docs/result-share/load-time/measure.mjs --app apps/<id> --sizes-only   # sizes only, no browser
```

The script serves the file to a phone-sized Chromium under the lab conditions: 390 × 844, no cache, 9 Mbps down, 1.5 Mbps up, 150 ms latency, CPU 4 times slower. It plays a miniature of the receiving page and its view host. It measures `share.entry` when the manifest has one, else `entry`. Read the line `navigation start → md-share-ready` and the line `target 5000 ms: median within, max within`. Exit 0: every run was ready. Exit 2: a lab condition was not seen, so the numbers don't count. Exit 3: a run never reached ready, and `runs[].messages` in the `--out` file shows how far the App got. Details: `docs/result-share/load-time/README.md`. As a rule of thumb, at 9 Mbps each MB of gzip costs about 0.9 seconds before your code runs. Without the CrewX repository you don't have the script: get the size with `gzip -c ui/index.html | wc -c` and estimate from the rule.

## Test it

Take the test setup of `apps/travel-map/tests/view.test.mjs`. It loads the real `ui/index.html` into jsdom, inside an iframe, against a fake Host that answers like the receiving page, and it needs `jsdom` as a dev dependency. Run it with `node --test tests/view.test.mjs`. It checks:

| Test | Asserts |
|---|---|
| Messages (V1) | A view sends exactly `ui/initialize`, `ui/notifications/initialized` and one `crewx_files_read` of its `ref`, and nothing else |
| Read first (V2) | The read is first after the handshake, and the first draw comes after it |
| Content (V3) | The days, times, lines and totals the App draws are on screen. No `input`, `textarea` or `select`, and none of the edit buttons |
| No network (V4) | `fetch`, XHR, WebSocket, `EventSource` and `sendBeacon` are replaced by recorders and see nothing. No tile or photo, and no `src` or `href` outside `data:`, `blob:` and `#` |
| Opaque origin (V5) | `localStorage`, `sessionStorage`, `indexedDB` and `document.cookie` throw, dialogs are recorded, and the document still draws |
| Failure lines (V6) | A missing file, a broken document and a missing `ref` each show the one line, in English and Korean, with no control and no path or stack text |
| Outside links (V7) | No anchor, and the address shows as text |
| Share button (E1–E5) | Shown only when `tools/list` has `crewx_docs_share`. A press calls it with `{ ref }`. The button is off while the sheet is open. `SHARE_BUSY` shows one line and an unexpected code shows the generic line. The sheet's own codes show none. A view never shows the button |

The same file has three more checks to reuse:

- **One-file test** ("ui/index.html is one self-contained file…"). It reads `ui/index.html` and fails on a `<script src>`, a `<link href>`, a CSS `url()` that is not `data:` or `blob:`, or an `import` of a file or an address. `apps/workout-log/test/app.test.mjs` has the same as SF1, and SF2 greps the page source for storage, cookie, dialog and `fetch` calls.
- **No `node:` in the view's modules.** The test reads the source of each pure module the view uses (a list of files in the test) and fails on a `from 'node:…'`, so the browser bundle never reaches the Node-only engine.
- **Manifest test.** It asserts the `files` and `share` values you meant. Then run `crewx app check <app>`: it must report 0 errors, and no `MANIFEST_INVALID`.

Then capture the view at **360 px and 1440 px**, from the fake Host. 360 px stands for the receiver's phone. `apps/workout-log/qa/md-share-view/capture.mjs` shows how. It needs the repository's `puppeteer-core` and a `chrome-headless-shell` that is already on the machine: the one `CHROME_PATH` names, or the copy Playwright or Puppeteer keeps in its cache. It never starts the installed Google Chrome or Chrome for Testing, and it stops with one line when it finds no shell. As written it captures Workout Log at 390 and 1440 px, so adapt its host, document and widths to your App. Open both pictures and look at them. The pass mark is the App's own screen. A picture that shows no more than the document's raw characters is not a view mode.

## Checklist

- [ ] Documents are markdown files written with `crewx_files_write`, or the App declares the `files.root` of the folder it already uses. Every `ref` follows the ref rule.
- [ ] `_meta["dev.crewx"]` has `"share": { "view": true }`, and `crewx app check <app>` reports 0 errors.
- [ ] With `hostContext["dev.crewx"].mode === "view"`, the screen reads `ref` with `crewx_files_read` right after `ui/initialize` and calls nothing else.
- [ ] The view draws the App's own screen for the document, seen at 360 and 1440 px. It is not the raw text.
- [ ] The view has no edit, create, switch, local path or leave-the-frame control. Outside links are plain text.
- [ ] The view makes no outside request, and it works with storage, cookies and indexedDB throwing and with dialogs doing nothing. No `node:` module is in the bundle.
- [ ] A missing file, a broken document and a missing `ref` each show one localized line, nothing else.
- [ ] `ui/index.html` is one file: the one-file test passes, and the share sheet says "Shown in the app screen" for a real document.
- [ ] The share button shows only when `tools/list` has `crewx_docs_share`, never in view mode, and is off while the sheet is open. The App shows a line for `SHARE_BUSY` and for an unexpected failure, nothing else.
- [ ] A `tools/call` the App makes itself to `crewx_docs_share` waits 10 minutes or more, or the App uses `share()`.
- [ ] The first App screen is ready in under 5 seconds in the lab (`measure.mjs`), or the App has a `share.entry` light file that meets it.
- [ ] Tests, captures and examples use made-up data only.
