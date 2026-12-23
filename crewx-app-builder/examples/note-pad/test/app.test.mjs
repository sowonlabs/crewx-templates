import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import NotePad, { getToolDeclarations } from '../dist/server.mjs';
import {
  createNoteScreen, DEFAULT_REF, DOCUMENT_CHANGED,
  CONTEXT_BLOCK_CHARS, CONTEXT_MAX_BYTES, CONTEXT_RETRY_MS, CONTEXT_TYPING_MS,
} from '../ui/note-screen.js';

// ---------------------------------------------------------------------------------------------------------------------
// The backend, run the way CrewX runs it: `node dist/main.mjs` with no argument, one request on stdin, one response on
// stdout, and only the variables CrewX sets (no PATH, no HOME). The workspace is a scratch folder.
// ---------------------------------------------------------------------------------------------------------------------
const workspace = mkdtempSync(join(tmpdir(), 'note-pad-'));
function call(actionId, input) {
  const run = spawnSync(process.execPath, ['dist/main.mjs'], {
    input: JSON.stringify({ schemaVersion: 1, actionId, input, state: {} }),
    env: { CREWX_WORKSPACE_ROOT: workspace, CREWX_APP_REQUEST_ID: 'test-1', CREWX_APP_NOW_MS: String(Date.now()), CREWX_APP_ACTOR_KIND: 'user' },
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}
// What the screen sends: UTF-8 bytes as base64url, cut into chunks of at most 4,096 characters.
const chunksOf = (text) => Buffer.from(text).toString('base64url').match(/.{1,4096}/g) ?? [];

test('stats counts the words and characters of the text, byte for byte', () => {
  assert.deepEqual(call('stats', { chunks: chunksOf('') }).result, { words: 0, characters: 0 });
  assert.deepEqual(call('stats', { chunks: chunksOf('one  two\nthree\n') }).result, { words: 3, characters: 15 });
});

// The text can start with "/" or hold a tag: the screen sends it as base64url, and the count must still be right.
for (const [label, text] of [
  ['starts with a slash', '/etc/hosts is a path\n'],
  ['holds an HTML tag', '<div class="a">hello</div>\n'],
  ['has capitals and non-English letters', 'Doha 도하 ÅÄÖ 😀\n'],
  ['is longer than 4,096 characters', 'long line of text, 日本語 도하\n'.repeat(400)],
]) {
  test(`stats counts text that ${label}`, () => {
    const answer = call('stats', { chunks: chunksOf(text) });
    assert.equal(answer.errorCode, undefined, 'a success has a result and no errorCode');
    assert.equal(answer.result.characters, [...text].length);
    assert.equal(answer.result.words, text.split(/\s+/u).filter(Boolean).length);
  });
}

test('chunks that are not a list of text are rejected, not a crash', () => {
  const answer = call('stats', { chunks: 'not a list' });
  assert.deepEqual([answer.outcome, answer.errorCode], ['rejected', 'CHUNKS_INVALID']);
});

test('an unknown action fails cleanly', () => {
  assert.equal(call('nope', {}).errorCode, 'INPUT_INVALID');
});

// The backend computes and keeps nothing: no file access, no state.
test('server.ts touches no file, so the document stays with the host file tools', () => {
  assert.doesNotMatch(readFileSync('server.ts', 'utf8'), /node:fs|writeFile|readFile/u);
});

// dist/tools.json is generated. If this fails, run `npm run build`.
test('dist/tools.json lists the tools the @Tool methods declare, and manifest.json holds no actions', () => {
  const listed = JSON.parse(readFileSync('dist/tools.json', 'utf8')).actions.map(({ actionId, inputSchema }) => ({ actionId, inputSchema }));
  const declared = getToolDeclarations(NotePad).map(({ options }) => ({ actionId: options.name, inputSchema: options.inputSchema }));
  assert.deepEqual(listed, JSON.parse(JSON.stringify(declared)));
  assert.equal('actions' in JSON.parse(readFileSync('manifest.json', 'utf8'))._meta['dev.crewx'], false);
});

// The build once produced a page with the script cut in pieces, and every other check stayed green.
test('ui/index.html is one page with one script that parses', () => {
  const html = readFileSync('ui/index.html', 'utf8');
  assert.equal(html.match(/<script/gi).length, 1);
  assert.equal(html.match(/<\/script/gi).length, 1);
  const script = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('</script>'));
  new vm.Script(script); // throws on a syntax error
});

// ---------------------------------------------------------------------------------------------------------------------
// The screen against a fake host. The host's file tools follow the host's rules: a version is `sha256:` plus the hex
// digest of the UTF-8 bytes; read of a missing file is FILE_NOT_FOUND; write with expectedVersion null creates only, and
// a version replaces only a file that still has it, else DOCUMENT_CHANGED. The fake keeps documents in `disk`.
// ---------------------------------------------------------------------------------------------------------------------
const FILE_TOOLS = [
  { name: 'crewx_files_list', inputSchema: { type: 'object', properties: { prefix: {}, after: {} } } },
  { name: 'crewx_files_read', inputSchema: { type: 'object', properties: { ref: {} }, required: ['ref'] } },
  { name: 'crewx_files_write', inputSchema: { type: 'object', properties: { ref: {}, text: {}, expectedVersion: {} } } },
];
const ACTION = { name: 'app_action', inputSchema: { type: 'object', properties: { actionId: {}, input: {} } } };
const ALL_TOOLS = [...FILE_TOOLS, ACTION];
const sha256Version = (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
const failure = (code, message) => ({ isError: true, content: [{ type: 'text', text: `${code}: ${message}` }], structuredContent: { error: { code, message } } });

function fakeHost({ files = {} } = {}) {
  const disk = new Map(Object.entries(files));
  const calls = [];
  const state = { busy: false }; // busy: every write answers FILE_BUSY, as a file another process holds would
  async function callTool(name, args) {
    calls.push({ name, args });
    if (name === 'crewx_files_read') {
      if (!disk.has(args.ref)) return failure('FILE_NOT_FOUND', 'No such file.');
      const text = disk.get(args.ref);
      return { isError: false, content: [{ type: 'text', text: `Read ${args.ref}.` }], structuredContent: { ref: args.ref, text, version: sha256Version(text) } };
    }
    if (name === 'crewx_files_write') {
      if (state.busy) return failure('FILE_BUSY', 'Another process holds the file.');
      const current = disk.has(args.ref) ? sha256Version(disk.get(args.ref)) : null;
      if (current !== args.expectedVersion) return failure('DOCUMENT_CHANGED', 'The file is not at the expected version.');
      disk.set(args.ref, args.text);
      return { isError: false, content: [{ type: 'text', text: `Wrote ${args.ref}.` }], structuredContent: { ref: args.ref, version: sha256Version(args.text) } };
    }
    if (name === ACTION.name) {
      // The action runs the real backend, as CrewX would.
      const answer = call(args.actionId, args.input);
      return answer.errorCode === undefined
        ? { isError: false, content: [], structuredContent: { result: answer.result } }
        : { isError: true, content: [{ type: 'text', text: answer.errorCode }] };
    }
    throw new Error(`fake host has no tool ${name}`);
  }
  return { callTool, calls, disk, state };
}

function fakeScreen() {
  const element = (disabled = false) => ({ value: '', textContent: '', className: '', disabled, readOnly: false, listeners: {}, addEventListener(type, handler) { this.listeners[type] = handler; } });
  return { text: element(true), save: element(true), reload: element(true), message: element(), file: element(), stats: element() };
}

async function openNote({ files = {}, hostRef, tools = ALL_TOOLS } = {}) {
  const host = fakeHost({ files });
  const screen = fakeScreen();
  const pad = createNoteScreen({ callTool: host.callTool, screen });
  await pad.start({ hostRef, tools });
  return { host, screen, pad };
}
const fileCalls = (host) => host.calls.filter((c) => c.name.startsWith('crewx_files_'));
const sent = (host) => host.calls.filter((c) => c.name === 'crewx_files_write').map((c) => c.args);

test('with no hostContext ref the note is the default document note.md', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': 'Hello' } });
  assert.equal(host.calls[0].args.ref, DEFAULT_REF);
  assert.equal(DEFAULT_REF, 'note.md');
  assert.equal(screen.text.value, 'Hello');
  assert.equal(screen.file.textContent, 'note.md');
  assert.equal(screen.save.disabled, false);
});

test('a hostContext ref opens that document, not the default', async () => {
  const { host, screen } = await openNote({ files: { 'plans/trip.md': 'Trip', 'note.md': 'Other' }, hostRef: 'plans/trip.md' });
  assert.deepEqual(fileCalls(host).map((c) => c.args.ref), ['plans/trip.md']);
  assert.equal(screen.text.value, 'Trip');
  assert.equal(screen.file.textContent, 'plans/trip.md');
});

test('a note that is not there yet opens empty, and the first save creates it with expectedVersion null', async () => {
  const { host, screen } = await openNote();
  assert.equal(screen.text.value, '');
  assert.equal(screen.message.textContent, 'No note yet. Save creates it.');
  screen.text.value = 'first';
  await screen.save.listeners.click();
  assert.deepEqual(sent(host), [{ ref: 'note.md', text: 'first', expectedVersion: null }]);
  assert.equal(host.disk.get('note.md'), 'first');
  assert.equal(screen.message.textContent, 'Saved.');
});

test('save sends the version the screen holds, and the next save sends the new one', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': 'one' } });
  screen.text.value = 'two';
  await screen.save.listeners.click();
  screen.text.value = 'three';
  await screen.save.listeners.click();
  assert.deepEqual(sent(host).map((args) => args.expectedVersion), [sha256Version('one'), sha256Version('two')]);
  assert.equal(host.disk.get('note.md'), 'three');
});

