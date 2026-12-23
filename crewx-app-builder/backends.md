# Backends

Pages: `crewx skill crewx-app-builder backends`, with no `.md`.

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

@Tool({
  name: 'get_notes',
  description: 'Read the notes file.',
  capability: 'notes.read',
  mutation: false,
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  resultProjection: { allow: ['text'] },
})
getNotes() {
  return { text: readFileSync(join(this.workspaceRoot, 'docs', 'notes.md'), 'utf8') };
}
```

That is a whole action: one method in `server.ts`. `crewx app build` turns it into a tool in `dist/tools.json`. Each action names one backend, and there are three kinds.

| | `@Tool` method | Wrap an existing CLI | `state.set` |
|---|---|---|---|
| Runs | Your method in `server.ts`, once per press | A command you already have, once per press | Nothing of yours. CrewX stores the value |
| Use it for | Anything new: computing, reading, querying, files | Putting a screen on a CLI that exists | Recording what a person picked: a choice, a note |
| Trust | The value came from your code | The value came from your code | The value is exactly what the screen sent. CrewX never checks that it is true |
| Declared by | `crewx app build`, from the `@Tool`, into `dist/tools.json` | You, in the manifest's `actions`, as `{ "type": "skill", "command": ["<app-folder>", "app"] }` | You, in the manifest's `actions`, as `{ "type": "core", "handler": "state.set" }` |
| An agent calls it | After a person approves (`confirmation: "none"`) | After a person approves (`confirmation: "none"`) | At once (`confirmation: "none"`) |
| Runs on the phone | No | No | Yes. Nothing asks first, whatever `confirmation` says ([hosts](hosts.md)) |

Write new backends as `@Tool` methods. An App with `dist/tools.json` cannot have `actions` in its manifest, so it has no `state.set` action and no wrapped CLI. One App cannot mix `state.set` with a wrapped CLI: `check` reports `EXEC_DENIED` on the manifest line, and `run --dev` answers HTTP 409 (exit 7). Inventing another `handler` name does the same.

## `@Tool`: one method per action

`server.ts` default-exports a class that extends `CrewXApp` and has a static `definition`. Its `@Tool` methods are the tools, and the class is bundled by `crewx app build`. A whole working class is in the [Quickstart](quickstart.md#serverts).

| In a method | Means |
|---|---|
| `this.state` | The stored state, typed as read only. It starts as `ui/state.json` |
| `this.setState(next)` | Stores `next` as the whole new state. Spread the fields you don't change |
| `return { … }` | An answer for this call, the `result`. It is not stored |
| `throw new AppError('CODE', null, { outcome: 'rejected' })` | Refuses the input with that code. Without the option the call is `failed`: [Refuse and fail](#refuse-and-fail) |
| `this.workspaceRoot` | The workspace's absolute path |
| `this.context` | Who is calling: [below](#who-is-calling-thiscontext) |

A method that calls neither `setState` nor `return` succeeds and leaves the state as it was. A method runs with a fresh process and fresh memory each time: what you need next time comes in as `this.state`.

### Who is calling: `this.context`

```ts
@Tool({
  name: 'clear_note', description: 'Empty the note file. Only a person may.', capability: 'note.write',
  confirmation: 'native',
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
})
clearNote() {
  if (this.context.actor === 'agent') throw new AppError('PERSON_ONLY', null, { outcome: 'rejected' });
  mkdirSync(dirname(join(this.workspaceRoot, FILE)), { recursive: true });
  writeFileSync(join(this.workspaceRoot, FILE), '');
}
```

`this.context` is `{ instanceId, threadId, actor, requestId, nowMs }`. `actor` is `'user'` for a person at the screen, `'agent'` for an agent whose approval a person gave, and `'schedule'` for a [scheduled run](#a-scheduled-action), which has no conversation. `threadId` is the conversation the App is open in (the dev tab gives `dev:<session>`), and `null` when CrewX has no valid thread id to give: the type allows it, so handle it. `requestId` is the one on the receipt, and `nowMs` is the time CrewX took the call, in epoch milliseconds. CrewX sets all five, and a request cannot: no input changes who is calling.

- `confirmation: 'native'` refuses agents before your method runs, so in `clear_note` the `actor` check is a second guard. For a screen-only action that does not destroy anything, mark it `visibility: ['app']` ([An action only the window uses](agents.md#an-action-only-the-window-uses)) and keep the `actor` check as the second guard for a CrewX that ignores the mark. Checking `actor` is also the tool for an action an agent may run after approval when a part of it is for a person.
- `this.context` throws outside a Host call. In a unit test, pass `context` in the constructor options (`new NotePad({ workspaceRoot, context })`) or as the fourth argument of `executeAppRequest(NotePad, request, workspaceRoot, context)`.
- A test that starts `dist/main.mjs` sets what CrewX sets: `CREWX_APP_INSTANCE_ID`, `CREWX_APP_REQUEST_ID`, `CREWX_APP_NOW_MS` and `CREWX_APP_ACTOR_KIND`, and `CREWX_THREAD_ID` for a conversation. Without them a method that reads `this.context` ends `EXECUTION_FAILED`.
- Do not set `crewx.app.env` in the `package.json` of a `server.ts` App. The build refuses it (`BUILD_FAILED`), and CrewX always passes the instance and the thread.

### What the build writes

Each `@Tool` option becomes a key of the tool in `dist/tools.json`. You never write the tool list by hand, and the build rewrites it on every run, and removes `actions` from `manifest.json`. The build runs your bundled `server.ts` and reads the options from it, so a shared constant or a helper that makes a schema works.

| `@Tool` option | Key in `dist/tools.json` | If you leave it out |
|---|---|---|
| `name` | `actionId` | Required. It follows the [names rule](reference.md#names): `import_url` is rejected. Name a new action by [Name the actions](agents.md#name-the-actions) |
| `description` | `_meta.description` | Required. `crewx app usage` does not print it: explain each action in the App's manual ([agents](agents.md#describe-the-app-three-texts-three-jobs)) |
| `inputSchema` | `inputSchema` | Required. [Allowed keywords](reference.md#input-schema-allowlist) |
| `capability` | `capability` | `app.read`. Set it to a label for what the action does |
| `mutation` | `mutation` | `true` |
| `confirmation` | `confirmation` | `none`: the build writes it into the tool. An agent may run the action after a person approves. Use `native` for an action that deletes or cannot be undone: agents are refused. See [Deleting](agents.md#name-the-actions) for the one exception. `run --dev` ignores the setting |
| `dataInputs` | `dataInputs` | Left out. See [Values](reference.md#values) |
| `resultProjection` | `resultProjection` | `{ "allow": [ …the `stateProjection.allow` of `definition`… ] }`. See [result keys](#result-keys) |
| `visibility` | `_meta.ui.visibility` | Left out: agents may use the action. `['app']` is for an action only the App's window uses: [An action only the window uses](agents.md#an-action-only-the-window-uses) |

Never write a `backend`: CrewX starts `dist/main.mjs` for every tool. Three hand edits are refused, and `check` says `MANIFEST_INVALID` with the path and the rule:

| You write | `check` says |
|---|---|
| `actions` in `manifest.json`, next to `dist/tools.json` | `✕ manifest.json  MANIFEST_INVALID  _meta["dev.crewx"].actions (two-truths)`. `crewx app build` removes them |
| A `backend` in `dist/tools.json` | `✕ dist/tools.json  MANIFEST_INVALID  actions[0].backend (tools-backend)`. `crewx app build` writes the file again |
| An `entry` in the `backend` of an action in `manifest.json` | `✕ manifest.json  MANIFEST_INVALID  _meta["dev.crewx"].actions[0].backend.entry (entry-not-authorable)` |

### Input

CrewX checks only that every key in `input` is declared and that no string looks like a path, URL or tag. It does not check `required`, types, `enum` or `maxLength`: a missing or wrong-typed field reaches your method as it is, and an action with no input gets `{}`. Check it yourself and throw an `AppError` with `outcome: 'rejected'` ([below](#refuse-and-fail)). A key you did not declare, or a string such as `/etc/passwd`, never reaches the method: the call is refused with `INPUT_INVALID`.

### Refuse and fail

A call that does not succeed ends as `rejected` or as `failed`. Choose by what the caller can do next:

| Outcome | Means | You throw |
|---|---|---|
| `rejected` | The input is refused. The person or agent can fix the input and retry | `new AppError('NAME_EMPTY', null, { outcome: 'rejected' })` |
| `failed` | The App broke | `new AppError('SOURCE_MISSING')` |

- `new AppError(code, detail, { outcome })` ends the call with that `errorCode` and that outcome. `failed` is the default, and any other value of `outcome` becomes `failed`. `detail` is optional text for the log.
- Both outcomes reach the screen as `isError: true` with the code as its text. The receipt carries the outcome: `data.receipt.outcome` in `run --dev`, which exits 1 for either one. In the example, `crewx app run --dev note-pad stats --input '{"chunks":"x"}'` prints `rejected` and `CHUNKS_INVALID`.
- Use capitals, digits and `_` for the code, starting with a letter, at most 64 characters. Any other code ends as `EXECUTION_FAILED`. With a character the rule does not allow, the outcome is `failed` even if you asked for `rejected`. With more than 64 characters it stays the one you asked for. Any other exception thrown from a method ends as `EXECUTION_FAILED` too, unless `mapError` maps it.
- **The stored state after a call that does not succeed.** CrewX stores what `errorState` returns, for a plain action and for a `content` action alike. By default that is `{ error: { code, detail } }` next to your fields, and the next success keeps carrying it. To leave the state exactly as it was, add `errorState(_code, _detail, { state }) { return state as State; }` to the class, as [`greet`](#a-method-that-keeps-state) does. To show the code on the screen, return it in a field: `errorState(code, _detail, { state }) { return { ...(state as State), errorCode: code }; }`, with `errorCode` in `stateProjection.allow`, and the screen reads `state.errorCode`.
- A request for an action that has no `@Tool` method ends `INPUT_INVALID`. That is what a `manifest.json` that is newer than `dist/` does: run `npm run build`.

To answer another exception as you choose, such as one a library throws, add `mapError(error)` to the class. It returns `{ code, detail, outcome }`, and `outcome` may be `'rejected'`, under the same rules as for `AppError`. An `AppError` you throw is never mapped. Without `mapError`, every other exception is `EXECUTION_FAILED`.

```ts
mapError(error: unknown) {
  if (error instanceof SyntaxError) return { code: 'NOTES_UNREADABLE', detail: error.message, outcome: 'rejected' as const };
  return { code: 'EXECUTION_FAILED', detail: null };
}
```

### Result keys

A method may return an object. It reaches the screen as `structuredContent.result`, and an agent gets it in the output of `crewx app run`. Only keys in the action's `resultProjection.allow` get through. For a `@Tool` that list is the `stateProjection.allow` of `definition` unless you set `resultProjection`, so **a result key that is not also a state field must be listed in the `@Tool` options**, as `text` is above.

- If the result has keys and none is listed, the call fails `EXEC_OUTPUT_INVALID` and its state change is lost. `check` shows `✕ <action> result  EXEC_OUTPUT_INVALID`, and `--json` says `"reason": "invalid_action_result"`.
- If some keys are listed, the others are dropped without a word.
- A method that returns nothing needs no `resultProjection`: the default list matters only when it returns an object.
- A result may carry URLs, paths and HTML, and can be up to 2 MiB. It is not cut at 2,048 characters.
- **The dev tab and `run --dev` deliver `result` too.** `run --dev` prints it as `data.result` and the dev tab hands it to the screen as `structuredContent.result`. A call that is refused or fails has none.

### Logs

`console.log` and `console.error` inside a method are kept only in a dev session (`crewx app run --dev`, the dev tab). There they go to `<workspace>/.crewx/logs/apps/<appId>.log`. Outside a dev session they are dropped. A call that does not succeed always writes one line after the call's header line, in every session: `[crewx-app] <outcome> <CODE> <detail>`, for example `[crewx-app] rejected NAME_EMPTY`. For an `AppError` you threw that is all: `<detail>` is the one you gave, if any, and there is no stack. For any other cause, such as an unexpected exception or a `mapError` result, the line has no detail and the error with its stack follows it. In a `@Tool` method a `console.log` is safe: the SDK keeps it out of the response. (In a wrapped CLI script a stray `console.log` breaks the response: see below.)

### Files and the build

```bash
crewx app build             # server.ts → dist/server.mjs, dist/main.mjs and dist/tools.json; removes `actions` from manifest.json
crewx app build apps/<app>  # the same from the workspace root. Without a folder it builds the current one
crewx app build --check     # write nothing. Exit 1 (BUILD_STALE) if a generated file is out of date
crewx app build --watch     # rebuild on every change, until Ctrl-C
```

The folder needs:

- `server.ts` as above, and a `package.json` with no `bin` and no `crewx.app.command`. `main` is not needed: keep one only for a command an agent runs by hand.
- `dist/`, committed. CrewX starts `dist/main.mjs` in it, with no argument.
- A `SKILL.md`, for an agent: it is the manual that `crewx app usage` prints. A `server.ts` App runs without one.

There is no launcher file and no command to name. The folder name and the `name` in `manifest.json` need not match: CrewX finds the App by its folder and starts `dist/main.mjs` there.

`crewx app build` needs no `npm install`: it ships its own bundler and the SDK that `server.ts` imports as `@crewx/sdk/app`. `server.ts` may import nothing else from `@crewx/sdk`. Your own files are bundled. A package from `node_modules` is not: it is loaded from the App's `node_modules` at run time, so install it there. Do not install with `--omit=optional`: esbuild keeps its binary in an optional dependency, and without it the build fails with `The package "@esbuild/<platform>" could not be found`.

The runtime is the same as for a wrapped CLI, below: a fresh process per press, 15 seconds before `EXEC_TIMEOUT`, and no `PATH` and no `HOME`.

### A scheduled action

```ts
@Tool({
  name: 'refresh_summary', description: 'Rewrite the summary document.', capability: 'summary.write',
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  schedule: { everyMinutes: 60 },
})
```

CrewX on the computer runs this action by itself. The phone does not.

| Rule | |
|---|---|
| Which actions | A `@Tool` of a `server.ts` App, **one per App**. Its input accepts `{}` (nothing in `required`). No `content`, no `dataInputs`, no `confirmation: 'native'` |
| How often | `everyMinutes`: 5, 15, 30 or 60 |
| How long | `timeoutMs`: 15,000 to 600,000, default 300,000. This replaces the 15 seconds |
| Turning it on | It is off until a person turns it on: an action that the person presses calls `this.requestSchedule(true)`. An agent's request is refused (`SCHEDULE_ENABLE_DENIED`). `this.schedule` is `undefined` where scheduling is not supported, so check it first |
| What a run gets | `this.context.actor === 'schedule'`, `threadId` `null`, and an **empty `this.state`**. What it stores or returns is thrown away, so keep the outcome in a document, with `appFiles(this)` ([share](share.md#save-documents-with-the-file-tools)) |

## A method that keeps state

```ts
type State = { greeting: string; count: number };

