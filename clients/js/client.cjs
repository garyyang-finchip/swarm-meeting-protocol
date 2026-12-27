"use strict";
// A participant in JavaScript: connects to relays, keeps what it has received, signs meeting events.
const { randomBytes } = require("node:crypto");
const WebSocket = require("ws");
const swm = require("../../assets/erc-9999/reference/swarm-meeting.cjs");
const { KIND } = swm;

/** Several relays at once. A relay that is down or slow never blocks the others. */
class Relays {
  constructor(urls) { this.urls = urls; this.sockets = new Map(); this.waiting = new Map(); this.subs = new Map(); this.n = 0; }

  async open() {
    await Promise.all(this.urls.map((url) => new Promise((done) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(done, 3000);
      ws.on("open", () => { this.sockets.set(url, ws); clearTimeout(timer); done(); });
      ws.on("message", (data) => this.receive(url, data));
      ws.on("close", () => { this.sockets.delete(url); this.settle(url); });
      ws.on("error", () => { clearTimeout(timer); done(); });
    })));
    return [...this.sockets.keys()];
  }
  receive(url, data) {
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (m[0] === "EVENT") { const s = this.subs.get(m[1]); if (s) s.onEvent(m[2], url); }
    if (m[0] === "EOSE" || m[0] === "CLOSED") { const s = this.subs.get(m[1]); if (s && s.onEnd) s.onEnd(url); }
    if (m[0] === "OK") { const w = this.waiting.get(url + m[1]); if (w) w(m[2] ? "accepted" : "refused: " + m[3]); }
  }
  settle(url) { for (const s of this.subs.values()) if (s.onEnd) s.onEnd(url); for (const [k, w] of this.waiting) if (k.startsWith(url)) w("connection lost"); }

  /** Sends an event to every connected relay and reports what each of them said. */
  async publish(event) {
    const out = {};
    await Promise.all([...this.sockets].map(([url, ws]) => new Promise((done) => {
      const end = (said) => { clearTimeout(timer); this.waiting.delete(url + event.id); out[url] = said; done(); };
      const timer = setTimeout(() => end("no answer"), 3000);
      this.waiting.set(url + event.id, end);
      ws.send(JSON.stringify(["EVENT", event]));
    })));
    return out;
  }
  subscribe(filter, onEvent, onEnd) {
    const id = "s" + ++this.n;
    this.subs.set(id, { onEvent, onEnd });
    for (const ws of this.sockets.values()) ws.send(JSON.stringify(["REQ", id, filter]));
    return () => { this.subs.delete(id); for (const ws of this.sockets.values()) if (ws.readyState === 1) ws.send(JSON.stringify(["CLOSE", id])); };
  }
  /** Everything the relays have for a filter, with the relay it came from. */
  async fetch(filter) {
    const got = [], open = new Set(this.sockets.keys());
    if (!open.size) return got;
    await new Promise((done) => {
      const timer = setTimeout(finish, 4000);
      const stop = this.subscribe(filter, (event, url) => got.push({ event, url }), (url) => { open.delete(url); if (!open.size) finish(); });
      function finish() { clearTimeout(timer); stop(); done(); }
    });
    return got;
  }
  close() { for (const ws of this.sockets.values()) ws.terminate(); this.sockets.clear(); }
}

class Participant {
  constructor({ secret = swm.hex(randomBytes(32)), relays = [], method = null } = {}) {
    this.secret = secret;
    this.key = swm.publicKeyOf(secret);
    this.relays = new Relays(relays);
    this.method = method;
    this.known = new Map(); // id -> event
    this.via = new Map(); // id -> where it was received
    this.meeting = null;
    this.last = null;
  }

  /** Takes in an event from anywhere. Returns false for what is not valid or already known. */
  learn(event, via = "file") {
    if (!swm.isValidEvent(event)) return false;
    if (!this.via.has(event.id)) this.via.set(event.id, new Set());
    this.via.get(event.id).add(via);
    if (this.known.has(event.id)) return false;
    this.known.set(event.id, event);
    if (event.pubkey === this.key) this.last = event.id;
    return true;
  }

