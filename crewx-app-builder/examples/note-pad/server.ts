import { AppError, CrewXApp, Tool } from '@crewx/sdk/app';

// server.ts is optional. This App keeps one computation here and no storage: the note itself is a document, which the
// screen reads and writes with the host's file tools (crewx_files_read and crewx_files_write). So the screen also opens,
// reads and saves where server.ts does not run, such as the phone, which keeps its own copy of the file. Nothing in this
// file touches a file.

export default class NotePad extends CrewXApp {
  // Read once: `crewx app build` creates manifest.json from this when the file is missing.
  static definition = {
    manifestVersion: 2, pluginId: 'note-pad', definitionId: 'note-pad', version: 1,
    name: 'Note pad', description: 'Shared note kept in the document docs/apps/note-pad/note.md: read it, add to it or rewrite it. The person edits it on screen.',
    entry: 'ui/index.html', surfaces: ['inline', 'panel'], size: { height: 420 }, stateProjection: { allow: [] },
  } as const;

  // The text comes as base64url chunks: CrewX refuses a plain string that starts with "/" or contains "<b>".
  @Tool({
    name: 'stats', description: 'Count the words and characters of the note text, sent as base64url chunks.', capability: 'note.read', mutation: false,
    inputSchema: {
      type: 'object',
      properties: { chunks: { type: 'array', maxItems: 16, items: { type: 'string', maxLength: 4096 } } },
      required: ['chunks'], additionalProperties: false,
    },
    resultProjection: { allow: ['words', 'characters'] },
  })
  stats({ chunks }: { chunks: string[] }) {
    if (!Array.isArray(chunks) || chunks.some((chunk) => typeof chunk !== 'string')) throw new AppError('CHUNKS_INVALID', null, { outcome: 'rejected' });
    const text = Buffer.from(chunks.join(''), 'base64url').toString('utf8');
    return {
      words: text.split(/\s+/u).filter(Boolean).length,
      characters: [...text].length,
    };
  }
}
