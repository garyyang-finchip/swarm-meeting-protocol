"use strict";
// A small open environment in the document format of ERC-8584 (transport https-json, version 1). One of its places is
// a notice board, whose onward links lead to the meetings that are open on the relays at that moment.
//   node scenarios/environment.cjs <port> <relay> [<relay> ...]
const http = require("node:http");
const { Relays, swm } = require("../clients/js/client.cjs");

const [port, ...urls] = process.argv.slice(2);
const ENV = { chainId: "31337", resolver: "0x" + "00".repeat(19) + "01", environmentId: "0x" + "00".repeat(31) + "01" };
const places = { // where one can walk, apart from the board
  square: ["harbour", "library", "workshop", "garden"], harbour: ["square", "warehouse"], warehouse: ["harbour", "workshop"], library: ["square", "archive", "reading-room"],
  "reading-room": ["library", "notice-board"], archive: ["library"], workshop: ["square", "warehouse", "notice-board"], garden: ["square"],
};
const relays = new Relays(urls);

async function openMeetings() {
  const seen = new Map();
  for (const { event } of await relays.fetch({ kinds: [swm.KIND.NOTICE], limit: 50 })) {
    const closes = event.tags.find((t) => t[0] === "closes");
    if (swm.isValidEvent(event) && closes && Number(closes[1]) > Date.now() / 1000) seen.set(event.id, event);
  }
  return seen;
}
const link = (to) => ({ rel: "related", to: { localId: to }, origin: "native" });

http.createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname), base = { arw: "1", status: "OK", environment: ENV };
  const reply = (body) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (path === "/entry") return reply({ ...base, view: { id: "v1", selection: "sample", coverage: "sample" }, places: [{ localId: "square" }, { localId: "harbour" }, { localId: "garden" }] });
  const id = path.replace("/place/", ""), answer = (observation, links) => reply({ ...base, place: { localId: id }, observation, exits: { view: { id: "v" + Date.now(), coverage: "complete" }, links } });
  if (places[id]) return answer({ visibility: "full", content: [{ mediaType: "text/plain", data: "This is the " + id.replace("-", " ") + "." }] }, places[id].map(link));
  const open = await openMeetings();
  if (id === "notice-board") return answer({ visibility: "summary", summary: "Notices of open meetings.", body: "open" }, [...[...open.keys()].map((k) => link("notice-" + k)), link("workshop"), link("reading-room")]);
  const notice = open.get(id.replace("notice-", ""));
  if (notice) return answer({ visibility: "full", content: [{ mediaType: "application/json", data: JSON.stringify(notice) }] }, [link("notice-board")]);
  reply({ ...base, status: "NOT_FOUND" });
}).listen(Number(port), "127.0.0.1", async () => { await relays.open(); console.log("environment on " + port); });
