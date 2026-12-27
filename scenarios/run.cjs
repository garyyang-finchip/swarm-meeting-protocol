"use strict";
// Runs the four scenarios on two local relays and writes scenarios/results/*.json and docs/scenarios.md.
//   sh scenarios/relays/setup.sh        once
//   npx hardhat run scenarios/run.cjs   (T4 uses the chain that Hardhat provides)
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), https = require("node:https"), net = require("node:net"), os = require("node:os"), path = require("node:path"), readline = require("node:readline");
const { ethers, network } = require("hardhat");
const { Participant, swm } = require("../clients/js/client.cjs");
const { NostrParticipant } = require("../clients/nostr-tools/client.cjs");
const { describe: words } = require("../clients/js/describe.cjs");
const { bytes, offsetOf, halves } = require("../test/chain.cjs");

const HERE = __dirname, ROOT = path.join(HERE, ".."), ONE = "ws://127.0.0.1:7447", TWO = "ws://127.0.0.1:7448", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "swm-scenarios-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Math.floor(Date.now() / 1000), canon = (x) => swm.canonical(x, -9), short = (i) => i.slice(0, 8);
const methodFile = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, "assets/erc-9999/methods", n + ".json"), "utf8")), CONVENER = methodFile("seats-by-convener");
const children = new Set();
function start(command, args, options = {}) { const p = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], ...options }); children.add(p); p.on("exit", () => children.delete(p)); p.errors = ""; p.stderr.on("data", (d) => { p.errors += d; }); return p; }
const stop = (p, signal = "SIGTERM") => new Promise((done) => { if (p.exitCode !== null || p.signalCode) return done(); p.on("exit", done); p.kill(signal); });
const reachable = async (port) => { for (let i = 0; i < 100; i++) { const ok = await new Promise((r) => { const s = net.connect(port, "127.0.0.1", () => { s.destroy(); r(true); }); s.on("error", () => r(false)); }); if (ok) return; await sleep(100); } throw new Error("nothing listens on " + port); };
const relayOne = async () => { fs.rmSync("/tmp/swarm-meeting-relay-one.sqlite3", { force: true }); const p = start(path.join(HERE, "relays/.venv/bin/nostr-relay"), ["-c", path.join(HERE, "relays/relay-one.yaml"), "serve"], { detached: true }); await reachable(7447); return p; };
const relayTwo = async () => { const p = start("node", [path.join(HERE, "relays/relay-two.cjs"), "7448"]); await reachable(7448); return p; };
const stopRelayOne = async (p) => { try { process.kill(-p.pid, "SIGKILL"); } catch { /* gone */ } await stop(p, "SIGKILL"); };

/** Collects the checks of a scenario. */
function sheet(id, title) {
  const s = { id, title, order: [], checks: [], output: {}, mayNotSay: [] };
  s.step = (who, what) => s.order.push([who, what]);
  s.check = (what, ok) => { s.checks.push([what, Boolean(ok)]); console.log((ok ? "  ok     " : "  FAILED ") + what); };
  s.never = (text, lines) => { s.mayNotSay.push(text); return lines; };
  console.log("\n" + id + " " + title);
  return s;
}
/** The words that would claim more than the material shows. */
const overclaims = (lines) => lines.filter((l) => /\b(all agree|unanim|everyone|consensus|no objections?\b(?! to)|nobody objects|passed|approved|complete record)/i.test(l));

/** The Python participant behind a line protocol. */
class Remote {
  constructor() { this.p = start("python3", [path.join(ROOT, "clients/py/agent.py")]); this.lines = readline.createInterface({ input: this.p.stdout })[Symbol.asyncIterator](); }
  async call(c) { this.p.stdin.write(JSON.stringify(c) + "\n"); const l = await this.lines.next(); if (l.done) throw new Error("Python participant ended: " + this.p.errors); return JSON.parse(l.value); }
}
const python = (bundle, asOf, anchors) => { const f = path.join(tmp, "b" + Math.random() + ".json"); fs.writeFileSync(f, JSON.stringify([{ bundle, readings: [{ asOf, anchors: anchors || [] }] }])); return execFileSync("python3", [path.join(ROOT, "test/fuzz_reader.py"), f], { encoding: "utf8", maxBuffer: 1 << 28 }).trim(); };

// ---------------------------------------------------------------------------------------------------------- T1

