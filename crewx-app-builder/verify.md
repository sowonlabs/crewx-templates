# Verify

Pages: `crewx skill crewx-app-builder verify`, with no `.md`.

```bash
cd apps/<app> && npm run build && npm test && cd ../..
crewx app build apps/<app> --check                           # exit 0: dist/ and manifest.json are in step
crewx app check <app>                                        # 0 errors
crewx app run --dev <app> <actionId> --input '{"key":"value"}'   # once per action the screen calls
crewx pair --port=<port>                                     # a login link for the dev tab
```

Building an App does not mean it works. CrewX rejects a bad manifest by dropping the App from the list, discards a whole result over one path-shaped string, and cuts long strings without a word. `<app>` is the folder name under `apps/`, or the `pluginId`. Run every command from the workspace root. `check`, `run --dev` and `dev` ask a CrewX server, so the App's folder must be inside the workspace that server has registered. From a git worktree or a copy elsewhere they may answer `NOT_FOUND` (exit 6) when the folder is outside that workspace, or the id is wrong. That says the server did not resolve it, not that the App is broken, and a registered worktree is possible: verify the id and the workspace first. Otherwise run `npm run build`, `npm test` and `crewx app build --check` there, and report the rest as unverified. Don't start, restart or re-point a server to get around it.

## How much to verify

Verify what you changed. Everything below this section is the full set for an App whose backend or screen is new or changed.

A new App copied from an example belongs to that full set. Only an existing App with no backend or screen change qualifies for description/manual-only verification.

