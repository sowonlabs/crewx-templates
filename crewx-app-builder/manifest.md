# Manifest (`manifest.json`)

Pages: `crewx skill crewx-app-builder manifest`, with no `.md`.

```json
{
  "manifest_version": "0.3",
  "name": "color-pick",
  "display_name": "Color pick",
  "version": "0.1.0",
  "description": "Pick a color.",
  "_meta": {
    "dev.crewx": {
      "entry": "ui/index.html",
      "surfaces": ["inline"],
      "size": { "height": 240 },
      "stateProjection": { "allow": ["choice"] },
      "actions": [
        {
          "actionId": "set_color",
          "capability": "color.write",
          "mutation": true,
          "inputSchema": {
            "type": "object",
            "properties": { "choice": { "type": "string", "enum": ["red", "green", "blue"] } },
            "required": ["choice"],
            "additionalProperties": false
          },
          "resultProjection": { "allow": [] },
          "backend": { "type": "core", "handler": "state.set" }
        }
      ]
    }
  }
}
```

That is a whole manifest: one action that stores the color a person picked. Save it as `apps/color-pick/manifest.json`, next to a `ui/index.html` that is a complete HTML page (`<html>` … `</html>`):

```bash
crewx app check color-pick                                            # Summary: 0 errors, 0 warnings
crewx app run --dev color-pick set_color --input '{"choice":"red"}'   # data.receipt.outcome: "succeeded"
```

