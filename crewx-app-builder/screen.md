# Screen and actions

Pages: `crewx skill crewx-app-builder screen`, with no `.md`.

```js
// ui/app.js: the startup of a document App. `build.mjs` bundles an IIFE, so every `await` is inside a function
async function main() {
  app.fallbackNotificationHandler = async (notification) => {
    if (notification.method === 'ui/notifications/crewx-document-changed') await screen.documentChanged(notification.params);
  };
  await app.connect();
  const { tools } = await app.request({ method: 'tools/list', params: {} }, ListToolsResultSchema);
  await screen.start({ hostRef: app.getHostContext()?.['dev.crewx']?.ref, tools });
}
main().catch((error) => say(`Couldn't connect to CrewX: ${error.message}`));

// then, from a save button (an async function): the document goes through the host's file tools, with the version it holds
const result = await app.callServerTool({ name: 'crewx_files_write', arguments: { ref, text, expectedVersion: version } });
```

A top-level `await` stops `npm run build` with `Top-level await is currently not supported with the "iife" output format`. Put startup in `async function main()` as above, and every other `await` in an async function.

The screen is one HTML file that uses the official MCP Apps SDK (`@modelcontextprotocol/ext-apps`), bundled into that file by `build.mjs`. It runs in an isolated frame. It cannot reach a file on its own. A document is read and written through the host's file tools (`crewx_files_read`, `crewx_files_write`, `crewx_files_list`), which the screen calls with `app.callServerTool`: [the document](#the-document-the-file-tools). It reaches a server or the internet only at the addresses the manifest declares ([Outside connections](manifest.md#outside-connections)). Beyond that it can only ask CrewX to run an action. The full screen is in [quickstart](quickstart.md).

The same page also runs on a phone and in a shared link, which offer fewer tools: [Where your App runs](hosts.md). Treat a missing tool or capability as normal, and design for 360 px wide and up.

1. When the screen has actions, set `app.ontoolresult` before `app.connect()`. CrewX sends the first state to it right after connecting.
2. Find the action tool by its `actionId` input. CrewX chooses the tool's name; don't hard-code it. There is one tool for all actions, and only `actionId` changes.
3. Send only `{ actionId, input }`. CrewX adds the App id, the revision and the request id.
4. Draw every result through one function. The first state, your button's result, a late result and a change an agent made all arrive in the same shape.

## The document: the file tools

A document App opens one document and reads and writes it through the host's file tools. The example's rules are in `ui/note-screen.js`.

| Step | Call | Answer | What the screen does with it |
|---|---|---|---|
| Open | `crewx_files_read` with `{ ref }` | `{ ref, text, version }`, or `FILE_NOT_FOUND` | Shows `text` and keeps `version`. A missing document is an empty one with `version: null` |
| Save | `crewx_files_write` with `{ ref, text, expectedVersion }` | `{ ref, version }` | Keeps the new `version`. `expectedVersion: null` creates the document and fails if it exists. A version replaces it only while it still has that version |
| List, if the screen shows a folder | `crewx_files_list` with `{ prefix?, after? }` | `{ items: [{ ref, version, bytes, modifiedAt }], next }`, 200 to a page | Pass `next` back as `after` |

- **The ref.** The document is named by `hostContext["dev.crewx"].ref` when the host gives one, and by the App's default ref (`note.md`, which is `docs/apps/note-pad/note.md`) when it does not. Handle both. The desktop gives a ref in [single-document mode](#single-document-mode) and a shared link gives one in [view mode](share.md#view-mode). Otherwise there is none, on the desktop or the phone.
- **The version is the host's.** It is `sha256:` and 64 lowercase hex over the document's bytes. The screen never computes one: it takes the `version` the host gives, and sends it back as `expectedVersion`.
- **Check the tools first.** Not every host lists every tool, and an [older CrewX](compat.md) may list no file tools. When `crewx_files_read` or `crewx_files_write` is missing, show a read-only state that says so, and turn off Save. Do not fail silently.
- **Errors.** `INVALID_REF` (the name is refused), `FILE_NOT_FOUND`, `DOCUMENT_CHANGED` (the version is not the file's), `TOO_LARGE` (over 256 KiB of text), `IO_ERROR`, `FILE_BUSY` (another process holds the file: retry shortly; desktop only), and `FILES_UNAVAILABLE` (the host cannot serve files to this window, for example an App that is not open in a conversation). Show each in one line. `DOCUMENT_CHANGED` has its own rule below.
- **A conflict never overwrites silently.** On `DOCUMENT_CHANGED` the screen reads the document again for its new `version` and keeps the person's unsaved text in the editor. It does not save by itself. The person is told first: saving again replaces the other change, and Reload shows the other change but drops the unsaved text. Only a second Save that the person presses writes over the newer document. The example does this.
- **The host's notice.** When the host writes a document this App has open, it sends `ui/notifications/crewx-document-changed` with `{ ref, version }`: `version` is the new one, or `null` if the document no longer exists. A rename sends two: the old ref with `null`, the new ref with a version. Only the desktop sends it: the phone does not. It is a hint, with no reply:
  - `version` equals the one the screen holds: ignore it. That is the screen's own write coming back.
  - It differs and there is no unsaved text: read the document again.
  - It differs and there is unsaved text: keep the text and show a "changed elsewhere" notice. A later Save is refused with `DOCUMENT_CHANGED`, and the rule above applies.
- **The SDK's names.** `@crewx/sdk/app-ui` exports `CREWX_DOCUMENT_CHANGED` (the method name above) and `onDocumentChanged(app, handler)`, which passes each valid notice to `handler({ ref, version })` and returns an unsubscribe function. The example calls the method name directly.
- **What the notice does not cover.** The host sends it only for its own writes. A change an agent or an outside editor makes with its own file tools is not a host write, so the screen learns of it at Reload. The host does not replay a notice after a reconnect, and sends none before `ui/initialize` completes: read the document on start and on Reload.

### Single-document mode

The desktop can open an App for exactly one document. Then `hostContext["dev.crewx"]` is `{ "mode": "edit", "ref": "…" }`, and the screen gets less:

| The screen calls | It gets |
|---|---|
| `crewx_files_read` or `crewx_files_write` of that `ref` | The usual answer |
| Either one with another `ref` | `FILE_NOT_FOUND` |
| `crewx_files_list` | That one document |
| Any other tool, such as your own actions or `crewx_docs_share` | `READ_ONLY` |
| `updateModelContext`, `ui/message`, ask-agent | Not offered: check the capability first |
| `openLink` | `https://` addresses only, right after a click, at most one in 5 seconds |