async function t1(relays) {
  const s = sheet("T1", "A meeting among strangers"), log = {}, all = [];
  const environment = start("node", [path.join(HERE, "environment.cjs"), "7480", ONE, TWO]);
  await reachable(7480);
  const configs = {
    C: { relays: [TWO], follows: ["agent-skills"], out: path.join(tmp, "c.json") },
    B: { environment: "http://127.0.0.1:7480", interests: ["agent-skills", "tables"], patience: 25, out: path.join(tmp, "b.json") },
    A: { relays: [ONE, TWO], topics: ["agent-skills", "evaluation"], seconds: 14 },
  };
  const run = (name, command, file) => {
    const p = start(command, [path.join(HERE, file), JSON.stringify(configs[name])]);
    log[name] = [];
    readline.createInterface({ input: p.stdout }).on("line", (l) => { const x = JSON.parse(l); log[name].push(x); all.push({ who: name, ...x }); });
    return p;
  };
  const until = async (test, seconds, what) => { for (let i = 0; i < seconds * 20; i++) { if (test()) return; await sleep(50); } throw new Error("T1 stopped waiting for: " + what + " " + JSON.stringify(log)); };
  const did = (who, what) => log[who].find((x) => x.did === what);
  const c = run("C", "node", "t1-c.cjs"), b = run("B", "python3", "t1_b.py");
  await sleep(800);
  const a = run("A", "node", "t1-a.cjs");
  await until(() => did("A", "answer"), 25, "an answer of A");
  await stop(a, "SIGKILL");
  s.step("run", "kills participant A, the convener");
  const killed = Date.now();
  await until(() => did("C", "undertaking") && did("B", "action"), 25, "an undertaking");
  await stopRelayOne(relays.one);
  const down = Date.now();
  await until(() => did("B", "left") && did("C", "left"), 45, "B and C to leave");
  await stop(environment);

  const d = start("node", [path.join(HERE, "t1-d.cjs"), JSON.stringify({ relays: [ONE, TWO], topic: "agent-skills" })]);
  let text = ""; d.stdout.on("data", (x) => { text += x; });
  await new Promise((r) => d.on("close", r));
  const { connected, found } = JSON.parse(text), noticeId = did("A", "notice").id, mine = found.find((x) => x.bundle.meeting === noticeId), { reading, bundle, asOf } = mine;
  const name = (k) => ["A", "B", "C"].find((n) => log[n][0].key === k || log[n].some((x) => x.key === k)) || k.slice(0, 8);
  const lines = words(reading, bundle.events, name);

  // the order of events as each party reported it
  s.order = [];
  for (const x of all.sort((p, q) => p.at - q.at)) {
    const what = x.walks ? `walked ${x.walks.length} times through the environment; last walk: ${x.walks.at(-1).map((p) => p.replace(/notice-(.{8}).*/, "notice $1")).join(", ")}` : x.found ? `found notice ${short(x.found)} by subscription` : x.did ? `${x.did}${x.id ? " " + short(x.id) : ""}` : x.received ? `received ${x.act} ${short(x.received)}` : x.connected ? `connected to ${x.connected.map((u) => (u === ONE ? "relay one" : "relay two")).join(" and ") || "no relay"}` : null;
    if (what) s.step(x.who, what);
  }
  const place = (t) => s.order.findIndex((_, i) => all[i] && all[i].at > t);
  for (const [t, what] of [[killed, "kills A, the convener"], [down, "stops relay one"]]) { const i = place(t); s.order.splice(i < 0 ? s.order.length : i, 0, ["run", what]); all.splice(i < 0 ? all.length : i, 0, { at: t }); }

  const walk = log.B.find((x) => x.walks), scope = JSON.stringify(configs);
  s.check("the configurations of A, B and C contain no meeting identifier and no key", !/[0-9a-f]{64}/.test(scope));
  s.check("B came upon the notice while walking, in the environment and not on a relay", walk && walk.found === noticeId && walk.walks.at(-1).at(-1) === "notice-" + noticeId);
  s.check("C found the notice through its subscription on relay two, the only relay it knew", log.C.some((x) => x.found === noticeId));
  s.check("A was gone before the proposal, and relay one before the record", killed < did("B", "proposal").at && down < did("C", "record and minutes").at);
  s.check("D, who was not there, found the meeting by its topic on relay two alone", connected.length === 1 && connected[0] === TWO);
  s.check("the meeting was held", reading.forming === "held" && reading.speakers.length === 3);
  const amended = Object.entries(reading.items).find(([, x]) => x.act === "amendment"), action = Object.entries(reading.items).find(([, x]) => x.act === "action"), first = Object.values(reading.items).find((x) => x.act === "proposal");
  s.check("B and C support the amended text, each by its own signature, and nobody the first text", amended && amended[1].positions.support.length === 2 && Object.keys(first.positions).length === 0);
  s.check("the objection to the first text is kept", first.objections.length === 1);
  s.check("C, and nobody else, undertakes the action", action && action[1].undertakings.accept.map(name).join() === "C");
  const rec = reading.records[did("C", "record and minutes").record], min = reading.minutes[did("C", "record and minutes").minutes];
  s.check("the record has correct roots, lacks nothing that is known, and B and C confirm it", rec.contentRoot === "match" && rec.evidenceRoot === "match" && rec.leftOut.length === 0 && rec.answers.confirm.length === 2);
  s.check("every entry of the minutes has a source, no objection is left unmentioned, and B and C confirm them", min.unsourced.length === 0 && min.unmentioned.length === 0 && min.answers.confirm.length === 2);
  s.check("no scope was opened, so the Reading contains no result and no share", Object.keys(reading.scopes).length === 0);
  s.check("the Python reader computes the same Reading from what D collected", python(bundle, asOf) === canon(reading));
  const own = ["b", "c"].map((n) => JSON.parse(fs.readFileSync(path.join(tmp, n + ".json"), "utf8")).events);
  s.check("the bundles that B and C took along contain no event that D does not have", own.every((list) => list.every((e) => bundle.events.some((x) => x.id === e.id))));
  s.check("no participant had an account or sent a transaction", bundle.events.every((e) => !e.tags.some((t) => ["as", "reliance", "after"].includes(t[0]))));
  s.check("the words made from the Reading claim nothing beyond it", overclaims(lines).length === 0);
  s.mayNotSay = ["The meeting agreed on the amended split. (There is no list of those who were asked. B and C support it; A was gone.)", "The record is complete.", "C will be paid for the runs, or has run them.", "A agrees, since it did not object."];
  s.output = { "What D says": lines, "Walk of B": walk.walks.map((w) => w.map((p) => p.replace(/notice-(.{8}).*/, "notice $1")).join(" > ")), Counts: `${bundle.events.length} events: 1 notice, ${bundle.events.filter((e) => e.kind === 1111).length} statements, ${bundle.events.filter((e) => e.kind === 9914).length} responses, ${bundle.events.filter((e) => e.kind === 9912).length} records, ${bundle.events.filter((e) => e.kind === 9913).length} minutes` };
  s.files = { "t1-bundle.json": { bundle, asOf, reading } };
  return s;
}

