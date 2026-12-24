---
name: crewx-app-builder
description: "Use when creating, changing or documenting a CrewX App: a folder under apps/ with a server.ts backend, a one-file screen, manifest.json and a SKILL.md manual for agents. Start from the closest reference App in the public sowonai/crewx-apps repo, or else the working note-pad example, then build, check and look at the real screen."
metadata:
  version: 0.19.1
---

# CrewX App Builder

A CrewX App is one folder, `apps/<name>/`. You write the backend (`server.ts`), the screen (one HTML page), `manifest.json` (name, version, size, icon, outside connections) and `SKILL.md`, the manual an agent reads with `crewx app usage <appId>`. The screen draws and edits. An App's documents are read and written by the screen through the host's file tools (`crewx_files_read`, `crewx_files_write`), not by `server.ts`, so the same App can also run on a phone once it is installed there. The phone keeps its own copy of those files: a note written on the desktop does not appear there by itself. The backend's `@Tool` methods are the App's actions, and `crewx app build` writes the tool list to `dist/tools.json`. Never write that list by hand.

One package runs on the desktop and on the phone, and one of its documents can open from a shared link. These places do not offer the same tools: [Where your App runs](hosts.md). Read it before you promise a person anything about the phone.

Read the pages below with `crewx skill crewx-app-builder <page>`, with no `.md`: `crewx skill crewx-app-builder agents`. A name with `.md` exits 1 and prints nothing. The links are file links for readers who open the files.

## Pick your route

