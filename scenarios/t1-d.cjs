"use strict";
// Reader D: was not at the meeting. It knows relays and a topic, collects what it finds and reads it.
//   configuration, as JSON in argv[2]: { relays, topic, bundles }
const { Relays, swm } = require("../clients/js/client.cjs");
const fs = require("node:fs"), path = require("node:path");
const { relays, topic, bundles = [] } = JSON.parse(process.argv[2]);

(async () => {
  const net = new Relays(relays), connected = await net.open(), dir = path.join(__dirname, "../assets/erc-8589/methods"), found = [];
  const methods = new Map(fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))).map((m) => [swm.methodIdOf(m), m]));
  const notices = new Map((await net.fetch({ kinds: [swm.KIND.NOTICE], "#t": [topic] })).map(({ event }) => [event.id, event]));
  for (const notice of notices.values()) {
    const events = [notice], received = {};
    for (const { event, url } of await net.fetch({ "#E": [notice.id] })) { events.push(event); received[event.id] = [...new Set([...(received[event.id] || []), url])]; }
    for (const f of bundles) if (fs.existsSync(f)) for (const e of JSON.parse(fs.readFileSync(f, "utf8")).events) events.push(e);
    const method = methods.get((notice.tags[0] || [])[2]) || null, asOf = Math.floor(Date.now() / 1000), one = [...new Map(events.map((e) => [e.id, e])).values()];
    found.push({ bundle: { swarmMeetingBundle: "1", meeting: notice.id, method, events: one, blobs: {} }, asOf, copies: events.length, reading: swm.read({ meeting: notice.id, events, asOf, method }) });
  }
  console.log(JSON.stringify({ connected, found }));
  net.close();
  process.exit(0);
})();