export default class HelloGreeter extends CrewXApp<State> {
  // A refusal leaves the stored state as it was.
  errorState(_code: string, _detail: string | null, { state }: { state: unknown }): State {
    return state as State;
  }

  @Tool({
    name: 'greet', description: 'Greet a person by name.', capability: 'hello.greet',
    inputSchema: { type: 'object', properties: { name: { type: 'string', maxLength: 40 } }, required: ['name'], additionalProperties: false },
  })
  greet({ name }: { name: string }) {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (trimmed === '') throw new AppError('NAME_EMPTY', null, { outcome: 'rejected' });
    if ([...trimmed].length > 40) throw new AppError('NAME_TOO_LONG', null, { outcome: 'rejected' });
    this.setState({ ...this.state, greeting: `Hello, ${trimmed}!`, count: this.state.count + 1 });
  }
}
```

`greet` is a bare verb on purpose: this sample App, and the wrapped CLI below, has one action and one obvious object ([Name the actions](agents.md#name-the-actions)). A method that only changes the stored state is the second kind of App: no file, and the screen and the AI read the state. Three more pieces carry it:

| Piece | Holds |
|---|---|
| `stateProjection: { allow: ['greeting', 'count'] }` in `definition` and in `manifest.json` | The state fields the screen and the AI can see |
| `initialState: { path: 'ui/state.json' }` and that file, `{ "greeting": "", "count": 0 }` | The starting state |
| `errorState` above | What is stored after a refusal. Without it CrewX stores `{ error: { code, detail } }` next to your fields |

State belongs to one conversation: the same App open in another conversation starts from its own initial state. Use a file for anything a person should keep, edit elsewhere or share ([the example](quickstart.md#serverts)). An agent works on a state App through its actions ([agents](agents.md)).

## Wrap an existing CLI

Use this only when the logic already lives in a command: keep it and add one subcommand, `app`, that follows the contract below and calls that logic. This is the one place that needs `bin`, a launcher file or a `skill` backend in `actions`. An App you write now is a `server.ts` and needs none of them. Declare each action yourself:

```json
{
  "actionId": "greet", "capability": "cli.greet", "mutation": true, "confirmation": "none",
  "inputSchema": { "type": "object", "properties": { "name": { "type": "string", "maxLength": 40 } }, "required": ["name"], "additionalProperties": false },
  "resultProjection": { "allow": [] }, "backend": { "type": "skill", "command": ["my-cli", "app"] }
}
```

```bash
echo '{"schemaVersion":1,"actionId":"greet","input":{"name":"Doha"},"state":{"greeting":"","count":0}}' | node my-cli.mjs app
# {"state":{"greeting":"Hello, Doha!","count":1}}
```

That is a whole backend call: one request on stdin, one response on stdout. A script that does it:

```js
#!/usr/bin/env node
// The `app` subcommand of a CLI you already have: one request in, one response out
import { readFileSync } from 'node:fs';

