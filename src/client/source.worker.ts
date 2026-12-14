import { localSymbols } from "./local-symbols";
import type { TextDocumentItem } from "vscode-languageserver-protocol/browser.js";
import {
  BrowserMessageReader,
  BrowserMessageWriter,
  createProtocolConnection,
  InitializeRequest,
  DidOpenTextDocumentNotification,
  DidCloseTextDocumentNotification,
  HoverRequest,
  DefinitionRequest,
  TextDocumentSyncKind,
} from "vscode-languageserver-protocol/browser.js";

const port = self as unknown as Worker;
const connection = createProtocolConnection(new BrowserMessageReader(port), new BrowserMessageWriter(port));
async function open(item: TextDocumentItem) {
  if (!["typescript", "javascript", "tsx", "jsx"].includes(item.languageId)) return localSymbols(item);
  const [{ analyze }, core, collections] = await Promise.all([
    import("./analyze"),
    import("typescript-service/lib/lib.es5.d.ts?raw"),
    import("typescript-service/lib/lib.es2015.collection.d.ts?raw"),
  ]);
  return analyze(new URL(item.uri).pathname, item.text, core.default + "\n" + collections.default);
}
let active: ReturnType<typeof open> | undefined;
connection.onRequest(
  InitializeRequest.type,
  () =>
    ({
      capabilities: {
        textDocumentSync: { openClose: true, change: TextDocumentSyncKind.None },
        hoverProvider: true,
        definitionProvider: true,
      },
    }) as const,
);
connection.onNotification(DidOpenTextDocumentNotification.type, ({ textDocument }) => {
  active = open(textDocument);
});
connection.onNotification(DidCloseTextDocumentNotification.type, () => {
  void active?.then(
    (service) => service.dispose(),
    () => {},
  );
  active = undefined;
});
connection.onRequest(HoverRequest.type, async (params) => (await active)?.hover(params) ?? null);
connection.onRequest(DefinitionRequest.type, async (params) => (await active)?.definition(params) ?? null);
connection.listen();
