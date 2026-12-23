// The note screen's logic, without the SDK. app.js gives it a way to call a host tool and the page's elements; the test
// gives it a fake host. The note is one document: the host reads and writes it, and gives every version. The screen
// never computes a version itself.

export const DEFAULT_REF = 'note.md'; // the document when the host gives no `ref` (D8)
export const DOCUMENT_CHANGED = 'ui/notifications/crewx-document-changed';
const FILE_TOOLS = ['crewx_files_read', 'crewx_files_write'];
const MAX_TEXT_BYTES = 256 * 1024; // the host's limit for crewx_files_write
const CHUNK = 4096; // the most characters one input string may hold (reference: maxLength)
const MAX_CHUNKS = 16; // the most strings in one action input

// ---------------------------------------------------------------------------------------------------------------------
// The App tool. One opt-in action that a host with App tools can offer to its agent: a host that does not support them
// never asks, and the screen works as before. The host asks the person every time before it sends the call (ask: always),
// and the screen changes the note through its normal save path: expected version, then read again and redraw.
// ---------------------------------------------------------------------------------------------------------------------
export const AGENT_TOOL_NAME = 'append_line';
export const AGENT_LINE_MAX_CHARS = 500; // Unicode code points in the input
export const AGENT_TOOL_ASK = 'always'; // a received App's mutation asks the person every time

// The definition answered to the host's `tools/list` on the App side. Flat, one required string field: v1 keeps the
// shape small, and the screen checks the tool name, the type, the size and every argument itself (below).
export function agentToolDefinition() {
  return {
    name: AGENT_TOOL_NAME,
    description: 'Append one line to the note. The person must allow each call.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', minLength: 1, maxLength: AGENT_LINE_MAX_CHARS } },
      required: ['text'],
      additionalProperties: false,
    },
    _meta: { 'dev.crewx/agent': { v: 1, ask: AGENT_TOOL_ASK } },
  };
}

// Check the entire input before changing the editor or document.
export function validateAppendLine(args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return { ok: false, code: 'ARGUMENTS_INVALID' };
  const keys = Object.keys(args);
  if (keys.length !== 1 || keys[0] !== 'text') return { ok: false, code: 'ARGUMENTS_INVALID' };
  if (typeof args.text !== 'string') return { ok: false, code: 'ARGUMENTS_INVALID' };
  const { text } = args;
  if (text.length > AGENT_LINE_MAX_CHARS * 2 || [...text].length > AGENT_LINE_MAX_CHARS) {
    return { ok: false, code: 'LINE_TOO_LONG' };
  }
  if (/[\r\n\u2028\u2029]/u.test(text)) return { ok: false, code: 'LINE_NOT_ONE_LINE' };
  if (/[\u0000-\u001f\u007f-\u009f]/u.test(text)) return { ok: false, code: 'LINE_INVALID' };
  const line = text.trim();
  if (line === '') return { ok: false, code: 'LINE_EMPTY' };
  return { ok: true, line };
}

// One line at the end of the note, with one newline between. An empty note takes the line alone.
export function appendNoteLine(text, line) {
  if (text === '') return line;
  return text.endsWith('\n') ? `${text}${line}` : `${text}\n${line}`;
}

const AGENT_MESSAGES = {
  ARGUMENTS_INVALID: 'the arguments must be {"text": "<one line>"} and nothing else',
  LINE_EMPTY: 'the line is empty',
  LINE_NOT_ONE_LINE: 'the text must be one line, without a line break',
  LINE_INVALID: 'the line holds a control character',
  LINE_TOO_LONG: `the line is longer than ${AGENT_LINE_MAX_CHARS} characters`,
  TOOL_UNKNOWN: 'this App has no such tool',
  NOT_READY: 'the note is still opening; try again',
  FILES_UNAVAILABLE: 'the file tools are not available here, so nothing was changed',
  BUSY: 'the note is busy with another change; try again',
  DRAFT_PENDING: 'the person has unsaved edits in the editor, so nothing was changed. Ask them to save or reload first',
  DOCUMENT_CHANGED: 'the note changed elsewhere, so nothing was changed. Reload the note, then try again',
  NO_ANSWER: 'the write outcome is unknown. Reload the note before trying again',
  UNREACHABLE: 'CrewX could not confirm the write. Reload the note before trying again',
};
const explainAgent = (code) => AGENT_MESSAGES[code] ?? explain(code);