So open the `ref` you are given, and keep the main path to reading and writing that one document. `mode: "edit"` is an editing screen: only `mode: "view"` is read-only.

## What comes back

| Field | Holds |
|---|---|
| `structuredContent.state` | The stored state, limited to `stateProjection.allow`. Strings over 2,048 characters and arrays over 200 items are cut |
| `structuredContent.result` | The answer to this call. Success only, and only keys in the action's `resultProjection.allow`. See [backends](backends.md). The dev tab delivers it too, and a state that CrewX pushes after a change an agent made has none |
| `isError` | `true` for a refusal, a failure, or `ACTION_PENDING` |
| `content[0].text` | The backend's `errorCode` (for example `NAME_EMPTY`), or `ACTION_PENDING` |

## Outcomes

| You get | It means | Show |
|---|---|---|
| `isError: false` | Done | The new state |
| `isError: true`, text is an `errorCode` | The backend refused (`rejected`) or failed. The screen gets the same two things for both. The state is unchanged unless the backend returned one | The code, or your own words for it |
| `isError: true`, text `ACTION_PENDING` | **Not a failure.** CrewX waited 45 seconds and the action is still running, or is waiting for a person to confirm. The final result is pushed to `app.ontoolresult` when it finishes | "Still working". Don't send it again |
| The call throws | It never reached CrewX | The error message |
| The call throws with `code === -32001` | The SDK's own 60 second timer fired. The outcome is unknown | The same as `ACTION_PENDING`. CrewX answers at 45 seconds, so you should rarely see this |

If you turn pending into a failure, people press the button again and save twice.

