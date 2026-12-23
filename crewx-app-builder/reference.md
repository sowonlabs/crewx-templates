# Reference: limits, names, values and errors

Pages: `crewx skill crewx-app-builder reference`, with no `.md`.

```json
{
  "type": "object",
  "properties": {
    "title": { "type": "string", "minLength": 1, "maxLength": 200 },
    "kind": { "type": "string", "enum": ["a", "b"] },
    "count": { "type": "integer", "minimum": 0, "maximum": 100 },
    "done": { "type": "boolean" },
    "tags": { "type": "array", "maxItems": 20, "items": { "type": "string", "maxLength": 40 } }
  },
  "required": ["title"],
  "additionalProperties": false
}
```

That is an action's `inputSchema` using every keyword CrewX accepts. Anything else in a schema drops the whole App. CrewX never says which field it disliked, so this page and the [manifest page](manifest.md) list every rule. Look up the code you got in [Errors](#errors).

Every key of `manifest.json` is on the [manifest page](manifest.md): the top-level keys, the CrewX keys and the action keys.

## Input schema allowlist

| Type | Keywords allowed |
|---|---|
| any | `type` (one type name, never a list: `object`, `string`, `number`, `integer`, `boolean`, `array`, `null`) and `enum` (at most 128 values) |
| `string` | `minLength`, `maxLength` (at most 4,096) |
| `number`, `integer` | `minimum`, `maximum` |
| `array` | `minItems`, `maxItems` (at most 128), `items` |
| `object` | `properties` (at most 64), `required`, `additionalProperties` (only `false`), `minProperties`, `maxProperties` |

`description`, `title`, `pattern`, `format`, `default`, `oneOf` and `type: ["string", "null"]` all drop the App. Write descriptions in the App's `SKILL.md`. Make a field optional by leaving it out of `required`. `required` may only name declared properties. Schemas nest at most 8 deep.

## Names

A key is refused when it **ends with** `url`, `uri`, `endpoint`, `path`, `file`, `filename`, `filepath`, `cwd`, `shell`, `directory`, `dir` or `folder`, or **contains** `token`, `secret`, `password`, `cookie`, `authorization`, `private_key`, `stack`, `exception`, `proof` or `plugin_text`, in any letter case. `__proto__`, `prototype` and `constructor` are refused too.

| Refused | Because | Use |
|---|---|---|
| `imageUrl`, `link_url` | ends in `url` | `image`, `link` |
| `profile` | ends in `file` | `person` |
| `logfile`, `homeDir` | ends in `file`, `dir` | `log`, `home` |
| `stackOrder`, `restack` | contains `stack` | `order`, `reorder` |
| `tokenCount` | contains `token` | `count` |

The rule covers state fields, input properties, `actionId`, and every name in `stateProjection.allow` and `resultProjection.allow`. It also applies to the keys of a state your backend returns (`where: probe state pageUrl`, `projectionRule: path_key`; `myToken` gives `sensitive_key`) and of `ui/state.json`. Input property names may use only letters, digits and `_`. Result keys are not checked when returned: one that isn't listed in `resultProjection.allow` is dropped silently, and the names you *can* list follow the rule.

