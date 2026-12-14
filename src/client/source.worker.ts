import { analyze } from "./analyze";
import core from "typescript-service/lib/lib.es5.d.ts?raw";
import collections from "typescript-service/lib/lib.es2015.collection.d.ts?raw";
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
let active: ReturnType<typeof analyze> | undefined;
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
  active = analyze(new URL(textDocument.uri).pathname, textDocument.text, core + "\n" + collections);
});
connection.onNotification(DidCloseTextDocumentNotification.type, () => {
  active?.dispose();
  active = undefined;
});
connection.onRequest(HoverRequest.type, (params) => active?.hover(params) ?? null);
connection.onRequest(DefinitionRequest.type, (params) => active?.definition(params) ?? null);
connection.listen();
