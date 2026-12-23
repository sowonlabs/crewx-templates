# Make it usable by agents

```bash
crewx app usage                # the agent guide: every command and exit code. Works anywhere
crewx app usage note-pad       # one App's manual, then its generated action table. Needs a conversation (see below)
cat docs/apps/note-pad/note.md # note-pad: its manual lets the agent read and edit the document itself
```

Pages: `crewx skill crewx-app-builder agents`, with no `.md`.

A person and an agent work on the same App. Start from the tasks a user will ask an agent to do, and for each one decide how the agent does it: what it can read, what it may change and how. An App built only for the screen leaves the agent unable to read or change what the person sees. Then write that decision into the App's manual, in its first lines.

This page is about an agent in a conversation on the desktop. The agent on the phone cannot read, open or run an App today ([hosts](hosts.md#what-the-phone-agent-knows-today)).

## Choose the agent's route per task

Where the data is stored does not decide this. A file-backed App can require named actions for its writes, an App that keeps state can still show the agent fields to read, and one App can mix routes.

| Route | Use it when | The manual must say |
|---|---|---|
| **Read what the agent can already see** | The data is a file the agent can open, or a field in `stateProjection.allow` | The path and format, or the field |
| **Edit the file directly** | The file is plain, people also edit it by hand, and a write needs no validation or version check | That direct edits are allowed, in so many words. `note-pad` does this |
| **Run a named action** | A write must be validated, versioned, ordered or approved, whether the data is a file or stored state | Every action, with its exact JSON ([the pattern](#the-manual-body-a-pattern)) |
| **Person only** | The action deletes or cannot be undone (`confirmation: 'native'`), or it carries a screen body (`content`) | That the agent does not do this, and what the person does instead |

- **Design the tasks, then expose what they need.** Not every operation a person can do on the screen is callable by an agent: the person-only route is deliberate. Every task you want an agent to do has one of the other three routes, with the data and the actions it needs.
- **Do not turn a route into another by storage.** An existing App keeps the route its manual states. If that manual says a file is changed through named actions, with a version and validation, the agent uses them and does not edit the file, even where it could. If a manual does not say that direct edits are allowed, do not assume it. Do not migrate an App from actions to direct edits, or the other way, as part of a documentation change.
- **A file-backed App may keep some state.** It can store a selection, such as which board is open, in state and keep the data in the file.
- **What only the screen knows goes through model context** (`app.updateModelContext`, in [screen](screen.md#talking-to-the-ai-and-opening-links)): the selected row, the page on view. The agent gets it only for the front App, and not from an App in [single-document mode](screen.md#single-document-mode).

### The `note-pad` route: edit the file directly

`note-pad` is the example that explicitly permits direct edits, and its manual says so. Adapt this design only if your App has the same shape.

- The agent reads and edits the document `docs/apps/note-pad/note.md` with its own file tools. The App has no action that writes the note: the screen writes it with `crewx_files_write`, and an agent that wants a change edits the file instead.
- The App's own `SKILL.md` names the file and its format ([below](#the-manual-body-a-pattern)). An agent that has not read it does not know where the data is.
- **The open screen does not follow an agent's edit.** A change the agent makes with its own file tools is not a host write, so the host does not tell the screen about it. The screen keeps its old text until the person presses **Reload**, so tell them to press it.
- A person who saves from a screen that was not reloaded is refused with `DOCUMENT_CHANGED`. The screen keeps the person's text unsaved and says so; the agent's text is not overwritten until the person presses Save again.
- If people also edit the file by hand, keep it plain: one-level front matter (`crewx_app: <app id>` names the App that owns it), and never delete sections or keys you don't recognise.

### A file or state changed only through actions

When writes must be validated or versioned, or there is no file at all, every task the agent is meant to do is an action.

- The manual gives each action's exact JSON, says where a version or id comes from (a named read, never an invented value) and says what a refusal means.
- The agent can see the data it works on: the fields in `stateProjection.allow`, and nothing under `dataPaths`, which hides a path from the AI on purpose. If it must read something large, add a read action that returns it in `result` ([backends](backends.md)).
- The agent obeys the manual's version check, validation and approval, and does not go around them by touching the file or the stored state.

## Who may run an action

`confirmation` and the backend decide what an agent gets. Read the real value in the action table of `crewx app usage <appId>` (or in `agentAccess` of `crewx app state <instanceId>`), not in your memory of this page.

| Declared | A person presses it | An agent's `agentAccess` |
|---|---|---|
| `confirmation` omitted from `manifest.json`, or `"native"` | CrewX asks first | `denied`: `crewx app run` is refused (exit 5) |
| `@Tool` or `skill` backend, `"none"` | Runs at once | `approval_required`: see below, with `actor: 'agent'` in `this.context` ([backends](backends.md#who-is-calling-thiscontext)) |
| `state.set` backend, `"none"` | Runs at once | `allowed`: runs at once |

This table is the desktop. The phone and Chrome X do not ask before a `state.set` action, even a `native` one.

- **`allowed`** runs now. **`denied`** must not be run, and `native` is a refusal, not a wait. **`approval_required`** runs at once when a person's earlier approval already covers the call (for this task or for the conversation), and otherwise exits 8 until a person approves. Act on the exit code: do not promise an approval in the manual, and do not ask for one that was already given.
- A read-only `@Tool` is `approval_required` too: `crewx app usage` shows it for the example's `stats`.
- An action that declares `content` (a text body in or out, which only a screen can carry; not covered here) is for the screen only: the agent is not offered it, and a call is refused (exit 5). An action marked `visibility: ['app']` is also for the screen only: [An action only the window uses](#an-action-only-the-window-uses). Use `native` for actions that delete or cannot be undone, and `none` for the rest. See [Deleting](#name-the-actions) for the one exception. A `@Tool` that leaves `confirmation` out is `none`, so set `confirmation: 'native'` on the ones that delete.

## An action only the window uses

Some actions exist only for the App's own window: a piece of an upload, a map tile, a thumbnail, the part of the screen the person is looking at. Mark them, and an agent is never shown them and never gets an approval request for them:

```ts
@Tool({
  name: 'get_tile', description: 'One map tile for the window to draw.', capability: 'map.read', mutation: false,
  inputSchema: {
    type: 'object',
    properties: { x: { type: 'integer', minimum: 0, maximum: 4095 }, y: { type: 'integer', minimum: 0, maximum: 4095 } },
    required: ['x', 'y'], additionalProperties: false,
  },
  visibility: ['app'],
})
```

- **The value is exactly `['app']`.** Anything else is an error: `crewx app build` stops with `BUILD_FAILED` and the decorator's text, `@Tool <name>: visibility must be exactly ['app']`, and a hand-written `tools.json` or `manifest.json` with another value is `MANIFEST_INVALID`. Leave the option out for every action an agent may use. It writes no key, and the action behaves as before.
- **Mark it:** upload or save pieces that no agent sends, tiles and thumbnails, and an action that only reports what the window is showing.
- **Do not mark it:** anything your `SKILL.md` tells an agent to run. `crewx-slide` keeps its `upload_*` actions plain because its manual sends an agent through them. When you are in doubt, leave it plain: an agent that cannot see an action cannot use it, and the person cannot tell why the agent is stuck.
- **What changes:** the action is absent from `crewx app usage`, from the state an agent reads, from the MCP tool list and from the trust consent list. If an agent calls it by name anyway, the call is refused before any approval is asked, so no approval request and no run. The person's window still lists and runs it.
- **What it is not:**
  - An older CrewX ignores the mark and lists the action as before. For an action that matters, keep `if (this.context.actor !== 'user') throw new AppError('PERSON_ONLY', null, { outcome: 'rejected' });` in the method ([who is calling](backends.md#who-is-calling-thiscontext)). An older CrewX's `crewx app build` drops the mark from `dist/tools.json` without an error, because its decorator ignores the unknown option: after the build, check that `dist/tools.json` has `_meta.ui.visibility` on each marked action.
  - It does not stop the App's own screen code, which calls whatever it likes.
  - It does not replace `confirmation: 'native'`. An action that deletes still takes `native` ([Deleting](#name-the-actions)).
  - `crewx app run --dev` is developer access and may still see and run a marked action, so a development run does not prove that an agent cannot call it.
- **Where it cannot go:** with `viewCall`, `schedule` or `job`, or in a card App (`usage: 'card'`). The build stops with `BUILD_FAILED` (`@Tool <name>: a screen-only action cannot use viewCall, schedule, or job`, or `a card App cannot have screen-only actions`), and a package that has them is `MANIFEST_INVALID`. `jobAccess` is allowed.
- **Not the phone's mark.** A screen tool the phone offers is marked in `onlisttools` with `_meta['dev.crewx/agent']` ([Add an opt-in screen tool](quickstart.md#add-an-opt-in-screen-tool)). The two marks do not affect each other. If an agent must not have a function, do not offer it as a phone screen tool either.

## When an agent's call needs a person (exit 8)

A call to an `approval_required` action that no approval covers yet does not run at once. `crewx app run` exits 8 and prints the pending request:

```json
{"ok":false,"exit":8,"error":{"code":"APPROVAL_PENDING","status":202},"receiptId":"…","requestId":"cxa_…","approvalId":"…","expiresAt":"…"}
```

1. **Keep the turn running.** Ending it cancels the request.
2. **Wait on the receipt:** `crewx app receipt <receiptId> --wait=60`. Exit 124 means it is still pending: run the same command again. The wait is capped at 900 seconds, the 15 minutes an approval lives.
3. **Only a receipt that settles as `succeeded` is done.** `rejected`, `expired`, `failed` and `conflicted` are not done: report the outcome and the `receiptId`.
4. Do not call the action again while it waits, and never go around it with screen clicks or another route.

This is different from what happens on the screen. A screen button for a `native` action asks the person with CrewX's own confirmation, and the screen shows `ACTION_PENDING` ("still working") while it waits ([screen](screen.md#outcomes)). An agent never sees either: it is refused (exit 5) for a `native` action, and gets exit 8 for an `approval_required` action. If your screen has its own confirmation, such as one before discarding a draft, say in the manual that it is for the person and that the agent never waits for it.

## When a command times out (exit 14)

Exit 14 means the server did not answer after the connection was made, so the outcome is unknown. What to repeat depends on the command:

| The command that exited 14 | Retry once | Never |
|---|---|---|
| `crewx app run …` | The identical command: same action, same `--input`, plus `--request-id <the requestId printed in its JSON>`. Within 15 minutes the server returns the same receipt without running the action twice | Change the input, drop the id, or start a second request |
| `crewx app receipt …`, and every other command (`list`, `open`, `state`, `usage`) | The identical command, **without** `--request-id`. A receipt read runs nothing, so repeating it is safe | Add `--request-id`: only `run` has it, and `receipt` answers `USAGE` (exit 2) |

A second timeout is final for both rows: report "server response delayed, outcome unknown" with the `requestId` (for `run`) or the `receiptId` (for `receipt`), and claim neither success nor failure. Do not turn a timeout into repeated writes, and do not use the screen or another route.

The receipt case, after an approval request:

```text
$ crewx app run note-pad stats --input '{"chunks":["SGVsbG8"]}'
{"ok":false,"exit":8,…,"receiptId":"<receiptId>","requestId":"cxa_…"}
$ crewx app receipt <receiptId> --wait=60
{"ok":false,"exit":14,"error":{"code":"TIMED_OUT","status":null}}
# The read timed out. There is still no answer about the count.
$ crewx app receipt <receiptId> --wait=60
# Right: the same command, once, with no --request-id.
$ crewx app receipt <receiptId> --wait=60 --request-id cxa_…
{"ok":false,"exit":2,"error":{"code":"USAGE","status":null}}
# Wrong: receipt has no --request-id.
```

If the second `receipt` also times out, report "server response delayed, outcome unknown" with the `receiptId`. Do not run the action again.

## Name the actions

This is guidance for **new** actions. Nothing enforces it: `build` and `check` accept any name that passes the [names rule](reference.md#names), and that rule wins over this page. Follow it anyway, because `crewx app usage` prints an action's name and inputs but not its `@Tool` description, so the name is most of what an agent knows.

- **Form.** `actionId` is snake_case, verb then object: `set_theme`, not `theme_set` or `setTheme`. A bare verb is fine only when the App has one obvious object (`undo`, a timer's `pause`). The TypeScript method may be camelCase (`setTheme()`); the `name` in `@Tool` is the `actionId`.
- **One verb, one meaning.** This is the default vocabulary, not a closed list:

| Verb | Means | Example |
|---|---|---|
| `list_` | Many, as summaries | `list_boards` |
| `get_` | One thing, or part of one, by id. It does not change the selection | `get_board` |
| `search_` | By a query | `search_notes` |
| `create_` | A new one | `create_item` |
| `update_` | Changes the given fields of an existing one | `update_item` |
| `set_` | Replaces one whole setting or value | `set_theme` |
| `upsert_` | Only when create-or-update is really one operation | `upsert_contact` |
| `delete_` | The record is gone after this call | `delete_item` |
| `remove_` / `add_` | `remove_` takes a member out of a collection, and the member still exists elsewhere. `add_` is its opposite | `remove_member`, `add_member` |
| `archive_` | Hides or closes, and keeps the record | `archive_project` |
| `clear_` | Empties | `clear_note` |
| `open_` / `select_` | Change what the screen shows. App state may change and the data for that view may be returned; the user's documents do not change | `open_board`, `select_item` |
| `start_`, `cancel_`, `get_<object>_status` | Long work | `start_export`, `cancel_export`, `get_export_status` |
| `import_`, `export_` | Bring a document in, send one out | `import_document`, `export_pptx` |

- **Domain verbs are welcome** where they say more: `rotate_image`, `move_stop`, `finish_workout`. Do not flatten them to `update_`. A business state change that keeps the record shows it in the name: `mark_item_dropped`.
- **Avoid** `load` (say what: `get_board`), `do_`, `process_`, `handle_`, `run_`, and two verbs for one meaning in one App. Where two names stay close, the App's `SKILL.md` says how they differ.
- **Deleting.** `delete_`, and a `clear_` that destroys records, take `confirmation: 'native'`. Write it in the `@Tool`: leaving it out means `none`. "An agent should be able to use this App", or a task list that says a person or an agent does it, is not a reason for `none`: the manual can send the person to the button. Use `none` only when the person who asked for the App explicitly authorizes agents to delete, and record that in the App's `SKILL.md`. CrewX still applies its approval rules. Offer `archive_` to agents instead. The name never replaces the confirmation, and a delete is not a `state.set` action, because the phone does not ask before one ([the table above](#who-may-run-an-action), [hosts](hosts.md#rules-true-today)).
- **Forbidden words still win.** `import_file`, `export_file`, `open_folder` and `get_profile` are refused (each ends in `file` or `folder`). `import_document`, `export_pptx` and `get_person` pass. The list is in [Names](reference.md#names).
- **Published names stay.** When you change an existing App, keep its ids and follow its vocabulary. In a new App copied from a [reference](references.md) or the example, keep the copied ids (such as `stats`) and name new actions by this page. Renaming an id breaks the screen, the manual and agents that use it. Any change to the App's package or definition, including a new action, can end stored approvals, so CrewX asks the person again.
- **Sending data in pieces.** Prefer the host's file tools. If you must transfer in pieces, use the fixed four names `<transfer>_begin`, `<transfer>_chunk`, `<transfer>_commit` and `<transfer>_cancel` (`upload_begin`, `upload_chunk`, `upload_commit`, `upload_cancel`). They are the one exception to verb then object. Decide who calls them, and write it down:
  - If agents need them, document the order in the App's `SKILL.md`, as `crewx-slide` does.
  - If they are only for the screen, mark each one `visibility: ['app']` ([An action only the window uses](#an-action-only-the-window-uses)). An agent is then not shown them and is refused before any approval. Keep the `actor !== 'user'` guard for anything that matters: an older CrewX ignores the mark.
- **Screen tools.** A tool that the screen offers through `onlisttools` ([Add an opt-in screen tool](quickstart.md#add-an-opt-in-screen-tool)) follows the same rule (`append_line` in [hosts](hosts.md#android-collaboration-development-and-qa)). On the Android collaboration host under development, its name must also match `^[a-zA-Z][a-zA-Z0-9_-]{0,63}$`, must not start with `crewx`, `app_`, `apps_`, `desk_`, `device_` or `job_` (in any letter case), and must be unique among the App's tools. The phone host drops such a tool without an error, and at most 8 tools are kept.

## Describe the App: three texts, three jobs

An agent meets the App in this order, and each text has its own place:

| Text | You write it in | An agent reads it | Changing it |
|---|---|---|---|
| **Discovery description** | `description` in `manifest.json`, and the same in `definition` of `server.ts` | In its App list, as the id, the name (cut at 80 characters) and the description (cut at 120). It chooses the App from this | Changes the definition hash, so a window that is open is retired when the App is opened again ([the evidence](manifest.md#what-changes-the-definition-hash)) |
| **Skill description** | `description` in the front matter of the App's `SKILL.md` | `crewx skill list`. `crewx app usage` does **not** print it | Free |
| **Manual body** | The rest of the App's `SKILL.md` | `crewx app usage <appId>` prints it whole (cut at 128 KB), then a generated table of actions | Free. It is read from the App's folder, so there is nothing to rebuild |
| Action description | `description` of each `@Tool` | Written to `dist/tools.json`. `crewx app usage` does not print it | Rebuild |

- **The generated action table lists only** each action's id, its inputs (`*` = required, with type and limits), the agent's access and the confirmation mode. It does not say what an action means, which value to send or where an id comes from. The manual must.
- **A `description` inside an input schema drops the App** ([the allowlist](reference.md#input-schema-allowlist)). Field help goes in the manual.
- **`definition` in `server.ts` seeds `manifest.json` only when that file is missing.** Once it exists, `crewx app build` keeps the manifest's `name`, `description` and `version`, so editing the description in `server.ts` changes nothing for a running App. Change both files together. Deleting `manifest.json` to regenerate it also resets `version` to `0.1.0` and drops `icon` ([Quickstart](quickstart.md#make-it-yours)).
- Never edit `dist/tools.json` or add `actions` to `manifest.json` by hand. `crewx app build` writes the tools from the `@Tool` options, and `build --check` fails on a hand edit.

### The discovery description

One line, no URL, tag, line break or absolute path. The first 120 characters are what an agent sees before it opens the manual, so they carry the data and the verbs a user would say. No marketing filler, and no internal words such as `server.ts`, backend, `load` or `save`.

| | Description | Why |
|---|---|---|
| Bad | `Edit one text file of the workspace.` | Which file? Read it, or change it? An agent cannot tell when to pick it |
| Bad | `A powerful, flexible note experience built on a simple load/save backend.` | Filler and architecture words. Nothing a user would ask for |
| Good | `Shared note kept in the document docs/apps/note-pad/note.md: read it, add to it or rewrite it. The person edits it on screen.` | Names the data and the verbs, in the first 120 characters, and who does what |

The front matter of `SKILL.md` has room for more, and starts with the trigger: `Use when the user asks to read, add to, rewrite or fix the shared note in the Note pad App. The note is the workspace document docs/apps/note-pad/note.md. Edit that file with your own file tools, then ask the person to press Reload.` Repeat the purpose in the body, because `crewx app usage` strips the front matter. The front matter is YAML: a `description` that holds a colon followed by a space must be wrapped in double quotes, or the front matter does not parse.

### The manual body: a pattern

A one-line title is not a manual. Without the file `crewx app usage` prints "No manual for this App.", and an agent that has not read it guesses. Write for an agent that has never seen the App, and put the main path in the first 40 lines, because agents cut long output.

````markdown
---
name: <app id>
description: Use when the user asks to <the phrases they say>. <The one fact the agent needs first.>
---

# <App name> (<app id>)

Purpose in two sentences: what the data is, who looks at the screen, what the agent does. What it is not for, and any size limit. Then the route: the agent edits the file directly (only if you allow it), or runs the actions below, and what is for the person only.

## What the user asks → what you do
| The user wants | You do |   (edit a file, or run an action, with the exact command)

## Actions
### <actionId>
`crewx app run <app id> <actionId> --input '{"every":"required","key":"with a real value"}'`
- each key: type, limit, and where its value comes from. A real id or version comes from a named read: the field of a result, or `crewx app state <instanceId>`. Never "an id".
- Success: `"outcome":"succeeded"` and the answer in the top-level `result.<key>` (or the changed state).
- Refused (`rejected`): each code and what to fix. `failed` means the App broke.

## When it does not finish
Exit 8 (the receipt flow, in the App's own words, only for an `approval_required` action). Exit 14: a `run` retries once with its `--request-id`, a `receipt` or any other command retries once without it, and a second timeout is reported as unknown. Exit 3, 9, 10 or 11: the App route is unavailable, so report the code. Any confirmation that belongs to the screen, which the agent never waits for.

## Where the data lives
The file or state, what stays after the App closes, and when the screen shows a change.
````

- **Use the real shapes.** Copy the JSON from a run. Include every required key. `crewx app run` prints `outcome` and `result` at the top level, and `crewx app run --dev` prints them under `data`, so the manual says which.
- **Say where ids come from.** If an agent has no action that lists ids, say what the person does first, such as selecting an item on the screen, and that the agent then reads it from `crewx app state <instanceId>`. Don't teach an agent to build an id by hand.
- **Say which actions are for a person.** An action that declares `content`, or `confirmation: 'native'`, is not for the agent.
- **Put history and internals elsewhere.** Build steps, versions, hashes and RPC details belong in the App folder's README or the builder pages, not in the manual.
- **Test it.** Give a fresh agent only the `crewx app usage <appId>` text and a realistic request ([verify](verify.md#test-the-manual-with-an-agent)).

The example's manual, complete:

````markdown
---
name: note-pad
description: Use when the user asks to read, add to, rewrite or fix the shared note in the Note pad App. The note is the workspace document docs/apps/note-pad/note.md. Edit that file with your own file tools, then ask the person to press Reload.
---

# Note pad App (note-pad)

Use this App for the user's shared note. The note is one document, `docs/apps/note-pad/note.md` in the workspace (Markdown is fine). The App shows it and lets a person edit and save it. The document is the App's whole data: nothing else is stored, and the App's backend keeps no file. This App explicitly lets you edit that document directly with your own file tools. It is not for any other file.

## What the user asks → what you do

| The user wants | You do |
|---|---|
| To read the note | Read `docs/apps/note-pad/note.md` with your own file tools. A missing file is an empty note |
| To change the note (add, rewrite, fix) | Edit `docs/apps/note-pad/note.md` with your own file tools. Then tell the person to press **Reload** in the open Note pad: the screen does not refresh by itself |
| To see the note on screen | Show it in the open App, not as a long text in chat. If the App is not open in this conversation, `crewx app open note-pad` opens it |
| To know how many words the note has | Run the `stats` action (below), or count the words of the file yourself |

Do not use the screen's Save for your changes: it writes the text the person sees, and it is refused if the document changed after the screen last read it.

## Actions

### stats

```bash
crewx app run note-pad stats --input '{"chunks":["SGVsbG8"]}'
```

Counts the words and characters of a text. It reads and writes nothing. The input is the text as base64url (UTF-8 bytes, `-` and `_`, no `=`), cut into strings of at most 4,096 characters, at most 16 strings. Success: `"result":{"words":1,"characters":5}` for `Hello`. Read `outcome`: only `succeeded` is done. Check the `agentAccess` of this action with `crewx app usage note-pad`; a call that needs a person exits 8 and waits, as the usage page says.

## When it does not finish

- Exit 0 means the call settled, not that it worked. Read `outcome`: only `succeeded` is done, and `rejected` or `failed` also exit 0.
- Exit 8 means the call needs a person's approval in the App window first. It is not done. Keep your turn running and wait with `crewx app receipt <receiptId> --wait=60`, using the `receiptId` in the JSON that exit 8 printed. Exit 124 means it is still waiting: run the same command again. Ending your turn cancels the request. Do not call the action again while it waits.
- Exit 14 means the server did not answer and the outcome is unknown. Never start a second call. Retry the identical command once, with the same `--input` and `--request-id <the requestId it printed>`. If it times out again, report "server response delayed, outcome unknown" with the `requestId`.
- Exit 3 (`NO_TICKET`), 9 (`ENDPOINT_REJECTED`), 10 (`SERVER_UNREACHABLE`) or 11 (`SANDBOX_BLOCKED`) means the App route is not available to you. Report the code. Do not click the screen, open a browser or start a server.

## Where the data lives

The note is the document `docs/apps/note-pad/note.md`. It is the App's default folder `docs/apps/note-pad/` with the file `note.md`. Earlier versions of this App kept the note in `docs/note-pad.md`: this App does not read that file. Move its text to the new location to keep it.

The document stays there when the App is closed. The screen holds the text it last read. After you edit the file, the person sees the change when they press **Reload**. A person who presses Save on an out-of-date screen is refused with the draft kept in the editor: nothing is overwritten until the person presses Save again, and the screen says so.
````

## `crewx app` commands

`crewx app usage` is the command reference. Subcommands print no help of their own: `crewx app run --help` answers `USAGE` (exit 2).

| Command | Use |
|---|---|
| `crewx app list`, `open <appId>`, `state <instanceId>` | Find an App, open it in this conversation, read what the AI sees, the buttons and `agentAccess` |
| `crewx app run <instanceId\|appId> <actionId> --input <JSON>` | Run one action. Prints one JSON: `outcome`, `receiptId`, `requestId`, the new `state` and any `result` |
| `crewx app receipt <receiptId> [--wait=60]` | Read a receipt again, or wait for a pending approval. The same agent can re-read a `result` for 15 minutes |
| `crewx app usage [<appId>]` | The guide, or one App's manual and action table |
| `crewx app build`, `check`, `run --dev`, `dev` | The developer's side, in [verify](verify.md) |

Without a task ticket (a plain terminal, or a worker CrewX did not start from a conversation), `list`, `open`, `state`, `run` and `usage <appId>` answer `NO_TICKET` (exit 3). Only a conversation that CrewX itself started gets a ticket. That is normal. Use `run --dev` to try an action as a developer, and try the agent path in a real conversation. Exit 9 (`ENDPOINT_REJECTED`), 10 (`SERVER_UNREACHABLE`) and 11 (`SANDBOX_BLOCKED`) have other causes, and for you the same result: the App route is unavailable. Report the code, and don't click the screen, open another browser or start a server.

A conversation also needs the server to know the App. An App that is outside the server's registered workspace (a copy elsewhere, or a worktree it was not given) is not listed: `usage` answers `MCP_APP_NOT_FOUND` (exit 6). That says the id or folder was not resolved, not that the App is broken, and a registered worktree is possible. Verify the id and the workspace ([SKILL.md](SKILL.md#if-a-command-stops-you)).