test('open, type, save, then reopen: the same text comes back', async () => {
  const files = {};
  const first = await openNote({ files });
  first.screen.text.value = 'Doha 도하 /etc <b>ok</b>\n';
  await first.screen.save.listeners.click();
  const reopened = await openNote({ files: Object.fromEntries(first.host.disk) });
  assert.equal(reopened.screen.text.value, 'Doha 도하 /etc <b>ok</b>\n');
});

test('a draft survives a refused save: the file is not overwritten, the editor keeps the text and says so', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': 'v1' } });
  host.disk.set('note.md', 'v2 written elsewhere');
  screen.text.value = 'my draft';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'v2 written elsewhere', 'nothing was overwritten');
  assert.equal(screen.text.value, 'my draft', 'the draft stays in the editor');
  assert.match(screen.message.textContent, /unsaved text is kept/u);
  assert.match(screen.message.textContent, /Save again to replace the other change/u, 'the person is told what a second Save does');
  assert.match(screen.message.textContent, /Reload shows the other change and drops your unsaved text/u, 'and what Reload does');
  assert.equal(sent(host).length, 1, 'the refused write is the only write');
  assert.equal(host.calls.at(-1).name, 'crewx_files_read', 'the newer version was read');
  // The person decides: a second Save writes the draft over the newer file.
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'my draft');
});

