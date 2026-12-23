import { App } from '@modelcontextprotocol/ext-apps';
import { ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { createNoteScreen, DOCUMENT_CHANGED } from './note-screen.js';

export async function openNoteApp(elements, transport) {
  // A host that supports App tools can discover them. Older hosts still open, read and save normally.
  const app = new App({ name: 'Note pad', version: '1.0.0' }, { tools: {} }, { autoResize: !transport });
  const screen = createNoteScreen({
    callTool: (name, args) => app.callServerTool({ name, arguments: args }),
    screen: elements,
    host: app,
  });

  // Register App tools and the host's document-change notice before connecting.
  app.onlisttools = async () => ({ tools: screen.listAgentTools() });
  app.oncalltool = async (params) => screen.callAgentTool(params);
  app.fallbackNotificationHandler = async (notification) => {
    if (notification.method === DOCUMENT_CHANGED) await screen.documentChanged(notification.params);
  };

  await app.connect(transport);
  const { tools } = await app.request({ method: 'tools/list', params: {} }, ListToolsResultSchema);
  await screen.start({ hostRef: app.getHostContext()?.['dev.crewx']?.ref, tools });
  return app;
}

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  openNoteApp({ text: $('text'), save: $('save'), reload: $('reload'), message: $('message'), file: $('file'), stats: $('stats') })
    .catch((error) => {
      $('message').textContent = `Couldn’t connect to CrewX: ${error.message}`;
      $('message').className = 'error';
    });
}
