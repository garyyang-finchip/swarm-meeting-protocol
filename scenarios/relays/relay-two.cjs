// Relay two: a small server around the third-party packages @nostr-relay/core, validator and event-repository-sqlite.
const { WebSocketServer } = require("ws");
const { NostrRelay } = require("@nostr-relay/core");
const { Validator } = require("@nostr-relay/validator");
const { EventRepositorySqlite } = require("@nostr-relay/event-repository-sqlite");
const port = Number(process.argv[2] || 7448), db = process.argv[3] || ":memory:";
(async () => {
  const repo = new EventRepositorySqlite(db);
  if (repo.init) await repo.init();
  const relay = new NostrRelay(repo);
  const validator = new Validator();
  const wss = new WebSocketServer({ port, host: "127.0.0.1" });
  wss.on("connection", (ws) => {
    relay.handleConnection(ws);
    ws.on("message", async (data) => {
      try { await relay.handleMessage(ws, await validator.validateIncomingMessage(data)); }
      catch (e) { ws.send(JSON.stringify(["NOTICE", String(e.message || e).slice(0, 200)])); }
    });
    ws.on("close", () => relay.handleDisconnect(ws));
    ws.on("error", () => {});
  });
  console.log("js relay on " + port);
})();