test('a busy file answers FILE_BUSY: nothing is written, the draft stays and the note says to try again', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': 'v1' } });
  host.state.busy = true;
  screen.text.value = 'my draft';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'v1', 'nothing was written');
  assert.equal(screen.text.value, 'my draft', 'the draft stays in the editor');
  assert.match(screen.message.textContent, /Try Save again in a moment/u);
});

test('a notice for a changed file re-reads it when there is no draft', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  host.disk.set('note.md', 'v2');
  const before = fileCalls(host).length;
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v2') });
  assert.equal(fileCalls(host).length, before + 1);
  assert.equal(screen.text.value, 'v2');
  assert.equal(screen.message.textContent, '');
});

test('a notice with the version the screen already holds is ignored: no read, no change', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  const before = fileCalls(host).length;
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v1') });
  assert.equal(fileCalls(host).length, before);
  assert.equal(screen.text.value, 'v1');
});

test('after our own save, the host notice for that write is ignored', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  screen.text.value = 'v2';
  await screen.save.listeners.click();
  const before = fileCalls(host).length;
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v2') });
  assert.equal(fileCalls(host).length, before);
  assert.equal(screen.text.value, 'v2');
});

test('a notice with an unsaved draft keeps the draft, shows "changed elsewhere" and does not re-read', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  host.disk.set('note.md', 'v2');
  screen.text.value = 'draft in progress';
  const before = fileCalls(host).length;
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v2') });
  assert.equal(fileCalls(host).length, before);
  assert.equal(screen.text.value, 'draft in progress');
  assert.match(screen.message.textContent, /Changed elsewhere/u);
});

test('a notice for another document, or a malformed one, changes nothing', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  const before = fileCalls(host).length;
  await pad.documentChanged({ ref: 'other.md', version: sha256Version('x') });
  await pad.documentChanged({ ref: 'note.md', version: 42 });
  await pad.documentChanged(undefined);
  assert.equal(fileCalls(host).length, before);
  assert.equal(screen.text.value, 'v1');
});

test('a document the notice says is gone opens as an empty note, and saving creates it again', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  host.disk.delete('note.md');
  await pad.documentChanged({ ref: 'note.md', version: null });
  assert.equal(screen.text.value, '');
  assert.equal(screen.message.textContent, 'No note yet. Save creates it.');
  screen.text.value = 'again';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'again');
});

