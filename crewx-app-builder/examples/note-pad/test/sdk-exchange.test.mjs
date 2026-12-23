import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { LATEST_PROTOCOL_VERSION, McpUiInitializeRequestSchema, McpUiUpdateModelContextRequestSchema } from '@modelcontextprotocol/ext-apps';
import { Protocol } from '@modelcontextprotocol/sdk/shared/protocol.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CallToolRequestSchema, CallToolResultSchema, ListToolsRequestSchema, ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { openNoteApp } from '../ui/app.js';

// The real SDK on both sides, over the SDK's in-memory transport: the App's `tools: {}` capability, its
// `onlisttools`/`oncalltool` handlers, the host's `tools/list` and `tools/call`, and a file tool answered by the host.
// Uses the production note-pad startup and a test host for the file and context requests.
const FILE_TOOLS = [
  { name: 'crewx_files_list', description: 'List files.', inputSchema: { type: 'object', properties: { prefix: {}, after: {} } } },
  { name: 'crewx_files_read', description: 'Read a file.', inputSchema: { type: 'object', properties: { ref: {} }, required: ['ref'] } },
  { name: 'crewx_files_write', description: 'Write a file.', inputSchema: { type: 'object', properties: { ref: {}, text: {}, expectedVersion: {} } } },
];
const sha256Version = (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
const failure = (code, message) => ({ isError: true, content: [{ type: 'text', text: `${code}: ${message}` }], structuredContent: { error: { code, message } } });

class FakeHost extends Protocol {
  assertCapabilityForMethod() {}
  assertNotificationCapability() {}
  assertRequestHandlerCapability() {}
}

function fakeScreen() {
  const element = (disabled = false) => ({ value: '', textContent: '', className: '', disabled, readOnly: false, listeners: {}, addEventListener(type, handler) { this.listeners[type] = handler; } });
  return { text: element(true), save: element(true), reload: element(true), message: element(), file: element(), stats: element() };
}

async function exchange({ disk = new Map([['note.md', 'v1']]) } = {}) {
  const updates = [];
  const fileCalls = [];
  const host = new FakeHost();
  let appCapabilities;
  host.setRequestHandler(McpUiInitializeRequestSchema, async ({ params }) => {
    appCapabilities = params.appCapabilities;
    return {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      hostInfo: { name: 'CrewX test host', version: '1.0.0' },
      hostCapabilities: { serverTools: {}, updateModelContext: { text: {} } },
      hostContext: { platform: 'mobile', locale: 'en', theme: 'light' },
    };
  });
  host.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: FILE_TOOLS }));
  host.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    fileCalls.push({ name, args });
    if (name === 'crewx_files_read') {
      if (!disk.has(args.ref)) return failure('FILE_NOT_FOUND', 'No such file.');
      const text = disk.get(args.ref);
      return { content: [], structuredContent: { ref: args.ref, text, version: sha256Version(text) } };
    }
    if (name === 'crewx_files_write') {
      const current = disk.has(args.ref) ? sha256Version(disk.get(args.ref)) : null;
      if (current !== args.expectedVersion) return failure('DOCUMENT_CHANGED', 'The file is not at the expected version.');
      disk.set(args.ref, args.text);
      return { content: [], structuredContent: { ref: args.ref, version: sha256Version(args.text) } };
    }
    return failure('MCP_APP_TOOL_UNKNOWN', `${name} is not a server tool here.`);
  });
  host.setRequestHandler(McpUiUpdateModelContextRequestSchema, async (request) => { updates.push(request.params); return {}; });

  const [hostTransport, appTransport] = InMemoryTransport.createLinkedPair();
  await host.connect(hostTransport);

  const screen = fakeScreen();
  const app = await openNoteApp(screen, appTransport);

  return { host, app, screen, disk, updates, fileCalls, appCapabilities };
}

test('the real SDK lists the App tool and calls it, and the edit lands through the host file tools', async () => {
  const { host, app, screen, disk, updates, appCapabilities } = await exchange({
    disk: new Map([['note.md', 'Buy milk']]),
  });
  try {
    assert.deepEqual(appCapabilities.tools, {});
    const listed = await host.request({ method: 'tools/list', params: {} }, ListToolsResultSchema);
    assert.equal(listed.tools.length, 1);
    assert.equal(listed.tools[0].name, 'append_line');
    assert.deepEqual(listed.tools[0]._meta, { 'dev.crewx/agent': { v: 1, ask: 'always' } });
    assert.equal(listed.tools[0].inputSchema.type, 'object');
    assert.equal(listed.tools[0].inputSchema.additionalProperties, false);

    const result = await host.request({
      method: 'tools/call',
      params: { name: 'append_line', arguments: { text: 'Call the plumber' } },
    }, CallToolResultSchema);
    assert.equal(result.isError, false);
    assert.equal(result.structuredContent.outcome, 'succeeded');
    assert.deepEqual(result.content, [{ type: 'text', text: 'Added a line to the note.' }]);
    assert.equal(result.structuredContent.refreshed, true);
    assert.equal(disk.get('note.md'), 'Buy milk\nCall the plumber');
    assert.equal(screen.text.value, 'Buy milk\nCall the plumber');
    assert.equal(screen.message.textContent, 'AI added a line.');

    assert.match(updates.at(-1).content.map((block) => block.text).join(' '), /Buy milk\nCall the plumber/u);

    const reopened = await exchange({ disk });
    try {
      assert.equal(reopened.screen.text.value, 'Buy milk\nCall the plumber');
    } finally {
      await reopened.app.close();
    }
  } finally {
    await app.close();
  }
});

test('the real SDK carries a schema rejection back as a structured refusal, with nothing written', async () => {
  const { host, app, disk, fileCalls } = await exchange();
  try {
    for (const [argumentsValue, code] of [
      [{ text: 42 }, 'ARGUMENTS_INVALID'],
      [{ text: 'x', extra: 'y' }, 'ARGUMENTS_INVALID'],
      [{ text: 'one\ntwo' }, 'LINE_NOT_ONE_LINE'],
      [{ text: 'x'.repeat(501) }, 'LINE_TOO_LONG'],
    ]) {
      const result = await host.request({
        method: 'tools/call',
        params: { name: 'append_line', arguments: argumentsValue },
      }, CallToolResultSchema);
      assert.equal(result.isError, true);
      assert.equal(result.structuredContent.outcome, 'rejected');
      assert.equal(result.structuredContent.code, code);
      assert.ok(result.content.some((block) => block.type === 'text'));
    }
    const unknown = await host.request({ method: 'tools/call', params: { name: 'other', arguments: {} } }, CallToolResultSchema);
    assert.equal(unknown.structuredContent.code, 'TOOL_UNKNOWN');
    assert.equal(disk.get('note.md'), 'v1');
    assert.deepEqual(fileCalls.filter((call) => call.name === 'crewx_files_write'), []);
  } finally {
    await app.close();
  }
});

test('a draft the person typed is kept when the real SDK carries the App call', async () => {
  const { host, app, screen, disk, fileCalls } = await exchange();
  try {
    screen.text.value = 'my unsaved draft';
    const result = await host.request({
      method: 'tools/call',
      params: { name: 'append_line', arguments: { text: 'agent line' } },
    }, CallToolResultSchema);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.code, 'DRAFT_PENDING');
    assert.equal(disk.get('note.md'), 'v1');
    assert.equal(screen.text.value, 'my unsaved draft');
    assert.deepEqual(fileCalls.filter((call) => call.name === 'crewx_files_write'), []);
  } finally {
    await app.close();
  }
});