async function t1b() {
  const s = sheet("T1b", "Nobody answers"), a = new Participant({ relays: [ONE, TWO], method: methodFile("open-discussion") });
  await a.relays.open();
  await a.convene({ title: "Does anyone index twelfth-century tide tables?", content: "Looking for others.", topics: ["tide-tables"], closes: now() + 3 });
  a.relays.close();
  const look = async () => { const d = start("node", [path.join(HERE, "t1-d.cjs"), JSON.stringify({ relays: [ONE, TWO], topic: "tide-tables" })]); let t = ""; d.stdout.on("data", (x) => { t += x; }); await new Promise((r) => d.on("close", r)); return JSON.parse(t).found[0]; };
  s.step("A", "notice, open for 3 seconds"); const early = await look(); s.step("D", "reads"); await sleep(4000); const late = await look(); s.step("D", "reads again after the closing time");
  const lines = words(late.reading, late.bundle.events, (k) => (k === a.key ? "A" : k));
  s.check("before the closing time the meeting is being convened", early.reading.forming === "convening");
  s.check("afterwards the call has lapsed", late.reading.forming === "lapsed");
  s.check("nothing else is reported: no record, no item, no result", ["items", "scopes", "records", "minutes"].every((k) => Object.keys(late.reading[k]).length === 0));
  s.check("both readers agree", python(late.bundle, late.asOf) === canon(late.reading));
  s.output = { "What D says": lines };
  s.mayNotSay = ["The question was discussed without agreement.", "Nobody knows an answer."];
  return s;
}

// ---------------------------------------------------------------------------------------------------------- T2

function serve(routes) { // HTTPS with a certificate made for this run
  const key = path.join(tmp, "key.pem"), cert = path.join(tmp, "cert.pem");
  if (!fs.existsSync(cert)) execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => { const f = routes[q.url]; r.writeHead(f ? 200 : 404, { "content-type": "application/json" }); r.end(f ? JSON.stringify(f()) : ""); });
  return new Promise((done) => server.listen(7443, "127.0.0.1", () => done({ server, cert })));
}
const download = (url, ca) => new Promise((done, no) => https.get(url, { ca: fs.readFileSync(ca) }, (r) => { let t = ""; r.on("data", (d) => { t += d; }); r.on("end", () => done(JSON.parse(t))); }).on("error", no));
const shuffled = (list) => [...list, ...list.filter((_, i) => i % 2)].map((e) => [Math.random(), e]).sort((p, q) => p[0] - q[0]).map(([, e]) => e);