test('without the file tools the note is read-only and says so, with no file call', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': 'v1' }, tools: [ACTION] });
  assert.equal(fileCalls(host).length, 0);
  assert.equal(screen.text.disabled, true);
  assert.equal(screen.save.disabled, true);
  assert.equal(screen.reload.disabled, true);
  assert.match(screen.message.textContent, /not available in this CrewX/u);
  assert.equal(screen.message.className, 'error');
});

test('the word count comes from server.ts and follows the text', async () => {
  const { screen } = await openNote({ files: { 'note.md': 'Hello there friend' } });
  assert.equal(screen.stats.textContent, '3 words · 18 characters');
});

test('a text longer than 256 KiB is refused before any write', async () => {
  const { host, screen } = await openNote({ files: { 'note.md': '' } });
  screen.text.value = 'x'.repeat(256 * 1024 + 1);
  await screen.save.listeners.click();
  assert.equal(sent(host).length, 0);
  assert.equal(screen.message.textContent, 'Too long to save: 256 KiB at most.');
});

// ---------------------------------------------------------------------------------------------------------------------
// Model context: what an agent is told about the screen. The fake takes it as the host does, or refuses `failures` times.
// ---------------------------------------------------------------------------------------------------------------------
function fakeContextHost({ capable = true, failures = 0 } = {}) {
  const received = [];
  let left = failures;
  return {
    received,
    attempts: 0,
    getHostCapabilities: () => (capable ? { updateModelContext: { text: {} } } : {}),
    async updateModelContext(params) {
      this.attempts += 1;
      if (left > 0) { left -= 1; throw new Error('screen context is not available yet: the App is not ready'); }
      received.push(params);
    },
  };
}
async function openWithContext({ files = {}, context = fakeContextHost(), tools = ALL_TOOLS } = {}) {
  const host = fakeHost({ files });
  const screen = fakeScreen();
  const pad = createNoteScreen({ callTool: host.callTool, screen, host: context });
  await pad.start({ tools });
  return { host, screen, pad, context };
}
const texts = (params) => params.content.map((block) => block.text);
const latest = (context) => texts(context.received.at(-1)).join('\n');
const type = (screen, value) => { screen.text.value = value; screen.text.listeners.input(); };
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('context is sent on open and after a save: text blocks with the ref, the saved state and the note', async () => {
  const { screen, context } = await openWithContext({ files: { 'note.md': 'Buy milk' } });
  assert.equal(context.received.length, 1);
  assert.deepEqual(Object.keys(context.received[0]), ['content'], 'no structuredContent');
  assert.ok(context.received[0].content.every((block) => block.type === 'text'));
  assert.match(latest(context), /Document: note\.md\nStatus: saved\n/u);
  assert.match(latest(context), /Buy milk/u);

  screen.text.value = 'Buy milk and eggs';
  await screen.save.listeners.click();
  assert.equal(context.received.length, 2);
  assert.match(latest(context), /Status: saved\n/u);
  assert.match(latest(context), /Buy milk and eggs/u);
});

test('a note with no file yet says so and that it is empty', async () => {
  const { context } = await openWithContext();
  assert.match(latest(context), /Status: not saved yet \(there is no file\)\nThe note is empty\./u);
});

test('typing is sent once, after it pauses, as unsaved edits', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { screen, context } = await openWithContext({ files: { 'note.md': 'v1' } });
  type(screen, 'v1 a');
  t.mock.timers.tick(CONTEXT_TYPING_MS - 1);
  type(screen, 'v1 ab');
  t.mock.timers.tick(CONTEXT_TYPING_MS - 1);
  assert.equal(context.received.length, 1, 'nothing while the person is typing');
  t.mock.timers.tick(1);
  assert.equal(context.received.length, 2);
  assert.match(latest(context), /Status: unsaved edits/u);
  assert.match(latest(context), /v1 ab$/u);
});

test('reload and the document-changed notice send the new text; a refused save says the file differs', async () => {
  const { host, screen, pad, context } = await openWithContext({ files: { 'note.md': 'v1' } });
  host.disk.set('note.md', 'v2');
  await screen.reload.listeners.click();
  assert.match(latest(context), /Status: saved\n[^]*v2$/u);

  host.disk.set('note.md', 'v3');
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v3') });
  assert.match(latest(context), /Status: saved\n[^]*v3$/u);

  screen.text.value = 'my draft';
  host.disk.set('note.md', 'v4');
  await pad.documentChanged({ ref: 'note.md', version: sha256Version('v4') });
  assert.match(latest(context), /changed elsewhere[^\n]*unsaved edits[^]*my draft$/u);

  const before = context.received.length;
  await screen.save.listeners.click();
  assert.equal(context.received.length, before + 1);
  assert.match(latest(context), /changed elsewhere/u, 'the refused save is not reported as saved');
});