if (process.argv[2] !== 'app') {
  // … your CLI as it was …
  process.exit(0);
}
const request = JSON.parse(readFileSync(0, 'utf8')); // { schemaVersion, actionId, input, state }
if (request.actionId === 'greet') {
  process.stdout.write(`${JSON.stringify({ state: { ...request.state, count: request.state.count + 1 } })}\n`);
} else {
  process.stdout.write(`${JSON.stringify({ outcome: 'failed', errorCode: 'UNKNOWN_ACTION' })}\n`);
}
```

A wrapped App has no `server.ts`, so `crewx app build` stops with `BUILD_FAILED` for it and leaves the actions you wrote alone. The App folder must be `apps/<name>/`, because the dev tools look nowhere else. Don't name it after a skill in `skills/`: that skill takes priority and the backend is refused. A `server.ts` App runs on the same runner and speaks this same contract through the SDK, so the runtime and limits below hold for it too, and the SDK reads the request and writes the response for you. If you give a `server.ts` App a `bin` or a `crewx.app.command`, the build switches to this bridge and writes `actions` into its manifest again: delete the `dist/tools.json` of the earlier build, or `check` says `two-truths`.

**Files.** The App folder of a wrapped CLI needs a `SKILL.md`, or every run ends `EXEC_DENIED`. It also needs an entry point, found in this order: `package.json` `bin`, then `main`, then `<folder>.js`, then `index.js`, then `main.js`. `command[0]` must be this App's own folder name. CrewX runs `node <entry point> <command[1]…>` on the Node that CrewX itself runs on (Desktop bundles Node 22).

**Runtime.**
- One fresh process per press. Nothing stays in memory. What you need next time comes in as `state` and goes out as `state`.
- 15 seconds, then the process is killed (`EXEC_TIMEOUT`). Stdin and stdout are each capped at 2 MiB.
- Only these environment variables exist: `CREWX_WORKSPACE_ROOT` (the workspace's absolute path), `CREWX_APP_FILES_ROOT` (the App's document folder, relative to the workspace), `CREWX_APP_REQUEST_ID`, `CREWX_APP_NOW_MS`, `CREWX_APP_ACTOR_KIND` (`user`, `agent` or `schedule`), `CREWX_APP_DEV=1` in a dev session, and `CREWX_HOME`, `CREWX_DB`, `XDG_CONFIG_HOME` when CrewX itself has them. A wrapped action gets `CREWX_APP_INSTANCE_ID` and `CREWX_THREAD_ID` only if its backend lists them: `{ "type": "skill", "command": [...], "env": ["CREWX_THREAD_ID"] }`. A `server.ts` App always gets both (`CREWX_THREAD_ID` only when the instance has a conversation) and reads them as `this.context`.
- There is **no `PATH` and no `HOME`**. Calling `git` or `python` by name fails. Do the work in Node.
- One run per open App at a time, and 8 across CrewX. Beyond that: `ACTION_IN_FLIGHT`.
- stdout carries only the response. Log with `console.error`. Everything on stderr is appended to `<workspace>/.crewx/logs/apps/<appId>.log`.

**Request** (stdin). `state` is the whole stored state, uncut. CrewX has checked only that every key in `input` is declared and that no string looks like a path, URL or tag. **It has not checked `required`, types, `enum` or `maxLength`** for a `skill` backend: a missing or wrong-typed field arrives as it is. Validate it yourself and answer with `rejected`; a crash is `EXECUTION_FAILED`.

```json
{ "schemaVersion": 1, "actionId": "greet", "input": { "name": "Doha" }, "state": { "greeting": "", "count": 0 } }
```

**Response** (stdout): one JSON document, exit code 0.

| You write | It means |
|---|---|
| `{ "state": {...} }` | Success. This **replaces** the stored state, so spread the fields you don't change |
| `{ "state": {...}, "result": {...} }` | Success, plus an answer for this call |
| `{ "outcome": "rejected", "errorCode": "NAME_EMPTY" }` | You refuse the input |
| `{ "outcome": "failed", "errorCode": "SOURCE_MISSING" }` | It broke |

- `rejected` and `failed` mean what they mean in a `@Tool`: [Refuse and fail](#refuse-and-fail).
- On a refusal or failure leave `state` out and the stored state stays. Never send `state: {}` there: it is a replacement, and it wipes the state.
- `errorCode` reaches the screen as `isError: true` with the code as the text. Use capitals, digits and `_`, starting with a letter, at most 64 characters. Anything else fails the call.
- A non-zero exit code is `EXECUTION_FAILED`, and its stdout is ignored, like an empty stdout. Text that is not one JSON document, such as a stray `console.log`, is `EXEC_OUTPUT_INVALID`.
- Strings in `state` must not look like a file path, HTML or a URL, and keys must not be reserved names, or the whole result is discarded (`EXEC_OUTPUT_INVALID`). Details in [reference](reference.md).
- Only keys listed in the action's `resultProjection.allow` get through in `result`, as for a `@Tool`: [result keys](#result-keys). `[]` means "this action returns no result".

## `state.set`: no script at all

```json
{
  "actionId": "set_color", "capability": "color.write", "mutation": true, "confirmation": "none",
  "inputSchema": { "type": "object", "properties": { "choice": { "type": "string", "enum": ["red", "green", "blue"] } }, "required": ["choice"], "additionalProperties": false },
  "resultProjection": { "allow": [] }, "backend": { "type": "core", "handler": "state.set" }
}
```

With `"stateProjection": { "allow": ["choice"] }`, pressing the button stores `choice` and nothing else runs. This is the only kind of action that also runs on the phone and in Chrome X, where nothing asks before it, whatever `confirmation` says. An App with only `state.set` has no `dist/server.mjs`, so installing it on another computer fails today ([hosts](hosts.md#installing-on-a-computer)). CrewX does check a `state.set` value against the schema (a colour outside the `enum` is refused with `INPUT_INVALID`). Every input key must also be in `stateProjection.allow`, `mutation` must be `true`, and an App with only `state.set` needs no `SKILL.md`. Because CrewX never checks the value, never use it for something the App computed. A table the screen builds and sends back is indistinguishable from one it made up. Compute it in a `@Tool` method.