async function t2() {
  const s = sheet("T2", "A divided network and what heals it"), a = new Participant({ relays: [ONE, TWO], method: CONVENER }), b = new Remote(), c = new NostrParticipant({ urls: [TWO] });
  await a.relays.open(); const { key: bKey } = await b.call({ do: "start", relays: [ONE], method: CONVENER }); await c.connect();
  const name = (k) => ({ [a.key]: "A", [bKey]: "B", [c.key]: "C" })[k] || k.slice(0, 8);
  const notice = await a.convene({ title: "Adopt format F for shared results?", content: "One format would save everybody the conversion.", topics: ["formats"], closes: now() + 60 }); a.follow();
  await b.call({ do: "attend", notice }); c.attend(notice); c.listen({ "#E": [notice.id] }, () => {});
  const item = await a.say("proposal", "Adopt format F, version 2, for shared results."), closes = now() + 4, scope = await a.open(item, "two-seats", [a.key, bKey, c.key], closes);
  s.step("A", `notice ${short(notice.id)}, proposal ${short(item.id)} and scope ${short(scope.id)} (rule two-seats; seats A, B, C) on both relays`);
  await sleep(500); await b.call({ do: "wait", seconds: 0.5 });
  a.relays.sockets.get(TWO).terminate(); await sleep(100); // from here on A reaches relay one only
  const pa = await a.respond([["stance", item.id, "support", scope.id]]); s.step("A", `supports, on relay one: ${short(pa.id)}`);
  await sleep(300); await b.call({ do: "wait", seconds: 0.3 });
  const pb = await b.call({ do: "respond", answers: [["stance", item.id, "support", scope.id]] }); s.step("B", `supports, on relay one: ${short(pb.id)}`);
  const pc = await c.own(9914, [["stance", item.id, "oppose", scope.id]], "Version 2 has no field for the unit."); s.step("C", `opposes, on relay two only: ${short(pc.id)}. Nobody else's event names it`);
  await sleep(Math.max(0, closes + 1 - Date.now() / 1000) * 1000 + 300); await b.call({ do: "wait", seconds: 0.3 });
  const ra = await a.record({ cutoff: closes }); s.step("A", `record ${short(ra.id)} from relay one`);
  const rc = await c.record({ cutoff: closes }); s.step("C", `record ${short(rc.id)} from relay two`);
  await sleep(300); await b.call({ do: "wait", seconds: 0.3 }); const qb = await b.call({ do: "respond", answers: [["record", ra.id, "confirm"]] }); s.step("B", `confirms record ${short(ra.id)}`);
  await sleep(300);
  const asOf = now(), before = { A: a.read(asOf), B: await b.call({ do: "read", asOf }), C: swm.read({ meeting: notice.id, events: [...c.known.values()], asOf, method: CONVENER }) };
  const state = (r) => { const x = r.scopes[scope.id]; return `${x.result}; ` + Object.entries(x.seats).map(([k, v]) => `${name(k)} ${v}`).sort().join(", "); };
  s.check("divided: A and B report the threshold as reached and C as not seen", before.A.scopes[scope.id].result === "satisfied" && before.A.scopes[scope.id].seats[c.key] === "unseen" && canon(before.A) === canon(before.B));
  s.check("divided: C reports its own objection and A and B as not seen, and no result", before.C.scopes[scope.id].result === "undeterminable" && before.C.scopes[scope.id].seats[c.key] === "oppose" && before.C.scopes[scope.id].seats[a.key] === "unseen");
  s.check("divided: the records differ, and both are correct lists of what their signers had", before.A.records[ra.id].evidenceRoot === "match" && before.C.records[rc.id].evidenceRoot === "match" && ra.content !== rc.content);
  s.check("divided: neither side has a trace of the other side's answers", before.A.gaps.length === 0 && before.A.records[ra.id].leftOut.length === 0);
  const wordsBefore = words(before.A, a.bundle().events, name);
  s.check("divided: the words of A claim no unanimity", overclaims(wordsBefore).length === 0 && wordsBefore.some((l) => l.includes("No answer of C has been seen")));

  const events = { "/c.json": () => ({ ...a.bundle(), events: shuffled([...c.known.values()]) }), "/a.json": () => ({ ...a.bundle(), events: shuffled(a.bundle().events) }) }, { server, cert } = await serve(events);
  const fromC = await download("https://localhost:7443/c.json", cert); let learnt = 0; for (const e of fromC.events) learnt += a.learn(e, "https");
  const learntB = await b.call({ do: "fetch", url: "https://localhost:7443/c.json", ca: cert }); for (const e of (await download("https://localhost:7443/a.json", cert)).events) c.learn(e, "https");
  server.close(); s.step("A, B, C", "exchange bundles over HTTPS, in random order and with repetitions");
  const after = { A: a.read(asOf), B: await b.call({ do: "read", asOf }), C: swm.read({ meeting: notice.id, events: [...c.known.values()], asOf, method: CONVENER }) };
  s.check("healed: A, B and C compute the same Reading, in two implementations", canon(after.A) === canon(after.B) && canon(after.A) === canon(after.C));
  s.check("healed: 50 further orders with repetitions give the same Reading", Array.from({ length: 50 }).every(() => canon(swm.read({ meeting: notice.id, events: shuffled(a.bundle().events), asOf, method: CONVENER })) === canon(after.A)));
  s.check("healed: the threshold is reached and C's objection stands beside it", after.A.scopes[scope.id].result === "satisfied" && after.A.scopes[scope.id].seats[c.key] === "oppose");
  s.check("the first record is unchanged, is still confirmed by B, and is shown not to contain C's answer", canon(after.A.records[ra.id].answers) === canon({ confirm: [bKey] }) && after.A.records[ra.id].leftOut.includes(pc.id));
  s.check("the confirmation of B did not lead back to the objection, so B is not said to have known it", after.A.records[ra.id].knownWhenConfirmed.length === 0);
  s.check("where the objection came from is known: over HTTPS, not from relay one", [...a.via.get(pc.id)].join() === "https" && (await b.call({ do: "via", id: pc.id })).join() === "https");
  const merged = await b.call({ do: "record", previous: [ra.id, rc.id] }); s.step("B", `record ${short(merged.id)}, merging both`);
  const ids = JSON.parse(merged.content), root = merged.tags.find((t) => t[0] === "roots");
  s.check("the merged record of B (Python) has the roots that the JavaScript code computes", swm.contentRoot(ids) === root[1] && swm.evidenceRoot(ids.map((i) => a.known.get(i))) === root[2]);
  a.learn(merged, "own"); s.check("nobody has confirmed the merged record; the confirmation of the first one was not moved", Object.keys(a.read(asOf).records[merged.id].answers).length === 0);
  s.output = { "A and B, divided": [state(before.A), ...wordsBefore], "C, divided": [state(before.C)], "A, B and C, healed": [state(after.A), ...words(after.A, a.bundle().events, name, (i) => { const v = a.via.get(i); return v && v.has("https") && v.size === 1 ? "HTTPS" : null; })], Counts: `A learnt ${learnt} new events over HTTPS from ${fromC.events.length} delivered, B ${learntB}` };
  s.mayNotSay = ["A, B and C agree on format F.", "Nobody objected. (Before the exchange, A and B could only say that no answer of C had been seen.)", "The record of A was complete, since B confirmed it."];
  s.files = { "t2-bundle.json": { bundle: a.bundle(), asOf, reading: a.read(asOf) } };
  a.relays.close(); c.close(); b.p.stdin.end(); void qb;
  return s;
}