test('a long note is split into blocks of at most 2,000 characters and cut near 8 KiB, with a last line that says so', async () => {
  // Characters outside the basic plane too: a cut or a split must not break one in two.
  const text = '도하 😀 note '.repeat(2000);
  const { context } = await openWithContext({ files: { 'note.md': text } });
  const [head, ...rest] = texts(context.received[0]);
  const cut = rest.pop();
  const total = [...text].length;
  const kept = rest.join('');
  assert.ok(rest.length > 1, 'more than one block of note text');
  assert.ok(rest.every((block) => [...block].length <= CONTEXT_BLOCK_CHARS));
  assert.ok(text.startsWith(kept), 'the blocks are the start of the note, in order, with nothing broken');
  const bytes = [head, ...rest, cut].reduce((sum, block) => sum + Buffer.byteLength(block), 0);
  assert.ok(bytes <= CONTEXT_MAX_BYTES && bytes > CONTEXT_MAX_BYTES - 200, `${bytes} bytes`);
  assert.equal(cut, `[Cut here: the last ${total - [...kept].length} of ${total} characters of the note are not included.]`);
});

test('a note that fits is split at 2,000 characters and is not cut', async () => {
  const text = 'x'.repeat(CONTEXT_BLOCK_CHARS * 2 + 1);
  const { context } = await openWithContext({ files: { 'note.md': text } });
  const [, ...rest] = texts(context.received[0]);
  assert.deepEqual(rest.map((block) => block.length), [2000, 2000, 1]);
});

test('a host without updateModelContext is never asked, and the note still reads and saves', async () => {
  const { host, screen, context } = await openWithContext({ files: { 'note.md': 'v1' }, context: fakeContextHost({ capable: false }) });
  assert.equal(screen.text.value, 'v1');
  screen.text.value = 'v2';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'v2');
  assert.equal(screen.message.textContent, 'Saved.');
  assert.equal(context.attempts, 0);
});

test('a failed send is tried once more, and the person sees no error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { screen, context } = await openWithContext({ files: { 'note.md': 'v1' }, context: fakeContextHost({ failures: 1 }) });
  assert.equal(context.attempts, 1);
  await settle();
  t.mock.timers.tick(CONTEXT_RETRY_MS);
  await settle();
  assert.equal(context.attempts, 2);
  assert.equal(context.received.length, 1);
  assert.equal(screen.message.textContent, '');
});

test('a host that always refuses gets two tries, and saving still works', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { host, screen, context } = await openWithContext({ files: { 'note.md': 'v1' }, context: fakeContextHost({ failures: Infinity }) });
  await settle();
  t.mock.timers.tick(CONTEXT_RETRY_MS);
  await settle();
  t.mock.timers.tick(CONTEXT_RETRY_MS * 10);
  await settle();
  assert.equal(context.attempts, 2);
  screen.text.value = 'v2';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'v2');
  assert.equal(screen.message.textContent, 'Saved.');
  assert.equal(screen.message.className, '');
});

test('a retry is dropped when newer context was sent meanwhile', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { screen, context } = await openWithContext({ files: { 'note.md': 'v1' }, context: fakeContextHost({ failures: 1 }) });
  await settle();
  screen.text.value = 'v2';
  await screen.save.listeners.click();
  t.mock.timers.tick(CONTEXT_RETRY_MS);
  await settle();
  assert.equal(context.received.length, 1);
  assert.match(latest(context), /v2$/u);
});

test('a host that lists no stats tool, as the phone does: the note opens, reads and saves, with no word count', async () => {
  const { host, screen, context } = await openWithContext({ files: { 'note.md': 'v1' }, tools: FILE_TOOLS });
  assert.equal(screen.text.value, 'v1');
  screen.text.value = 'two words';
  await screen.save.listeners.click();
  assert.equal(host.disk.get('note.md'), 'two words');
  assert.equal(screen.message.textContent, 'Saved.');
  assert.equal(screen.stats.textContent, '');
  assert.deepEqual(host.calls.filter((c) => !c.name.startsWith('crewx_files_')), [], 'no action call');
  assert.match(latest(context), /two words/u);
});