A `@Tool` App has no `actions` in its manifest: its tools are in `dist/tools.json`, which `crewx app build` writes from the `@Tool` methods ([Backends](backends.md#tool-one-method-per-action)). The build creates this file from `server.ts` when it is missing, and removes `actions` from it on every run. `actions` is for the two backends that are not a `server.ts`: a wrapped CLI and `state.set`. The rest of this page is for the keys you edit yourself.

- `manifest_version`, `name`, `display_name`, `version` and `description` say who the App is. They are the standard header of an MCPB (MCP Bundle) `manifest.json`. `version` is the release number, and the one that costs nothing to change: [why](#version-and-definitionversion).
- `_meta["dev.crewx"]` holds everything CrewX needs to run it: the screen file, its size, the state that is visible, and the actions.
- Each entry of `actions` is one button: what it accepts, what it returns and what runs behind it.

An unknown key rejects the whole App (`MANIFEST_INVALID`). That holds at the top level, in `_meta["dev.crewx"]`, in each action, and in `size`, `stateProjection`, `resultProjection`, `initialState` and `backend`. Inside `_meta` (outside `"dev.crewx"`), `user_config`, `compatibility` and `localization`, any key name is accepted. A missing required key rejects it too. A rejected App is dropped alone: the other Apps in the workspace still load.

## Top-level keys

| Key | Required | Type | Rule |
|---|---|---|---|
| `manifest_version` | Yes | string | Exactly `"0.3"`. The number `0.3` and `"0.2"` are refused |
| `name` | Yes | string | The App's id. Starts with a letter, then letters, digits, `.`, `_`, `-`. Unique in the workspace. The App's folder may have another name |
| `display_name` | Yes | string | The name people see in the App list. One non-empty line: no line breaks, no URLs, no absolute paths, no HTML tags |
| `version` | Yes | string | The release number, in [semver](https://semver.org) form (below) |
| `description` | Yes | string | One line shown with the name. Same rule as `display_name`. An agent picks the App from its first 120 characters, so lead with the data and the verbs: [the discovery description](agents.md#the-discovery-description). Changing it retires open windows ([why](#version-and-definitionversion)) |
| `_meta` | Yes | object | Must hold `"dev.crewx"`. Any other key in it is accepted and ignored |

`version` is `MAJOR.MINOR.PATCH`, with an optional `-prerelease` and `+build`.

| Passes | Fails |
|---|---|
| `0.1.0`, `1.2.3`, `1.2.3-rc.1`, `1.0.0+build.5` | `1`, `1.0`, `v1.0.0`, `^1.0.0`, `01.0.0`, and the number `1` |

### Optional MCPB keys

CrewX reads these and keeps them as written. They do not change the App: editing them leaves its definition alone.

| Key | Type | Rule |
|---|---|---|
| `author` | object | `{ "name": "…", "email": "…", "url": "…" }`. `name` is required, `email` and `url` are optional, all strings, no other key |
| `license` | string | |
| `keywords` | array of strings | |
| `icon` | string | The App's icon file, a path inside the App's folder: `"icon.svg"`. It is the picture on the App's tile: [App icon](#app-icon) |
| `screenshots` | array of strings | |
| `user_config` | object | |
| `compatibility` | object | |
| `tools` | array of objects | `{ "name": "…", "description": "…" }`. `name` is required. Every `name` must be an action id |

A string in these keys, and in the also-accepted ones below, may not hold an HTML tag, `javascript:` or a `data:` URI. A URL is fine in all of them (`homepage`, `author.url`), unlike in `description`. `icon` is the exception: it follows its own rules, and a value that breaks them never refuses the App ([App icon](#app-icon)). Their size caps are in [Limits](reference.md#limits).

Also accepted, not covered here: `long_description`, `repository`, `homepage`, `documentation`, `support`, `icons`, `localization`, `prompts`, `tools_generated`, `prompts_generated`, `privacy_policies`.

**The phone refuses to install an App that has any of these optional keys, except `icon`** ([hosts](hosts.md#what-makes-the-phone-refuse-the-install)). Leave them out of an App that should run on a phone.

`server` is refused: CrewX runs only its own Apps. So is any key not named above, and any CrewX key put at the top level (`entry`, `actions`, …): it belongs in `_meta["dev.crewx"]`.

## CrewX keys

These sit in `_meta["dev.crewx"]`, an object.

| Key | Required | Rule |
|---|---|---|
| `entry` | Yes | Exactly `"ui/index.html"`. The file must exist and be a complete HTML page, `<html>` … `</html>`, or the App gets `ENTRY_INVALID` |
| `surfaces` | Yes | `"inline"` and/or `"panel"`: where the App can open. At least one, no repeats |
| `size` | Yes | `{ "height": n }`: the height you suggest for the screen, a whole number from 1, no other key. A `@Tool` build copies it from `definition`. Leave it out there and the build still succeeds, then `check` reports `MANIFEST_INVALID  _meta["dev.crewx"].size (missing-key)` |
| `stateProjection` | Yes | `{ "allow": [ …names… ] }`: the state fields the screen and the AI can see (the AI does not see `dataPaths` fields). A field not listed stays hidden from both. Names use letters, digits and `_`, may be dotted (`user.age`), and may not repeat. Each one passes the [names rule](reference.md#names) |
| `actions` | Yes, unless `dist/tools.json` gives the tools | An array of [actions](#action-keys). It may be empty. Each `actionId` is unique. A `server.ts` App leaves it out: with `dist/tools.json` next to it, `actions` is refused (`two-truths`) |
| `definitionId` | No | The definition's id. Same pattern as `name`. Defaults to `name` |
| `definitionVersion` | No | A whole number from 1. Defaults to `1`. See [`version` and `definitionVersion`](#version-and-definitionversion) |
| `usage` | No | `"window"` (the default) or `"card"`. A `"card"` App cannot be checked or run with the dev tools: they answer HTTP 500 |
| `initialState` | No | `{ "path": "ui/state.json" }`: the starting state. The path is fixed. The file must exist and hold a JSON object. Left out, the state starts empty |
| `icon`, `tone` | No | `icon`: a glyph name, lowercase letters, digits and `-`, starting with a letter. `tone`: `blue`, `violet`, `emerald`, `amber`, `rose`, `sky`, `slate` or `indigo`. They draw the tile only when the App has no valid icon file, and a change to either changes the definition ([App icon](#app-icon)) |
| `displayModes` | No | How a window App may be shown. Window Apps only. A list of `inline`, `floating`, `focused`: at least one, no repeats |
| `dataPaths` | No | State fields that may hold URLs ([Values](reference.md#values)). They are **hidden from the AI**. Each is inside `stateProjection.allow`, and none repeats |
| `entryHash`, `initialState.hash` | No | Leave them out: CrewX measures the files itself. A value that is not a lowercase SHA-256 (64 characters) is refused with `MANIFEST_INVALID`. One that does not match the file gives `ENTRY_INVALID` or `INITIAL_STATE_INVALID` |
| `csp` | No | `{ "connectDomains": [ …origins… ] }`: the `https://` and `wss://` addresses the screen may connect to. See [Outside connections](#outside-connections) |
| `files`, `share` | No | The folder of the App's markdown documents, and the opt-in to a view mode for shared documents. See [Share and files keys](#share-and-files-keys) |
| `desktopOnly` | No | `true` for an App whose `server.ts` writes its documents with `node:fs`. The phone does not install it. Absent means `false`. See [desktopOnly](#desktoponly) |
| `deviceFeatures`, `downloads`, `media` | No | A phone feature, a folder the screen reads, and image URLs: [Device features, media and downloads](#device-features-media-and-downloads) |
| Also accepted | No | `summaryProjection` (a subset of `stateProjection.allow`), `detailPanel` (card Apps only), `runtime`, `focusedAiDataPaths`. Not covered here |

## Share and files keys

Both sit in `_meta["dev.crewx"]`. [Make an App that can be shared](share.md) says when to set them and what the screen must do.

| Key | Rule |
|---|---|
| `files.root` | The workspace folder that holds the App's markdown documents. Left out, it is `docs/apps/<name>/`. `files` is exactly `{ "root": "…" }`. Two to four parts joined by `/`. The first part is not `.git`, `.crewx`, `node_modules`, `apps` or `skills` (any letter case). Each part starts with a letter or digit, then letters, digits, combining marks, `_` and `-`: no `.`, no space, no `..`. At most 200 characters. Only an App made in the workspace or shipped with CrewX follows it; an App installed from the market gets the default |
| `share.view` | `true`: the App has a view mode, so a shared document opens in the App's screen. `share` is exactly `{ "view": true }` or `{ "view": true, "entry": "…" }`. `false`, `{}` and `entry` alone are refused. Left out, a shared document opens in the basic viewer |
| `share.entry` | Optional: a smaller screen file for the shared view, uploaded instead of `ui/index.html`. A path inside the App's folder, one to three parts, each starting with an ASCII letter or digit and then ASCII letters, digits, `.`, `_` and `-`, ending in `.html`, at most 200 characters |

A broken value rejects the App with `MANIFEST_INVALID` at `files`, `files.root`, `share` or `share.entry`. Its rule is one of `files-shape`, `share-shape`, `entry-shape`, `empty`, `too-long`, `absolute`, `forbidden-character`, `reserved-folder`, `too-shallow`, `too-many-segments`, `empty-segment`, `dot-segment`, `segment-too-long`, `segment-shape` or `extension`.

### `desktopOnly`

A boolean. Left out, it is `false`. Set it to `true` when `server.ts` writes the App's documents with `node:fs`, `writeFile` or a similar call. Such an App runs on the desktop as usual. The phone refuses to install it. A shared link can still show one of its documents, read-only. Prefer the other route: let the screen write the document with `crewx_files_write`, which the desktop and the phone both serve, and leave `desktopOnly` out. `crewx app check` warns `APP_FS_WRITE` for a `server.ts` that writes files without this key ([verify](verify.md#app_fs_write)).

- Only `true` or `false` is accepted. Any other value rejects the App with `MANIFEST_INVALID` at `desktopOnly`.
- The key is not part of the definition hash, like `files` and `share`: setting it does not retire an open window, and it does not bump `definitionVersion`.
- **Minimum CrewX version.** An older CrewX rejects an unknown key, so an App that sets `desktopOnly` needs a CrewX that knows the key. Write that minimum version in the App's manual and in your release notes. [Older CrewX](compat.md) lists what an older CrewX does with the App.

## Device features, media and downloads

```json
"deviceFeatures": ["keepAwake"],
"media": { "kinds": ["image"], "roots": ["docs/photos"] },
"downloads": true
```

Three optional keys of `_meta["dev.crewx"]`. Declare one only when the App uses it.

| Key | Rule | Where it works |
|---|---|---|
| `deviceFeatures` | A list of at most 16 names: each starts with a lowercase letter, then letters and digits, at most 32 characters. `"keepAwake"` is the one that does something | The phone only: [keep the screen on](screen.md#keep-the-phone-screen-on). Other hosts ignore it |
| `media` | `{ "kinds": [...] }`, with `roots` optional. `kinds`: `image`, `image-svg`. `roots`: at most 8 workspace folders, each following the `files.root` rule ([below](#share-and-files-keys)). Left out, the App's own file folder. An installed App gets that folder whatever it declares | A desktop conversation only (not the dev tab or [single-document mode](screen.md#single-document-mode)). **The phone refuses to install the App** |
| `downloads` | `true` or `false` | A desktop conversation only (not the dev tab). The phone installs the App, without the folder |

**`media`: signed image URLs.** The screen asks for a URL to an image file on the computer, instead of carrying it as base64. `createMedia()` in `@crewx/sdk/app-ui` (`packages/sdk/src/app-ui/media.ts`) does the asking and fills `<img data-crewx-src="…">` elements. It does nothing on a host that does not offer `crewx/media`, so keep another way to show the picture, or a placeholder.

**`downloads`: a folder the App reads.** It is not "save a file": the screen cannot write there. The folder is `app-downloads/<appId in lower case>/` in the CrewX home (`~/.crewx`), and it counts as available once it holds `index.json`. The screen reads `hostContext["dev.crewx/downloads"]`, which is `{ baseUrl, available, expiresAt }`, and fetches `baseUrl` plus a relative path. Only `json`, images, audio and 3D model files are served.

## App icon

The App drawer shows each App as a tile, and the picture on it is the App's icon file. Draw an `icon.svg` for every App, save it in the App's folder next to `manifest.json`, and name it at the top level of the manifest:

```json
"icon": "icon.svg"
```

`examples/note-pad` ships both. Its `icon.svg` is a whole icon:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-hidden="true">
  <rect width="48" height="48" rx="11" fill="#8c5a3c"/>
  <rect x="10" y="10" width="28" height="31" rx="4" fill="#fff7e8"/><path d="M17 7v8M24 7v8M31 7v8" fill="none" stroke="#e2bd9d" stroke-width="3.2" stroke-linecap="round"/><path d="M16 23h16M16 30h16M16 36h9" fill="none" stroke="#d9b79a" stroke-width="3.2" stroke-linecap="round"/>
</svg>
```

### Rules for the file

| | Rule |
|---|---|
| Where | The top-level `icon` of `manifest.json`: a path inside the App's folder. `icon.svg` at the root of the folder is the usual place. The [old-format manifest](#moving-from-ui-pluginjson) has no file icon: there `icon` is still a glyph name |
| Types | `.svg`, `.png`, `.jpg` or `.jpeg`, in any letter case. SVG is the main one: draw it |
| Bytes | The file must be what its extension says. A PNG starts with `89 50 4E 47 0D 0A 1A 0A`, a JPEG with `FF D8 FF`, and an SVG is UTF-8 text whose root element is `<svg` (an `<?xml …?>` line and comments may come before it) |
| Size | At most 256 KiB (262,144 bytes). An SVG icon is usually under 8 KiB |
| Path | Relative, with `/` between folders, at most 512 characters. Refused: an absolute path, `\`, a `.`, `..` or empty part (`./icon.svg` and `a//b.svg` fail), a URL or `data:` value, a symlink, anything that is not a regular file |
| SVG | Refused, in any letter case: `<script`, an `on…=` attribute such as `onclick=`, `<foreignObject`, `<!DOCTYPE`, `<!ENTITY`, `<iframe`, `<embed`, `<object`, `@import`, an `href` or `xlink:href` that does not start with `#`, and `url(` that is not followed by `#`. The check reads the text, so these words are refused inside a comment too |
| `icons` | A list under this name is still accepted and ignored. Use `icon` |

### What `check` says

`crewx app check <app>` lists the icon in the shape of a manifest fault, `<where>  <code>  <path> (<rule>)`, where `<where>` is the value you wrote in `icon`. A good icon gives no line.

| Code | Level | Means | Looks like (illustrative) |
|---|---|---|---|
| `ICON_INVALID` | error | The icon you declared cannot be used. One reason, in the table below | `✕ icon.svg  ICON_INVALID  icon (unsafe-svg)` |
| `ICON_NOT_FILE` | warning | `icon` is a URL or another `scheme:` value (`https://…`, `data:…`). It is not read: the App has no file icon | `! https://example.com/i.svg  ICON_NOT_FILE  icon (not-file)` |
| `ICON_NOT_SQUARE` | warning | The picture is not square: an SVG whose `viewBox` is not square (with no `viewBox`, whose `width` and `height` differ), or a PNG or JPEG whose pixel width and height differ. The icon is still used | `! icon.svg  ICON_NOT_SQUARE  icon (not-square)` |

| `ICON_INVALID` reason | Means |
|---|---|
| `missing` | The file is not there |
| `bad-path` | The value breaks a path rule, is a symlink or not a regular file, or is not a string (`"icon": 42`) |
| `bad-type` | The extension is not `.svg`, `.png`, `.jpg` or `.jpeg` |
| `bytes-mismatch` | The first bytes do not fit the extension, or an SVG is not UTF-8 text with `<svg` as its root |
| `too-large` | Over 256 KiB |
| `unsafe-svg` | The SVG holds something the SVG rule above refuses |

### What the icon does to the App

- **A bad icon never stops the App.** It is still listed, opened and run. It only has no file icon, so its tile shows the glyph (`_meta["dev.crewx"].icon` on the `tone` colour), or the plain window glyph when there is none.
- **Publishing stops on `ICON_INVALID`.** `ICON_NOT_FILE` and `ICON_NOT_SQUARE` only warn.
- **Editing the icon changes nothing else.** The path and the picture are not part of the definition or of `sourceHash`, so open windows keep their id, state and receipts. A new picture shows after the next rescan.
- **The glyph is the fallback, and it is part of the definition.** Changing `_meta["dev.crewx"].icon` or `tone` changes the definition, so open windows are retired ([`version` and `definitionVersion`](#version-and-definitionversion)). Don't add or edit them on an App that already runs: draw in `icon.svg` instead.
- **The build keeps `icon` but never writes it.** `crewx app build` leaves the key in a `manifest.json` that exists. A `manifest.json` that the build creates (you deleted it, or the App has none yet) has no `icon`: add `"icon": "icon.svg"` again.

### Drawing the icon

Draw it the way `examples/note-pad` does:

- A square `viewBox="0 0 48 48"`. Any other shape gets `ICON_NOT_SQUARE`.
- First a full-bleed rounded square in one solid colour: `<rect width="48" height="48" rx="11" fill="#8c5a3c"/>`.
- On it one simple, light pictogram that names the App's job: calculator keys, a clock, a map pin. A person should tell the Apps apart by the picture alone.
- No text, no letters, no fonts, no photos. Gradients are not needed.
- Every stroke and shape at least 3 units wide, so it still reads at 40 px.
- No script and nothing from outside the file (the SVG rule above).
- Under 8 KiB is typical.

## Outside connections

```json
"csp": { "connectDomains": ["wss://ws.postman-echo.com"] }
```

Put that in `_meta["dev.crewx"]` of `manifest.json`, next to `size`, and the App's screen may open connections to that address: `fetch`, XHR and WebSocket. It may not open one to any other address. `check` still passes (`MANIFEST_OK`). A `@Tool` build keeps it: the build only removes `actions`.

**The phone accepts much less**, and refuses the install otherwise: at most 4 `https://` host names, with no `wss://`, port or IP address. Its connections are GET and HEAD only, after the person agrees ([hosts](hosts.md#capabilities-by-host)).

**What it accepts.** `connectDomains` is a list of exact origins: `https://` or `wss://`, a host name or a public IP address, and an optional port. No path (not even a trailing `/`), no query, no user name, no `*`, and no `http://` or `ws://`. CrewX writes host names in lower case and drops the default port 443 and repeated entries. A list holds at most 16 origins, an origin at most 512 bytes, and `csp` at most 4 KiB.

**What it refuses.** The App is rejected with `MANIFEST_INVALID` at path `_meta["dev.crewx"].csp`, and `check` names the rule:

| You declare | Rule |
|---|---|
| A host that exists only on a private network: a name ending in `.lan`, `.corp`, `.home`, `.intranet`, `.private`, `.localdomain`, `.local`, `.internal`, `.localhost`, `.test`, `.example`, `.invalid`, `.onion` or `.home.arpa`, a name with no dot, or a loopback, private, link-local or otherwise reserved IP address | `csp-origin-forbidden` |
| `connectDomains` in an App that sets `runtime.terminal: true` (a terminal App) | `terminal-with-connect-domains`, at `_meta["dev.crewx"].csp.connectDomains` |
| Anything in `frameDomains`. It stays closed | `csp-not-enabled` |
| Anything in `resourceDomains` or `baseUriDomains` | `csp-axis-unsupported` |
| Any other key in `csp` | `csp-axis-unknown` |
| An origin that is not an exact `https://` or `wss://` origin as above | `csp-origin-invalid` |
| More than 16 origins, or a `csp` over 4 KiB | `csp-limit-exceeded` |

CrewX's own address is refused too, but `check` cannot see that: a host name that CrewX itself answers for, on any port, passes `check` and is then refused with HTTP 422 `CSP_ORIGIN_FORBIDDEN`: when the App is opened in a conversation, and when the dev tab loads its screen.

**Where people see it.** The App list (`GET /api/v1/ws/<slug>/apps`) carries the normalized origins as `connectDomains` on the App, and `crewx app usage <appId>` prints one line, `Connects to: wss://ws.postman-echo.com`, when the list is not empty. `usage` answers in a conversation; from a plain terminal it exits 3 (`NO_TICKET`).

**What happens to any other address.** The browser blocks it, and CrewX writes one line per blocked origin and mount to the App log, `<workspace>/.crewx/logs/apps/<appId>.log`: the time, the App id, the instance, the directive and the origin (scheme, host and port, never the path).

```text
[crewx] 2026-10-01T04:32:52.565Z csp-blocked app=echo-lab instance=uic_mup1g3tw_ms373nkb4f mount=1 directive=connect-src origin=wss://echo.websocket.org
```

**`check` does not read it.** `check` scans the screen's inline script and warns `! ui/index.html:<line>  SANDBOX_BLOCKED` at a `fetch(…)` or `new WebSocket(…)` whose argument is a literal URL. It does that for a declared address too. It is a warning, and `check` still exits 0.

**The dev tab applies it too.** The screen in the dev tab gets the same rule as in a conversation. A declared address connects: a WebSocket to a declared `wss://` origin opens, and `fetch` and XHR to a declared `https://` origin get their answer. Any other address is blocked: a WebSocket fires `error`, `fetch` throws `Failed to fetch`, and the page gets a `securitypolicyviolation` event for `connect-src`. Each blocked origin is written to the App log and shows in the **Logs** panel.

## Action keys

Each entry of `actions` has these keys. `actionId`, `capability`, `mutation`, `inputSchema`, `resultProjection` and `backend` are required.

| Key | Rule |
|---|---|
| `actionId` | Starts with a letter, then letters, digits, `.`, `_`, `-`. Passes the [names rule](reference.md#names): `import_url` fails (it ends in `url`), `reset-all` passes |
| `capability` | A label naming what the action does, such as `notes.write`: letters, digits, `.`, `_`, `:`, `-`, starting with a letter or digit. `*` and `all` are refused. Two actions may share one |
| `mutation` | `true` if the action changes stored state, otherwise `false`. A `state.set` action must be `true` |
| `inputSchema` | An object schema with `properties`: `{ "type": "object", "properties": {} }` for an action with no input. Without `properties` it is refused. The keywords are in [the allowlist](reference.md#input-schema-allowlist) |
| `resultProjection` | `{ "allow": [ …result keys… ] }`. `{ "allow": [] }` means the action returns no result. Names pass the [names rule](reference.md#names) and may not repeat. A `@Tool` that leaves it out gets the `stateProjection.allow` of `definition`: [result keys](backends.md#result-keys) |
| `backend` | `{ "type": "skill", "command": [...], "env": [...] }` or `{ "type": "core", "handler": "state.set" }`. See [Backends](backends.md). A `server.ts` App has none to write: CrewX gives each tool of `dist/tools.json` its own entry, and an `entry` written here is refused (`entry-not-authorable`). Each part of `command` starts with a letter or digit and uses only letters, digits, `.`, `_`, `:`, `-`, so `--flag` and `flag=1` are refused. `env` is optional: `"CREWX_APP_INSTANCE_ID"` and/or `"CREWX_THREAD_ID"`. Any `handler` other than `state.set` is refused with `EXEC_DENIED` when the App loads |
| `confirmation` | `"native"` (the default): agents are refused. `"none"`: agents may run the action; a `skill` backend needs a person's approval first. A `@Tool` build writes `"none"` when the option is left out |
| `dataInputs` | Input properties that may hold URLs ([Values](reference.md#values)). Each must be a declared property, and none repeats |
| `schedule` | `{ "everyMinutes": 5, 15, 30 or 60, "timeoutMs"? }`: CrewX runs the action by itself. Only for a `server.ts` tool, so write it as a `@Tool` option, not here: [A scheduled action](backends.md#a-scheduled-action) |
| Also accepted | `_meta` (ignored), and `content`, `job` and `jobAccess` (not covered here) |

`state.set` stores each input value in the state field of the same name, so every input name must be in `stateProjection.allow`.

A `skill` backend of a wrapped CLI, for an App in `apps/todo-lite/`:

```json
"backend": { "type": "skill", "command": ["todo-lite", "app"] }
```

The first part of `command` is the App's folder name, not its `name` when the two differ. The parts after it are the arguments your script receives. A wrong first part passes the manifest check, and every run of the action ends in `EXEC_DENIED`.

## `version` and `definitionVersion`

| | `version` | `definitionVersion` |
|---|---|---|
| Where | Top level | `_meta["dev.crewx"]` |
| Type | Semver string, required | Whole number from 1, default `1` |
| What it is | The release you ship, for people | The definition's number. CrewX records it with every open window |
| Bumping it | Free: nothing else changes | Changes the definition, so a window that is open is retired when the App is opened again |
| You must bump it | Never | Never: CrewX tells that the definition changed by its hash |

The definition is everything except `version`, the optional MCPB keys and the other `_meta` keys. A change to `actions`, an `inputSchema`, `ui/index.html`, `ui/state.json`, `display_name`, `description`, `size` or the glyph `icon` or `tone` under `_meta["dev.crewx"]` all count. Each one changes the definition's hash, whatever the numbers say. A window that is open with the old hash is retired the next time the App is opened: it is marked unsupported, and opening gives a new window ([the evidence](#what-changes-the-definition-hash)). The top-level `icon` does not count: neither its path nor the picture in the file changes the definition ([App icon](#app-icon)).

Leave `definitionVersion` out in a new App: it defaults to `1`. A converted App keeps its old number, so its definition does not change.

### What changes the definition hash

Do not rely on the sentence above alone when you change a description. This is what was checked, so you can tell which parts are shown and which are inferred.

**The source path.**

1. `sourceHash()` in `packages/sdk/src/mcp-app/discovery.ts` hashes the whole manifest as CrewX read it, the screen file and the initial state. `description` and `display_name` are in the manifest, so they are in `sourceHash`.
2. `hashUiDefinition()` in `packages/sdk/src/ui-instance/definition.ts` puts `sourceHash` into the definition's hash. The other inputs it lists are the definition's own fields (`id`, `version`, `surfaces`, `stateProjection`, `actions`, …), and none of them is the description. `sourceHash` is the way it gets in.
3. `UiInstanceStore.open()` in `packages/sdk/src/ui-instance/store.ts`: when the App's active window has another definition id, version or hash than the one just discovered, the old row is set to `status = 'unsupported'` and a new one is created. An action request whose pinned definition is no longer current is refused with `DEFINITION_UNSUPPORTED`.

**What SDK discovery gave on copies of the `note-pad` example** (`discoverWorkspaceApps`, the definition hash before and after one change). The hash values depend on the example's text, so only changed or same matters here:

| Change to the copy | Hash |
|---|---|
| `description` in `manifest.json` | changed |
| `display_name` in `manifest.json` | changed |
| `version` in `manifest.json`, `0.1.0` to `0.2.0` | same |
| The body of the App's `SKILL.md` | same |
| A `@Tool` `description`, rebuilt into `dist/tools.json` | same |
| `description` in the `definition` of `server.ts`, then `crewx app build` | same: the build keeps the existing manifest's text, so nothing reached the hash |

**Not shown.** No running server was used, so a window that is open was not watched being retired. Step 3 is from the source. Treat any change to `description` or `display_name` in `manifest.json` as a definition change, and in a report say so. Don't state it as seen on a live window.

## Moving from `ui-plugin.json`

| `ui-plugin.json` | `manifest.json` |
|---|---|
| `manifestVersion: 2` | `manifest_version: "0.3"`, a string |
| `pluginId` | `name` |
| `name` | `display_name` |
| `description` | `description` |
| `version`, a whole number | `_meta["dev.crewx"].definitionVersion`. The new top-level `version` is a semver string: use `0.1.0` |
| `definitionId` | `_meta["dev.crewx"].definitionId`. Leave it out when it equals `pluginId` |
| `_meta` | `_meta`, next to `"dev.crewx"` |
| Every other key: `entry`, `usage`, `surfaces`, `size`, `stateProjection`, `actions`, `initialState`, `dataPaths`, `icon`, `tone`, `displayModes`, `entryHash`, `runtime`, … | The same key, unchanged, inside `_meta["dev.crewx"]` |

If you work in the CrewX repository, convert with `node scripts/convert-app-manifest.mjs <appDir> --write`. It writes `manifest.json` next to `ui-plugin.json` and keeps the old file. It refuses to overwrite a `manifest.json` that exists. Without `--write` it prints the result and changes nothing. Anywhere else the table above is the tool. A converted App has the same definition as before.

**Both files.** One file present: that file is used. Both present: each is checked, and they must describe the same definition. If they do, `manifest.json` is used. If they do not, the App gets `MANIFEST_DUAL_MISMATCH` and neither file wins. A file that fails its checks drops the App even when the other one is fine. Only the definition is compared: `version`, the optional MCPB keys and other `_meta` keys may differ. In `ui-plugin.json` the definition number is called `version`, and it has to equal `definitionVersion`.

CrewX before 0.9.0-rc.137 reads only `ui-plugin.json`. Keep the file next to `manifest.json` if the App has to run there.

## Reading a rejection

With `"version": "1"` in the manifest, `check` prints:

```text
$ crewx app check color-pick
✕ manifest.json  MANIFEST_INVALID  version (semver)
Summary: 1 errors, 0 warnings
```

- The line is `<file>  <code>  <path> (<rule>)`. `<file>` is the manifest file CrewX read, or `dist/tools.json` for a fault in that file; with two manifest files it names both, joined by ` + `. `<path>` is the key that broke a rule, written as it is in the file (`version`, `_meta["dev.crewx"].size`). `<rule>` is the rule it broke: the table below.
- `check --json` carries the same two as `data.items[0].detail.path` and `data.items[0].detail.rule`.
- A manifest that is not JSON, or is over 256 KiB, has no id that CrewX can read, so `check` answers HTTP 404 (exit 6) for it. The App list still shows it: a file that does not parse as `MANIFEST_INVALID` with `reason.rule` `invalid-json` and an empty `path`, an oversize one as `LIMIT_EXCEEDED`.
- The server's App list (`GET /api/v1/ws/<slug>/apps`) carries the same under `diagnostics`: the `code`, the App's folder as `relativePath` (`apps/color-pick`), its `appId` when it has one, and a `reason` with `file`, `path` and `rule`. It never carries a value from the file.
- Codes for a manifest: `MANIFEST_INVALID` (unknown or missing key, bad value, unsafe string, JSON that does not parse), `LIMIT_EXCEEDED`, `MANIFEST_DUAL_MISMATCH`, `ENTRY_INVALID`, `INITIAL_STATE_INVALID`. [Errors](reference.md#errors) says what each means.
- When the path does not settle it, follow [Finding a MANIFEST_INVALID](reference.md#finding-a-manifest_invalid) and compare the manifest with the tables on this page.

| Rule | What broke |
|---|---|
| `missing-key` | A required key is missing. The path names it |
| `unknown-key` | A key CrewX does not know, or a CrewX key at the top level. The path names it |
| `semver` | `version` is not `MAJOR.MINOR.PATCH` |
| `unsupported-version` | `manifest_version` is not `"0.3"` |
| `invalid-json` | The file is not JSON. Only the App list shows it |
| `fixed-value` | A key that has one allowed value, such as `entry`, has another |
| `duplicate-item` | A repeated entry: an `actionId`, a surface, a name in an `allow` list |
| `positive-integer` | `definitionVersion` is not a whole number from 1 |
| `two-truths` | `actions` in `manifest.json` next to `dist/tools.json`. Delete `actions`, or run `crewx app build` |
| `tools-backend` | A `backend` in `dist/tools.json`; `<file>` is then `dist/tools.json`. Run `crewx app build` |
| `entry-not-authorable` | An action of `manifest.json` names an `entry`. Delete `actions` and run `crewx app build` |
| `unsafe-value` | A string holds a URL, a line break, an absolute path or an HTML tag where that is not allowed |
| `manifest-invalid` | A value breaks the rule of its key: a name, a schema keyword, a type. The path names the key |
| `csp-origin-invalid`, `csp-origin-forbidden`, `csp-not-enabled`, `csp-axis-unsupported`, `csp-axis-unknown`, `csp-limit-exceeded`, `terminal-with-connect-domains` | [Outside connections](#outside-connections) |
| `too-large`, `too-many-items`, `array-too-long`, `string-too-long`, `meta-too-large`, `limit-exceeded` | A limit was passed, with code `LIMIT_EXCEEDED`: [Limits](reference.md#limits) |

For a `MANIFEST_INVALID`, check these first:

- `manifest_version` or `version` is not the string it must be: a number, `"1"`, `"v1.0.0"`.
- A CrewX key sits at the top level instead of in `_meta["dev.crewx"]`.
- A key is misspelled or made up, or a required key is missing.
- `display_name` or `description` holds a URL, a line break or an absolute path.
- An action's `inputSchema` has no `properties`.
- A `server.ts` App has `actions` in `manifest.json`, or no `dist/tools.json`: run `crewx app build`.
- A `csp` holds anything but `https://` and `wss://` origins in `connectDomains`.
