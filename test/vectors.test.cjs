"use strict";
const { expect } = require("chai");
const fs = require("node:fs"), path = require("node:path"), nostr = require("nostr-tools/pure");
const { swm } = require("./room.cjs");
const schemas = require("./schemas.cjs");
const assets = path.join(__dirname, "../assets/erc-8589");
const vectors = (n) => JSON.parse(fs.readFileSync(path.join(assets, "vectors", n + ".json"), "utf8"));

/** Checks an inclusion proof as section 2.1.3.2 of RFC 9162 describes it, apart from the code that made it. */
function proves(root, leaf, index, size, proof) {
  if (index >= size) return false;
  let fn = index, sn = size - 1, r = swm.sha256(Buffer.from([0]), leaf);
  for (const p of proof.map(swm.unhex)) {
    if (sn === 0) return false;
    if (fn % 2 === 1 || fn === sn) { r = swm.sha256(Buffer.from([1]), p, r); while (fn % 2 === 0 && fn !== 0) { fn >>= 1; sn >>= 1; } } else r = swm.sha256(Buffer.from([1]), r, p);
    fn >>= 1; sn >>= 1;
  }
  return sn === 0 && swm.hex(r) === root;
}

describe("vectors, JavaScript reader", () => {
  const events = vectors("events"), roots = vectors("roots"), readings = vectors("readings");

  it("accepts and reproduces the valid events, as does nostr-tools", () => {
    const text = events.description.match(/'([^']*)A'/)[1], privateKeys = {};
    for (const [n, k] of Object.entries(events.keys)) { const made = swm.hex(swm.sha256(text + n)); expect(swm.publicKeyOf(made), n).to.equal(k.public); privateKeys[k.public] = made; }
    for (const { name, event, serialized } of events.valid) {
      expect(swm.serialize(event), name).to.equal(serialized);
      expect(swm.isValidEvent(event), name).to.equal(true);
      expect(nostr.verifyEvent(structuredClone(event)), name).to.equal(true);
      expect(swm.signEvent(event, privateKeys[event.pubkey], Buffer.alloc(32)), name).to.deep.equal(event);
    }
    expect(new Set(events.valid.map((v) => v.event.kind))).to.deep.equal(new Set([9910, 1111, 9911, 9912, 9913, 9914]));
  });
  it("rejects the invalid events", () => { for (const { name, event } of events.invalid) expect(swm.isValidEvent(event), name).to.equal(false); });
  it("computes the roots and proofs", () => {
    for (const l of roots.lists) {
      const ids = l.events.map((e) => e.id), content = swm.contentLeaves(ids), evidence = swm.evidenceLeaves(l.events);
      expect(swm.contentRoot(ids)).to.equal(l.contentRoot);
      expect(swm.evidenceRoot(l.events)).to.equal(l.evidenceRoot);
      for (const p of l.proofs) {
        expect(proves(l.contentRoot, content[p.index], p.index, ids.length, p.content)).to.equal(true);
        expect(proves(l.evidenceRoot, evidence[p.index], p.index, ids.length, p.evidence)).to.equal(true);
        // the leaf of the content root does not pass for one of the evidence root, nor does a neighbour's leaf
        expect(proves(l.evidenceRoot, content[p.index], p.index, ids.length, p.evidence)).to.equal(false);
        if (ids.length > 1) expect(proves(l.evidenceRoot, evidence[(p.index + 1) % ids.length], p.index, ids.length, p.evidence)).to.equal(false);
      }
    }
  });
  for (const c of readings.cases) {
    it(`reads "${c.meeting}": ${c.name}`, () => {
      const m = readings.meetings[c.meeting], list = (c.events || m.events.map((_, i) => i)).map((i) => m.events[i]);
      const input = { meeting: m.meeting, asOf: c.asOf, method: c.method === undefined ? m.method : c.method, blobs: c.blobs || m.blobs, anchors: c.anchors || [] };
      expect(swm.read({ ...input, events: list })).to.deep.equal(c.reading);
      expect(swm.read({ ...input, events: [...list, ...list].reverse() }), "order and repetition").to.deep.equal(c.reading);
      expect(schemas.reading(c.reading), JSON.stringify(schemas.reading.errors)).to.equal(true);
      expect(schemas.bundle({ swarmMeetingBundle: "1", ...m }), JSON.stringify(schemas.bundle.errors)).to.equal(c.reading.method !== "invalid");
    });
  }
  it("reads the 64 combinations of three seats", () => {
    const t = readings.threeSeats, m = readings.meetings[t.meeting], names = ["support", "oppose", "abstain"], seats = m.events[2].tags.filter((x) => x[0] === "seat").map((x) => x[1]);
    let quiet = 0, silent = 0, unsupported = 0, unanimous = 0;
    expect(t.rows.length).to.equal(64);
    for (const row of t.rows) {
      const list = [0, 1, 2, ...row.slice(0, 3).flatMap((s, i) => (s === "unseen" ? [] : [3 + 3 * i + names.indexOf(s)]))].map((i) => m.events[i]);
      const [open, closed] = t.asOf.map((asOf) => swm.read({ meeting: m.meeting, method: m.method, events: list, asOf }));
      const x = open.scopes[t.scope];
      expect([...seats.map((k) => x.seats[k]), x.for, x.against, x.settled, x.open, x.result, closed.scopes[t.scope].result, swm.hex(swm.sha256(swm.canonical(closed)))]).to.deep.equal(row);
      // the rule in words: two of three supporting seats are enough, whatever the third one does
      const yes = row.slice(0, 3).filter((s) => s === "support").length, unseen = row.slice(0, 3).filter((s) => s === "unseen").length;
      expect(x.result).to.equal(yes >= 2 ? "satisfied" : yes + unseen < 2 ? "not-satisfied" : "collecting");
      if (!row.slice(0, 3).includes("oppose")) { quiet++; silent += unseen > 0; unsupported += yes === 0; unanimous += yes === 3; }
    }
    expect([quiet, silent, unsupported, unanimous]).to.deep.equal([27, 19, 8, 1]);
    expect(t.counts).to.deep.equal({ noObjectionSeen: 27, ofThoseSomebodySilent: 19, ofThoseNobodySupports: 8, ofThoseAllSupport: 1 });
  });
  it("accepts the example methods, and only what the schema of methods accepts", () => {
    for (const f of fs.readdirSync(path.join(assets, "methods"))) {
      const m = JSON.parse(fs.readFileSync(path.join(assets, "methods", f), "utf8"));
      expect(swm.isValidMethod(m), f).to.equal(true);
      expect(schemas.method(m), f).to.equal(true);
      expect(m.name + ".json").to.equal(f);
    }
  });
});
