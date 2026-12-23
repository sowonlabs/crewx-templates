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
