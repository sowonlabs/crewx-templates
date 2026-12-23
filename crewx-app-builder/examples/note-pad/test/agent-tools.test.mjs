import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createNoteScreen, AGENT_LINE_MAX_CHARS, AGENT_TOOL_ASK, agentToolDefinition, appendNoteLine, validateAppendLine,
} from '../ui/note-screen.js';

// The screen's App tool, against a fake host: the same shape as test/app.test.mjs, plus model context.
const FILE_TOOLS = [
  { name: 'crewx_files_list', inputSchema: { type: 'object', properties: { prefix: {}, after: {} } } },
  { name: 'crewx_files_read', inputSchema: { type: 'object', properties: { ref: {} }, required: ['ref'] } },
  { name: 'crewx_files_write', inputSchema: { type: 'object', properties: { ref: {}, text: {}, expectedVersion: {} } } },
];
const sha256Version = (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
const failure = (code, message) => ({ isError: true, content: [{ type: 'text', text: `${code}: ${message}` }], structuredContent: { error: { code, message } } });

function fakeHost({ files = {} } = {}) {
  const disk = new Map(Object.entries(files));
  const calls = [];
  async function callTool(name, args) {
    calls.push({ name, args });
    if (name === 'crewx_files_read') {
      if (!disk.has(args.ref)) return failure('FILE_NOT_FOUND', 'No such file.');
      const text = disk.get(args.ref);
      return { isError: false, content: [], structuredContent: { ref: args.ref, text, version: sha256Version(text) } };
    }
    if (name === 'crewx_files_write') {
      const current = disk.has(args.ref) ? sha256Version(disk.get(args.ref)) : null;
      if (current !== args.expectedVersion) return failure('DOCUMENT_CHANGED', 'The file is not at the expected version.');
      disk.set(args.ref, args.text);
      return { isError: false, content: [], structuredContent: { ref: args.ref, version: sha256Version(args.text) } };
    }
    throw new Error(`fake host has no tool ${name}`);
  }
  return { callTool, calls, disk };
}

function fakeContextHost() {
  const received = [];
  return {
    received,
    getHostCapabilities: () => ({ updateModelContext: { text: {} } }),
    async updateModelContext(params) { received.push(params); },
  };
}

function fakeScreen() {
  const element = (disabled = false) => ({ value: '', textContent: '', className: '', disabled, readOnly: false, listeners: {}, addEventListener(type, handler) { this.listeners[type] = handler; } });
  return { text: element(true), save: element(true), reload: element(true), message: element(), file: element(), stats: element() };
}

async function openNote({ files = {}, hostRef, tools = FILE_TOOLS } = {}) {
  const host = fakeHost({ files });
  const screen = fakeScreen();
  const context = fakeContextHost();
  const pad = createNoteScreen({ callTool: host.callTool, screen, host: context });
  await pad.start({ hostRef, tools });
  return { host, screen, pad, context };
}
const writes = (host) => host.calls.filter((c) => c.name === 'crewx_files_write').map((c) => c.args);
const latest = (context) => context.received.at(-1).content.map((block) => block.text).join('\n');

test('the App lists one flat tool with the v1 agent metadata and asks every time', async () => {
  const { pad } = await openNote({ files: { 'note.md': 'v1' } });
  const tools = pad.listAgentTools();
  assert.equal(tools.length, 1);
  assert.deepEqual(Object.keys(tools[0]).sort(), ['_meta', 'description', 'inputSchema', 'name']);
  assert.equal(tools[0].name, 'append_line');
  assert.deepEqual(tools[0]._meta, { 'dev.crewx/agent': { v: 1, ask: 'always' } });
  assert.equal(AGENT_TOOL_ASK, 'always');
  assert.deepEqual(tools[0].inputSchema, {
    type: 'object',
    properties: { text: { type: 'string', minLength: 1, maxLength: AGENT_LINE_MAX_CHARS } },
    required: ['text'],
    additionalProperties: false,
  });
  assert.deepEqual(pad.listAgentTools(), pad.listAgentTools(), 'the same list each time');
});

test('the declared tool is available before start, and the schema is the one the screen validates', () => {
  const tool = agentToolDefinition();
  assert.equal(tool.name, 'append_line');
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.deepEqual(tool.inputSchema.required, ['text']);
  assert.equal(tool._meta['dev.crewx/agent'].v, 1);
});

test('validation rejects the tool name, the argument shape, the type, the size and line breaks before any write', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  const cases = [
    [{ name: 'other_tool', arguments: { text: 'x' } }, 'TOOL_UNKNOWN'],
    [{ name: 'append_line', arguments: null }, 'ARGUMENTS_INVALID'],
    [{ name: 'append_line', arguments: { text: 'x', extra: 'y' } }, 'ARGUMENTS_INVALID'],
    [{ name: 'append_line', arguments: { other: 'x' } }, 'ARGUMENTS_INVALID'],
    [{ name: 'append_line', arguments: { text: 42 } }, 'ARGUMENTS_INVALID'],
    [{ name: 'append_line', arguments: { text: '   ' } }, 'LINE_EMPTY'],
    [{ name: 'append_line', arguments: { text: 'one\ntwo' } }, 'LINE_NOT_ONE_LINE'],
    [{ name: 'append_line', arguments: { text: 'one\n' } }, 'LINE_NOT_ONE_LINE'],
    [{ name: 'append_line', arguments: { text: ' '.repeat(AGENT_LINE_MAX_CHARS) + 'x' } }, 'LINE_TOO_LONG'],
    [{ name: 'append_line', arguments: { text: 'one\u2028two' } }, 'LINE_NOT_ONE_LINE'],
    [{ name: 'append_line', arguments: { text: 'one\u0007two' } }, 'LINE_INVALID'],
    [{ name: 'append_line', arguments: { text: 'x'.repeat(AGENT_LINE_MAX_CHARS + 1) } }, 'LINE_TOO_LONG'],
  ];
  for (const [params, code] of cases) {
    const answer = await pad.callAgentTool(params);
    assert.equal(answer.isError, true);
    assert.equal(answer.structuredContent.outcome, 'rejected');
    assert.equal(answer.structuredContent.code, code);
    assert.ok(answer.content.some((block) => block.type === 'text'));
  }
  assert.deepEqual(writes(host), [], 'nothing was written');
  assert.equal(host.disk.get('note.md'), 'v1');
  assert.equal(screen.text.value, 'v1', 'the editor was not touched');
});

