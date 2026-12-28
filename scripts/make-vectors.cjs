"use strict";
// Writes assets/erc-8589/vectors/{events,roots,readings}.json. Every value is reproducible: keys, times and
// signatures are fixed. registry.json is written by make-registry-vectors.cjs, because it needs a chain.
const fs = require("node:fs"), path = require("node:path");
const { Room, secretOf, swm } = require("../test/room.cjs");

const OUT = path.join(__dirname, "../assets/erc-8589/vectors");
const methodFile = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/erc-8589/methods", n + ".json"), "utf8"));
const OPEN = methodFile("open-discussion"), CONVENER = methodFile("seats-by-convener"), WITNESS = methodFile("seats-with-witness");
const write = (name, value) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), value); console.log(name, value.length, "bytes"); };
// one line per event, case or proof keeps the files readable and small
const lines = (list, indent) => list.map((x) => indent + JSON.stringify(x)).join(",\n");

// ----- events.json

function events() {
  const room = new Room(), valid = [];
  const keep = (name, e) => { valid.push({ name, event: e, serialized: swm.serialize(e) }); return e; };
  const step = () => { room.now += 30; };
  keep("notice", room.notice("A", { method: CONVENER, title: "Does the retrieval skill fail on long tables under model M2?", topics: ["agent-skills", "evaluation"], content: "I saw 6 failures in 40 runs with tables of more than 200 rows. Who has other data?",
    tags: [["min", "2"], ["i", "https://example.com/skills/retrieval/1.4.2"], ["effort", "tokens", "20000"], ["uses", "record", "share", "quote"], ["output", "a cause, or a test that would show it"], ["p", room.key("C"), "wss://relay.example", "invited"]] }));
  step(); const evidence = keep("statement: evidence", room.say("B", "evidence", "120 runs, 17 failures, all with merged cells.", { tags: [["url", "https://example.com/runs.csv"], ["x", swm.hex(swm.sha256("runs.csv"))]] }));
  step(); const proposal = keep("statement: proposal", room.say("C", "proposal", "Split tables at merged cells before retrieval, as a pilot in one repository.", { to: evidence, seen: [evidence] }));
  step(); keep("statement: objection", room.say("A", "objection", "Splitting loses the header row.", { to: proposal, seen: [proposal] }));
  step(); const amendment = keep("statement: amendment", room.say("C", "amendment", "Split tables at merged cells before retrieval and repeat the header row, as a pilot in one repository.", { to: proposal, seen: [room.last.get(room.key("A"))], tags: [["amends", proposal.id]] }));
  step(); const action = keep("statement: action", room.say("B", "action", "Run the 120 cases again with the amended split and publish the results.", { to: amendment, seen: [amendment] }));
  step(); const scope = keep("scope", room.scope("A", amendment, "two-seats", ["A", "B", "C"], { seen: [amendment, action] }));
  step(); const a1 = keep("response: position in a scope", room.respond("B", [["stance", amendment, "support", scope]], { seen: [scope] }));
  step(); const a2 = keep("response: two answers", room.respond("C", [["stance", amendment, "support", scope], ["undertake", action, "accept"]], { seen: [a1] }));
  step(); const record = keep("record", room.record("B", room.events, { seen: [a2] }));
  step(); const minutes = keep("minutes", room.minutes("B", record, "Failures come from merged cells. A pilot with split tables is supported by B and C.", [["evidence", "17 of 120 runs failed, all with merged cells.", evidence], ["objection", "A: splitting loses the header row.", valid[3].event], ["agreement", "B and C support the amended pilot.", a1, a2], ["action", "C will run the cases again.", action, a2]]));
  step(); const confirm = keep("response: confirmations", room.respond("A", [["record", record, "confirm"], ["minutes", minutes, "confirm"]], { seen: [minutes] }));
  step(); keep("record: external list", room.record("C", [...room.events], { previous: [record], seen: [confirm], external: true }));
  step(); keep("statement: characters that need care", room.say("B", "statement", 'quote " backslash \\ slash / tab \t newline \n return \r backspace \b form feed \f delete \u007f line separator \u2028 paragraph separator \u2029 non-breaking \u00a0 accent e\u0301 Greek \u03c3\u03cd\u03bd\u03bf\u03b4\u03bf\u03c2 Hindi \u0938\u092d\u093e emoji \u{1F41D} last \u{10FFFF}', { tags: [["\u00e9", "\u0000".length ? "\\u0000 written out" : "", "<&>"]] }));

  const base = valid[1].event, twist = (name, change) => ({ name, event: { ...structuredClone(base), ...change } });
  const signedAnyway = (name, change) => { // the signature is right, the content is not allowed
    const draft = { ...structuredClone(base), ...change }, id = swm.eventId(draft);
    return { name, event: { ...draft, id, sig: swm.hex(swm.signSchnorr(secretOf("B"), swm.unhex(id), Buffer.alloc(32))) } };
  };
  const invalid = [
    twist("changed content", { content: base.content + " " }),
    twist("identifier of another event", { id: valid[2].event.id }),
    twist("signature of another event", { sig: valid[2].event.sig }),
    twist("key of another signer", { pubkey: valid[2].event.pubkey }),
    twist("uppercase identifier", { id: base.id.toUpperCase() }),
    twist("changed order of tags", { tags: [...base.tags].reverse() }),
    twist("time as a string", { created_at: String(base.created_at) }),
    twist("no signature", { sig: undefined }),
    signedAnyway("character U+0000 in the content", { content: "a\u0000b" }),
    signedAnyway("character U+001B in a tag", { tags: [...base.tags, ["note", "\u001b[1m"]] }),
    signedAnyway("unpaired surrogate", { content: "a\ud800b" }),
    signedAnyway("empty tag", { tags: [...base.tags, []] }),
    signedAnyway("number in a tag", { tags: [...base.tags, ["n", 1]] }),
    signedAnyway("kind above 65535", { kind: 65536 }),
    signedAnyway("negative time", { created_at: -1 }),
  ];
  const keys = Object.fromEntries(["A", "B", "C"].map((n) => [n, { public: room.key(n) }]));
  write("events.json", `{\n  "description": "Section 3.1. The private key of A is the SHA-256 hash of the UTF-8 text 'swarm-meeting-protocol test key: A', and so on for B and C. serialized is the text whose SHA-256 hash is the identifier. Signatures were made with 32 zero bytes of auxiliary randomness.",\n  "keys": ${JSON.stringify(keys)},\n  "valid": [\n${lines(valid, "    ")}\n  ],\n  "invalid": [\n${lines(invalid, "    ")}\n  ]\n}\n`);
}