| You want | Do this |
|---|---|
| A new App | First look in [References](references.md) for the closest App in the public `sowonai/crewx-apps` repository, and copy it with the copy procedure there. If none is close, or the repository cannot be reached, copy the example, `<skill>/examples/note-pad`, and in the copy only, rename `manifest.json.example` to `manifest.json` before the first build. Then follow the path below. `<skill>` is the folder of this file. Never copy `dist/` or a generated `ui/index.html`, and don't take a `build.mjs` from any other App, including one in your workspace: it may be an older setup |
| To change an App that exists | Keep the route its manual states (direct file edits, or named actions). Read the manual (`crewx app usage <appId>`, or its `SKILL.md`), change what you were asked, rebuild if `server.ts` changed, verify in proportion to the change ([Verify](verify.md#how-much-to-verify)). Don't convert it to the example's design |
| Only its description or manual | [Make it usable by agents](agents.md#describe-the-app-three-texts-three-jobs), then the documentation checks in [Verify](verify.md#how-much-to-verify). No screen work is needed |
| The App's documents should be shareable by a link | [Make an App that can be shared](share.md): markdown files, a view mode, a share button |
| The person wants the App on their phone | Publishing is the person's step. Give them [the steps](hosts.md#get-your-app-onto-your-own-phone) to publish it and install it from **Received** (Android only). Don't publish unless they ask |
| Explore screen tools for the Android collaboration QA host | [Android collaboration development](hosts.md#android-collaboration-development-and-qa) |
| A rejection or an error code | [Reference](reference.md#errors) |

A new App is a **document App** by default: it opens one document (the example's is `docs/apps/note-pad/note.md`), reads and writes it only through `crewx_files_read` and `crewx_files_write` with the version the host gave, and re-reads it when the host says it changed. Its `server.ts` holds computation only and may have no tool at all: a `server.ts` with no `@Tool` builds. Keep the file, because the build needs it and so does an install on another computer. note-pad has one tool, `stats`, as the example of a computation. The App's main path must not depend on it: `server.ts` does not run on the phone. The example's manual explicitly lets an agent edit that document directly, with its own file tools. That is one design, not a rule for every App. Where the data is stored does not decide what an agent may do: a document App can require named actions, with a version check, validation and approval. Pick the route per task: [Agents](agents.md#choose-the-agents-route-per-task). An App whose `server.ts` writes files is desktop-only: [manifest](manifest.md#desktoponly).

## The path for a new App

An App copied from the example or from a reference App is still a **new App** and needs this full path. The description/manual-only route applies to an App that already exists, with no backend or screen change; copying a template does not qualify.

Run from the workspace root, the folder that contains `apps/`. Write the source and the texts first, then build: every generated file (`dist/`, `manifest.json`, `ui/index.html`) must come from the final source.

| # | Do | You should see |
|---|---|---|
| 1 | From a reference App: copy and rename it as [References](references.md#copy-it) says, then `cd apps/<name> && npm install --include=dev`. Otherwise: `cp -R <skill>/examples/note-pad apps/<name> && cd apps/<name> && mv manifest.json.example manifest.json && npm install --include=dev` | An install with no error |
| 2 | Write three sentences: the data, what the screen shows, and the tasks users will ask an agent to do. Choose the agent's route for each task: [Agents](agents.md#choose-the-agents-route-per-task) | |
| 3 | Rename and edit `server.ts`, the screen, `icon.svg` and `package.json`: [Quickstart](quickstart.md#make-it-yours) | |
| 4 | Write the descriptions (`manifest.json` and `definition`) and the manual (`SKILL.md`): [Make it usable by agents](agents.md#describe-the-app-three-texts-three-jobs) | |
| 5 | `npm run build && npm test` | `ui/index.html <N> bytes of script`, then every test passing |
| 6 | `cd ../.. && crewx app build apps/<name> --check` | Exit 0: `dist/` and `manifest.json` match `server.ts` |
| 7 | `crewx app check <name>` | `Summary: 0 errors` |
| 8 | `crewx app run --dev <name> <actionId> --input '{…}'`, once per action the screen calls, with a realistic input | `data.receipt.outcome: "succeeded"` and the `data.result` you expect |
| 9 | Open the real screen: the dev tab ([Verify](verify.md#the-dev-tab) says how) shows it, but its file reads answer `FILES_UNAVAILABLE`, so a document App is opened in a conversation (`crewx app open <name>`). Click the main path, an empty input and a failure, and look at it 360 px wide too ([Verify](verify.md#a-narrow-screen-a-host-without-serverts-and-the-agent)) | What you saw, or the reason you could not |

If you change `server.ts`, a description or the screen after step 5, run steps 5 and 6 again. Steps 7 to 9 need a CrewX server whose registered workspace holds the App's folder. `run --dev` writes to the App's dev data, so use realistic inputs on a copy of your data, not on a file that someone keeps.

## If a command stops you

| You get | It means | Do |
|---|---|---|
| Exit 3 `NO_TICKET` | The command ran without a task ticket: a plain terminal or a worker that was not started by a CrewX conversation | Not an App defect. Report that you could not use the App route. Use `run --dev` for development. Don't work around it, click the screen or open another browser |
| Exit 9 `ENDPOINT_REJECTED`, 10 `SERVER_UNREACHABLE` or 11 `SANDBOX_BLOCKED` | The App route is unavailable, for the reason in the code: the endpoint was not accepted, the server did not answer at all, or the sandbox blocks the connection | Report the code. Don't click the screen, open another browser, or start, restart or re-point a server to get around it |
| Exit 6 `NOT_FOUND` or `MCP_APP_NOT_FOUND` from `check`, `run --dev` or `usage` | The server did not resolve this App id or folder. It may be outside the server's registered workspace, or the id may be wrong. It is not proof that the App is broken, and a registered worktree is possible | Verify the id (`name` in `manifest.json`) and which workspace the server has registered. Do what needs no server (`npm run build`, `npm test`, `crewx app build --check`), mark the rest unverified and say why. Don't start a server or move files into another checkout to get around it |
| Exit 14 `TIMED_OUT` | The server did not answer, and the outcome is unknown | `run`: retry the identical command once with its `requestId` as `--request-id`. `receipt` or any other command: retry the identical command once **without** it. A second timeout: report it as unknown. [Agents](agents.md#when-a-command-times-out-exit-14) |
| `crewx skill crewx-app-builder agents.md` exits 1, empty | The page name has no `.md` | `crewx skill crewx-app-builder agents` |
| `crewx app run --help` or `dev --help` exits 2 `USAGE` | Subcommands print no help | `crewx app usage` is the command reference |
| Exit 8 from `crewx app run` | The action is `approval_required` and no approval covers the call yet | Don't end the turn. `crewx app receipt <receiptId> --wait=60`, again on exit 124: [Agents](agents.md#when-an-agents-call-needs-a-person-exit-8). Exit 5 is different: a `native` or `content` action is person-only, and it is a refusal, not a wait |
| `npm run build` stops with `Top-level await is currently not supported with the "iife" output format` | A screen file uses `await` outside a function, and `build.mjs` bundles an IIFE | Wrap startup in `async function main()`, as the example's `ui/app.js` does: [Screen](screen.md) |

## Pages

| Page | Command | Read it when |
|---|---|---|
| [Quickstart](quickstart.md) | `crewx skill crewx-app-builder quickstart` | You want your own App, starting from the example: its files, how to rename it, how to add an action |
| [References](references.md) | `… references` | You start a new App: which App to copy, how to copy and rename it, what not to copy |
| [Make it usable by agents](agents.md) | `… agents` | An agent will use the App: the descriptions and the manual, who may run what, the approval flow |
| [Backends](backends.md) | `… backends` | You write what runs behind a button: `@Tool` first, who is calling, state, a wrapped CLI, `state.set` |
| [Screen and actions](screen.md) | `… screen` | You write the screen: connecting, results, pending, what the sandbox blocks |
| [Where your App runs](hosts.md) | `… hosts` | The App will be used on a phone or from a shared link: what each host has, what the phone refuses, screen rules, what an agent can read |
| [Make an App that can be shared](share.md) | `… share` | The App's markdown documents should open from a link in the App's own screen: file tools, `share` in the manifest, the view mode, the share button |
| [Manifest](manifest.md) | `… manifest` | You write or fix `manifest.json`: every key, the icon, outside connections, `version`, a rejection |
| [Verify](verify.md) | `… verify` | You think it works: tests, `check`, `run --dev`, the dev tab, a manual test, what "done" means |
| [Reference](reference.md) | `… reference` | Something is rejected, cut or slow: every rule, limit and error code |
| [Older CrewX](compat.md) | `… compat` | Only if the App must run on a CrewX older than the one you build on |

## Before you say it is done

Check in proportion to what you changed ([Verify](verify.md#how-much-to-verify)).

**A new or changed backend, action or screen:**

1. `npm run build` and `npm test` pass, `crewx app build --check` exits 0, and `crewx app check <app>` reports 0 errors. Every generated file comes from the final source.
2. `crewx app run --dev` succeeded for every action you added or changed, with a realistic input, and you read the `result` and state it returned.
3. You opened the real screen and clicked the main path, an empty input and a failure. If you did not see a screen that you added or changed, you are not done: say what you could not see and why. Never report it as skipped.
4. The icon shows in the drawer, and `crewx app check <app>` reports no `ICON_*` line.
5. Every task you want an agent to do has a route that the manual states: something it can read, a direct edit you explicitly allow, or a named action. What is person-only (`native`, `content`) or only for the window (`visibility: ['app']`) is marked as such.
6. The manual follows [the pattern](agents.md#the-manual-body-a-pattern), and a fresh agent that read only `crewx app usage <app>` produced the right JSON for realistic requests. If you could not run that, say "manual not tested with an agent".
7. You looked at the screen **360 px wide**. It opens and does its main path when no `server.ts` tool is listed. It publishes model context that would let an agent answer one realistic question about what is on the screen: no host enforces this, this skill asks for it ([Verify](verify.md#a-narrow-screen-a-host-without-serverts-and-the-agent)). Not trying it on a real phone does not make the work unfinished, because that needs the person to publish the App. The report must still say "not tried on a phone".

**Only a description or a manual (no change to code or screen):**

1. The relative links and the commands quoted in the manual resolve and match the App. The descriptions are one line, `manifest.json` and `definition` agree, and `crewx app build apps/<name> --check` exits 0 if the App has a `server.ts`.
2. `crewx app usage <appId>` prints the manual and the action table, where your session can run it. If it answers `NO_TICKET` or `NOT_FOUND`, read `SKILL.md` and `dist/tools.json` directly and write "usage not run".
3. A fresh agent that read only that text produced the right JSON for realistic requests, as a dry run. If you could not run one, say "manual not tested with an agent".
4. You do not need to open the screen or run every action. Don't run a write on someone's data to prove a sentence. Say that the screen was not touched, and that is the whole disclosure: the documentation is not unfinished for it. Changing `description` or `display_name` in `manifest.json` changes the definition hash, so tell the person that an open window restarts ([evidence](manifest.md#what-changes-the-definition-hash)).

Either way, your report lists what you ran, what you saw, what is unverified and why, and anything you left switched off.

## Not supported yet

- Python or binary backends. A backend is a Node script; `crewx app build` bundles `server.ts` into one.
- Connecting to external MCP servers.
- Saving a file from the screen. (A declared [downloads folder](manifest.md#device-features-media-and-downloads) is one the App reads.)
- App collaboration by an agent on released phone hosts ([hosts](hosts.md#what-the-phone-agent-knows-today)).
- Loading anything from outside the App. The screen may use only inline scripts and styles, plus `data:` or `blob:` images, fonts and media. It may open a connection (`fetch`, WebSocket) only to an `https://` or `wss://` address the manifest declares ([Outside connections](manifest.md#outside-connections)), and the phone refuses to install an App whose manifest declares `wss://`, a port or an IP address. The exception is a file on the desktop computer: declared [`media` and `downloads`](manifest.md#device-features-media-and-downloads) give the screen URLs to read it. The phone allows less ([hosts](hosts.md#what-does-not-exist)).
