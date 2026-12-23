# Where your App runs

Pages: `crewx skill crewx-app-builder hosts`, with no `.md`.

Your App runs in three places: the **desktop** (the CrewX app, or CrewX in a browser), a **shared link** and the **phone**. **Chrome X** (the CrewX extension for Chrome) runs only Apps packaged with the extension; it is in the table for comparison. What differs between hosts is which tools exist. A missing tool or capability is normal: the App must still open and show its data. Ask the host what it has (`tools/list`, `app.getHostCapabilities()`, `app.getHostContext()`) instead of guessing from the platform name.

## Capabilities by host

This table describes released hosts. For the separate Android development path, see [Android collaboration development and QA](#android-collaboration-development-and-qa).

In this table a **`server.ts` action** is a `@Tool` method. A **`state.set` action** is one where CrewX stores the value itself and none of your code runs ([backends](backends.md#stateset-no-script-at-all)). Who writes the action list depends on the App:

- A **manifest-only App** (no `server.ts`) writes `_meta["dev.crewx"].actions` in `manifest.json` itself. This is the only kind of App that can have `state.set` actions.
- A **`server.ts` App** never writes `actions`: `crewx app build` owns the list.

| | Desktop | Shared link | Phone | Chrome X |
|---|---|---|---|---|
| How your App gets there | `apps/<name>/`, or installed from **Received** | A person shares one `.md` document ([share](share.md)) | Published, then installed from **Received** ([steps](#get-your-app-onto-your-own-phone)) | It doesn't: only Apps packaged with the extension run there |
| `crewx_files_*` | Yes: files in the workspace | `list` and `read` of the shared document | Yes: the phone's own files | No |
| `state.set` actions (manifest-only App) | Yes: state per conversation | No | Yes: state per App on that phone, 64 KiB | Yes: state per App |
| `server.ts` and skill actions | Yes | No | **No** | No |
| `updateModelContext` | Yes: the agent gets the front App's | Don't rely on it | Accepted, **no agent reads it** | Accepted, thrown away |
| Document-changed notice | Yes, for the host's own writes | Not verified | No | No |
| Outside connections (`csp`) | Declared origins, up to 16 | Blocked | Installed App: up to 4 `https` hosts, after the person agrees. GET and HEAD only | Not verified |
| `keepAwake` | No | No | Yes, when declared | No |
| Media URLs, downloads folder | Yes, when declared. Not in the dev tab | No | No | No |
| `openLink` | Yes | No | No | No |
| `crewx/askAgent` | Sometimes ([screen](screen.md#ask-an-agent-from-the-screen)) | No | Only when the phone is connected to a My CrewX. [Text out, text back](#what-your-app-gets) | Only the packaged translator App |
| Save a file, camera, microphone | No | No | No | No |

The shared-link column is the view contract in [share](share.md#view-mode). The receiving page itself is not in the CrewX repository.

## The phone

Only an **Android** phone can install your App today. The iPhone app has no **Received** Apps.

### What your App gets

| | |
|---|---|
| Files | `crewx_files_list`, `crewx_files_read`, `crewx_files_write`, for every App. `.md` only, at most 3 path parts, 256 KiB of text, 200 items a page. Errors: `INVALID_REF`, `FILE_NOT_FOUND`, `DOCUMENT_CHANGED`, `TOO_LARGE`, `IO_ERROR` |
| State (manifest-only App) | `state.set` actions only. State at most 64 KiB, a string 4,096 characters, an array 128 items. A refused call says `MCP_APP_ACTION_REJECTED` |
| Ask an agent | `crewx/askAgent`, only when the phone is connected to a My CrewX. The App's screen sends a question to an agent on the person's connected computer and gets text back, after the person allows it for this App ([screen](screen.md#ask-an-agent-from-the-screen)). It does not let any agent read, open or change the App |
| Screen stays on | `crewx_keep_awake`, only for an App that declares `deviceFeatures: ["keepAwake"]` ([screen](screen.md#keep-the-phone-screen-on)) |
| Host context | `platform: "mobile"`, `locale`, `theme: "light"`, `containerDimensions`. No `dev.crewx`: open your default ref |
| Back | The `dev.crewx/back` request ([screen](screen.md#the-back-step)) |

**An App with a `server.ts` has no backend actions on the phone.** That is every App built from the example. It cannot declare `state.set` (even a `server.ts` with no tool writes `dist/tools.json`), and its `@Tool` actions don't run there. On released phone hosts, its screen works through the file tools. `state.set` on the phone applies only to a manifest-only App, which today [fails the install check on a computer](#installing-on-a-computer).

**Phone data is separate from desktop data.** The phone keeps its own copy of the App's files and state. A note written on the desktop does not appear on the phone by itself, and a note written on the phone does not appear on the desktop. Don't tell a person it will.

**The first open on a phone finds no document.** On a phone that has never opened the App, your default document does not exist yet, and `crewx_files_read` answers `FILE_NOT_FOUND`. Treat that as a new, empty document, not as an error. On `FILE_NOT_FOUND` the example's screen (`ui/note-screen.js`) empties the editor, says `No note yet. Save creates it.` and keeps Save on. The first save creates the file with `expectedVersion: null`.

### What does not exist

| The screen | It gets |
|---|---|
| Calls a `server.ts` tool or a skill action | The tool is not listed. A call answers `isError` with `MCP_APP_TOOL_UNKNOWN: <name>` |
| Calls `openLink`, `ui/message` or `downloadFile` | No handler: the call fails |
| Calls `fetch` on a host the manifest does not declare | It fails |
| Sends anything but `GET` or `HEAD` (a `POST`, say), even to a declared host | The phone does not send it, and the call fails |
| Calls a declared host with its own request headers (`Authorization`, say), with a URL over 256 characters, or gets back a redirect, an answer that is not 2xx, or a body over 1 MiB | The phone sends none of the App's headers and does not send the long URL. The redirect, the non-2xx answer and the large body fail the call. So an API that needs a key in a header does not work from the phone |
| Calls a declared host after the person chose **Open without allowing** | The call fails. The App itself still opens, with a notice that it opened without outside connections, and the person can allow them later |
| Uses `WebSocket`, `Worker`, WebRTC or `sendBeacon` | They are removed from the frame |
| Loads an image, font or media from a URL | Blocked. `data:` and `blob:` work |
| Uses `localStorage`, IndexedDB or cookies | Unavailable |
| Calls `alert`, `confirm` or `prompt`, submits a form, opens a popup | Nothing happens |
| Asks for the camera, microphone, location or clipboard | Denied |
| Waits for `crewx-document-changed` | It is never sent |

The phone asks about declared hosts once, before the App first opens. Closing that question without choosing opens nothing. An update that adds a host is not installed until the person allows it.

### Get your App onto your own phone

You cannot try an App on a phone before you publish it. `crewx app dev` and `crewx app check` do not emulate the phone, and `check` does not know what the phone refuses.

1. Build the App (`npm run build`) and read [what the phone refuses](#what-makes-the-phone-refuse-the-install).
2. On the desktop: **Apps** → **Manage Apps** → **My Apps** → **Share App** on your App. If it asks, sign in with **Connect account**.
3. Under **Send to** choose **Me**, tick **I checked that this version can be published.**, and press **Publish and send to me**.
4. On the phone: sign in with the same account → **Received** (공유받음) → install → open it from its tile.
5. A change reaches the phone only as a new published version: publish again the same way. The phone's **Received** screen then lists it under **Updates available**: update it there.

Publishing uploads the App to the person's account, so it is the person's step. Give them these steps, and don't publish unless they ask. It is the App folder that is sent, so keep personal data out of that folder. Documents the App saved under `docs/`, its state, conversations, account connections and settings are not sent.

### Installing on a computer

| | |
|---|---|
| Installed copy | Gets the default file folder `docs/apps/<appId>/` and the basic share view, whatever its manifest declares |
| Dependencies | When `package.json` has `dependencies`, the install runs `npm ci` from `package-lock.json`: no dev dependencies, no install scripts, `registry.npmjs.org` only. Put what `server.ts` imports at run time in `dependencies`, and keep the lock file in the App folder |
| Launch check | The install imports `dist/server.mjs` once. Without that file it fails (`VERIFY_IMPORT_FAILED`). So keep a `server.ts`, even one with no tool. A manifest-only (`state.set`) App has no such file and fails this check today |
| Uninstall | **Delete** on the App's card. Documents and records the person saved stay |

The phone runs neither the dependency install nor the launch check.

### What makes the phone refuse the install

| In your App | Instead |
|---|---|
| `_meta["dev.crewx"].desktopOnly: true` | Write documents from the screen, and leave the key out |
| `_meta["dev.crewx"].media`, or a `_meta["dev.crewx"]` key the phone does not know. Of the keys on the [manifest page](manifest.md#crewx-keys), `media` is the one it does not know | Leave it out |
| A top-level key of `manifest.json` other than `manifest_version`, `name`, `display_name`, `version`, `description`, `icon` and `_meta`. So `author`, `license`, `keywords`, `screenshots`, `tools`, `server` and the other MCPB keys | Leave them out |
| A `_meta["dev.crewx"].csp` with `wss://`, a port, an IP address, more than 4 hosts, or a key other than `connectDomains` | At most 4 plain `https://` host names |
| `_meta["dev.crewx"].actions` in `manifest.json` next to `dist/tools.json` | Run `crewx app build`, which removes them |
| A package with no screen, or one that asks for environment variables (an App published from CrewX asks for none) | |
| `ui/index.html` over 8 MiB, or a package over 100 MiB (256 MiB unpacked, 10,000 entries) | Make it smaller |

These install, and the phone says that some features of the App do not work there: `server.ts` or skill actions, a `SKILL.md` published with the App, `runtime`, `downloads`, and device features other than `keepAwake`. That is normal for an App built from the example: note-pad would open and save its note there, and show no word count.

### The screen

- **360 px wide and up.** Rotation is not locked. A 48 px CrewX bar with the close button sits above your screen.
- **Touch.** There is no hover and no right-click. Make controls big enough for a finger (CrewX uses 44 px for its own; nothing enforces it).
- **The keyboard shrinks the viewport.** Lay the page out at full height with an inner scroll area. Don't pin a bar to the bottom with `position: fixed`: when the content is taller than the screen, the whole frame grows and the bar ends up off-screen.
- **Keep key controls out of the lower-right corner.** The floating CrewX logo sits there. The person can drag it.
- **Set your own colours.** `theme` is always `light`.
- **Language and fonts.** Read `hostContext.locale`. Use system fonts or inline your own: the phone gives none.
- **Back.** If the App has more than one view, handle `dev.crewx/back` and answer `{ handled: true }` within 500 ms to stay. Otherwise the person goes back to the App list.
- **No close notice.** Neither the close button nor back tells the App, and it stays alive. Save as the person works.

### What the phone agent knows today

Released phone hosts support the screen and file tools described above. Older hosts and released hosts without App collaboration can still open the screen with their available tools. They do not discover or call its screen tools.

### Android collaboration development and QA

The Android collaboration host under development can discover opt-in screen tools through standard MCP App `tools/list` and `tools/call`. The note-pad example is a fixture for a user-made App. Its list/call and file behavior are tested in memory. Physical-device and distribution support still need verification.

- When a person requests work that needs a read, the phone agent gets text from the context the App reports via `updateModelContext`. Publish current, bounded text after successful edits as well as on open.
- Each mutation of a Received App asks the person for approval, even when its tool metadata requests `ask: 'conversation'`. Phone-owned SMS is a separate phone capability.
- The fixture exposes `append_line` and writes through the host's document tools with the version it read. See [Add an opt-in screen tool](quickstart.md#add-an-opt-in-screen-tool) for the code to keep or adapt in a copied App.

## Rules: true today

1. **The main screen works without `server.ts`.** Look at `tools/list`, and hide or explain what is missing. On the phone an App with a `server.ts` [has no backend actions](#what-your-app-gets).
2. **Save with `crewx_files_write`.** Save as the person works. (`state.set` saves only in a manifest-only App, which fails the computer install check today, so it is not the way for an App built from the example.)
3. **Check before an optional call.** Test for the capability or the tool, catch the failure and carry on. Don't show the person an error for something optional.
4. **Ask "are you sure" on the screen** before a step that deletes or cannot be undone. `confirmation: "native"` makes the **desktop** ask. The phone and Chrome X do not ask today: a `state.set` action runs at once there, whatever `confirmation` says. `confirm()` does nothing, so put the question in your page.
5. **Split long model context into blocks of at most 2,000 characters.** The desktop enforces a cut: a string over 2,048 characters loses the rest. The enforced total there is 512 KiB ([limits](reference.md#limits)). The much smaller total of about 8 KiB [recommended below](#recommended-so-the-app-is-ready-for-the-phone-agent-not-enforced) is a target, not a limit.
6. **For an App the person wants on a phone**, stay clear of everything in [what the phone refuses](#what-makes-the-phone-refuse-the-install), and tell them that phone data and desktop data are separate.
7. **Keep release claims to released hosts.** The [Android collaboration development path](#android-collaboration-development-and-qa) is for QA. [`crewx/askAgent`](#what-your-app-gets) does not change that: the screen sends text and gets text back.

## Recommended so the App is ready for the phone agent; not enforced

Nothing checks these. The first two already matter on the phone today, because it runs no `server.ts`. The remaining recommendations help the desktop agent and apply when preparing an App for collaboration QA.

- Make it a document App on `crewx_files_*`. `server.ts` only computes, and the main path never needs it.
- Put parse, edit and serialize in one pure module with named operations (`addItem`, `setDone`), and have the screen call those.
- Keep what an agent should read in `stateProjection` or in a documented `.md` file, not only in the page.
- Open `hostContext["dev.crewx"].ref` when the host gives one, else one default ref.
- Publish model context after the first read, and after every change, reload and selection. `publishContext()` in the example's `ui/note-screen.js` is the reference, checked by the example's tests and a fake host.
  - **Put in:** the document ref, saved or unsaved, a short summary, the items with their ids, and what you left out.
  - **Leave out:** phone numbers, booking numbers, and anything that is not on the screen.
  - **Don't precompute what goes stale:** send the date, not "3 days left".
  - **Size:** about 8 KiB in total, as a target. The block size and the enforced limits are in [rule 5](#rules-true-today).
- Give each action a stable, descriptive `actionId`, a narrow input schema and a one-line description.
- In an App that keeps state, give each `state.set` action one field. Never make one "save everything" action. `state.set` replaces a whole field, so it cannot append to a list.
- Don't move a document into state to get actions on the phone. State is small, and it is kept per conversation on the desktop and per App per phone on the phone.
- Write `confirmation` on every action. Don't make "send", "pay" or "delete" a `state.set` action, and don't set `none` to make something work on the phone. A delete that is a file write has no action at all: there, the "are you sure" question in your page ([rule 4](#rules-true-today)) is what asks.

## Not decided yet

Whether documents from user-made Apps will sync between desktop and phone remains undecided.
