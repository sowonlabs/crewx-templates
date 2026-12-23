# Quickstart

Pages: `crewx skill crewx-app-builder quickstart`, with no `.md`.

```bash
mkdir -p apps
cp -R <skill>/examples/note-pad apps/note-pad
cd apps/note-pad
mv manifest.json.example manifest.json   # in your copy only: turns the example manifest on. Do this before the first build
npm install --include=dev      # the screen's build tools. Never add --omit=optional (below)
npm run build                  # crewx app build (dist/, manifest.json), then ui/index.html
npm test                       # all passing
cd ../..
crewx app build apps/note-pad --check                                                       # exit 0: dist/ is in step with server.ts
crewx app check note-pad                                                                    # Summary: 0 errors, 0 warnings
crewx app run --dev note-pad stats --input '{"chunks":["SGVsbG8"]}'                         # data.receipt.outcome: "succeeded", data.result: {"words":1,"characters":5}
crewx app dev note-pad                                                                      # opens the dev tab (a person's step). File reads there answer FILES_UNAVAILABLE: see below
```

The example ships its manifest as `manifest.json.example`, so that CrewX does not take the skill folder for an App. Rename it to `manifest.json` in your copy under `apps/`, never inside the skill folder. Do it before the first build: a build that finds no `manifest.json` creates one without `icon`.