This list says what is refused, not what is good. How to name a new action (`set_theme`, not `theme_set`): [Name the actions](agents.md#name-the-actions).

## Values

A **string** in state, in an action's input, or in `ui/state.json` is refused if:

- it looks like an HTML tag anywhere (`<b>`, `</div>`);
- it **starts** like a local path: `/…`, `C:\…`, `\\…`, `~/…`;
- it **starts** like a URL: `http://`, `https://`, `file://`, `ftp://`, `ws://`, `wss://`.

`see /etc/passwd` passes: only the start counts for paths and URLs. A refused value discards the whole call: `EXEC_OUTPUT_INVALID` for state a backend returns (`check` names the field), `INPUT_INVALID` for an input (it does not). A URL is allowed under a `dataPaths` field (state) or in a `dataInputs` input. A path or HTML never is. A `result` value is not checked for any of these.

A text box takes whatever a person types, so text that starts with `/`, `~/`, `C:\` or `http://`, or contains something like `<b>`, is refused as an **action input** with `INPUT_INVALID`, and `dataInputs` lifts only the URL case. Warn the person on the screen before sending. If an action must accept any text, send it base64url-encoded and decode it in the backend (`Buffer.from(text, 'base64url')`), the same way as binary chunks below. The [example's `stats`](quickstart.md#serverts) does this.

The rule covers action inputs. It did not cover a document: on a CrewX built from release/0.9.0 (75cbb0e9f8) with file tools on (`CREWX_RESULT_SHARE=1`), `crewx_files_write` saved a `text` that starts with `/` and holds `<b>` unchanged, and a control call to an action on the same host refused the same kind of string with `INPUT_INVALID`. So the screen sends a document's text as a plain string. The host's limit for that text is 256 KiB, and the file tools have their own rules for `ref` ([share](share.md#the-ref)).

Best fix for anything else: don't carry the value. Store an id or a relative name. For binary, or for text sent in an action's chunks, use base64url (`-` and `_`), not base64: a base64 chunk that starts with `/` is refused as a path.

## Host tools and notifications

The host gives the App's screen these. They are not actions: they are not in `dist/tools.json`, and an agent cannot call them over MCP. Which host gives which: [Where your App runs](hosts.md#capabilities-by-host).

| Name | Input | Answer | Read it in |
|---|---|---|---|
| `crewx_files_list` (tool) | `{ prefix?, after? }` | `{ items: [{ ref, version, bytes, modifiedAt }], next }` | [Share](share.md#save-documents-with-the-file-tools) |
| `crewx_files_read` (tool) | `{ ref }` | `{ ref, text, version }` | [Screen](screen.md#the-document-the-file-tools) |
| `crewx_files_write` (tool) | `{ ref, text, expectedVersion }` | `{ ref, version }` | [Screen](screen.md#the-document-the-file-tools) |
| `crewx_docs_share` (tool) | `{ ref }` | Opens the share sheet, and answers when it closes. Listed by default; not listed when the operator sets `CREWX_RESULT_SHARE=0` ([older CrewX](compat.md)) | [Share](share.md#the-share-button) |
| `crewx_keep_awake` (tool, phone) | `{ on }` | `{ on }`. Listed only for an App that declares `keepAwake` | [Screen](screen.md#keep-the-phone-screen-on) |
| `ui/notifications/crewx-document-changed` (notification from the desktop) | `{ ref, version }`: `version` is the new `sha256:` version, or `null` when the document is gone | None: the App sends no reply | [Screen](screen.md#the-document-the-file-tools) |
| `dev.crewx/back` (request from the host) | none | The App answers `{ handled: true }` or `{ handled: false }` within 500 ms | [Screen](screen.md#the-back-step) |
| `crewx/media/sign` (request from the App, desktop) | `{ requests: [{ path, kind }] }` | `{ results }`: a signed URL or `UNAVAILABLE` for each | [Manifest](manifest.md#device-features-media-and-downloads) |
| `ui/crewx-ask-agent-settings`, `ui/crewx-ask-agent` (requests from the App) | See Screen | `{ ok: true, … }` or `{ ok: false, code }` | [Screen](screen.md#ask-an-agent-from-the-screen) |

The notification is a hint. The screen compares `version` with the one it holds: equal means its own write or a read it already has, so it does nothing. Different means it re-reads, unless it holds unsaved text, in which case it keeps the text and says so. `@crewx/sdk/app-ui` exports the method name as `CREWX_DOCUMENT_CHANGED`, and `onDocumentChanged(app, handler)`, which passes each valid notice to a handler.

## Limits

| What | Limit | When exceeded |
|---|---|---|
| Backend run time | 15 s | The process is killed: `EXEC_TIMEOUT`. `check` warns from 12 s |
| Backend stdin, and stdout | 2 MiB each. The `dist/main.mjs` of a `@Tool` App reads the same 2 MiB of stdin | Stdin: `INPUT_INVALID`. Stdout: killed, `EXEC_OUTPUT_INVALID`. `check` warns from 80% |
| `result` | 2 MiB | `EXEC_OUTPUT_INVALID` |
| One action's input | The `dist/main.mjs` of a `@Tool` App reads at most 2 MiB of request, input included. The request holds the stored state too. A failed call stores `{ error: { code, detail } }` and CrewX keeps it, so the next request carries that too | `failed` with `INPUT_INVALID`: the backend ran, and the receipt says so |
| One input string | You may declare `maxLength` up to 4,096. A `skill` backend is not held to it | `MANIFEST_INVALID` if you declare more |
| State the screen and AI receive | Strings 2,048 characters, arrays 200 items | **Silent.** See below |
| State a backend returns | Nested at most 8 levels deep | `EXEC_OUTPUT_INVALID`, `projectionRule: depth`. Flatten the shape |
| Model context (`updateModelContext`) | 512 KiB. Strings 2,048 characters, arrays 200, depth 8 | Cut |
| Phone state, and one string and array in it | 64 KiB, 4,096 characters, 128 items | `MCP_APP_ACTION_REJECTED` |
| Scheduled action | One per App, every 5, 15, 30 or 60 minutes, running 15 s to 10 min (default 5 min) | `MANIFEST_INVALID` |
| Ask-agent question, and answer | 2,000 characters, 20,000 | `TOO_LONG` for the question |
| `media.roots` | 8 folders | `MANIFEST_INVALID` |
| Media signing, one request | 64 files. `createMedia()` splits a longer list | |
| `deviceFeatures` | 16 names of 32 characters | `MANIFEST_INVALID` |
| `csp` hosts on the phone | 4, `https` only | The install is refused |
| Actions per App | 32 | `LIMIT_EXCEEDED` |
| `connectDomains` | 16 origins, 512 bytes each, and 4 KiB for the whole `csp` | `MANIFEST_INVALID`, rule `csp-limit-exceeded` |
| `size.height` | 720 | `LIMIT_EXCEEDED` |
| `surfaces` entries | 2 | `LIMIT_EXCEEDED` |
| `dataPaths` entries | 16 | `LIMIT_EXCEEDED` |
| Names in one `allow` list (`stateProjection`, `resultProjection`) | 128 | `LIMIT_EXCEEDED` |
| Parts in a `skill` backend's `command` | 16 | `MANIFEST_INVALID` |
| A string, and an array, in the manifest | 4,096 characters, 128 items | `LIMIT_EXCEEDED` |
| `_meta` keys other than `"dev.crewx"` | 4 KiB | `LIMIT_EXCEEDED` |
| Manifest file, `ui/state.json` | 256 KiB, 2 MiB | `LIMIT_EXCEEDED` |
| Apps per workspace | 64 | The 65th gets `LIMIT_EXCEEDED` |
| Runs at once | 1 per open App, 8 in all | `ACTION_IN_FLIGHT` |
| Screen waits for an action | 45 s | `ACTION_PENDING`, not a failure |
| An agent's `result` re-read, and a pending approval | 15 min | `resultExpired: true`; the approval expires |

**The 2,048 cut.** The screen and the AI get long strings cut to 2,048 characters plus `…[truncated]`, and arrays cut to 200 items ending in `…[+N more]`. `dataPaths` does not prevent it. Stored state and the backend's stdin are never cut. `check` and `run --dev` still report success. So a 5,000-character note that the screen reads and sends back is saved as 2,060 characters. Read big values through a read action's `result`, and never save back a value you received.

## Where Apps live

- Put the App in `apps/<name>/`, in a registered workspace. `check`, `run --dev` and `dev` look only there. CrewX also discovers `skills/<name>/` Apps at run time, but the dev tools refuse them, so develop under `apps/`.
- Discovery reads direct children only, and stops at 64 Apps.
- Two Apps with one `name`: `apps/` wins over `skills/`, and the loser gets `DUPLICATE_ID`. Two in `apps/` both get it. For a wrapped CLI, a folder in `skills/` with the App's folder name takes priority for the backend and refuses it (`EXEC_DENIED`). A `server.ts` App does not look the skill up.

## Errors

The first `check` line, and `crewx app list`, show one code per App.

| Code | Cause | Fix |
|---|---|---|
| `MANIFEST_MISSING` | The folder has no manifest | Create `apps/<name>/manifest.json`: [Manifest](manifest.md). A `@Tool` App gets it from `crewx app build` |
| `MANIFEST_INVALID` | An unknown or missing key, a bad value, a forbidden schema keyword or name, or JSON that does not parse | [Manifest](manifest.md), [find it](#finding-a-manifest_invalid) |
| `MANIFEST_DUAL_MISMATCH` | `manifest.json` and an old-format manifest are both there and describe different definitions | Make them match, or delete one: [both files](manifest.md#moving-from-ui-pluginjson) |
| `LIMIT_EXCEEDED` | See [Limits](#limits): height, actions, surfaces, file sizes, App count | Shrink it |
| `ENTRY_INVALID` | `ui/index.html` is missing (never built or committed), incomplete, or does not match a hash pin: [CrewX keys](manifest.md#crewx-keys) | `npm run build`, commit the file, drop the hash |
| `INITIAL_STATE_INVALID` | `ui/state.json` isn't a JSON object, or holds a bad name, string or hash | Fix the file, drop the hash |
| `DUPLICATE_ID`, `RESERVED_ID` | Another App has this `name`, or a built-in App does | Rename it |
| `PATH_ESCAPED` | A file in the App is a link that leads out of the folder | Make it a real file |
| `ICON_INVALID` | The `icon` you declared cannot be used. An error, but the App still loads, with no file icon, and publishing stops. One reason follows the code in `check`: `missing` (no such file), `bad-path` (the value breaks a path rule, is a link or not a regular file, or is not a string), `bad-type` (not `.svg`, `.png`, `.jpg` or `.jpeg`), `bytes-mismatch` (the first bytes do not fit the extension, or an SVG is not UTF-8 text with `<svg` as its root), `too-large` (over 256 KiB), `unsafe-svg` (the SVG holds something its rule refuses) | Fix the file or the path: [App icon](manifest.md#app-icon) |
| `ICON_NOT_FILE` | A warning. `icon` is a URL or another `scheme:` value (`https://…`, `data:…`). It is not read: the App has no file icon | Name a file in the App's folder, `"icon": "icon.svg"`: [App icon](manifest.md#app-icon) |
| `ICON_NOT_SQUARE` | A warning. The picture is not square: an SVG whose `viewBox` is not square (with no `viewBox`, whose `width` and `height` differ), or a PNG or JPEG whose width and height differ in pixels. The icon is still used | Draw it square, `viewBox="0 0 48 48"`: [App icon](manifest.md#app-icon) |
| `EXEC_DENIED` | On the manifest line: `skill` and `state.set` mixed, or a `backend` that CrewX cannot run ([action keys](manifest.md#action-keys)). At run time: for a `server.ts` App, `dist/main.mjs` is missing. For a wrapped CLI: no `SKILL.md`, `command` does not lead to this App's own script ([action keys](manifest.md#action-keys)), a skill has the App's folder name, or the entry point is missing. `run --dev` then also shows `EXECUTION_FAILED` | [Backends](backends.md) |
| `SANDBOX_BLOCKED` | The HTML loads an outside file or address, at the line shown. A warning, not an error, when it is a `fetch` or `WebSocket` call with a literal URL: `check` does not read `connectDomains` | Inline it. `data:` passes. A declared address may stay: [Outside connections](manifest.md#outside-connections) |
| `EXEC_OUTPUT_INVALID` | Read `detail`: `invalid_json` (not one JSON document, text after it, or over 2 MiB), `invalid_error_code`, `invalid_action_result` (a `result` with no key listed in `resultProjection.allow`; a `@Tool` lists only the state fields unless you set it: [result keys](backends.md#result-keys)), or `projectionRule` `html`, `url`, `local_path`, `path_key`, `sensitive_key` (a state string or key, named in `where`) or `depth` (state nested deeper than 8 levels) | [Values](#values), [Names](#names) |
| `EXECUTION_FAILED` | Non-zero exit, a crash, empty stdout, or an `errorCode` over 64 characters. In a `@Tool`: any exception that is not an `AppError` and that `mapError` does not map, an `AppError` or `mapError` code that is not capitals, digits and `_` or is over 64 characters, or a `dist/` that cannot load. A wrong character makes the outcome `failed`, even if the code asked for `rejected`: [Refuse and fail](backends.md#refuse-and-fail) | Read the log file |
| `BUILD_FAILED` (`crewx app build`, exit 1) | No `server.ts`, `crewx.app.env` in a `server.ts`-only App, a `bin` with more than one name, a default export that is not a `CrewXApp`, an import of `@crewx/sdk` other than `@crewx/sdk/app`, or esbuild without its binary | Read the line on stderr: [Backends](backends.md#files-and-the-build) |
| `BUILD_STALE` (`crewx app build --check`, exit 1) | A file of `dist/`, or `manifest.json`, differs from what `server.ts` builds. The error names the stale files | `crewx app build` |
| `EXEC_TIMEOUT` | More than 15 s | Do less per press |
| `INPUT_INVALID` | An undeclared key, an unsafe string, or (`state.set` only) a value that breaks the schema. The call is refused before the backend runs: `run --dev` prints just the code, with no receipt, and `check` shows nothing. A request over 2 MiB is different: the `dist/main.mjs` of a `@Tool` App answers `failed` with this code, and the receipt carries it | [Values](#values) |
| `ACTION_IN_FLIGHT` | A run is already going | Wait, or disable the button while it runs |
| `ACTION_PENDING` | On the screen: CrewX is still waiting | Not an error. [Screen](screen.md) |
| `READ_ONLY` | The screen called something a [shared view](share.md#view-mode) or [single-document mode](screen.md#single-document-mode) does not allow | Read and write only what that mode gives |
| `MCP_APP_TOOL_UNKNOWN` | On the phone: a tool it does not list, such as a `server.ts` action | Check `tools/list` first ([hosts](hosts.md#what-does-not-exist)) |
| `SCHEDULE_UNSUPPORTED`, `SCHEDULE_ENABLE_DENIED` | `requestSchedule` where there is no schedule, or by someone other than the person at the screen | [A scheduled action](backends.md#a-scheduled-action) |
| `VERIFY_IMPORT_FAILED`, `DEPS_LOCKFILE_MISSING` | Installing a published App on a computer: no `dist/server.mjs` or it does not load, or `package-lock.json` is missing or out of step | [Installing on a computer](hosts.md#installing-on-a-computer) |
| `NO_TICKET` (exit 3) | `crewx app run/open/list/state`, `usage <appId>` without a task ticket: a plain terminal, or a worker CrewX did not start from a conversation | Not an App defect. Use `run --dev`, or a real conversation, or report the App route as unavailable. Never work around it |
| `ENDPOINT_REJECTED` (exit 9), `SERVER_UNREACHABLE` (exit 10), `SANDBOX_BLOCKED` (exit 11) | The endpoint was not accepted or was redirected; the server did not answer at all; the sandbox blocks the connection. Three different causes, one outcome for you: the App route is unavailable | Report the code. Don't click the screen, open another browser, or start, restart or re-point a server |
| `TIMED_OUT` (exit 14) | The server did not answer after the connection was made: the outcome is unknown | `run`: retry the identical command once with `--request-id <the requestId in its JSON>`. `receipt` or any other command: retry the identical command once without it. A second timeout is reported as unknown: [Agents](agents.md#when-a-command-times-out-exit-14) |
| HTTP 409, exit 7 | The App is denied or invalid, so it cannot run | Read the first `check` line |
| HTTP 404, exit 6 (`NOT_FOUND`, `MCP_APP_NOT_FOUND`) | The server did not resolve this id or folder. It may be outside the registered workspace (a copy elsewhere, or a worktree that is not registered), or the id may be wrong. The App is not necessarily broken, and a registered worktree is possible | Verify the id and the registered workspace; run from its root. If you can't, verify what needs no server and report the rest as unverified. Don't start or restart a server for it |
| HTTP 500 | The dev-session folder was deleted by hand, or the App is `usage: "card"` | Use **Reset data** |

Symptoms with no code:

- **Blank screen.** The build is broken, or an outside file is blocked. Run `npm test` and `check`, then open the dev tab.
- **A button does nothing.** A `<form>`, an `alert()`, or a call error you don't catch: [Screen](screen.md).
- **The value on screen doesn't match the record.** The screen shows a cut copy (2,048), or draws something other than the state it sent.
- **"Unsupported" after opening.** The definition changed while a conversation had the App open ([what counts](manifest.md#version-and-definitionversion)). Open it again.
- **You edited the App and nothing changed.** A window that is already open does not update itself: open the App again.

## Finding a MANIFEST_INVALID

1. Save a copy of `manifest.json`. Keep one action and delete the rest. Run `check`. If it passes, the fault is in one of the removed actions: put them back one at a time.
2. In the guilty action, delete input properties one at a time. If it passes, look at that property.
3. Still failing? Delete the optional keys of `_meta["dev.crewx"]` (`icon`, `tone`, `displayModes`, `dataPaths`, …) and then the optional top-level keys one at a time.

Look first at the usual causes on the [manifest page](manifest.md#reading-a-rejection). Then check a `description` inside a schema, a name ending in `url`, `path` or `file`, `additionalProperties: true`, and an `actionId` or `command` part with a forbidden character.