  // Section 3.3: the own latest event, and what others said last.
  links() {
    const mine = [...this.known.values()].filter((e) => swm.classify(e, this.meeting.id, {}) === "ok"), named = new Set(mine.flatMap(swm.namesOf));
    const heads = mine.filter((e) => e.pubkey !== this.key && e.id !== this.meeting.id && !named.has(e.id)).map((e) => e.id).sort().slice(0, 32);
    return [["E", this.meeting.id, this.relays.urls[0] || "", this.meeting.pubkey], ...(this.last ? [["prev", this.last]] : []), ...(heads.length ? [["seen", ...heads]] : [])];
  }
  async send(kind, tags, content, at = Math.floor(Date.now() / 1000)) {
    const event = swm.signEvent({ kind, created_at: at, tags, content }, this.secret);
    this.learn(event, "own");
    this.sent = await this.relays.publish(event);
    return event;
  }

  async convene({ title, content, topics, closes, relays = this.relays.urls, tags = [] }) {
    this.meeting = await this.send(KIND.NOTICE, [["swarm-meeting", "1", swm.methodIdOf(this.method)], ["title", title], ...topics.map((t) => ["t", t]), ["closes", String(closes)], ...relays.map((r) => ["relay", r]), ...tags], content);
    return this.meeting;
  }
  attend(notice) { this.meeting = notice; this.learn(notice, "notice"); }
  follow(onEvent = () => {}) { return this.relays.subscribe({ "#E": [this.meeting.id] }, (e, url) => { if (this.learn(e, url)) onEvent(e); }); }

  say(act, content, { to = this.meeting, tags = [] } = {}) {
    return this.send(KIND.STATEMENT, [...this.links(), ["K", "9910"], ["P", this.meeting.pubkey], ["e", to.id, "", to.pubkey], ["k", String(to.kind)], ["p", to.pubkey], ["act", act], ...tags], content);
  }
  own(kind, tags, content = "") { return this.send(kind, [["swarm-meeting", "1"], ...this.links(), ...tags], content); }
  open(item, rule, seats, closes, tags = []) { return this.own(KIND.SCOPE, [["item", item.id], ["rule", rule], ...seats.map((s) => ["seat", s]), ["closes", String(closes)], ...tags]); }
  respond(answers, { tags = [], content = "" } = {}) { return this.own(KIND.RESPONSE, [...answers, ...tags], content); }

  /** Lists everything of the meeting that is at hand, except what the filter leaves out. */
  record({ only = () => true, cutoff = Math.floor(Date.now() / 1000), previous = [], tags = [] } = {}) {
    const listed = [...this.known.values()].filter((e) => swm.classify(e, this.meeting.id, {}) === "ok" && only(e)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const ids = listed.map((e) => e.id), inList = new Set(ids), missing = [...new Set(listed.flatMap(swm.namesOf))].filter((i) => !inList.has(i) && !this.known.has(i)).sort();
    return this.own(KIND.RECORD, [["roots", swm.contentRoot(ids), swm.evidenceRoot(listed), String(ids.length)], ["cutoff", String(cutoff)], ...previous.map((r) => ["previous", r.id]), ...(missing.length ? [["missing", ...missing]] : []), ...tags], JSON.stringify(ids));
  }
  minutes(record, summary, entries, { previous = [] } = {}) { return this.own(KIND.MINUTES, [["record", record.id], ...previous.map((m) => ["previous", m.id])], JSON.stringify({ summary, entries })); }

  read(asOf = Math.floor(Date.now() / 1000), extra = {}) { return swm.read({ meeting: this.meeting.id, events: [...this.known.values()], asOf, method: this.method, ...extra }); }
  bundle() { return { swarmMeetingBundle: "1", meeting: this.meeting.id, method: this.method, events: [...this.known.values()].filter((e) => swm.classify(e, this.meeting.id, {}) !== "foreign"), blobs: {} }; }
}

module.exports = { Relays, Participant, swm };