// What an agent is told about the screen (model context). These are this App's own targets, below the host's limits.
export const CONTEXT_BLOCK_CHARS = 2000; // characters in one text block
export const CONTEXT_MAX_BYTES = 8 * 1024; // all blocks together, as UTF-8
const CUT_LINE_BYTES = 128; // room kept for the line that says the text was cut
export const CONTEXT_TYPING_MS = 800; // typing is sent once it pauses this long
export const CONTEXT_RETRY_MS = 1000; // a failed send is tried once more after this

const MESSAGES = {
  NEW_NOTE: 'No note yet. Save creates it.',
  CHANGED: 'Changed elsewhere. Your unsaved text is kept in the editor, not saved. Save again to replace the other change. Reload shows the other change and drops your unsaved text.',
  NO_TOOLS: 'Files are not available in this CrewX, so this note cannot be opened or saved here. Nothing was changed.',
  INVALID_REF: 'The host does not accept this note’s file name.',
  FILES_UNAVAILABLE: 'Files are not available for this note.',
  TOO_LARGE: 'Too long to save: 256 KiB at most.',
  FILE_BUSY: 'Another process is using this file. Try Save again in a moment.',
  NO_ANSWER: 'No answer yet. It may still finish.',
  UNREACHABLE: 'Couldn’t reach CrewX.',
  IO_ERROR: 'The file could not be read or written.',
};
const explain = (code) => MESSAGES[code] ?? MESSAGES.IO_ERROR;

// base64url (`-` and `_`) in chunks of at most 4,096 characters. CrewX refuses a plain string that starts with "/" or
// holds a tag, and note text can be both. Base64url is neither.
function toChunks(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  const encoded = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
  return encoded.match(new RegExp(`.{1,${CHUNK}}`, 'gu')) ?? [];
}

// Text blocks: first the document and whether it is saved, then the note. A long note is cut, and the last block says so.
export function contextBlocks({ ref, status, text }) {
  const encoder = new TextEncoder();
  const size = (value) => encoder.encode(value).length;
  const head = `Note pad. Document: ${ref}\nStatus: ${status}\n${text === '' ? 'The note is empty.' : 'The note text follows.'}`;
  let room = CONTEXT_MAX_BYTES - size(head);
  if (size(text) > room) room -= CUT_LINE_BYTES;
  const characters = [...text]; // whole characters, so a cut never splits one
  let kept = 0;
  while (kept < characters.length && size(characters[kept]) <= room) room -= size(characters[kept++]);
  const blocks = [head];
  for (let from = 0; from < kept; from += CONTEXT_BLOCK_CHARS) {
    blocks.push(characters.slice(from, Math.min(from + CONTEXT_BLOCK_CHARS, kept)).join(''));
  }
  if (kept < characters.length) blocks.push(`[Cut here: the last ${characters.length - kept} of ${characters.length} characters of the note are not included.]`);
  return blocks;
}