Run this from your workspace root, the folder that contains `apps/`. `<skill>` is the folder of this skill; an agent finds it from the `SKILL.md` path in its skill list. Copy the example, not a sibling App, and never a `dist/` or a generated `ui/index.html`: the build writes those. `check`, `run --dev` and `dev` ask a CrewX server about the App, so its folder must be inside the workspace that server has registered. From a git worktree or a copy elsewhere they may answer `NOT_FOUND` (exit 6) if the folder is outside the registered workspace. That does not mean the App is broken: verify the id and the workspace, do what needs no server and mark the rest unverified ([SKILL.md](SKILL.md#if-a-command-stops-you)). `--include=dev` installs the build tools even where `NODE_ENV=production`. Apps are found under `apps/<name>/`, and `check`, `run --dev` and `dev` only look there. `npm run build` runs `crewx app build`, so `crewx` must be on your `PATH`.

`crewx app build` needs no `npm install`: it brings its own bundler and SDK, and uses the esbuild in the App's `node_modules` only when there is one. The install is for `build.mjs`, which bundles the screen with esbuild. esbuild keeps its binary in an optional dependency, so an install with `--omit=optional` and install scripts off leaves it without one. `crewx app build` then stops with `BUILD_FAILED` and `The package "@esbuild/darwin-arm64" could not be found` (the name follows your platform). Install again without the flag. Deleting `node_modules` also lets `crewx app build` work again, with its own esbuild, but `node build.mjs` still needs the install.

The note is a document in the workspace, `docs/apps/note-pad/note.md`: the App's default folder and the file `note.md` in it. The screen reads and writes it with the host's file tools, and the host creates the file on the first save. Those tools reach the document only through an App that is open in a conversation. The dev tab shows the screen, but a file read there answers `FILES_UNAVAILABLE`, so open the App in a conversation (`crewx app open note-pad`, or from the App list) to see the document. CrewX lists the file tools by default (an older one may not: [Older CrewX](compat.md)). Without the tools the screen says `Files are not available` and does nothing else. On a phone the App has these tools too, over the phone's own copy of the file ([hosts](hosts.md#the-phone)).

In a conversation, type and press Save: "Saved." appears and the file holds your text. Change `docs/apps/note-pad/note.md` outside the App and press Save: the screen says the file changed and keeps your text unsaved. Press Reload: the newer text appears.

## What is in the folder

```text
note-pad/
├── server.ts               the backend: `stats`, a computation only. The build needs this file. The document is not stored here
├── manifest.json           the manifest: name, version, icon, size, outside connections. No `actions`. In the skill folder it is `manifest.json.example`
├── icon.svg                the App's picture on its tile in the drawer, named by `icon` in manifest.json. Draw your own
├── dist/                   crewx app build output: server.mjs, main.mjs and tools.json. Commit it
├── SKILL.md                the App's manual for agents
├── package.json            scripts `build` and `test`. No `bin`
├── build.mjs               bundles ui/app.js, ui/note-screen.js and the SDK into ui/index.html
├── test/app.test.mjs       `stats` through dist/main.mjs, the screen's rules against a fake host (open by ref, save with expectedVersion, the notices, model context, a host with no `stats`), tools.json in step, a check of the built page
└── ui/
    ├── index.source.html   the screen's markup (you edit this)
    ├── app.js              the SDK wiring: connect, App tool handlers, file tool discovery and the host's notice (you edit this)
    ├── note-screen.js      the screen's rules: which document, saving, the draft, the notices, what the agent is told (you edit this)
    └── index.html          build output. Don't edit it
```

`build.mjs` works unchanged for any App. Edit `server.ts`, `index.source.html` (the markup), `app.js`, `note-screen.js`, `icon.svg`, `SKILL.md`, `test/app.test.mjs` and the names in `package.json`. `npm install` adds `node_modules/` and `package-lock.json`: keep `node_modules/` out of git. `dist/` is not in the example: the build writes it, and CrewX needs it. Without `dist/tools.json` the App has no tools and `check` says `MANIFEST_INVALID` at `_meta["dev.crewx"].actions (missing-key)`. Without `dist/main.mjs` every run ends `EXEC_DENIED`, and without `dist/server.mjs` it ends `EXECUTION_FAILED`. There is no `ui/state.json`: the App keeps no state, so the state starts empty. The files that carry the App follow. `server.ts`, `manifest.json` and `ui/app.js` are the example's files, unchanged; `ui/note-screen.js` is the screen's logic, which is too long to copy here, so read it in the example.

### `server.ts`

```ts
import { AppError, CrewXApp, Tool } from '@crewx/sdk/app';

// server.ts is optional. This App keeps one computation here and no storage: the note itself is a document, which the
// screen reads and writes with the host's file tools (crewx_files_read and crewx_files_write). So the screen also opens,
// reads and saves where server.ts does not run, such as the phone, which keeps its own copy of the file. Nothing in this
// file touches a file.

export default class NotePad extends CrewXApp {
  // Read once: `crewx app build` creates manifest.json from this when the file is missing.
  static definition = {
    manifestVersion: 2, pluginId: 'note-pad', definitionId: 'note-pad', version: 1,
    name: 'Note pad', description: 'Shared note kept in the document docs/apps/note-pad/note.md: read it, add to it or rewrite it. The person edits it on screen.',
    entry: 'ui/index.html', surfaces: ['inline', 'panel'], size: { height: 420 }, stateProjection: { allow: [] },
  } as const;

  // The text comes as base64url chunks: CrewX refuses a plain string that starts with "/" or contains "<b>".
  @Tool({
    name: 'stats', description: 'Count the words and characters of the note text, sent as base64url chunks.', capability: 'note.read', mutation: false,
    inputSchema: {
      type: 'object',
      properties: { chunks: { type: 'array', maxItems: 16, items: { type: 'string', maxLength: 4096 } } },
      required: ['chunks'], additionalProperties: false,
    },
    resultProjection: { allow: ['words', 'characters'] },
  })
  stats({ chunks }: { chunks: string[] }) {
    if (!Array.isArray(chunks) || chunks.some((chunk) => typeof chunk !== 'string')) throw new AppError('CHUNKS_INVALID', null, { outcome: 'rejected' });
    const text = Buffer.from(chunks.join(''), 'base64url').toString('utf8');
    return {
      words: text.split(/\s+/u).filter(Boolean).length,
      characters: [...text].length,
    };
  }
}
```

`definition` is the App's header: its name, size and visible state. In it `manifestVersion` is always `2`, and the build stops for any other value. `pluginId` becomes the manifest's `name`, `name` its `display_name`, and `version` (a whole number) its `definitionVersion`; the manifest's own `version` starts at `0.1.0`. The other keys keep their names. The `@Tool` methods are its tools, and the tool list is never written by hand. What a method may do and return is in [backends](backends.md). Every manifest key is in [manifest](manifest.md).

What `server.ts` does, and why it does not hold the note:

- **The note is a document, and `server.ts` keeps no storage.** The screen opens the document with `crewx_files_read`, saves it with `crewx_files_write` and the `version` the host gave, and never computes a version itself ([screen](screen.md)). Because `server.ts` writes no file, the screen can open and save the document on a host that does not run `server.ts`, such as the phone. The phone keeps its own copy of the file: a note written on the desktop does not appear there by itself ([hosts](hosts.md)). An App whose `server.ts` writes files is desktop-only: [manifest](manifest.md#desktoponly) says how to declare it.
- **`stats` is the one computation.** It counts the words and characters of the text the screen sends, and the screen shows the counts. A host that lists no such tool, as the phone does, gets no count and the note still works. Its text goes as base64url chunks, because an action input that starts with `/` or holds a tag is refused with `INPUT_INVALID`. The document is different: `crewx_files_write` took a text that starts with `/` and holds `<b>` unchanged on the isolated host, so the screen sends the document as a plain string. The chunks rule stays for action inputs.
- **The 16 chunks and the 48,000 characters of text are this example's choice.** The platform limit is a request of 2 MiB, stored state included ([Limits](reference.md#limits)). Above the cap the screen shows no count and the note still works. Size the cap to your own data.
- **State belongs to one conversation.** Anything a person should keep, edit elsewhere or share belongs in a document in the workspace, as here. In the note-pad design an agent edits that document with its own file tools, because its manual says it may, and the person presses Reload. An App whose writes must be validated or versioned beyond the version check uses named actions instead ([agents](agents.md#choose-the-agents-route-per-task)).

### `dist/`

```text
dist/server.mjs     server.ts and the SDK, bundled
dist/main.mjs       the file CrewX starts: `node dist/main.mjs`, no argument, once per press
dist/tools.json     the tool list: one entry per @Tool, written from its options (here `stats`)
```

There is no launcher to write and no command to name: CrewX starts `dist/main.mjs` itself, one request on stdin and one response on stdout. `crewx app build` picks the mode from `package.json`: with no `bin` and no `crewx.app.command` the App is `server.ts`-only, as here. Add either one and the build switches to the CLI bridge, which needs a launcher file and writes `actions` into the manifest again ([Wrap an existing CLI](backends.md#wrap-an-existing-cli)): leave them out of an App you write now. If `dist/server.mjs` is there but cannot load (a syntax error, a package missing from `node_modules`), the run ends `EXECUTION_FAILED` and CrewX stores `{ error: { code, detail } }` as the new state, which replaces what was stored.

### `ui/app.js`

```js
import { App } from '@modelcontextprotocol/ext-apps';
import { ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { createNoteScreen, DOCUMENT_CHANGED } from './note-screen.js';

export async function openNoteApp(elements, transport) {
  // A host that supports App tools can discover them. Older hosts still open, read and save normally.
  const app = new App({ name: 'Note pad', version: '1.0.0' }, { tools: {} }, { autoResize: !transport });
  const screen = createNoteScreen({
    callTool: (name, args) => app.callServerTool({ name, arguments: args }),
    screen: elements,
    host: app,
  });

  // Register App tools and the host's document-change notice before connecting.
  app.onlisttools = async () => ({ tools: screen.listAgentTools() });
  app.oncalltool = async (params) => screen.callAgentTool(params);
  app.fallbackNotificationHandler = async (notification) => {
    if (notification.method === DOCUMENT_CHANGED) await screen.documentChanged(notification.params);
  };

  await app.connect(transport);
  const { tools } = await app.request({ method: 'tools/list', params: {} }, ListToolsResultSchema);
  await screen.start({ hostRef: app.getHostContext()?.['dev.crewx']?.ref, tools });
  return app;
}

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  openNoteApp({ text: $('text'), save: $('save'), reload: $('reload'), message: $('message'), file: $('file'), stats: $('stats') })
    .catch((error) => {
      $('message').textContent = `Couldn’t connect to CrewX: ${error.message}`;
      $('message').className = 'error';
    });
}
```

`app.js` connects, lists the tools and passes the host's notice on. The rules are in `ui/note-screen.js`, which is the file to read to learn the pattern: it opens the document named by `hostContext["dev.crewx"].ref` when the host gives one, and otherwise `note.md`; it reads with `crewx_files_read`; it saves with `crewx_files_write` and the `version` the host gave (`null` for a new file); when the host says the document changed it keeps the person's unsaved text and says so. Its `publishContext()` tells the agent what is on the screen, which is why `app.js` passes it `host: app` ([screen](screen.md#talking-to-the-ai-and-opening-links)). How the screen behaves is in [screen](screen.md).

### `manifest.json`

The example ships this file as `manifest.json.example`; your copy renames it to `manifest.json` (see the top of this page). `crewx app build` creates it when it is missing, and removes `_meta["dev.crewx"].actions` from it on every run. The rest is yours to edit. The build keeps `icon`, but it never writes it: a `manifest.json` that the build creates has no `icon` key.

```json
{
  "manifest_version": "0.3",
  "name": "note-pad",
  "display_name": "Note pad",
  "version": "0.1.0",
  "description": "Shared note kept in the document docs/apps/note-pad/note.md: read it, add to it or rewrite it. The person edits it on screen.",
  "icon": "icon.svg",
  "_meta": {
    "dev.crewx": {
      "definitionVersion": 1,
      "entry": "ui/index.html",
      "surfaces": [
        "inline",
        "panel"
      ],
      "size": {
        "height": 420
      },
      "stateProjection": {
        "allow": []
      }
    }
  }
}
```

It declares no `files`, so the App's folder is the default, `docs/apps/note-pad/`, and `note.md` is its document. Declare `files.root` only to point the file tools at a folder that already holds your documents ([manifest](manifest.md#share-and-files-keys)). `stateProjection.allow` lists the state fields the screen and the AI can see. It is empty here, because the document is the data. `size` is required. A `definition` without `size` builds without complaint and `check` then reports `✕ manifest.json  MANIFEST_INVALID  _meta["dev.crewx"].size (missing-key)`. Add `"size": { "height": 420 }` to `_meta["dev.crewx"]` in `manifest.json`, and `size: { height: 420 }` to `definition` so a later new manifest has it too. Every key is described in [manifest](manifest.md).

`crewx app build --check` writes nothing and exits 1 (`BUILD_STALE`) when a file of `dist/` or the manifest is out of date. `crewx app build --watch` rebuilds on every change.

## Add an opt-in screen tool

For the [Android collaboration QA host](hosts.md#android-collaboration-development-and-qa), keep the `{ tools: {} }` capability in `ui/app.js` and assign `onlisttools` and `oncalltool` before connecting. In a copy under `apps/<name>/`, put the tool definition, validation and the operation it calls in your screen module (`ui/note-screen.js` in the example). Rebuild the single HTML file with `npm run build`.

The v1 opt-in is `_meta['dev.crewx/agent'] = { v: 1, ask: 'always' }` on the tool returned by `onlisttools`. The schema is a flat object with named string fields, explicit required keys and `additionalProperties: false`. The screen checks the tool name, the exact argument keys, types and size before editing. Reuse the screen's version-checked save path, refuse writes when the editor has a draft, and re-read and publish context after saving. Return MCP text content and a structured outcome. Use the existing manifest and desktop `server.ts` path for desktop actions.

## Make it yours

Write down four things first: what the document holds, what the screen shows, what it shows for a missing document or a failure, and which tasks an agent should be able to do, by which route ([Agents](agents.md#choose-the-agents-route-per-task)). Edit the sources in steps 1 to 7, then build and verify in step 8, so every generated file comes from the final source.

1. **Rename.** Use one new name for the folder, `package.json` `name` and `description`, the `name` in `SKILL.md`, the default ref `DEFAULT_REF` and the App name at the start of `contextBlocks()` in `ui/note-screen.js`, and `pluginId`, `definitionId`, `name` and `description` in `definition`. Then delete `manifest.json` and run `npm run build`: the build creates a new one from `definition`, at version `0.1.0` and without `icon`: add `"icon": "icon.svg"` after `description` again. Give `pluginId` and `definitionId` values no other App uses. Change `name` and `description` in `definition`, the `<title>`, and `new App({ name })`. The App list shows the name and description, and an agent chooses the App from the first 120 characters of the description, so write it as in [the discovery description](agents.md#the-discovery-description). CrewX does not show the `<title>` in its title bar. It names the page only when someone opens `ui/index.html` on its own in a browser. To show the open document in the title bar, set `document.title` when it changes ([window title](screen.md#the-window-title)).
2. **Make the screen do the work.** In the note-pad design the screen reads and writes the document, and `server.ts` only computes. Parse the text in the screen after reading it, let the person edit it there, and write it back as text with `crewx_files_write`. A table, a board or a form is a different way to draw the same document. If agents may edit the document directly, as note-pad's manual allows, keep the document plain (one-level front matter, headings, lists) and write it back without dropping sections or keys you don't recognise. Change `contextBlocks()` so that it tells the agent what your screen now shows ([hosts](hosts.md#recommended-so-the-app-is-ready-for-the-phone-agent-not-enforced)). If the backend must check a write, keep that check in a named action and have the action answer the result; a `server.ts` that writes the document with `node:fs` is not the way ([verify](verify.md#app_fs_write)).
3. **Add an action for each computation or task an agent has to do through actions.** Name it by [Name the actions](agents.md#name-the-actions): verb then object, in snake_case (`count_words`). Write its `actionId` the same way in two places: a `@Tool` method (its `name` is the `actionId`), and a call from the screen (`ui/note-screen.js` already has the `callTool` the screen uses for `stats`). Then run `npm run build`: the build adds the tool to `dist/tools.json`. Add a second computation next to `stats` the same way: the method reads its input, computes and returns a `result` with only the keys `resultProjection` lists. Do not write the document from an action: an action that writes with `node:fs` makes `crewx app check` warn `APP_FS_WRITE`, and the App then has to be [desktop-only](manifest.md#desktoponly), which the phone does not install.
4. **Check the input in the method.** CrewX enforces only that every input key is declared and that no string looks like a path, URL or tag. It does **not** enforce `required`, types or `maxLength`, so a missing or wrong-typed field reaches your code. The example refuses a `chunks` that is not a list with `CHUNKS_INVALID` instead of crashing, and answers `rejected` because the caller can fix it ([backends](backends.md#refuse-and-fail)).
5. **Choose the state.** The note-pad design keeps none: `stateProjection.allow` is `[]` and there is no `initialState`. A document-backed App may still keep a small state, such as a selection, next to its document. An App that keeps state needs more pieces: [a method that keeps state](backends.md#a-method-that-keeps-state). `definition` and `manifest.json` both carry `stateProjection`. The build copies `definition` into `manifest.json` only when that file is missing, and it takes the default `resultProjection` of every action from `definition`. So once `manifest.json` exists, change `stateProjection` in both. A `@Tool` that returns a `result` has its own list: [backends](backends.md#result-keys).
6. **Draw the icon.** Replace `icon.svg` with a drawing of what your App does: the rules are in [App icon](manifest.md#app-icon). Keep `"icon": "icon.svg"` in `manifest.json`.
7. **Write the manual.** Rewrite `SKILL.md` from [the pattern](agents.md#the-manual-body-a-pattern) for an agent that has never seen your App. Its front matter `description` says when to use the App, and agrees with the manifest's. State where the document is, the route for each task, whether direct file edits are allowed, and which actions are person-only.
8. **Build, then verify.** Run `npm run build && npm test`, then `crewx app build apps/<name> --check` from the workspace root: it must exit 0. Rebuild after any later edit to `server.ts`, a description or the screen. Then follow [verify](verify.md), in proportion to what you changed. With the dev tab open, every saved file rebuilds and reloads the screen. Check the document route in a conversation: the dev tab's file reads answer `FILES_UNAVAILABLE`. Look at the screen 360 px wide as well: the same App is used on [phones](hosts.md#the-screen).