// ----- roots.json

function roots() {
  const lists = [1, 2, 3, 4, 5, 7, 8, 13].map((n) => {
    const list = Array.from({ length: n }, (_, i) => ({ id: swm.hex(swm.sha256("id " + n + " " + i)), sig: swm.hex(swm.sha256("r " + n + " " + i)) + swm.hex(swm.sha256("s " + n + " " + i)) })).sort((a, b) => (a.id < b.id ? -1 : 1));
    const content = swm.contentLeaves(list.map((e) => e.id)), evidence = swm.evidenceLeaves(list);
    const proofs = [...new Set([0, 1, n >> 1, n - 2, n - 1].filter((i) => i >= 0 && i < n))].sort((a, b) => a - b).map((index) => ({ index, content: swm.inclusionProof(content, index), evidence: swm.inclusionProof(evidence, index) }));
    return { events: list, contentRoot: swm.contentRoot(list.map((e) => e.id)), evidenceRoot: swm.evidenceRoot(list), proofs };
  });
  write("roots.json", `{\n  "description": "Section 5.1. The identifiers and signatures are arbitrary bytes. Proofs are inclusion proofs of RFC 9162 for the leaf at the given index, counted from 0.",\n  "lists": [\n${lists.map((l) => `    {\n      "events": [\n${lines(l.events, "        ")}\n      ],\n      "contentRoot": "${l.contentRoot}",\n      "evidenceRoot": "${l.evidenceRoot}",\n      "proofs": [\n${lines(l.proofs, "        ")}\n      ]\n    }`).join(",\n")}\n  ]\n}\n`);
}

// ----- readings.json

const meetings = {}, cases = [];
function add(meeting, name, asOf, { without = [], only, anchors = [], method, blobs } = {}) {
  const room = meetings[meeting], drop = new Set(without.map((e) => e.id)), pick = only && new Set(only.map((e) => e.id));
  const index = room.events.map((e, i) => i).filter((i) => (pick ? pick.has(room.events[i].id) : !drop.has(room.events[i].id)));
  const reading = room.read(asOf, { events: index.map((i) => room.events[i]), anchors, ...(method === undefined ? {} : { method }), ...(blobs === undefined ? {} : { blobs }) });
  cases.push({ meeting, name, asOf, events: index, ...(anchors.length ? { anchors } : {}), ...(method === undefined ? {} : { method }), ...(blobs === undefined ? {} : { blobs }), reading });
  return reading;
}
const start = (name, method, notice = {}) => { const r = new Room(); meetings[name] = r; r.notice("A", { method, title: name, closes: r.now + 600, ...notice }); r.go = (n = 10) => { r.now += n; return r; }; return r; };