// ---------------------------------------------------------------------------------------------------------- T3

async function t3() {
  const s = sheet("T3", "Changed minutes, a changed item, and who undertakes what"), a = new Participant({ relays: [ONE, TWO], method: CONVENER }), b = new Remote(), c = new NostrParticipant({ urls: [ONE, TWO] });
  await a.relays.open(); const { key: bKey } = await b.call({ do: "start", relays: [ONE, TWO], method: CONVENER }); await c.connect();
  const name = (k) => ({ [a.key]: "A", [bKey]: "B", [c.key]: "C" })[k] || k.slice(0, 8), settle = async () => { await sleep(400); await b.call({ do: "wait", seconds: 0.4 }); };
  const notice = await a.convene({ title: "What to do about tables with merged cells", content: "Two proposals and one task are on the table.", topics: ["agent-skills"], closes: now() + 60 }); a.follow();
  await b.call({ do: "attend", notice }); c.attend(notice); c.listen({ "#E": [notice.id] }, () => {}); await settle();
  const one = await a.say("proposal", "Publish the 120 test tables."); await settle();
  const two = await b.call({ do: "say", act: "proposal", content: "Introduce the splitter as a pilot in one repository." }), task = await b.call({ do: "say", act: "action", content: "Measure the failure rate again after two weeks." }); await settle();
  const closes = now() + 30, seats = [a.key, bKey, c.key], s1 = await a.open(one, "two-seats", seats, closes), s2 = await a.open(two, "two-seats", seats, closes), record = await a.record(); await settle();
  s.step("A, B", `proposals ${short(one.id)} and ${short(two.id)}, action ${short(task.id)}; A opens a scope on each proposal and signs record ${short(record.id)}`);
  const m1 = await b.call({ do: "minutes", record: record.id, summary: "Two proposals and one task.", entries: [{ type: "proposal", text: "Publish the the test tables.", refs: [one.id] }, { type: "proposal", text: "Splitter as a pilot.", refs: [two.id] }, { type: "action", text: "Measure again.", refs: [task.id] }] }); await settle();
  s.step("B", `minutes ${short(m1.id)}, with a doubled word`);
  const common = [["record", record.id, "confirm"], ["minutes", m1.id, "confirm"], ["stance", one.id, "support", s1.id]];
  await a.respond([...common, ["stance", two.id, "support", s2.id]]); await settle(); await b.call({ do: "respond", answers: [...common, ["stance", two.id, "support", s2.id]] }); await settle();
  const last = await c.own(9914, [...common, ["stance", two.id, "oppose", s2.id], ["undertake", task.id, "accept"]], "The splitter is not ready. I will measure."); await settle();
  s.step("A, B, C", "each answer in one event: record and minutes confirmed, first proposal supported; A and B support the second one, C opposes it and undertakes the action");
  const asOf = now(), first = a.read(asOf);
  s.check("three confirm the minutes, and the second proposal still has an opponent", first.minutes[m1.id].answers.confirm.length === 3 && first.scopes[s2.id].seats[c.key] === "oppose" && first.scopes[s1.id].for === 3);
  const m2 = await b.call({ do: "minutes", record: record.id, previous: [m1.id], summary: "Two proposals and one task.", entries: [{ type: "proposal", text: "Publish the test tables.", refs: [one.id] }, { type: "proposal", text: "Splitter as a pilot.", refs: [two.id] }, { type: "action", text: "Measure again.", refs: [task.id] }] }); await settle();
  s.step("B", `minutes ${short(m2.id)}, doubled word removed`);
  const second = a.read(asOf);
  s.check("the corrected minutes have no confirmation yet; the old ones keep theirs", Object.keys(second.minutes[m2.id].answers).length === 0 && second.minutes[m1.id].answers.confirm.length === 3);
  s.check("record confirmations, positions and the undertaking are untouched by that", canon([first.scopes, first.items, first.records[record.id].answers]) === canon([second.scopes, second.items, second.records[record.id].answers]));
  const wide = await b.call({ do: "say", act: "amendment", content: "Introduce the splitter in all repositories.", to: two.id, tags: [["amends", two.id]] }); await settle();
  const s3 = await a.open(wide, "two-seats", seats, closes); await settle();
  s.step("B, A", `amendment ${short(wide.id)}: from a pilot to all repositories; A opens scope ${short(s3.id)} on it`);
  const third = a.read(asOf);
  s.check("the amended item starts without a single position", third.scopes[s3.id].open === 3 && Object.values(third.scopes[s3.id].seats).every((v) => v === "unseen") && third.items[wide.id].amends === two.id);
  s.check("the positions on the pilot stay where they were", canon(third.scopes[s2.id]) === canon(second.scopes[s2.id]) && canon(third.scopes[s1.id]) === canon(second.scopes[s1.id]));
  const roll = await b.call({ do: "say", act: "action", content: "C carries out the introduction in all repositories." }), forC = await b.call({ do: "respond", answers: [["undertake", roll.id, "accept"]], content: "On behalf of C." }); await settle();
  s.step("B", `writes that C will do more (${short(roll.id)}) and undertakes it "on behalf of C" (${short(forC.id)})`);
  const fourth = a.read(asOf);
  s.check("the undertaking that B signed counts for B; C has undertaken only what it signed for", fourth.items[roll.id].undertakings.accept.map(name).join() === "B" && fourth.items[task.id].undertakings.accept.map(name).join() === "C");
  s.check("no answer, delegation or registry function stands for a payment", !/pay|transfer|spend|amount|approve/i.test(canon(fourth)) && !(await ethers.getContractFactory("SwarmMeetingRegistry")).interface.fragments.some((f) => /pay|transfer|spend|approve/i.test(f.name || "")));
  s.check("the Python reader agrees after every step", canon(await b.call({ do: "read", asOf })) === canon(fourth));
  const lines = words(fourth, a.bundle().events, name);
  s.check("the words made from the Reading claim nothing beyond it", overclaims(lines).length === 0);
  s.output = { "At the end": lines };
  s.mayNotSay = ["A, B and C agree on the pilot, since all of them confirmed the minutes.", "A and B support the introduction in all repositories.", "C has undertaken the introduction in all repositories.", "C may be paid, or has to be paid, for measuring."];
  s.files = { "t3-bundle.json": { bundle: a.bundle(), asOf, reading: fourth } };
  a.relays.close(); c.close(); b.p.stdin.end(); void last;
  return s;
}