| You changed | Run | Do not |
|---|---|---|
| A new App, or its backend, an action, or the screen | Everything below: tests, `build --check`, `check`, `run --dev` for each action you touched, the real screen | Report a screen you did not see as finished |
| Only a description or the manual (`SKILL.md`, the `description` of `manifest.json` and `definition`) | The relative links and quoted commands resolve; the descriptions are one line and agree; `build --check` exits 0 if there is a `server.ts`; `crewx app usage <appId>` prints the manual where your session can run it; a fresh agent that read only that text produced the right JSON ([a manual test](#test-the-manual-with-an-agent)) | Click every action, open the screen, or run a write on someone's data. Mark finished documentation as unfinished because the screen was not opened |

For a documentation-only change, say which of these you ran and that the screen was not touched. That is a complete report, not a gap. If `crewx app usage` answered `NO_TICKET` or `NOT_FOUND`, read `SKILL.md` and `dist/tools.json` directly and write "usage not run". A change to `description` or `display_name` in `manifest.json` changes the definition hash ([evidence](manifest.md#what-changes-the-definition-hash)): tell the person that an open window restarts, and make no other claim about it. No step here starts, restarts or re-points a server.

## What each step proves

| Step | Proves | Does not prove |
|---|---|---|
| `npm test` | Your backend keeps its contract, `dist/tools.json` lists the tools your `@Tool` methods declare, and the built page is one page whose script parses | Anything about CrewX |
| `crewx app build --check` | `dist/` and `manifest.json` are what `server.ts` builds today | That the code does the right thing |
| `crewx app check <app>` | CrewX can read the manifest, the HTML loads no outside files, and the last call to each action was valid, small and fast | That the screen works, that no string was cut, or that a broken build is broken |
| `crewx app run --dev <app> <action>` | The action runs through the real runner: outcome, error code, output checks, and its `result` | The screen |
| The dev tab | The real screen: clicks, layout, messages | How an agent uses it |
| `crewx app usage <app>` (in a conversation) | The manual and the generated action table, in the order an agent reads them | That the manual works |
| A fresh agent reads only that text | The agent path: manual, actions, approval ([below](#test-the-manual-with-an-agent)) | A live approval, or the screen |

## Tests worth writing

Write these for your own App; leave out a case that does not apply, such as a refused input when an action takes none. The example's `npm test` runs `stats` on text that starts with `/`, holds an HTML tag, runs past 4,096 characters and has non-English letters, refuses a `chunks` that is not a list and an unknown action, checks that `server.ts` touches no file, and checks the built page and the tool list. Its screen tests run against a fake host: open by ref and by default, save with `expectedVersion`, a draft kept on `DOCUMENT_CHANGED`, the host's notice, and the file tools missing. They also cover model context (on open and after a save, split and cut, and a host without it) and a host that lists no `stats` tool. It has no timeout test and no saved `run --dev` response.

- **The built page.** One `<script>`, and the script parses. A build once cut the page in pieces while `check` stayed green.
- **Failures you cause on purpose.** A refusal, a missing or wrong-typed input (CrewX won't catch it), a timeout, a stale save (`DOCUMENT_CHANGED`), an unknown action. Each should give the outcome (`rejected` or `failed`) and the code you expect, and leave the stored state alone.
- **Real data.** Text that starts with `/`, holds a tag, runs past 4,096 characters or has capitals and non-English letters, and a real `run --dev` response saved as a fixture. A test that fakes CrewX's answers in its own shape passes while the real App fails.
- **The tool list in step.** `dist/tools.json` lists the tools your `@Tool` methods declare, and `manifest.json` has no `actions`. The example compares the tool names and input schemas in the file with `getToolDeclarations` from `dist/server.mjs`, so a tool added, removed or given another `inputSchema` without a build fails the test. `crewx app build --check` compares everything else in the file.
- **A realistic input, output and projection.** Run the action with the largest input the screen or an agent really sends: deeply nested, long, with every optional field filled and with none. Check what comes back at each stage: your method's return, the receipt, the public state and the `result` after `stateProjection` and `resultProjection`. CrewX rejects what a method returns when a state string looks like a tag, path or URL, a key name is on the [Names](reference.md#names) list, or the state is nested deeper than 8 levels, and it drops result keys that are not listed. A test that calls the method directly sees none of that.
- **The real runner is not a harness.** Calling the method, or `node dist/main.mjs`, proves your code. `crewx app run --dev` runs the real runner, and `check` reads its receipt: only those two catch an output CrewX would refuse. Say which one produced each result in your report, and don't call a harness result a real-runner result.
- **A regression test must fail on the old code.** Run it once against the unfixed version. A check that passes before and after the fix proves nothing, and one that only matches words of the source mirrors the implementation, not the behavior.
- **Run it the way CrewX does.** The example's test starts `node dist/main.mjs` with no argument, the request on stdin, and only the variables CrewX sets: no `PATH` and no `HOME`. A method that reads `this.context` needs the variables of [backends](backends.md#who-is-calling-thiscontext).

To try the backend by hand, point it at a scratch workspace so that no real file is touched. CrewX runs `node dist/main.mjs` with no argument: one request JSON on stdin, one response JSON on stdout.

```bash
echo '{"schemaVersion":1,"actionId":"stats","input":{"chunks":["SGVsbG8"]},"state":{}}' | CREWX_WORKSPACE_ROOT=$(mktemp -d) node dist/main.mjs
# {"result":{"words":1,"characters":5}}
```

## check and run --dev

```text
✓ manifest.json  MANIFEST_OK
✕ ui/index.html:16  SANDBOX_BLOCKED
✓ save  OUTPUT_SIZE_OK
✕ probe state greeting  EXEC_OUTPUT_INVALID
Summary: 2 errors, 0 warnings
```

`✓` passes, `!` warns and `✕` fails. Each line is `<where>  <code>`. `--json` adds `data.items[]` with `rule`, `severity`, `code`, `where` and `detail` (the address, the rule name, the byte counts). Look the code up in [reference](reference.md). `check` exits 13 while errors remain.

- `check` lists the latest result of every action you have run with `run --dev`. Running an action again replaces its old line, so after a fix an old `✕` stays until you run that action again.
- `MANIFEST_INVALID` names the key and the rule that broke: `✕ manifest.json  MANIFEST_INVALID  version (semver)`. [Reading a rejection](manifest.md#reading-a-rejection) lists the rules.
- `check` also reads the icon: `✕ icon.svg  ICON_INVALID  icon (unsafe-svg)` or a `!` warning. A good icon gives no line, and a bad one does not stop the App. [What `check` says](manifest.md#what-check-says) lists them.
- `run --dev` prints the action's `result` as `data.result`, with only the keys in `resultProjection.allow`. A refused or failed call has no `result` key.
- `run --dev` exits 0 only if `data.receipt.outcome` is `succeeded`, and 1 otherwise, including a refusal you meant. `--input -` reads the JSON from stdin. Leave `--input` out for an action that takes no input.
- `run --dev` writes to the same saved state as the dev tab, so probing leaves the data version and your fields changed. **Reset data** in the dev tab starts over; there is no command for it.
- A refused input (`INPUT_INVALID`) is turned away before the backend runs. `run --dev` prints only `{"ok":false,"exit":1,"error":{"code":"INPUT_INVALID","status":400}}`, and `check` shows no line for it and drops that action's earlier lines too. Test your inputs by hand.
- `data.resolve.instance.projection.card.state` is what the screen would receive. Search it for `…[truncated]`; `check` does not.
- Exit 12 (`SERVER_TOO_OLD`) usually means `CREWX_ENDPOINT` points at an older CrewX than the one you develop on: fix the variable and retry. If it is right, this CrewX is too old for the dev tools, and you report that. Exit 78 means there is no dev credential file on this machine: report it, don't work around it. Exit 10 means the server could not be reached at all, so nothing ran: wait for `/api/v1/health` to answer, then retry. Exit 14 means the server accepted the connection and did not answer, so the call may have run. For `check` or `build --check` (they only read), retry the identical command once. For `run --dev` of an action that writes, do not run it again blind: look first at **Calls** in the dev tab, or at what `check` lists for that action, and repeat only if the call did not land or the action is safe to repeat (a read, or a write that refuses a repeat, like `save` with its `expectedVersion`). A second timeout is reported as unknown, never as a result.

### `APP_FS_WRITE`

`crewx app check` warns with this text when `server.ts` writes files with `node:fs`:

> `server.ts writes files with node:fs, so those documents will not open on the phone or the web; save them with the crewx_files_* tools, or set _meta["dev.crewx"].desktopOnly to true.`

- It fires for an App-authored write call in `server.ts`: `writeFile*`, `appendFile*`, `rename*`, `createWriteStream`, `copyFile*` or `cp*`, from `node:fs`, `node:fs/promises` or `fs`. Importing `node:fs` alone does not fire it: the SDK reads its own files, and a write made through the SDK's app file kit is not warned about.
- It is not shown when `_meta["dev.crewx"].desktopOnly` is `true` ([manifest](manifest.md#desktoponly)).
- It is a warning, not an error: `check` still exits 0 with it.
- **Resolve it.** Preferred: move the document write to the screen. The screen calls `crewx_files_write` with the `version` it holds, `server.ts` keeps the computation, and the screen can then save on the phone too ([screen](screen.md#the-document-the-file-tools)). If the App must write from `server.ts`, set `desktopOnly` to `true` and say in the manual that the App cannot be installed on a phone. Then run `crewx app check` again and confirm the line is gone.
- An older CrewX does not run this check. An App that passes an older `check` can still get the warning on a newer one.

## The dev tab

```bash
crewx pair --port=<port>          # prints http://localhost:<port>/#pair=…  (one-time link)
crewx app dev <app> --no-open     # prints http://127.0.0.1:<port>/ws/<workspace>/dev/apps/<app>
```

Open the pairing link in an **isolated ego-browser task space** created with `useOrCreateTaskSpace('<app> verification')`. Never use the user's own ego lite profile or cookies. When verification is complete, close the space with `completeTaskSpace(task.id, { keep: false })`. Home-scoped cookie names prevent different `CREWX_HOME` servers from overwriting each other's session, but browser-profile isolation is still required.

Keep the pairing link and dev tab on the same host name because `localhost` and `127.0.0.1` have separate cookie jars. `crewx pair` prints a `localhost` link, so open that link and use `http://localhost:<port>/ws/<workspace>/dev/apps/<app>` for the dev tab. A login screen is not a reason to skip this step. If ego-browser is not installed, say so in your report; never switch to the user's browser.

- `<port>` is the port that serves the CrewX screen. In a normal install the API and the screen share it. In a CrewX development checkout they differ; give `--port` the screen's port.
- `crewx app dev <app>` without `--no-open` opens the default browser, already logged in. That is for a person. It watches the folder, rebuilds when a file changes (if there is a `build` script) and reloads, until Ctrl-C.
- The App can take a few seconds to appear.
- The dev tab gives the screen the same connection rule as a conversation: a declared origin connects, and any other is blocked and shown in the **Logs** panel ([Outside connections](manifest.md#outside-connections)).
- The dev tab hands the screen the same `result` a conversation does. A document App is the exception: the dev tab's file reads answer `FILES_UNAVAILABLE`, because the App has no conversation to read the document through. Check the document in a conversation (`crewx app open <app>`).
- Panels: **Logs**, **State**, **Calls** (your clicks and every `run --dev` call, marked person or AI, with input and error code), **What AI sees**, **Checks**. Sizes: **In conversation**, **Free window**, **Fill area**.
- The dev tab marks every call that does not succeed as failed ("실패"), a refusal too. `rejected` shows in the call's log line and in the receipt that `run --dev` prints.
- **Reset data** clears only this App's dev-session data (`<workspace>/.crewx/dev/<appId>/`). Never delete or move that folder by hand: `check`, `run --dev` and the dev tab then all answer HTTP 500.

Look at: the first screen, an empty input, a refusal, the main path end to end, a long value, and horizontal overflow at all three sizes. Compare with your mockup if you have one. Look at the App's icon on its tile too: at 40 px it must still show what the App does.

## A narrow screen, a host without `server.ts`, and the agent

The same App is used on phones, and nothing here emulates one: `check`, `run --dev` and the dev tab are the desktop. Check these three where you are, for a new or changed screen.

| Check | How | Pass |
|---|---|---|
| 360 px wide | Look at the screen that narrow: a narrow window, or the built `ui/index.html` in a 360 px frame with a fake host | No sideways scroll, every main control reachable, nothing that needs hover |
| No `server.ts` tool | A test with a fake host whose `tools/list` has the file tools only. The example has one | The screen opens, reads and saves. What needs the tool is hidden or says so |
| What the agent is told | Read the text your screen sends as model context. Take one realistic question about what is on the screen, such as "which items are still open?" | An agent could answer it from that text alone |

This is not a phone test. The only real one is to publish the App and install it on a phone ([hosts](hosts.md#get-your-app-onto-your-own-phone)), and publishing is the person's step. So not trying a real phone does not make the work unfinished. The report must still say "not tried on a phone".

## The real-screen rule

**If you added or changed a screen and did not see it, you are not done.** (A change to descriptions or the manual only needs no screen: [how much to verify](#how-much-to-verify).) `check` stayed at 0 errors while a build had cut the page in two and the screen showed script text. When a step cannot be done, put it on the first line of your report ("Screen not verified: no login") and don't list it as skipped among passes. A person then knows what is untested.

If you are reporting to a person who has the App open in a conversation, tell them that a chat card that is already open keeps the old version until they open the new one, and the new one starts from the initial state.

## Test the manual with an agent

A manual its author finds clear can still fail a fresh reader. Where you can start another agent, test it:

1. Give it only what a real agent gets: the `crewx app usage <appId>` text (where that is unavailable, the App's `SKILL.md` and the generated action table) and the output of a read it would have, such as `crewx app state`. No source code, no work instruction, no hint of the answer.
2. Ask for two or three realistic requests: a plain one, one that needs an id or version from the read output, and one that must stop (an id that is not there, an approval that is pending, a `receipt --wait=60` that exits 14).
3. Judge what it emitted, not what it says: the exact command and JSON. Check the required keys and that every id came from the read output. `--request-id` may appear only on `crewx app run`: a `receipt` command that carries it is a defect of the manual or of the reader. Compare the JSON with the action table or a validator. For a new App you may also run it through `run --dev` on scratch data; for a documentation-only change, run no write.
4. Dry-run only. It writes the commands and does not run a live action or ask anyone to approve anything.
5. If it guessed, add the missing sentence to the manual and test again with a fresh agent.

Put in your report what you gave it, what it emitted and what you changed. If you could not run an agent, write "manual not tested with an agent".

## Logs

Everything the backend writes to stderr, and CrewX's own line for a denied or abnormal run, goes to `<workspace>/.crewx/logs/apps/<appId>.log` in every session, not only in dev. A `@Tool` method's `console.log` is the exception: it is kept only in a dev session ([backends](backends.md#logs)).

```text
[crewx] 2026-09-30T16:16:06.925Z probe req=cxa_0Hd5O-9kVq7X1jFUMWoE-A exit 0 · 32ms · EXEC_OUTPUT_INVALID
```

A call that does not succeed leaves two more lines, in every session: a header with the action and the request id, then its outcome and code. A refusal you threw on purpose has no stack under it ([backends](backends.md#logs)).

```text
[crewx-app] 2026-10-01T09:46:28.337Z save req=cxa_1Z5oRVj4203fjy_vuc-O7Q
[crewx-app] rejected DOCUMENT_CHANGED
```

A result rejected for a path-shaped string leaves no log line. It shows only in `checks`.

## Before you share an App

- Commit `ui/index.html`. It is the file CrewX opens. Without it `check` says `ENTRY_INVALID`.
- Commit `icon.svg` and keep `icon` in `manifest.json`. Publishing stops on `ICON_INVALID`; a URL-like or non-square icon only warns.
- Read the `actionId` list of `dist/tools.json` once against [Name the actions](agents.md#name-the-actions): snake_case, verb then object, one verb for one meaning, and a note in `SKILL.md` where two names are close. Nothing checks it.
- For each action in `dist/tools.json`, ask who calls it. An action only the window uses has `_meta.ui.visibility: ["app"]`; one your `SKILL.md` tells an agent to run has none. `crewx app usage <appId>` (in a conversation) must not list a marked action, and must list the plain ones: [An action only the window uses](agents.md#an-action-only-the-window-uses).
- Commit `dist/` and `manifest.json` of a `@Tool` App, built from the `server.ts` you commit. CrewX starts `dist/main.mjs`. Without `dist/` the App has no tools, and `check` says `MANIFEST_INVALID`.
- If the App should run on a phone, check [what the phone refuses](hosts.md#what-makes-the-phone-refuse-the-install). `check` does not.
- If the App must open on a CrewX older than the one you build on, read [Older CrewX](compat.md) first: a manifest key that version does not know drops the whole App, and CrewX reads `apps/` live.