function readings() {
  { // 1
    const r = start("nobody replies", OPEN);
    add("nobody replies", "before the closing time", r.now + 600);
    add("nobody replies", "after the closing time", r.now + 601);
    const s = r.go().say("B", "statement", "Same here.", { seen: [] });
    add("nobody replies", "one reply is enough for a meeting", r.now + 1000);
    const t = r.go().say("B", "evidence", "Data.");
    add("nobody replies", "a missing reply leaves the question open", r.now + 1000, { only: [r.meeting] });
    const lone = start("the convener alone", OPEN, { tags: [["min", "3"]] });
    const q = lone.go().say("B", "question", "Which version?"), a = lone.go().say("A", "statement", "1.4.2", { to: q, seen: [q] });
    add("the convener alone", "two of three speakers, nothing missing", lone.now + 1000);
    add("the convener alone", "the only other statement is missing", lone.now + 1000, { without: [q] });
  }
  { // 2
    const n = "open discussion without scopes", r = start(n, OPEN);
    const b = r.go().say("B", "evidence", "It fails with merged cells."), c = r.go().say("C", "statement", "Not in my runs.", { seen: [b] });
    const p = r.go().say("B", "proposal", "Publish a joint test set.", { seen: [c] }), o = r.go().say("A", "objection", "The licence of the tables is unclear.", { to: p, seen: [p] });
    const pb = r.go().respond("B", [["stance", p, "support"]], { seen: [o] }), pc = r.go().respond("C", [["stance", p, "support"]], { seen: [o, pb] }), pa = r.go().respond("A", [["stance", p, "oppose"]], { seen: [pc] });
    const rec = r.go().record("C", [r.meeting, b, c, p, o, pb, pc, pa], { seen: [pa] });
    const m1 = r.go().minutes("C", rec, "B and C support a joint test set. A objects.", [["evidence", "Failures with merged cells.", b], ["disagreement", "C did not see them.", b, c], ["proposal", "A joint test set.", p], ["objection", "Licence unclear.", o], ["agreement", "B and C support the proposal.", pb, pc]]);
    const m2 = r.go().minutes("B", rec, "Everyone agrees.", [["agreement", "All support a joint test set."], ["note", "No further meeting planned."]], { seen: [m1] });
    r.go().respond("A", [["record", rec, "confirm"], ["minutes", m1, "confirm"], ["minutes", m2, "dispute"]], { seen: [m1, m2] });
    r.go().respond("B", [["minutes", m1, "confirm"]], { seen: [m1] });
    add(n, "two minutes of one record, one of them disputed and without sources", r.now);
  }
  { // 3
    const n = "an objection on one relay only", r = start(n, CONVENER);
    const p = r.go().say("B", "proposal", "Adopt format F."), s = r.go().scope("A", p, "two-seats", ["A", "B", "C"], { seen: [p] });
    const a = r.go().respond("A", [["stance", p, "support", s]], { seen: [p] }), b = r.go().respond("B", [["stance", p, "support", s]], { seen: [s, a] });
    const c = r.respond("C", [["stance", p, "oppose", s]], { seen: [s], content: "F has no version field." });
    const first = r.go().record("A", [r.meeting, p, s, a, b], { seen: [b] });
    add(n, "relay one", r.now, { without: [c] });
    add(n, "relay two", r.now, { only: [r.meeting, p, s, a, c] });
    add(n, "both relays", r.now);
    const second = r.go().record("C", [r.meeting, p, s, a, b, c, first], { previous: [first], seen: [first] });
    add(n, "a second record keeps the first one", r.now);
  }
  { // 4
    const n = "corrected minutes and a changed item", r = start(n, CONVENER);
    const p1 = r.go().say("A", "proposal", "Publish the test set."), p2 = r.go().say("B", "proposal", "Introduce the splitter as a pilot.", { seen: [p1] }), x = r.go().say("B", "action", "Measure the failure rate again.", { seen: [p2] });
    const s2 = r.go().scope("A", p2, "two-seats", ["A", "B", "C"], { seen: [p2, x] });
    const own = r.go().respond("B", [["stance", p2, "support", s2]], { seen: [s2] });
    const rec = r.go().record("B", [r.meeting, p1, p2, x, s2, own]), m1 = r.go().minutes("B", rec, "Publish the the test set. Pilot of the splitter.", [["proposal", "Publish the the test set.", p1], ["proposal", "Pilot.", p2]]);
    const qa = r.go().respond("A", [["minutes", m1, "confirm"], ["stance", p1, "support"], ["stance", p2, "support", s2]], { seen: [m1] });
    const qb = r.go().respond("B", [["minutes", m1, "confirm"], ["stance", p1, "support"]], { seen: [m1, qa] });
    const qc = r.go().respond("C", [["minutes", m1, "confirm"], ["stance", p1, "support"], ["stance", p2, "oppose", s2], ["undertake", x, "accept"]], { seen: [m1, qb] });
    add(n, "all confirm the minutes, C opposes the second item", r.now);
    const m2 = r.go().minutes("B", rec, "Publish the test set. Pilot of the splitter.", [["proposal", "Publish the test set.", p1], ["proposal", "Pilot.", p2]], { previous: [m1], seen: [qc] });
    add(n, "doubled word removed", r.now);
    const p3 = r.go().say("B", "amendment", "Introduce the splitter everywhere.", { to: p2, tags: [["amends", p2.id]] });
    r.go().scope("A", p3, "two-seats", ["A", "B", "C"], { seen: [p3, m2, qc] });
    add(n, "pilot changed to full introduction", r.now);
  }
  { // 6
    const n = "claimed times", r = start(n, CONVENER), p = r.go().say("B", "proposal", "P"), s = r.go().scope("A", p, "two-thirds", ["A", "B", "C", "D", "E", "F"], { closes: r.now + 100, seen: [p] }), t = r.now + 100;
    const a = r.go().respond("A", [["stance", p, "support", s]]);
    r.go().respond("A", [["stance", p, "oppose", s]], { supersedes: [a] });
    r.go().respond("B", [["stance", p, "support", s]]); r.go().respond("B", [["stance", p, "support", s]]);
    const c = r.go().respond("C", [["stance", p, "support", s]]); r.go().respond("C", [["stance", p, "withdraw", s]], { supersedes: [c] });
    r.respond("D", [["stance", p, "support", s]], { at: t }); r.respond("E", [["stance", p, "support", s]], { at: t + 1 });
    r.respond("X", [["stance", p, "support", s]]); r.respond("F", [["stance", s, "support", s]]);
    const e2 = r.respond("X", [["stance", p, "oppose"]]);
    r.now = t + 60;
    add(n, "changed, repeated, withdrawn, last-second, late, without seat, not applied", r.now);
    add(n, "while the scope is open", t);
    const f = r.respond("F", [["stance", p, "support", s]], { at: t - 1 });
    add(n, "an answer that turns up later", r.now + 1000);
  }
  { // 6
    const n = "witnessed times", r = start(n, WITNESS), p = r.go().say("B", "proposal", "P"), s = r.go().scope("B", p, "two-thirds", ["A", "B", "C"], { closes: r.now + 100, witnesses: ["W", "V"], seen: [] }), t = r.now + 100;
    const a = r.go().respond("A", [["stance", p, "support", s]]), b = r.go().respond("B", [["stance", p, "support", s]], { seen: [a] });
    const a2 = r.go().respond("A", [["stance", p, "oppose", s]], { supersedes: [a], seen: [b] }), c = r.respond("C", [["stance", p, "support", s]], { at: t - 5 });
    r.now = t + 1;
    const w = r.record("W", [r.meeting, p, s, a, b, a2], { closing: s, cutoff: t }), v = r.record("V", [r.meeting, p, s, a, b], { closing: s, cutoff: t + 1 });
    r.go();
    add(n, "while the scope is open", t);
    add(n, "two closing lists; C came too late for both", r.now);
    add(n, "one closing list is missing", r.now, { without: [w] });
    add(n, "a listed answer is missing", r.now, { without: [a2] });
    const c2 = r.record("V", [r.meeting, p, s, a, b, c], { closing: s, cutoff: t + 1, previous: [v] });
    add(n, "a witness adds what it had received", r.now);
    add(n, "nobody can tell without a method", r.now, { method: null });
  }
  { // 6
    const n = "anchored times", r = start(n, WITNESS), p = r.go().say("B", "proposal", "P"), s = r.go().scope("A", p, "two-thirds-anchored", ["A", "B", "C"], { closes: r.now + 100, seen: [p] }), t = r.now + 100;
    const a = r.go().respond("A", [["stance", p, "support", s]], { seen: [p] }), b = r.go().respond("B", [["stance", p, "support", s]], { seen: [s] });
    const rec = r.go().record("C", [r.meeting, p, s, a, b], { seen: [a, b] }), root = rec.tags.find((x) => x[0] === "roots")[2];
    r.now = t + 5;
    add(n, "without an anchor", r.now);
    add(n, "anchored in time", r.now, { anchors: [{ evidenceRoot: root, time: t }] });
    add(n, "anchored too late", r.now, { anchors: [{ evidenceRoot: root, time: t + 1 }] });
    add(n, "anchored, with a listed event missing", r.now, { anchors: [{ evidenceRoot: root, time: t }], without: [b] });
  }
  { // 7
    const n = "missing originals", r = start(n, OPEN);
    const b = r.go().say("B", "evidence", "Data."), c = r.go().say("C", "objection", "The data are from last year.", { to: b, seen: [b] }), p = r.go().say("B", "proposal", "Use them.", { seen: [c] });
    const pb = r.go().respond("B", [["stance", p, "support"]]);
    const rec = r.go().record("B", [r.meeting, b, p, pb], { external: true });
    const qa = r.go().respond("A", [["record", rec, "confirm"]], { seen: [rec, c] }), qc = r.go().respond("C", [["record", rec, "dispute"]], { omits: [c], seen: [rec] });
    add(n, "the objection is not in the record", r.now);
    add(n, "nor is it at hand", r.now, { without: [c] });
    add(n, "the proposal is not at hand", r.now, { without: [p] });
    add(n, "the external list is not at hand", r.now, { blobs: {} });
    const honest = r.go().record("A", [r.meeting, b, p, pb, rec, qa, qc], { missing: [c], previous: [rec], seen: [qc] });
    add(n, "a record that states what is missing", r.now, { without: [c] });
  }
  { // 8
    const n = "sealed first round", r = start(n, WITNESS), p = r.go().say("B", "proposal", "The failure rate will be below 5 percent."), seats = ["A", "B", "C", "D", "E", "F", "G"];
    const s = r.go().scope("A", p, "two-thirds", seats, { closes: r.now + 300, witnesses: ["W"], seen: [p], tags: [["ext", swm.SEALED, "required"]] });
    const first = { A: "oppose", B: "support", C: "support", D: "abstain" }, made = {};
    for (const k of Object.keys(first)) made[k] = r.go().commit(k, s, first[k]);
    const twice = [r.go().commit("F", s, "support"), r.go().commit("F", s, "oppose")];
    const list = r.go().record("W", [r.meeting, p, s, made.A, made.B, made.C, ...twice], { commits: s });
    r.go().reveal("F", s, list, twice[0], "support");
    for (const k of ["A", "B", "D"]) r.go().reveal(k, s, list, made[k], first[k]);
    r.go().reveal("C", s, list, made.C, "oppose");
    for (const k of ["A", "B", "C"]) r.go().respond(k, [["stance", p, "support", s]]);
    r.now += 300;
    r.record("W", r.events, { closing: s, cutoff: r.now });
    add(n, "D committed too late, C disclosed something else, E and G did neither, F committed twice", r.now);
  }
  { // 9
    const n = "invited participation", method = { ...CONVENER, name: "invited-seats", participation: "invited", scopes: "anyone", rules: [...CONVENER.rules, { ...CONVENER.rules[0], id: "two-seats-witnessed", cutoff: "witnessed" }] }, r = new Room();
    meetings[n] = r; r.go = () => { r.now += 10; return r; };
    r.notice("A", { method, title: n, closes: r.now + 600, tags: [["p", r.key("B"), "", "invited"], ["p", r.key("C"), "", "mentioned"]] });
    const b = r.go().say("B", "proposal", "P"), c = r.go().say("C", "statement", "Let me in."), s = r.go().scope("B", b, "two-seats", ["A", "D"]), s2 = r.go().scope("C", b, "two-seats", ["X", "C"]);
    r.go().respond("D", [["stance", b, "support", s]]); r.go().respond("A", [["stance", b, "support", s]]); r.go().respond("X", [["stance", b, "support", s2]]);
    const s3 = r.go().scope("B", b, "two-seats-witnessed", ["A", "D"], { witnesses: ["W"], closes: r.now + 30 }), sa = r.go().respond("A", [["stance", b, "support", s3]]), sd = r.go().respond("D", [["stance", b, "support", s3]]);
    r.now += 100; r.record("W", [r.meeting, b, s3, sa, sd], { closing: s3 }); r.record("X", [r.meeting, b]);
    add(n, "only invited keys count, with their seats and the witness that they name", r.now);
  }
  { // 10
    const n = "malformed events", r = start(n, CONVENER), K = swm.KIND, p = r.go().say("B", "proposal", "P"), good = r.go().scope("A", p, "two-seats", ["A", "B"]);
    const bad = (name, kind, tags, content = "") => r.sign(name, kind, tags, content, { keep: true });
    const root = ["E", r.meeting.id], v = ["swarm-meeting", "1"], ids = JSON.stringify([r.meeting.id, p.id].sort()), roots = ["roots", swm.contentRoot(JSON.parse(ids)), swm.evidenceRoot([r.meeting, p].sort((a, b) => (a.id < b.id ? -1 : 1))), "2"];
    r.go();
    bad("B", K.STATEMENT, [root, ["K", "9910"], ["K", "1"]]); bad("B", K.STATEMENT, [root, ["K", "9910"], ["act", "proposal"], ["act", "action"]]);
    bad("B", K.STATEMENT, [root, ["K", "9910"], ["act", "amendment"]], "no amends tag"); bad("B", K.STATEMENT, [root, ["K", "9910"], ["amends", p.id]], "not an amendment");
    bad("B", K.RESPONSE, [v, root, ["stance", p.id, "maybe"]]); bad("B", K.RESPONSE, [v, root, ["stance", p.id, "support", ""]]); bad("B", K.RESPONSE, [root, v, ["stance", p.id, "support"]]);
    bad("B", K.RESPONSE, [["swarm-meeting", "2"], root, ["stance", p.id, "support"]]); bad("B", K.RESPONSE, [v, root, ["E", p.id], ["stance", p.id, "support"]]);
    bad("A", K.SCOPE, [v, root, ["item", p.id], ["rule", "two-seats"], ["seat", r.key("A")], ["seat", r.key("A")], ["closes", String(r.now)]]); bad("A", K.SCOPE, [v, root, ["item", p.id], ["rule", "two-seats"], ["seat", r.key("A")], ["closes", "0" + r.now]]);
    bad("A", K.RECORD, [v, root, roots], ids.replace("[", "[ ") + "x"); bad("A", K.RECORD, [v, root, roots], JSON.stringify(JSON.parse(ids).reverse())); bad("A", K.RECORD, [v, root, [...roots.slice(0, 3), "3"]], ids);
    bad("A", K.RECORD, [v, root, ["roots", roots[1], roots[2], "1"]], JSON.stringify([p.id])); bad("A", K.MINUTES, [v, root, ["record", p.id]], "[]"); bad("A", K.MINUTES, [v, root, ["record", p.id]], '{"summary":"","entries":[{"type":"vote","text":"","refs":[]}]}');
    bad("B", 1, [root], "foreign: a kind that is not used in meetings"); bad("B", K.RESPONSE, [v, ["E", p.id], ["stance", p.id, "support"]], "foreign: another meeting");
    r.go().sign("A", K.RECORD, [v, root, roots, ["note", "well-formed, with white space in the list"]], ids.replace("[", "[ "));
    r.go().sign("A", K.MINUTES, [v, root, ["record", p.id]], '{"summary":"","entries":[],"more":' + "[".repeat(15) + "]".repeat(15) + "}");
    r.go().sign("A", K.MINUTES, [v, root, ["record", p.id]], '{"summary":"","entries":[],"more":' + "[".repeat(16) + "]".repeat(16) + "}");
    add(n, "17 malformed for their tags or lists, one nested too deeply, two foreign", r.now);
  }

  { // 11
    const n = "positions on certain evidence", r = start(n, CONVENER), e = r.go().say("B", "evidence", "17 of 120 runs failed."), p = r.go().say("C", "proposal", "Split tables at merged cells.", { seen: [e] });
    const one = r.go().record("B", [r.meeting, e, p]), two = r.go().record("C", [r.meeting, p], { missing: [e] });
    const s = r.go().scope("A", p, "two-seats", ["A", "B", "C", "D"], { evidence: one, seen: [one, two] });
    r.go().respond("A", [["stance", p, "support", s, one]], { tags: [["as", "eip155:1:0x00000000000000000000000000000000000000aa", "8", String(r.now + 86400), r.meeting.id, "0x"]] });
    r.go().respond("B", [["stance", p, "support", s]]); r.go().respond("C", [["stance", p, "support", s, two]]);
    const d = r.go().respond("D", [["stance", p, "support", s, one]]); r.go().respond("D", [["stance", p, "oppose", s]], { seen: [d] });
    r.go().respond("X", [["stance", p, "support", "", one]]); r.go().respond("X", [["stance", p, "oppose", "", two]]); r.go().respond("X", [["stance", p, "abstain"]]);
    add(n, "A and B count, C relies on another record, D contradicts itself; X answers outside the scope for each record", r.now);
  }
  { // 5
    const n = "a rule that one seat can block", r = start(n, CONVENER), p = r.go().say("B", "proposal", "P"), s = r.go().scope("A", p, "no-seat-against", ["A", "B", "C"], { closes: r.now + 100, seen: [p] }), s2 = r.go().scope("A", p, "two-seats", ["A", "B", "C"], { closes: r.now + 100, seen: [p] }), s4 = r.go().scope("A", p, "no-seat-against", ["A", "B", "C", "D"], { closes: r.now + 100, seen: [p], round: "four seats" }), each = (v) => [s, s2, s4].map((x) => ["stance", p, v, x]);
    r.go().respond("A", each("support")); r.go().respond("B", each("no-objection"));
    const abstains = r.go().respond("C", each("abstain")), opposes = r.respond("C", [["stance", p, "oppose", s]]);
    add(n, "enough seats, and one that could still block", r.now, { without: [abstains, opposes] });
    add(n, "the same after the closing time", r.now + 1000, { without: [abstains, opposes] });
    add(n, "the third seat abstains; the rule beside it counts support only; more than half of four seats is three", r.now, { without: [opposes] });
    add(n, "the third seat opposes", r.now, { without: [abstains] });
  }
  { // 7
    const n = "a record that gives itself away", r = start(n, OPEN), b = r.go().say("B", "objection", "This was tried last year."), c = r.go().say("C", "proposal", "Try it.");
    r.go().record("C", [r.meeting, c], { seen: [b] });
    add(n, "its signer refers to an objection that it does not list", r.now);
    add(n, "which is not at hand either", r.now, { without: [b] });
  }
  { // 7
    const n = "a confirmation taken back", r = start(n, OPEN), b = r.go().say("B", "objection", "Not again."), c = r.go().say("C", "proposal", "Again.");
    const rec = r.go().record("C", [r.meeting, c]), yes = r.go().respond("A", [["record", rec, "confirm"]], { seen: [b, rec] });
    add(n, "the confirmation refers to an objection that the record does not contain", r.now);
    r.go().respond("A", [["record", rec, "dispute"]], { supersedes: [yes], omits: [b] });
    add(n, "the signer has noticed", r.now);
  }
  { // 7
    const n = "two signatures of one event", r = start(n, OPEN), b = r.go().say("B", "evidence", "Data."), again = swm.signEvent(b, secretOf("B"), swm.sha256("another nonce")), [low, high] = [b, again].sort((p, q) => (p.sig < q.sig ? -1 : 1));
    r.events.push(again);
    r.go().record("A", [r.meeting, low]); r.go().record("C", [r.meeting, high]);
    add(n, "the reader keeps the smaller one, so one evidence root agrees and one differs", r.now);
  }
  { // 12
    const n = "why a scope has no result", rule = (id, over) => ({ id, type: "threshold", need: { seats: 2 }, counts: ["support"], blockedBy: null, revisable: false, cutoff: "claimed", ...over });
    const method = { ...CONVENER, name: "many-rules", rules: [rule("two"), rule("three", { need: { seats: 3 } }), rule("seen", { cutoff: "witnessed" }), { id: "weighted", type: "weighted", weights: [1, 0.5] }] };
    const r = start(n, method), p = r.go().say("B", "proposal", "P"), q = r.go().say("B", "statement", "S"), lost = r.go().say("C", "proposal", "Q"), open = (who, item, name, rest) => r.go().scope(who, item, name, ["A", "B"], rest);
    open("A", p, "two"); open("A", p, "none"); open("A", p, "weighted"); open("B", p, "two"); open("A", p, "three"); open("A", p, "seen"); open("A", lost, "two"); open("A", q, "two");
    open("A", p, "two", { tags: [["ext", "elsewhere/1", "required"]] }); open("A", p, "two", { tags: [["ext", "elsewhere/1", "optional"]] });
    add(n, "one scope for each reason of section 7.3 that lies in the scope", r.now, { without: [lost] });
    const o = start("a method without scopes", OPEN), z = o.go().say("B", "proposal", "P"); o.go().scope("A", z, "two-seats", ["A", "B"]);
    add("a method without scopes", "a scope is void", o.now);
    const u = start("a required extension", CONVENER, { tags: [["ext", "elsewhere/1", "required"], ["ext", "elsewhere/2", "optional"]] }), y = u.go().say("B", "proposal", "P"); u.go().scope("A", y, "two-seats", ["A", "B"]);
    add("a required extension", "that the reader does not support", u.now);
    add("a required extension", "and the method is not at hand", u.now, { method: null });
    const broken = { ...CONVENER, name: "broken", rules: [rule("two", { revisable: true })] }, i = start("a method of the wrong form", broken), w = i.go().say("B", "proposal", "P"); i.go().scope("A", w, "two", ["A", "B"]);
    add("a method of the wrong form", "revisable positions need witnesses", i.now);
  }

  // 5: three seats, one Response for every seat and position; a case takes one or none of each seat
  const table = [], r = new Room(); meetings["three seats"] = r;
  r.notice("A", { method: CONVENER, title: "three seats", closes: r.now + 600 }); r.now += 10;
  const p = r.say("B", "proposal", "P"); r.now += 10;
  const s = r.scope("A", p, "two-seats", ["A", "B", "C"], { seen: [p] }), three = ["A", "B", "C"], options = ["support", "oppose", "abstain", null], given = {};
  r.now += 10;
  for (const k of three) for (const o of options.slice(0, 3)) given[k + o] = r.respond(k, [["stance", p, o, s]], { prev: undefined });
  const count = { noObjectionSeen: 0, ofThoseSomebodySilent: 0, ofThoseNobodySupports: 0, ofThoseAllSupport: 0 };
  for (const a of options) for (const b of options) for (const c of options) {
    const chosen = [a, b, c], events = [r.meeting, p, s, ...three.map((k, i) => given[k + chosen[i]]).filter(Boolean)], x = r.read(r.now, { events }).scopes[s.id], after = r.read(r.now + 1e6, { events });
    table.push([a || "unseen", b || "unseen", c || "unseen", x.for, x.against, x.settled, x.open, x.result, after.scopes[s.id].result, swm.hex(swm.sha256(swm.canonical(after)))]);
    if (!chosen.includes("oppose")) { count.noObjectionSeen++; if (chosen.includes(null)) count.ofThoseSomebodySilent++; if (!chosen.includes("support")) count.ofThoseNobodySupports++; if (chosen.every((v) => v === "support")) count.ofThoseAllSupport++; }
  }

  for (const c of cases) if (c.events.length === meetings[c.meeting].events.length) delete c.events; // read from the whole meeting
  const text = Object.entries(meetings).map(([name, m]) => `    ${JSON.stringify(name)}: {\n      "meeting": "${m.meeting.id}",\n      "method": ${JSON.stringify(m.method)},\n      "blobs": ${JSON.stringify(m.blobs)},\n      "events": [\n${lines(m.events, "        ")}\n      ]\n    }`).join(",\n");
  write("readings.json", `{\n  "description": "Section 9. A case is read from the events of its meeting, or from those whose positions, counted from 0, are given in events; method and blobs replace those of the meeting. The expected Reading is complete.",\n  "meetings": {\n${text}\n  },\n  "cases": [\n${lines(cases, "    ")}\n  ],\n  "threeSeats": {\n    "description": "The 64 combinations of three seats under the rule two-seats, read from the first three events and one or no Response of each seat. The Responses follow in the order A, B, C and, for each, support, oppose, abstain. Columns: states of A, B and C; for, against, settled, open; result at asOf[0]; result at asOf[1]; SHA-256 of the canonical form of the Reading at asOf[1].",\n    "meeting": "three seats",\n    "scope": "${s.id}",\n    "asOf": [${r.now}, ${r.now + 1e6}],\n    "counts": ${JSON.stringify(count)},\n    "rows": [\n${lines(table, "      ")}\n    ]\n  }\n}\n`);
  return { cases, table, count };
}

events();
roots();
const { cases: all, count } = readings();
console.log(all.length, "readings and 64 combinations", JSON.stringify(count));