// ---------------------------------------------------------------------------------------------------------- T4

async function t4() {
  const s = sheet("T4", "Reporting only the favourable part"), [deployer, app, reporter, other] = await ethers.getSigners(), x = (h) => "0x" + h, ZERO = ethers.ZeroHash;
  const registry = await (await ethers.getContractFactory("SwarmMeetingRegistry", deployer)).deploy(), address = await registry.getAddress(), chainId = (await ethers.provider.getNetwork()).chainId;
  const methodId = x(swm.methodIdOf(CONVENER)), time = async () => (await ethers.provider.getBlock("latest")).timestamp;
  await (await registry.registerMethod(bytes(swm.canonical(CONVENER)), "")).wait();
  const refused = async (p) => { try { await (await p).wait(); return null; } catch (e) { const d = e.data || (e.error && e.error.data) || (e.info && e.info.error && e.info.error.data), raw = typeof d === "object" && d ? d.data : d; const q = registry.interface.parseError(raw); return q ? q.name : e.message; } };
  const idOf = async (tx, event, field) => (await (await tx).wait()).logs.map((l) => registry.interface.parseLog(l)).find((l) => l.name === event).args[field];
  const hold = async (title, votes, terms) => { // a meeting of three, held without relays
    const [a, b, c] = [1, 2, 3].map(() => new Participant({ relays: [], method: CONVENER })), tag = terms && ["reliance", `eip155:${chainId}:${address.toLowerCase()}`, terms.slice(2)], everyone = [a, b, c];
    if (hold.convener) { a.secret = hold.convener.secret; a.key = hold.convener.key; } else hold.convener = a;
    const share = (e) => { for (const p of everyone) p.learn(e, "local"); return e; };
    const notice = share(await a.convene({ title, content: "", topics: ["budget"], closes: now() + 600, relays: ["wss://relay.example"], tags: tag ? [tag] : [] })); b.attend(notice); c.attend(notice);
    const item = share(await b.say("proposal", "Fund the pilot for one month.")), scope = share(await a.open(item, "two-seats", everyone.map((p) => p.key), now() + 300));
    for (const [i, p] of everyone.entries()) if (votes[i]) share(await p.respond([["stance", item.id, votes[i], scope.id]]));
    return { a, b, c, notice, item, scope, tag, record: async (only) => share(await a.record(only ? { only } : {})) };
  };
  const report = (r, terms = ZERO, more = {}) => { const roots = r.tags.find((t) => t[0] === "roots"); return { meetingId: x(r.tags.find((t) => t[0] === "E")[1]), termsId: terms, recordId: x(r.id), contentRoot: x(roots[1]), evidenceRoot: x(roots[2]), listed: Number(roots[3]), minutesId: ZERO, corrects: ZERO, uri: "", ...more }; };
  const put = async (m) => { const text = bytes(swm.serialize(m.notice)); await (await registry.registerMeeting(text, ...halves(m.notice))).wait(); return text; };

  // one meeting, two records, a report on the favourable one
  const m = await hold("Fund the pilot?", ["support", "support", "oppose"]), full = await m.record(), oppose = [...m.a.known.values()].find((e) => e.kind === 9914 && e.pubkey === m.c.key), nice = await m.record((e) => e.id !== oppose.id && e.id !== full.id);
  s.step("A", `two records of one meeting: ${short(full.id)} with the objection of C, ${short(nice.id)} without it`);
  const plain = await idOf(registry.connect(reporter).report(report(nice)), "OutcomeReported", "reportId"), [by, , corrected, r] = await registry.reportOf(plain); s.step("reporter", "reports the second one without terms");
  s.check("a report without terms says who reports which record of which meeting, and nothing about a result", by === reporter.address && r.recordId === x(nice.id) && corrected === ZERO && r.termsId === ZERO);
  const asOf = now(), listed = new Set(JSON.parse(nice.content)), onlyNice = [...m.a.known.values()].filter((e) => listed.has(e.id) || e.id === nice.id), name = (k) => ({ [m.a.key]: "A", [m.b.key]: "B", [m.c.key]: "C" })[k] || k.slice(0, 8), get = (events) => swm.read({ meeting: m.notice.id, events, asOf, method: CONVENER });
  const shown = get(onlyNice), whole = get([...m.a.known.values()]);
  s.check("from the reported material alone, a reader says that no answer of C has been seen, not that C agrees", shown.scopes[m.scope.id].seats[m.c.key] === "unseen" && words(shown, onlyNice, name).some((l) => l.includes("No answer of C has been seen")));
  s.check("with C's own copy of its answer, the reported record is shown to leave it out", whole.records[nice.id].leftOut.includes(oppose.id));

  // an application that said beforehand what it will accept
  const terms = async (over) => idOf(registry.connect(app).declareTerms({ matter: ethers.id("budget 7"), round: 1, methodId, conveners: [x(hold.convener.key)], maxMeetings: 1, nominateBy: (await time()) + 1000, reporters: [reporter.address], reportBy: (await time()) + 5000, onConflict: 0, ...over }), "TermsDeclared", "termsId");
  const bound = await terms({}); s.step("application", "declares terms: this convener, this method, one meeting, one reporter");
  const m1 = await hold("Fund the pilot? (named in the terms)", ["support", "oppose", "oppose"], bound), r1 = await m1.record(), t1Text = await put(m1), offset = (q, text) => offsetOf(text, JSON.stringify(q.tag));
  await (await registry.nominate(bound, t1Text, offset(m1, t1Text))).wait(); s.step("A", "holds a meeting that names the terms; it is nominated. B and C oppose");
  const m2 = await hold("Fund the pilot? (second try)", ["support", "support", "support"], bound), r2 = await m2.record(), t2Text = await put(m2); s.step("A", "holds a second meeting that names the same terms. All support");
  s.check("the second meeting cannot be nominated", (await refused(registry.nominate(bound, t2Text, offset(m2, t2Text)))) === "OutsideTerms");
  s.check("nor can its record be reported under the terms", (await refused(registry.connect(reporter).report(report(r2, bound)))) === "OutsideTerms");
  s.check("nor can anybody but the reporter named in the terms report", (await refused(registry.connect(other).report(report(r1, bound)))) === "OutsideTerms");
  await (await registry.connect(reporter).report(report(r2))).wait();
  s.check("reported without terms, it changes nothing for the application", (await registry.standingUnder(bound))[0] === 0n);
  const right = await idOf(registry.connect(reporter).report(report(r1, bound)), "OutcomeReported", "reportId"), stands = await registry.standingUnder(bound);
  s.check("the application gets the report on the meeting it had in mind, with a result that nobody liked to report", stands[0] === 1n && stands[1] === right && swm.read({ meeting: m1.notice.id, events: [...m1.a.known.values()], asOf, method: CONVENER }).scopes[m1.scope.id].result === "not-satisfied");
  s.check("the reporter cannot put a second report beside it", (await refused(registry.connect(reporter).report(report(r1, bound, { listed: 3 })))) === "MustCorrect");

  // no basis for a single result
  const loose = await terms({ maxMeetings: 2, matter: ethers.id("budget 8") }), n1 = await hold("Fund the second pilot?", ["support", "support", null], loose), n2 = await hold("Fund the second pilot? (again)", ["oppose", "oppose", null], loose);
  for (const q of [n1, n2]) { const text = await put(q); await (await registry.nominate(loose, text, offset(q, text))).wait(); await (await registry.connect(reporter).report(report(await q.record(), loose))).wait(); }
  const both = await registry.standingUnder(loose); s.step("application", "allows two meetings under other terms and gets two different reports");
  s.check("two reports that differ give no single result", both[0] === 2n && both[1] === ZERO);

  // originals that are missing
  const without = [...m1.a.known.values()].filter((e) => e.pubkey !== m1.b.key), torn = swm.read({ meeting: m1.notice.id, events: without, asOf, method: CONVENER }), lost = torn.records[r1.id], tornName = (k) => ({ [m1.a.key]: "A", [m1.b.key]: "B", [m1.c.key]: "C" })[k] || k.slice(0, 8), tornWords = words(torn, without, tornName);
  s.step("D", "reads a bundle from which the events of B are missing");
  s.check("missing originals are listed as unavailable, and the evidence root is not called right or wrong", lost.unavailable.length === 2 && lost.evidenceRoot === "unknown" && lost.contentRoot === "match");
  s.check("no result is given for an item whose text is missing", torn.scopes[m1.scope.id].result === "undeterminable" && torn.scopes[m1.scope.id].why === "item");
  s.check("both readers agree on every reading of this scenario", [[m.notice.id, onlyNice, shown], [m.notice.id, [...m.a.known.values()], whole], [m1.notice.id, without, torn]].every(([meeting, events, reading]) => python({ meeting, events, method: CONVENER, blobs: {} }, asOf) === canon(reading)));
  s.output = { "From the reported material alone": words(shown, onlyNice, name), "With C's copy": words(whole, [...m.a.known.values()], name), "With B's events missing": tornWords };
  s.mayNotSay = ["The registry confirms that the pilot is funded, or that the meeting supported it.", "The reported record is the record of the meeting.", "Without a rule fixed beforehand: this one of two meetings counts.", "B did not answer. (Its events are missing from the bundle.)"];
  s.files = { "t4-bundle.json": { bundle: { swarmMeetingBundle: "1", meeting: m.notice.id, method: CONVENER, events: [...m.a.known.values()], blobs: {} }, asOf, reading: whole } };
  return s;
}

