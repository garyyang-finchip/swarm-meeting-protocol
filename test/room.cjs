"use strict";
// Builds meetings for tests and vectors: fixed keys, a clock under control, reproducible signatures.
const swm = require("../assets/erc-8589/reference/swarm-meeting.cjs");
const { KIND } = swm;

const secretOf = (name) => swm.hex(swm.sha256("swarm-meeting-protocol test key: " + name));
const ZERO = Buffer.alloc(32);

class Room {
  constructor({ start = 1800000000, relay = "wss://relay.example" } = {}) {
    this.now = start;
    this.relay = relay;
    this.events = [];
    this.last = new Map(); // key -> id of its latest event
    this.blobs = {};
  }

  key(name) { return swm.publicKeyOf(secretOf(name)); }

  sign(name, kind, tags, content = "", { at, aux = ZERO, keep = true } = {}) {
    const e = swm.signEvent({ kind, created_at: at === undefined ? this.now : at, tags, content }, secretOf(name), aux);
    if (keep) { this.events.push(e); this.last.set(e.pubkey, e.id); }
    return e;
  }

  notice(name, { method, title = "Question", topics = ["test"], closes = this.now + 3600, content = "", tags = [], ...rest }) {
    this.method = method;
    this.meeting = this.sign(name, KIND.NOTICE, [["swarm-meeting", "1", swm.methodIdOf(method)], ["title", title], ...topics.map((t) => ["t", t]),
      ["closes", String(closes)], ["relay", this.relay], ...tags], content, rest);
    return this.meeting;
  }

  // The tags that every event after the Notice carries. `seen` is a list of events.
  links(name, { seen = [], prev = this.last.get(this.key(name)) } = {}) {
    const out = [["E", this.meeting.id, this.relay, this.meeting.pubkey]];
    if (prev) out.push(["prev", prev]);
    if (seen.length) out.push(["seen", ...seen.map((e) => e.id || e)]);
    return out;
  }

  say(name, act, content, { to = this.meeting, tags = [], seen, prev, ...rest } = {}) {
    return this.sign(name, KIND.STATEMENT, [...this.links(name, { seen, prev }), ["K", "9910"], ["P", this.meeting.pubkey],
      ["e", to.id, this.relay, to.pubkey], ["k", String(to.kind)], ["p", to.pubkey], ...(act ? [["act", act]] : []), ...tags], content, rest);
  }

  other(name, kind, own, content, { seen, prev, tags = [], ...rest } = {}) {
    return this.sign(name, kind, [["swarm-meeting", "1"], ...this.links(name, { seen, prev }), ...own, ...tags], content, rest);
  }

  scope(name, item, rule, seats, { closes = this.now + 600, witnesses = [], evidence, round, ...rest } = {}) {
    return this.other(name, KIND.SCOPE, [["item", item.id || item], ["rule", rule], ...seats.map((s) => ["seat", this.key(s)]), ["closes", String(closes)],
      ...witnesses.map((w) => ["witness", this.key(w)]), ...(evidence ? [["evidence", evidence.id]] : []), ...(round ? [["round", round]] : [])], "", rest);
  }

  record(name, events, { cutoff = this.now, missing = [], excluded = [], previous = [], closing, commits, external = false, ...rest } = {}) {
    const list = [...new Map(events.map((e) => [e.id, e])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    const ids = list.map((e) => e.id), text = JSON.stringify(ids);
    const own = [["roots", swm.contentRoot(ids), swm.evidenceRoot(list), String(ids.length)], ["cutoff", String(cutoff)],
      ...(missing.length ? [["missing", ...missing.map((e) => e.id || e)]] : []), ...excluded.map(([e, why]) => ["excluded", e.id || e, why]),
      ...previous.map((e) => ["previous", e.id]), ...(closing ? [["closing", closing.id]] : []), ...(commits ? [["commits", commits.id]] : [])];
    if (external) {
      const hash = swm.hex(swm.sha256(text));
      this.blobs[hash] = text;
      own.push(["manifest", hash, "https://example.com/" + hash]);
    }
    return this.other(name, KIND.RECORD, own, external ? "" : text, rest);
  }

  minutes(name, record, summary, entries, { previous = [], ...rest } = {}) {
    const content = JSON.stringify({ summary, entries: entries.map(([type, text, ...refs]) => ({ type, text, refs: refs.map((e) => e.id || e) })) });
    return this.other(name, KIND.MINUTES, [["record", record.id], ...previous.map((e) => ["previous", e.id])], content, rest);
  }

  respond(name, answers, { supersedes = [], omits = [], content = "", ...rest } = {}) {
    return this.other(name, KIND.RESPONSE, [...answers.map((a) => a.map((x) => (x && x.id ? x.id : x))),
      ...supersedes.map((e) => ["supersedes", e.id]), ...omits.map((e) => ["omits", e.id])], content, rest);
  }

  commit(name, scope, value, salt = swm.hex(swm.sha256("salt " + name + scope.id)), rest = {}) {
    const hash = swm.hex(swm.sha256(swm.unhex(scope.id), swm.unhex(this.key(name)), swm.unhex(salt), Buffer.from(value)));
    return Object.assign(this.say(name, "commit", "", { tags: [["scope", scope.id], ["x", hash]], ...rest }), {});
  }

  reveal(name, scope, list, commitment, value, salt = swm.hex(swm.sha256("salt " + name + scope.id)), rest = {}) {
    return this.say(name, "reveal", "", { tags: [["scope", scope.id], ["commits", list.id], ["commit", commitment.id], ["value", value], ["salt", salt]], ...rest });
  }

  bundle(events = this.events) { return { swarmMeetingBundle: "1", meeting: this.meeting.id, method: this.method, events, blobs: this.blobs }; }
  read(asOf = this.now, { events = this.events, anchors = [], method = this.method, blobs = this.blobs } = {}) {
    return swm.read({ meeting: this.meeting.id, events, asOf, method, blobs, anchors });
  }
}

module.exports = { Room, secretOf, swm };
