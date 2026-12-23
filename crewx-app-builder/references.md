# Start from a reference App

A new App starts from the App on the list below that is closest to it. Copy that App, then change only what differs. If no App on the list is close, copy `<skill>/examples/note-pad` and follow [the path](SKILL.md#the-path-for-a-new-app). `<skill>` is the folder of this skill.

**Source.** The public repository <https://github.com/sowonai/crewx-apps> (branch `main`) is the only source.

Start only from an App on this list or from note-pad. Don't start from other open source code, and don't search the web for a starting point.

## The list

| id (folder) | Route | Good start for | Keywords | Host limits |
|---|---|---|---|---|
| `travel-map` | actions | Personal planning with structured files, maps and several related actions | travel, trip, itinerary, budget, transit, map, packing list, checklist, photos | Map tiles need network access to the OpenStreetMap tile server. `npm run typecheck` fails at `server.ts:34`, because the public `@crewx/sdk@0.9.0` types lack the `photo` option. `npm run build` succeeds |
| `workout-log` | actions | A small personal tracker with history and files that the host keeps | workout, exercise, routine, record, log, tracker, history, sets | The exercise pictures inside `ui/index.html` are CC BY-SA 4.0, not MIT: keep `PICTURES.md` with them, or remove the pictures |
| `crewx-slide` | actions | A document editor with structured editing tools and rich previews | slides, deck, presentation, PowerPoint, PPTX, import, export, preview, video | MP4 export uses the host's FFmpeg, which must support H.264. Outside a CrewX source workspace `npm run typecheck` fails (`Cannot find module '@crewx/sdk/app'`); the build does not need it |
| `spreadsheet` | actions | A data review App with a complex local rendering library | spreadsheet, workbook, Excel, XLSX, cells, ranges, formulas, import, data review | The workbook renderer is IronCalc's WASM package |
| `timetable` | actions | A focused editor that turns structured files into an interactive screen | timetable, schedule, daily, weekly, planner, time blocks, Markdown | None beyond the CrewX host |
| `relation-map` | document | A Markdown document that the screen and an agent both edit directly, drawn as cards and links | map, diagram, cards, links, Mermaid, people, graph, Markdown | None beyond the CrewX host |

Every App on the list needs the CrewX host: its file and action APIs, and its CLI and SDK to build and run. `@crewx/sdk@0.9.0` on npm is marked `UNLICENSED`.

Route means how the App's data changes. **document**: the screen and an agent edit a file directly. **actions**: named `@Tool` actions do the work. **static**: a screen with no backend. No App on the list is static.

## Pick one

1. Decide the route of the new App: document, actions or static.
2. Keep the rows with that route. Among them, count how many of the row's keywords match what the new App is for.
3. Pick the row with clearly the most matches. Confirm it fits: read its `manifest.json` and the front matter of its `SKILL.md` ([Look before you copy](#look-before-you-copy)).
4. No match, a weak match, or a tie: copy note-pad. That includes most small Apps with one action or one screen.

## Look before you copy

The Apps are not on this computer. To read one, clone the repository into a new temp folder outside the workspace:

```bash
src=$(mktemp -d); git clone --depth 1 https://github.com/sowonai/crewx-apps "$src/repo"; echo "$src/repo"
```

Each App is a folder there, with its own `README.md`. Read what you need, then delete the temp folder that the command printed.

## Copy it

Copy a list of files, not the whole folder.

**Copy:** `server.ts`, `manifest.json`, `package.json`, `icon.svg`, `SKILL.md`, every top-level `*.mjs` (`build.mjs`, and modules such as `app.mjs` or `cli.mjs` that `server.ts` or `package.json` uses), `tsconfig.json` if present, `lib/`, and the screen source (`ui/*.source.html`, `ui/*.js`, `ui/*.mjs`, `ui/state.json`).

**`ui/index.html`:** copy it only for `workout-log`. There it is the hand-written source in the repository. Everywhere else it is generated: don't copy it. With `workout-log`, `PICTURES.md` (the credit for its pictures) is copied too.

**`LICENSE`:** every copy takes the repository's root `LICENSE` (MIT) into `apps/<name>/LICENSE`. Keep it there: MIT requires the notice to stay with the copied code.

**`LICENSES/Apache-2.0.txt`:** a `crewx-slide` copy also takes this file into `apps/<name>/LICENSES/`. It is the license of the icon data in `ui/icons.mjs`: keep them together.

**Optional:** `sample/` holds made-up data that shows the document shape. It is for reference only. To copy it, add `[ -d sample ] && cp -R sample "$to"/` after the `lib` line.

**Don't copy:** `dist/`, a generated `ui/index.html`, real data, `evidence/`, `qa/`, `node_modules/`, `package-lock.json`, logs, and WI, PM, REPORT, RESEARCH, SPEC or handoff markdown files. Copy a test (`test/` or `tests/`) only if you rewrite it for the new ID and paths with made-up data.

Run it from the workspace root, with an `apps/<name>` that does not exist yet. `find` lists only files that exist, so the same lines work in bash and zsh for every App on the list:

```bash
from=<from>; name=<name>; src=$(mktemp -d)
if git clone --depth 1 https://github.com/sowonai/crewx-apps "$src/repo"; then
  mkdir -p apps/$name/ui apps/$name/test
  to="$PWD/apps/$name"
  (
    cd "$src/repo/$from" || exit 1
    find . -maxdepth 1 -type f \( -name server.ts -o -name manifest.json -o -name package.json -o -name icon.svg \
      -o -name SKILL.md -o -name tsconfig.json -o -name '*.mjs' \) -exec cp {} "$to"/ \;
    [ -d lib ] && cp -R lib "$to"/
    find ui -maxdepth 1 -type f \( -name '*.source.html' -o -name '*.js' -o -name '*.mjs' -o -name state.json \) -exec cp {} "$to"/ui/ \;
    cp "$src/repo/LICENSE" "$to"/
    if [ "$from" = workout-log ]; then cp ui/index.html "$to"/ui/ && cp PICTURES.md "$to"/; fi
    if [ "$from" = crewx-slide ]; then mkdir -p "$to"/LICENSES && cp "$src/repo/LICENSES/Apache-2.0.txt" "$to"/LICENSES/; fi
  )
else
  echo "REFERENCE REPO NOT REACHED: start from note-pad and tell the user"
fi
rm -rf "$src"
```

Don't use `cp ui/*.mjs ui/state.json`: in zsh a pattern that matches nothing stops the whole line, and `state.json` is then not copied.

**If the clone fails** (offline, GitHub blocked), start from `<skill>/examples/note-pad` and tell the user that the reference repository could not be reached. Don't fall back to other open source code or a web search.

Then rename everything to the new folder name `<name>`, in one pass:

- `manifest.json`: `name`, `display_name`, `description`. Set `version` to `0.1.0` and `definitionVersion` to `1`. Keep `manifest_version: "0.3"`.
- `server.ts`: `pluginId`, `definitionId`, `name`, `description`, and every capability prefix (`<from>.read` becomes `<name>.read`). Keep the `name` (the `actionId`) of every action you copy. Name each **new** action by [Name the actions](agents.md#name-the-actions).
- `package.json`: `name`, `bin`, scripts that name the old App, and `description`.
- Data paths: `files.root`, the default document, any data folder in `server.ts` or `lib/`, and sample `crewx_app: <from>` values. The default data location is `docs/apps/<name>/`. Some Apps keep data in a folder that is not named after them (`docs/trips/`, `docs/timetables/`, `docs/relation-maps/`): search for `docs/` too.
- The screen: title, element and storage IDs that carry the old name.
- `SKILL.md`: rewrite the manual for the new App: [Make it usable by agents](agents.md#describe-the-app-three-texts-three-jobs).

Find what you missed: `grep -rn "<from>" apps/<name> --exclude-dir=node_modules --exclude-dir=dist` should print nothing that refers to the old App. Plain words in a sentence or a CSS class may stay.

The build keeps the existing `name` and `description` in `manifest.json`, so change them by hand. If the manifest declares `entryHash`, the build recomputes it. Keep only the permissions, outside connections and `share` settings the new App needs.

Then continue at step 2 of [the path](SKILL.md#the-path-for-a-new-app) with `cd apps/<name> && npm install --include=dev`.

## What the checks say on a fresh copy

| You get | It means | Do |
|---|---|---|
| `BUILD_STALE` from `crewx app build --check` | `dist/` is missing, or the manifest still lists `actions` that the build now writes to `dist/tools.json` | `npm run build`, then check again |
| `crewx app check` fails: ID clash | `name` is still the old App's | Rename it, rebuild |
| `crewx app check` fails: `actions` and `dist/tools.json` both declared | A copied manifest still has `actions` | Remove `actions` from `manifest.json`, rebuild |
| `crewx app check` fails: entry, hash or outside resource | `entry` points at a missing file, or the screen loads something from outside | Fix the path, rebuild, inline the resource |
| `crewx app check` answers `NOT_FOUND` | The server's registered workspace does not hold this folder | See [If a command stops you](SKILL.md#if-a-command-stops-you) |