// `host` is the connected App: getHostCapabilities() and updateModelContext().
export function createNoteScreen({ callTool, screen, host }) {
  let ref = DEFAULT_REF;
  let version = null; // the version of the file the editor's text was read or saved with. null: no file yet
  let saved = ''; // the text the file has, as far as this screen knows. The editor differs from it: a draft
  let loaded = false; // a read has worked, so Save may run
  let fileTools = false; // the host lists the file tools. Without them the note is read-only
  let actionTool = null; // the App's own tool (the one with an `actionId` input), used for the word count
  let started = false; // `start` has run: the host's tools/list is known
  let busy = false;
  let heard = null; // a notice that came while a call was in flight; it is handled when that call settles
  let changedElsewhere = false; // the host says, or a refused save shows, that the file differs from what the screen read
  let typing = null; // the timer that waits for typing to pause
  let published = 0; // counts the sends, so an old retry never replaces newer context

  const draft = () => screen.text.value !== saved;
  const say = (message, isError = true) => { screen.message.textContent = message; screen.message.className = isError ? 'error' : ''; };
  const announceAgent = (message) => { screen.message.textContent = message; screen.message.className = 'agent'; };
  const idle = () => { screen.save.disabled = busy || !loaded; screen.reload.disabled = busy; };

  function status() {
    if (changedElsewhere) return `the file was changed elsewhere and may differ from this text${draft() ? '; the editor has unsaved edits' : ''}`;
    if (draft()) return 'unsaved edits (the file does not hold this text yet)';
    return version === null ? 'not saved yet (there is no file)' : 'saved';
  }

  // Tells the agent what is on the screen. It is extra: not every host takes it, and a failure is neither shown to the
  // person nor allowed to stop a read or a save. Callers do not wait for it.
  async function publishContext() {
    clearTimeout(typing);
    if (!loaded) return;
    const turn = ++published;
    const content = contextBlocks({ ref, status: status(), text: screen.text.value }).map((text) => ({ type: 'text', text }));
    for (let attempt = 1; attempt <= 2 && turn === published; attempt += 1) {
      try {
        if (host?.getHostCapabilities()?.updateModelContext) await host.updateModelContext({ content });
        return;
      } catch {
        // A host may not be ready just after the screen opens. Try once more.
        if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, CONTEXT_RETRY_MS));
      }
    }
  }

  function typed() {
    clearTimeout(typing);
    typing = setTimeout(publishContext, CONTEXT_TYPING_MS);
  }

  // One host tool call. Resolves to { ok, data } or { ok: false, code }.
  async function call(name, args) {
    try {
      const result = await callTool(name, args);
      if (!result.isError) return { ok: true, data: result.structuredContent ?? {} };
      return { ok: false, code: result.structuredContent?.error?.code ?? 'IO_ERROR' };
    } catch (error) {
      // -32001: 60 s passed with no answer. The host may still finish the call.
      return { ok: false, code: error?.code === -32001 ? 'NO_ANSWER' : 'UNREACHABLE' };
    }
  }

  // Runs one call that changes the screen. A notice that arrives meanwhile waits until it settles.
  async function exclusive(task) {
    if (busy || !fileTools) return;
    busy = true;
    idle();
    try {
      return await task();
    } finally {
      busy = false;
      idle();
      const notice = heard;
      heard = null;
      if (notice) await documentChanged(notice);
    }
  }

  // Reads the document into the editor. This replaces the editor's text, so the caller checks for a draft first.
  async function read() {
    const result = await call('crewx_files_read', { ref });
    if (result.ok) {
      saved = result.data.text;
      version = result.data.version;
      loaded = true;
      changedElsewhere = false;
      screen.text.value = saved;
      say('');
      publishContext();
      await count(saved);
    } else if (result.code === 'FILE_NOT_FOUND') {
      saved = '';
      version = null;
      loaded = true;
      changedElsewhere = false;
      screen.text.value = '';
      say(MESSAGES.NEW_NOTE, false);
      publishContext();
      await count('');
    } else {
      say(explain(result.code));
      publishContext();
    }
  }

  // A save was refused: learn the newer version, and leave the editor's text alone.
  async function keepDraft() {
    const result = await call('crewx_files_read', { ref });
    if (result.ok) version = result.data.version;
    else if (result.code === 'FILE_NOT_FOUND') version = null;
    say(result.ok || result.code === 'FILE_NOT_FOUND' ? MESSAGES.CHANGED : explain(result.code));
  }

  // Both saves use the same version check. A conflict learns the current version for a deliberate person-initiated save.
  async function write(text) {
    const result = await call('crewx_files_write', { ref, text, expectedVersion: version });
    if (result.ok) {
      saved = text;
      version = result.data.version;
      changedElsewhere = false;
    } else if (result.code === 'DOCUMENT_CHANGED') {
      changedElsewhere = true;
      await keepDraft();
    }
    return result;
  }

  async function save() {
    if (!loaded) return;
    const text = screen.text.value;
    if (new TextEncoder().encode(text).length > MAX_TEXT_BYTES) { say(MESSAGES.TOO_LARGE); return; }
    await exclusive(async () => {
      const result = await write(text);
      if (result.ok) say('Saved.', false);
      else if (result.code !== 'DOCUMENT_CHANGED') say(explain(result.code));
      void publishContext();
      if (result.ok) await count(text);
    });
  }

  // The host says a document changed. It is a hint: the same version is our own write or a read we have, so ignore it.
  async function documentChanged(params) {
    if (!fileTools || params?.ref !== ref) return;
    if (params.version !== null && typeof params.version !== 'string') return;
    if (busy) { heard = params; return; }
    if (params.version === version) return;
    changedElsewhere = true;
    if (draft()) { say(MESSAGES.CHANGED); publishContext(); return; }
    await exclusive(read);
  }

  // The word count comes from server.ts, the one computation this App keeps. Text too long for one action input is not counted.
  async function count(text) {
    screen.stats.textContent = '';
    const chunks = toChunks(text);
    if (!actionTool || chunks.length > MAX_CHUNKS) return;
    try {
      const result = await callTool(actionTool, { actionId: 'stats', input: { chunks } });
      const answer = result?.structuredContent?.result;
      if (!result.isError && typeof answer?.words === 'number') screen.stats.textContent = `${answer.words} words · ${answer.characters} characters`;
    } catch {
      // The count is extra. The note works without it.
    }
  }

  // One answer for a refused App tool call: MCP content for the model, and the structured outcome for the host.
  function agentRefusal(code) {
    const message = explainAgent(code);
    return {
      isError: true,
      content: [{ type: 'text', text: `${AGENT_TOOL_NAME}: ${message}` }],
      structuredContent: { outcome: 'rejected', action: AGENT_TOOL_NAME, code, message, ref },
    };
  }

  /**
   * The host's `tools/call` for one of this App's own tools. It runs only after the person allowed the call. It checks
   * the whole call before it writes, never saves a draft, and writes only with the version the screen holds.
   */
  async function callAgentTool(params) {
    if (params === null || typeof params !== 'object' || Array.isArray(params)) return agentRefusal('ARGUMENTS_INVALID');
    if (params.name !== AGENT_TOOL_NAME) return agentRefusal('TOOL_UNKNOWN');
    const checked = validateAppendLine(params.arguments);
    if (!checked.ok) return agentRefusal(checked.code);
    if (started && !fileTools) return agentRefusal('FILES_UNAVAILABLE');
    if (!loaded) return agentRefusal('NOT_READY');
    if (busy) return agentRefusal('BUSY');
    // A person's unsaved text is never saved for them, and a stale screen is never written over.
    if (draft()) return agentRefusal('DRAFT_PENDING');
    if (changedElsewhere) return agentRefusal('DOCUMENT_CHANGED');

    const line = checked.line;
    const next = appendNoteLine(saved, line);
    if (new TextEncoder().encode(next).length > MAX_TEXT_BYTES) return agentRefusal('TOO_LARGE');

    return exclusive(async () => {
      const previous = screen.text.value;
      const result = await write(next);
      if (!result.ok) {
        // After an ambiguous write, require a reload before another agent mutation.
        if (result.code === 'NO_ANSWER' || result.code === 'UNREACHABLE') changedElsewhere = true;
        void publishContext();
        return agentRefusal(result.code);
      }

      if (screen.text.value === previous) screen.text.value = saved;
      const fresh = await call('crewx_files_read', { ref });
      if (fresh.ok || fresh.code === 'FILE_NOT_FOUND') {
        const freshText = fresh.ok ? fresh.data.text : '';
        const freshVersion = fresh.ok ? fresh.data.version : null;
        if (!draft()) {
          screen.text.value = freshText;
          saved = freshText;
          version = freshVersion;
        } else {
          // Keep typing that began during the call, and keep its base version for the next Save.
          changedElsewhere = freshVersion !== version;
        }
      }
      announceAgent(fresh.ok ? 'AI added a line.' : 'AI saved a line. Reload to check the latest note.');
      await publishContext();
      await count(screen.text.value);
      return {
        isError: false,
        content: [{ type: 'text', text: 'Added a line to the note.' }],
        structuredContent: {
          outcome: 'succeeded', action: AGENT_TOOL_NAME, ref, version: result.data.version, refreshed: fresh.ok,
        },
      };
    });
  }

  return {
    /**
     * Called once the App is connected. `hostRef` is the host's `dev.crewx` ref when it gives one, else the default.
     * `tools` is the host's tools/list: without the file tools the screen is read-only and says so.
     */
    async start({ hostRef, tools }) {
      started = true;
      ref = typeof hostRef === 'string' && hostRef !== '' ? hostRef : DEFAULT_REF;
      screen.file.textContent = ref;
      fileTools = FILE_TOOLS.every((name) => tools.some((tool) => tool.name === name));
      actionTool = tools.find((tool) => tool.inputSchema?.properties?.actionId)?.name ?? null;
      if (!fileTools) {
        screen.text.disabled = true;
        screen.save.disabled = true;
        screen.reload.disabled = true;
        say(MESSAGES.NO_TOOLS);
        return;
      }
      screen.save.addEventListener('click', save);
      screen.reload.addEventListener('click', () => exclusive(read));
      screen.text.addEventListener('input', typed);
      screen.text.disabled = false;
      await exclusive(read);
    },
    documentChanged,
    /**
     * The App's own tools, for the host's `tools/list` on the App side. A host without App-tool support never asks.
     * Before `start` the list is returned from the declared tool, because a host may ask right after `ui/initialize`.
     */
    listAgentTools() {
      if (started && !fileTools) return [];
      return [agentToolDefinition()];
    },
    /** The host's `tools/call` on the App side. It returns MCP content plus the structured outcome. */
    callAgentTool,
  };
}
