# Older CrewX versions

Read this only when the App must also run on a CrewX older than the one you build on (`crewx --version`). It does not apply to a new App on a current CrewX. Pages: `crewx skill crewx-app-builder compat`.

| The CrewX is | What happens | What to do |
|---|---|---|
| Older than 0.9.0-rc.137 | It reads only the old-format manifest file, not `manifest.json` | Keep the old-format file next to `manifest.json`: [Manifest](manifest.md#moving-from-ui-pluginjson) |
| 0.9.0-rc.140 or older | A `server.ts`-only App is listed as `MANIFEST_INVALID` at `_meta["dev.crewx"].actions`, because its manifest has no `actions`. A product App that CrewX ships inside its own bundle cannot be `server.ts`-only yet | Run it on a newer CrewX |
| Any version that does not know a manifest key | It drops the whole App from the list, not just the key | Every key you add must be known to the oldest CrewX that will open the App. CrewX reads `apps/` live, so merging such an App breaks it for everyone on that version. Run `crewx app check` on that version first |
| Older than 0.9.0-rc.180 | The file tools are listed only while the server runs with `CREWX_RESULT_SHARE=1`. Without it, a document App says that its files are not available and does not open its document | Set `CREWX_RESULT_SHARE=1` on that server, or run a newer CrewX |
| Older than 0.9.0-rc.267 | The share tool, `crewx_docs_share`, is listed only while the server runs with `CREWX_RESULT_SHARE=1` | Keep the App working without it |
| Older than 0.9.0-rc.180, with `desktopOnly` | That CrewX does not know the key, so it drops the whole App that sets it, as in the unknown-key row | Set `desktopOnly` only when the oldest CrewX that opens the App accepts it. Check that version first |
| Older than the `visibility: ['app']` mark | It ignores the mark and lists the action to agents as before, and an approval may be asked before the method refuses. The App still opens | Keep the `actor !== 'user'` guard in the method: [An action only the window uses](agents.md#an-action-only-the-window-uses) |
| Older, for the window title | It ignores `document.title` | Never put information only there: [The window title](screen.md#the-window-title) |

A version number in a table like this is history. Do not copy one into a new App's manual or into general guidance.