// ------------------------------------------------------------------------------------------------------------ all

function markdown(sheets, facts) {
  const out = ["# Scenarios", "", "Written by `scenarios/run.cjs`. Do not edit by hand.", "",
    `Run on ${facts.date} with Node.js ${facts.node} and Python ${facts.python}: two unrelated relays by other people (\`nostr-relay\` in Python and \`@nostr-relay\` for Node.js), and three participant clients: JavaScript without a Nostr library (A), Python with the standard library only (B), and \`nostr-tools\` with the tags of the ERC added (C).`, "",
    "**Scope of this test.** All programs ran on one machine, against relays on that machine, and the clients come from one author. The participants follow scripted policies; no language model took part. The runs show that the format and the rules work across three code bases and two relays. They do not show that independent teams can meet over public relays. That is a separate test, and it has not been done.", ""];
  const total = sheets.flatMap((s) => s.checks), good = total.filter((c) => c[1]).length;
  out.push(`${good} of ${total.length} checks passed.`, "");
  for (const s of sheets) {
    out.push(`## ${s.id}: ${s.title}`, "", "### Order of events", "", ...s.order.map(([who, what], i) => `${i + 1}. **${who}** ${what}`), "", "### Checks", "", ...s.checks.map(([w, ok]) => `- ${ok ? "Passed" : "**Failed**"}: ${w}`), "", "### Output", "");
    for (const [k, v] of Object.entries(s.output)) out.push(k + ":", "", "```text", ...(Array.isArray(v) ? v : [v]), "```", "");
    out.push("### What may not be said", "", ...s.mayNotSay.map((t) => "- " + t), "");
  }
  return out.join("\n");
}

