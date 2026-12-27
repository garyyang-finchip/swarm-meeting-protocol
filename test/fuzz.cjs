"use strict";
// Compares the two readers on random meetings, most of them damaged in some way.
//   node test/fuzz.cjs [meetings] [seed]
const { spawnSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { Room, swm } = require("./room.cjs");

const COUNT = Number(process.argv[2] || 300), SEED = Number(process.argv[3] || 20261227);

function generator(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const examples = ["open-discussion", "seats-by-convener", "seats-with-witness"].map((n) => JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/erc-9999/methods", n + ".json"))));

function makeMethod(rnd, pick, chance) {
  if (chance(0.25)) return pick(examples);
  const rule = (id) => {
    const cutoff = pick(["claimed", "claimed", "witnessed", "witnessed", "anchored"]);
    return { id, type: chance(0.05) ? "weighted" : "threshold", need: pick([{ seats: 1 }, { seats: 2 }, { seats: 3 }, { share: [2, 3] }, { share: [1, 1] }, { above: [1, 2] }, { above: [1, 1] }]),
      counts: pick([["support"], ["support", "no-objection"], ["no-objection", "support"]]), blockedBy: pick([null, null, 1, 2]), revisable: cutoff === "witnessed" && chance(0.6), cutoff };
  };
  const m = { swarmMeetingMethod: "1", name: "random", description: "Größe \u{1F41D}", participation: chance(0.25) ? "invited" : "open",
    scopes: pick(["convener", "anyone", "anyone"]), rules: [rule("r1"), rule("r2"), rule("r3")],
    extensions: chance(0.2) ? [{ id: pick(["sealed-first-round/1", "elsewhere/2"]), required: chance(0.5) }] : [] };
  if (chance(0.06)) pick([() => { m.rules[0].need = { seats: 0 }; }, () => { m.rules[1].revisable = true; m.rules[1].cutoff = "claimed"; }, () => { delete m.description; }, () => { m.scopes = "none"; },
    () => { m.rules[2].id = "r1"; }, () => { m.rules[0].need = { share: [3, 2] }; }, () => { m.rules[0].blockedBy = 1.5; }, () => { m.participation = "closed"; }, () => { m.rules[0].counts = ["oppose", "support"]; },
    () => { m.weight = 0.1; m.note = 1e21; }])();
  return m;
}

function makeMeeting(seed) {
  const rnd = generator(seed), int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)], chance = (p) => rnd() < p;
  const some = (a, p) => a.filter(() => chance(p));
  const names = ["A", "B", "C", "D", "E"].slice(0, 2 + int(4)), all = [...names, "X", "Y"];
  const room = new Room(), method = makeMethod(rnd, pick, chance);
  const junk = () => swm.hex(swm.sha256("junk" + rnd()));
  const start = room.now;
  room.notice("A", { method, closes: start + 400, tags: [
    ...(chance(0.3) ? [["min", String(2 + int(3))]] : []), ...names.filter(() => chance(0.8)).map((n) => ["p", room.key(n), "", "invited"]),
    ...(chance(0.1) ? [["ext", pick(["sealed-first-round/1", "elsewhere/1"]), pick(["required", "optional"])]] : []),
    ...(chance(0.3) ? [["e", junk(), "", pick(["continues", "based-on", ""])], ["e", junk(), "", "branches"]] : []) ] });
  const events = room.events, any = () => (chance(0.05) ? { id: junk() } : pick(events));
  const items = () => events.filter((e) => e.kind === 1111 && e.tags.some((t) => t[0] === "act" && ["proposal", "amendment", "action"].includes(t[1])));
  const scopes = () => events.filter((e) => e.kind === 9911 && ["item", "closes"].every((n) => e.tags.some((t) => t[0] === n))), records = () => events.filter((e) => e.kind === 9912), minutes = () => events.filter((e) => e.kind === 9913);
  const or = (list) => (list.length && !chance(0.06) ? pick(list) : any());
  const links = () => ({ seen: some(events.slice(-6), 0.4), ...(chance(0.1) ? { prev: chance(0.5) ? undefined : any().id } : {}) });
  const extra = () => [...(chance(0.05) ? [["as", "eip155:1:0x" + junk().slice(0, 40), "31", "1900000000", "", "0x"]] : []), ...(chance(0.05) ? [["\u00e9\u{1F41D}", "x"]] : [])];
  const steps = 4 + int(16);
  for (let i = 0; i < steps; i++) {
    room.now += int(40);
    const who = chance(0.08) ? pick(all) : pick(names), roll = rnd(), o = { ...links(), tags: extra(), at: chance(0.05) ? room.now - 300 + int(600) : undefined };
    if (roll < 0.34) {
      const act = pick(["", "statement", "question", "evidence", "proposal", "proposal", "proposal", "amendment", "action", "objection", "objection", "join", "other"]);
      if (act === "amendment") o.tags.push(["amends", or(items()).id]);
      const to = act === "objection" ? or(items()) : any();
      room.say(who, act, "text " + i + pick(["", " \u2028\u007f\n\t\"\\", " \u{1F41D}"]), { to: { id: to.id, pubkey: to.pubkey || junk(), kind: to.kind || 1111 }, ...o });
    } else if (roll < 0.46 && items().length) {
      const s = room.scope(who === "X" ? "X" : chance(0.6) ? "A" : who, or(items()), method.rules.length && chance(0.95) ? pick(method.rules).id : "elsewhere", some(all, 0.6).length ? some(all, 0.7).concat() : [pick(names)],
        { closes: room.now + int(260), witnesses: chance(0.6) ? some(names, 0.4) : [], evidence: records().length && chance(0.3) ? pick(records()) : undefined, round: chance(0.2) ? "2" : undefined,
          ...o, tags: [...o.tags, ...(chance(0.3) ? [["ext", pick(["sealed-first-round/1", "sealed-first-round/1", "x/1"]), pick(["required", "optional"])]] : [])] });
      const holds = (tag, n) => s.tags.some((t) => t[0] === tag && t[1] === room.key(n)), item = s.tags.find((t) => t[0] === "item")[1];
      const given = [], late = () => (chance(0.1) ? Number(s.tags.find((t) => t[0] === "closes")[1]) + 5 : undefined);
      for (const n of all.filter((x) => holds("seat", x))) {
        room.now += int(20);
        if (chance(0.8)) given.push([n, room.respond(n, [["stance", item, pick(["support", "support", "support", "no-objection", "oppose", "abstain"]), s.id]], { ...links(), at: late() })]);
        if (chance(0.15)) room.respond(n, [["stance", item, pick(["oppose", "support", "withdraw"]), s.id]], { supersedes: given.length && chance(0.8) ? [given.at(-1)[1]] : [], ...links(), at: late() });
      }
      if (chance(0.6)) for (const n of names.filter((x) => holds("witness", x) && chance(0.85))) {
        room.record(n, [room.meeting, ...events.filter(() => chance(0.97))], { closing: s, cutoff: Number(s.tags.find((t) => t[0] === "closes")[1]) + (chance(0.05) ? -1 : 0) });
      }
      if (s.tags.some((t) => t[1] === "sealed-first-round/1") && chance(0.8)) {
        const seats = names.filter((n) => s.tags.some((t) => t[0] === "seat" && t[1] === room.key(n))), made = [];
        for (const n of seats) if (chance(0.8)) made.push([n, pick(swm.POSITIONS), null]);
        for (const c of made) c[2] = room.commit(c[0], s, c[1]);
        if (made.length && chance(0.2)) room.commit(made[0][0], s, "oppose", junk());
        const q = room.record(pick(names), [room.meeting, s, ...made.map((c) => c[2]).filter(() => chance(0.85))], { commits: s });
        for (const c of made) if (chance(0.8)) room.reveal(c[0], s, q, c[2], chance(0.1) ? "abstain" : c[1]);
      }
    } else if (roll < 0.74) {
      const answers = [];
      for (let k = 1 + int(3); k > 0; k--) {
        const s = scopes().length ? pick(scopes()) : null, r2 = rnd();
        if (r2 < 0.55 && s) answers.push(["stance", chance(0.92) ? s.tags.find((t) => t[0] === "item")[1] : any().id, pick([...swm.POSITIONS, "support", "support", "withdraw", "maybe"]), s.id, ...(chance(0.15) && records().length ? [pick(records()).id] : [])]);
        else if (r2 < 0.7) answers.push(["stance", or(items()).id, pick([...swm.POSITIONS, "withdraw"]), ...(chance(0.2) ? ["", chance(0.8) ? or(records()).id : ""] : chance(0.05) ? [""] : [])]);
        else if (r2 < 0.8) answers.push(["undertake", or(items()).id, pick(["accept", "accept", "release", "x"])]);
        else if (r2 < 0.9) answers.push(["record", or(records()).id, pick(["confirm", "confirm", "dispute"])]);
        else answers.push(["minutes", or(minutes()).id, pick(["confirm", "confirm", "dispute"]), ...(chance(0.05) ? ["extra"] : [])]);
      }
      const own = events.filter((e) => e.kind === 9914 && e.pubkey === room.key(who));
      room.respond(who, answers, { supersedes: own.length && chance(0.4) ? some(own, 0.6) : chance(0.03) ? [any()] : [], omits: chance(0.1) ? [any()] : [], ...o });
    } else if (roll < 0.9) {
      const s = scopes().length && chance(0.5) ? pick(scopes()) : null, w = s ? names.filter((n) => s.tags.some((t) => t[0] === "witness" && t[1] === room.key(n))) : [];
      const list = [room.meeting, ...events.filter(() => chance(0.9))], left = events.filter((e) => !list.includes(e));
      room.record(w.length && chance(0.9) ? pick(w) : who, list, { cutoff: s && chance(0.8) ? Number(s.tags.find((t) => t[0] === "closes")[1]) + int(20) : room.now, closing: s || undefined,
        missing: chance(0.3) ? [junk()] : [], excluded: left.length && chance(0.4) ? [[left[0], "off topic"]] : [], previous: records().length && chance(0.4) ? [pick(records())] : [], external: chance(0.12), ...o });
    } else if (records().length) {
      const types = ["point", "objection", "agreement", "open", "note", "note", "action"];
      room.minutes(who, pick(records()), "summary", Array.from({ length: int(4) }, () => [pick(types), "t", ...some(events, 0.15)]), { previous: minutes().length && chance(0.3) ? [pick(minutes())] : [], ...o });
    }
    if (chance(0.09)) damage();
  }
  function damage() { // an event that breaks a rule, or that belongs somewhere else
    const e = pick(events), tags = structuredClone(e.tags), name = pick(names);
    if (e.kind === 9910) return;
    const at = (n) => tags.findIndex((t) => t[0] === n);
    let { content, kind } = e;
    pick([
      () => tags.push(["K", "9910"]), () => tags.push(["act", "proposal"]), () => tags.push(["amends", junk()]), () => tags.splice(0, 1), () => tags[0].push("x"), () => tags.push(["E", junk()]),
      () => { const i = at("E"); if (i >= 0) tags[i][1] = junk(); }, () => tags.push(["closes", "5"]), () => { const i = at("closes"); if (i >= 0) tags[i][1] = pick(["05", "1e9", "", "-1", "99999999999999999", " 5", "5\n"]); },
      () => { const i = at("seat"); if (i >= 0) tags.push(["seat", tags[i][1]]); }, () => { const i = at("witness"); if (i >= 0) tags[i][1] = "z"; else tags.push(["witness", "z"]); },
      () => { const i = at("roots"); if (i >= 0) tags[i][1 + int(3)] = pick([junk(), "7", junk().toUpperCase()]); }, () => { content = pick(["", "[]", "{}", "[1]", content + " ", " " + content, content + ",", "\ufeff" + content, "NaN"]); },
      () => { content = content.replace(/\[/, "[[").replace(/\]$/, "]]"); }, () => { content = JSON.stringify({ summary: "x", entries: [{ type: "note", text: "", refs: [], more: { a: [1e400, 12345678901234567890] } }] }).replace("null", "1e400"); },
      () => { content = '{"summary":"x","entries":[],"deep":' + "[".repeat(15) + "]".repeat(15) + "}"; }, () => { content = '{"summary":"x","entries":[],"deep":' + "[".repeat(16) + "]".repeat(16) + "}"; },
      () => { content = '{"summary":"x","entries":[{"type":["note"],"text":"","refs":[]}]}'; }, () => { content = '{"summary":"\\ud800","entries":[],"n":' + "9".repeat(5000) + "}"; },
      () => { content = '{"summary":"x","summary":3,"entries":[]}'; }, () => { content = '{"summary":"x","entries":[{"type":"note","text":"","refs":[["' + junk() + '"]]}]}'; },
      () => tags.push(["manifest", junk()]), () => tags.push(["cutoff", "x"]), () => tags.push(["round", ""]), () => tags.push(["evidence", "x"]), () => { kind = pick([9911, 9912, 9913, 9914, 1111, 1, 9915, 9910]); },
      () => tags.push(["prev"]), () => tags.push(["seen"]), () => tags.push(["stance"]), () => tags.push(["ext"]), () => tags.push(["item"]), () => tags.push(["title"]), () => tags.push(["act"]),
    ])();
    room.sign(name, kind, tags, content, { keep: false, at: e.created_at }) && events.push(room.sign(name, kind, tags, content, { keep: false, at: e.created_at }));
  }

  // What arrives: some events are lost, some come twice, some are forged or signed anew.
  const lossy = chance(0.5);
  let arrived = events.filter((e) => !lossy || (e.id === room.meeting.id ? !chance(0.04) : !chance(0.05)));
  arrived = arrived.concat(some(arrived, 0.2));
  for (const e of some(arrived, 0.04)) {
    arrived.push({ ...e, sig: e.sig.slice(0, -1) + (e.sig.endsWith("0") ? "1" : "0") });
    arrived.push({ ...e, content: e.content + "!" });
    if (chance(0.5)) { const name = all.find((n) => room.key(n) === e.pubkey); arrived.push(swm.signEvent(e, require("./room.cjs").secretOf(name), swm.sha256("other" + e.id))); }
  }
  if (chance(0.2)) arrived.push(null, 7, "x", [], {}, { ...room.meeting, id: [room.meeting.id] }, { ...room.meeting, created_at: "1" }, { ...room.meeting, tags: [[]] }, { ...room.meeting, kind: 9910.5 });
  arrived.sort(() => rnd() - 0.5);
  const given = chance(0.05) ? null : chance(0.05) ? pick(examples) : method;
  const blobs = {};
  for (const [k, v] of Object.entries(room.blobs)) if (chance(0.7)) blobs[k] = chance(0.1) ? v + " " : v;
  const roots = records().map((r) => r.tags.find((t) => t[0] === "roots")).filter(Boolean);
  const readings = [];
  for (let i = 0; i < 3; i++) readings.push({ asOf: chance(0.6) ? room.now + 500 : start + int(Math.max(1, room.now - start) + 500), anchors: roots.filter(() => chance(0.5)).map((t) => ({ evidenceRoot: t[2], time: start + int(700) })) });
  return { bundle: { swarmMeetingBundle: "1", meeting: room.meeting.id, method: given, events: arrived, blobs }, readings };
}

function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "swm-fuzz-"));
  const seen = { forming: {}, results: {}, states: {}, malformed: 0, gaps: 0, sealed: 0, notAdmitted: 0, roots: {} };
  const count = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const cases = [], mine = [];
  for (let i = 0; i < COUNT; i++) {
    const c = makeMeeting(SEED + i);
    c.bundle = JSON.parse(JSON.stringify(c.bundle)); // both readers get what survives a trip through JSON
    cases.push(c);
    for (const r of c.readings) {
      const out = swm.read({ ...c.bundle, ...r });
      mine.push(swm.canonical(out, -5));
      count(seen.forming, out.forming); seen.malformed += out.malformed.length; seen.gaps += out.gaps.length; seen.notAdmitted += out.notAdmitted.length;
      for (const s of Object.values(out.scopes)) { count(seen.results, s.result + (s.why ? ":" + s.why : "")); for (const v of Object.values(s.seats || {})) count(seen.states, v); if (s.sealed) for (const l of Object.values(s.sealed)) seen.sealed += Object.keys(l.first).length; }
      for (const s of Object.values(out.records)) count(seen.roots, s.contentRoot + "/" + s.evidenceRoot);
    }
  }
  fs.writeFileSync(path.join(dir, "cases.json"), JSON.stringify(cases));
  const py = spawnSync("python3", [path.join(__dirname, "fuzz_reader.py"), path.join(dir, "cases.json")], { encoding: "utf8", maxBuffer: 1 << 30 });
  if (py.status !== 0) { console.error(py.stderr); process.exit(1); }
  const theirs = py.stdout.trim().split("\n");
  let different = 0;
  for (let i = 0; i < mine.length; i++) if (mine[i] !== theirs[i]) {
    if (different++ < 3) {
      const a = JSON.parse(mine[i]), b = JSON.parse(theirs[i] || "{}");
      const walk = (x, y, at) => { if (swm.canonical(x, -9) === swm.canonical(y === undefined ? null : y, -9)) return; if (x && y && typeof x === "object" && typeof y === "object") for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k] === undefined ? null : x[k], y[k] === undefined ? null : y[k], at + "." + k.slice(0, 12)); else console.log("  ", at, "JS", JSON.stringify(x), "PY", JSON.stringify(y)); };
      console.log("meeting", SEED + Math.floor(i / 3), "reading", i % 3); walk(a, b, "");
    }
  }
  fs.rmSync(dir, { recursive: true });
  console.log(JSON.stringify(seen, null, 1));
  console.log(`${COUNT} meetings, ${mine.length} readings, ${different} different`);
  process.exit(different ? 1 : 0);
}
if (require.main === module) main();
module.exports = { makeMeeting };