`ACTION_PENDING` is the screen's own wait. It is not the approval an agent waits for after `crewx app run` (exit 8 and a receipt: [agents](agents.md#when-an-agents-call-needs-a-person-exit-8)), and an agent never sees it.

## What the screen sandbox blocks

These work on a normal web page and do nothing here, usually with no error. `crewx app check` catches only the external files, and only by reading the HTML.

| Blocked | Use instead |
|---|---|
| `<form>` submission. The submit event never fires | A button `click` and an Enter `keydown` |
| `alert()`, `confirm()`, `prompt()` | Text on the screen. For "are you sure" on an action, set `confirmation: "native"` and the desktop asks. The phone and Chrome X do **not** ask today, so a step that deletes or cannot be undone also needs your own question in the page |
| `<script src>`, `<link href>`, a CDN, a relative file in the App folder | One file: the build inlines everything into `ui/index.html` |
| `fetch`, XHR or WebSocket to an address the manifest does not declare | Declare the `https://` or `wss://` origin in `csp.connectDomains`, or do it in the backend. The dev tab follows the same rule as a conversation |
| Images, fonts and media from a URL | `data:` or `blob:` sources. For files on the desktop computer, declared [`media` and `downloads`](manifest.md#device-features-media-and-downloads) |
| `target="_blank"` links, `window.open` | `app.openLink({ url })`, below. Desktop only |
| Saving a file from the screen (`app.downloadFile`) | Not available on any host |

## Talking to the AI and opening links

The AI sees the state fields in `stateProjection.allow` and the action buttons. To tell it something only the screen knows, such as the selected row or the page on view, send it as model context:

```js
if (app.getHostCapabilities()?.updateModelContext) {
  const send = () => app.updateModelContext({ content: [{ type: 'text', text: `Selected row: ${row}` }] });
  send().catch(() => setTimeout(() => send().catch(() => {}), 1000)); // one retry, and no error for the person
}
```

- **Limits.** CrewX accepts up to 512 KiB, with strings cut at 2,048 characters, arrays at 200 items and nesting at 8. Send long text as several `text` blocks; about 8 KiB in total is a good target ([what to put in it](hosts.md#recommended-so-the-app-is-ready-for-the-phone-agent-not-enforced)). Don't invent a manifest field for this.
- **Only the front App's context reaches the agent**, with the person's next message.
- **The call can fail early**, with an error such as `screen context is not available yet`. Catch it and try once more.
- **Not every host takes it to an agent.** [Single-document mode](#single-document-mode) does not offer it, and on the phone [no agent reads it](hosts.md#what-the-phone-agent-knows-today).
- **A full example** is `publishContext()` in the example's `ui/note-screen.js`: after each read and save, and when typing pauses. The example's tests and a fake host check it.

Use `app.openLink({ url })` to send the person somewhere: an `https://` address opens in a new tab, and only right after the person clicked. A workspace file path such as `docs/report.md` opens in CrewX's document screen if the file exists. Both are refused while an action is running, and the call resolves with `isError: true` when refused, so check it.

## The back step

The phone's back gesture, and the browser's back button on the desktop, ask the App first. An App with more than one view (a detail page, a sheet) answers, so that back closes that view instead of leaving the App:

```js
import { ErrorCode } from '@modelcontextprotocol/sdk/types.js';

// The SDK has no name for this method, so the fallback answers it. Set it before connect().
app.fallbackRequestHandler = async (request) => {
  if (request.method !== 'dev.crewx/back') throw Object.assign(new Error('Method not found'), { code: ErrorCode.MethodNotFound });
  return { handled: closeTopView() }; // true: one view was closed. false: let CrewX go back
};
```

Answer within 500 ms, and don't wait for a save first. On the desktop only the App window that has the focus is asked.

## Keep the phone screen on

For a timer, a recipe or a workout. Declare `"deviceFeatures": ["keepAwake"]` ([manifest](manifest.md#device-features-media-and-downloads)), then call the host tool when `tools/list` has it:

```js
if (tools.some((tool) => tool.name === 'crewx_keep_awake')) {
  await app.callServerTool({ name: 'crewx_keep_awake', arguments: { on: true } }); // on: false lets the screen sleep again
}
```

Only the phone lists it, and only for an App that declares it.

## Ask an agent from the screen

Optional and experimental. An App can send one short question to an agent the person chose, and show the answer. Use it only when `app.getHostCapabilities()?.experimental?.['crewx/askAgent']` is there, and keep the App complete without it.

| Request | Params | Answer |
|---|---|---|
| `ui/crewx-ask-agent-settings` | `{ requestId, action: 'get' \| 'choose' }` | `{ ok: true, primary, translator }`, or `{ ok: false, code }` |
| `ui/crewx-ask-agent` | `{ requestId, agent, text }` | `{ ok: true, text }`, or `{ ok: false, code }` |

`requestId` is a UUID, `text` is at most 2,000 characters and the answer at most 20,000. `get` says which agent the person has allowed (`primary: null` when none yet). `choose` opens CrewX's own dialog, where the person picks one and allows it. Send that agent's `id` as `agent`. Asking before the person has allowed it answers `NOT_ALLOWED`.

- **Desktop:** offered only to an App open in a conversation that has no way to send data elsewhere. An App that declares outside connections, `media` or `downloads` does not get it, and neither does [single-document mode](#single-document-mode).
- **Phone:** offered only when the phone is connected to a My CrewX.
- **Chrome X:** only the packaged translator App. A shared link never offers it.

## The window title

The CrewX window frame already shows your App's icon, name and description. Don't draw your own title bar, header row or App name inside the screen, and don't add a caption such as "selected by AI · docs/report.md". It only takes height from the content.

To show what the screen is working on, such as a file or a document, set the page title:

```js
document.title = 'Report-Q3.md'; // the window shows "Report-Q3.md — Note pad"
document.title = '';             // back to "Note pad" alone
```

- Set it again whenever the subject changes. Use short plain text. CrewX keeps the first 160 characters of a title, and a narrow window shows less.
- The `<title>` written in the HTML file is not shown in the title bar. Only a title the screen sets while it runs is. A title equal to the HTML `<title>` or to the App name is not shown either: the window keeps the App name alone.
- Older CrewX versions ignore the title, so never put information only there. If the AI needs the open file, also send it with `updateModelContext` (above).
- Keep a toolbar only for real controls: buttons and inputs. A label that repeats the title is not a toolbar.

## When the screen loads and also receives pushes

Only if yours does both: it reads something (the document, or a fetch for the selected row), and it reacts to the state CrewX pushes after an agent changed something. Two answers can then be in flight, and they can arrive in either order.

- **Only the latest request may draw.** Number each request, or keep the selection it was for, and drop an answer that is not for the current one. A late answer for an earlier selection must not overwrite the screen.
- **A push can arrive before the response to your own call.** Don't start another load for every push while one is pending. Remember that one more is wanted, and run it once when the pending one ends.
- **Bound the retry.** After a failed load, show the error and a button. Don't reload on a timer, or on every push, without a limit: two loads that each trigger the other never stop.
- **Show pending and error states** on the screen.
- **Test the order.** Drive the screen with a script that delivers a push before the response, changes the selection quickly and repeats a push, then check which load was sent last and what is drawn. A unit test of the load function alone does not cover this.

## Habits that prevent bugs

- Check what the person typed before you send it. CrewX turns away a string that starts like a path or URL, and does not enforce `required`, types or length for a `@Tool` or `skill` backend (see [backends](backends.md)).
- Send only what changed (`add_item { text }`), never the whole list the screen holds. A whole-list save wipes what an agent added meanwhile. A document App is the exception: it writes the whole text with `crewx_files_write`, and `expectedVersion` makes a stale write fail instead of wiping the newer text.
- Don't save back a long value you received. The screen sees strings cut at 2,048 characters, and saving the cut copy destroys the original.
- Don't build your own chat button: CrewX has one. A confirmation is different. The desktop asks for a `native` action, but the phone and Chrome X ask nothing, so put your own question before a destructive step.
- Don't draw a title bar or header row. CrewX shows the App name, and `document.title` shows what is open ([window title](#the-window-title)).
- Start the buttons disabled and turn them on once the action tool is found, so an early click can't call a tool that isn't known yet.