test('a person’s unsaved draft stops the App tool: it is not saved, not overwritten and stays in the editor', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  screen.text.value = 'my draft';
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'agent line' } });
  assert.equal(answer.isError, true);
  assert.equal(answer.structuredContent.code, 'DRAFT_PENDING');
  assert.deepEqual(writes(host), []);
  assert.equal(host.disk.get('note.md'), 'v1');
  assert.equal(screen.text.value, 'my draft');
});

test('a successful append uses the expected version, redraws, tells the person, publishes context and is readable on reopen', async () => {
  const { host, screen, pad, context } = await openNote({ files: { 'note.md': 'Buy milk' } });
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: '  Call the plumber  ' } });
  assert.equal(answer.isError, false);
  assert.equal(answer.structuredContent.outcome, 'succeeded');
  assert.equal(answer.structuredContent.refreshed, true);
  assert.deepEqual(writes(host), [{ ref: 'note.md', text: 'Buy milk\nCall the plumber', expectedVersion: sha256Version('Buy milk') }]);
  assert.equal(host.disk.get('note.md'), 'Buy milk\nCall the plumber');
  assert.equal(screen.text.value, 'Buy milk\nCall the plumber');
  assert.equal(screen.message.textContent, 'AI added a line.');
  assert.equal(screen.message.className, 'agent');
  assert.match(latest(context), /Call the plumber/u);
  assert.equal(host.calls.at(-1).name, 'crewx_files_read', 'the screen read the document again after the write');

  const reopened = await openNote({ files: Object.fromEntries(host.disk) });
  assert.equal(reopened.screen.text.value, 'Buy milk\nCall the plumber');
});

test('an empty note takes the line alone and creates the file with expectedVersion null', async () => {
  const { host, pad } = await openNote();
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'first line' } });
  assert.equal(answer.isError, false);
  assert.deepEqual(writes(host), [{ ref: 'note.md', text: 'first line', expectedVersion: null }]);
  assert.equal(host.disk.get('note.md'), 'first line');
});

test('a note that already ends with a newline gets exactly one more', () => {
  assert.equal(appendNoteLine('a\n', 'b'), 'a\nb');
  assert.equal(appendNoteLine('a', 'b'), 'a\nb');
  assert.equal(appendNoteLine('', 'b'), 'b');
});

test('a change elsewhere refuses the append, writes nothing and keeps the editor text', async () => {
  const { host, screen, pad } = await openNote({ files: { 'note.md': 'v1' } });
  host.disk.set('note.md', 'v2 written elsewhere');
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'agent line' } });
  assert.equal(answer.isError, true);
  assert.equal(answer.structuredContent.code, 'DOCUMENT_CHANGED');
  assert.deepEqual(writes(host), [{ ref: 'note.md', text: 'v1\nagent line', expectedVersion: sha256Version('v1') }]);
  assert.equal(host.disk.get('note.md'), 'v2 written elsewhere', 'the other change was not overwritten');
  assert.equal(screen.text.value, 'v1', 'the editor keeps what it showed');
  assert.match(screen.message.textContent, /Changed elsewhere/u);
  assert.equal(host.calls.at(-1).name, 'crewx_files_read', 'the newer version was read');
});

test('without the file tools the App tool is not listed and a call says why, with no file call', async () => {
  const { host, pad } = await openNote({ files: { 'note.md': 'v1' }, tools: [] });
  assert.deepEqual(pad.listAgentTools(), []);
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'agent line' } });
  assert.equal(answer.isError, true);
  assert.equal(answer.structuredContent.code, 'FILES_UNAVAILABLE');
  assert.deepEqual(host.calls, []);
});

test('a call before the screen starts is refused, not run', async () => {
  const screen = fakeScreen();
  const host = fakeHost({ files: { 'note.md': 'v1' } });
  const pad = createNoteScreen({ callTool: host.callTool, screen });
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'x' } });
  assert.equal(answer.structuredContent.code, 'NOT_READY');
  assert.deepEqual(host.calls, []);
});

test('validateAppendLine trims the line and keeps non-English text whole', () => {
  assert.deepEqual(validateAppendLine({ text: '  도하 note 😀  ' }), { ok: true, line: '도하 note 😀' });
  assert.deepEqual(validateAppendLine({ text: 'x'.repeat(AGENT_LINE_MAX_CHARS) }).ok, true);
});

test('an append in flight keeps text the person starts typing during the write', async () => {
  const { callTool, disk } = fakeHost({ files: { 'note.md': 'v1' } });
  const screen = fakeScreen();
  const pad = createNoteScreen({
    screen,
    async callTool(name, args) {
      if (name === 'crewx_files_write') screen.text.value = 'my new draft';
      return callTool(name, args);
    },
  });
  await pad.start({ tools: FILE_TOOLS });
  const answer = await pad.callAgentTool({ name: 'append_line', arguments: { text: 'agent line' } });
  assert.equal(answer.structuredContent.outcome, 'succeeded');
  assert.equal(disk.get('note.md'), 'v1\nagent line');
  assert.equal(screen.text.value, 'my new draft');
});
