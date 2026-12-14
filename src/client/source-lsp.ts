import {
  BrowserMessageReader,
  BrowserMessageWriter,
  createProtocolConnection,
  InitializeRequest,
  InitializedNotification,
  DidOpenTextDocumentNotification,
  DidCloseTextDocumentNotification,
  HoverRequest,
  DefinitionRequest,
  type Position,
} from "vscode-languageserver-protocol/browser.js";

async function start() {
  const worker = new Worker(new URL("./source.worker.ts", import.meta.url), { type: "module" });
  const client = createProtocolConnection(new BrowserMessageReader(worker), new BrowserMessageWriter(worker));
  worker.onerror = () => client.dispose();
  client.listen();
  await client.sendRequest(InitializeRequest.type, { processId: null, rootUri: null, capabilities: {} });
  await client.sendNotification(InitializedNotification.type, {});
  return client;
}
let ready: ReturnType<typeof start> | undefined;
let opened: { uri: string; text: string } | undefined;

export async function inspect(text: string, languageId: string, extension: string, position: Position) {
  const client = await (ready ??= start());
  const uri = "file:///citation." + extension;
  const textDocument = { uri };
  if (opened?.text !== text || opened.uri !== uri) {
    if (opened)
      void client.sendNotification(DidCloseTextDocumentNotification.type, { textDocument: { uri: opened.uri } });
    void client.sendNotification(DidOpenTextDocumentNotification.type, {
      textDocument: { uri, text, languageId, version: 1 },
    });
    opened = { uri, text };
  }
  const [hover, def] = await Promise.all([
    client.sendRequest(HoverRequest.type, { textDocument, position }),
    client.sendRequest(DefinitionRequest.type, { textDocument, position }),
  ]);
  const contents = hover?.contents;
  return {
    label: contents && typeof contents === "object" && "value" in contents ? contents.value : undefined,
    line: def && !Array.isArray(def) && def.uri === uri ? def.range.start.line : undefined,
  };
}