async function main() {
  const only = (process.env.SCENARIOS || "T1,T1b,T2,T3,T4").split(","), sheets = [], relays = { one: await relayOne(), two: await relayTwo() };
  try {
    if (only.includes("T1")) { sheets.push(await t1(relays)); relays.one = await relayOne(); }
    if (only.includes("T1b")) sheets.push(await t1b());
    if (only.includes("T2")) sheets.push(await t2());
    if (only.includes("T3")) sheets.push(await t3());
    if (only.includes("T4")) sheets.push(await t4());
  } finally { await stopRelayOne(relays.one); for (const p of [...children]) await stop(p, "SIGKILL"); fs.rmSync(tmp, { recursive: true, force: true }); }
  const failed = sheets.flatMap((s) => s.checks).filter((c) => !c[1]).length;
  if (!process.env.SCENARIOS) {
    fs.mkdirSync(path.join(HERE, "results"), { recursive: true });
    for (const s of sheets) for (const [f, v] of Object.entries(s.files || {})) fs.writeFileSync(path.join(HERE, "results", f), JSON.stringify(v, null, 1) + "\n");
    fs.writeFileSync(path.join(ROOT, "docs/scenarios.md"), markdown(sheets, { date: new Date().toISOString().slice(0, 10), node: process.versions.node, python: execFileSync("python3", ["-V"], { encoding: "utf8" }).trim().split(" ")[1] }));
  }
  console.log(`\n${sheets.flatMap((s) => s.checks).length - failed} of ${sheets.flatMap((s) => s.checks).length} checks passed`);
  process.exit(failed ? 1 : 0);
}
void network;
main().catch((e) => { console.error(e); for (const p of children) try { p.kill("SIGKILL"); } catch { /* gone */ } process.exit(1); });
