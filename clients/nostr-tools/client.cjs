"use strict";
// A participant built on nostr-tools, a library that knows nothing about meetings. Signing, checking and the
// connection to relays are those of the library; only the tags of the ERC are added here.
const { finalizeEvent, getPublicKey, verifyEvent, generateSecretKey } = require("nostr-tools/pure");
const { Relay, useWebSocketImplementation } = require("nostr-tools/relay");
const { hexToBytes } = require("nostr-tools/utils");
const { createHash } = require("node:crypto");
useWebSocketImplementation(require("ws"));

const now = () => Math.floor(Date.now() / 1000);
const sha = (...b) => { const h = createHash("sha256"); b.forEach((x) => h.update(x)); return h.digest(); };
const tree = (l) => { if (l.length === 1) return sha(Buffer.from([0]), l[0]); let k = 1; while (2 * k < l.length) k *= 2; return sha(Buffer.from([1]), tree(l.slice(0, k)), tree(l.slice(k))); };

class NostrParticipant {
  constructor({ secret, urls }) {
    this.sk = secret ? hexToBytes(secret) : generateSecretKey();
    this.key = getPublicKey(this.sk);
    this.urls = urls;
    this.relays = new Map();
    this.known = new Map();
    this.via = new Map();
    this.last = null;
  }
  async connect(urls = this.urls) {
    for (const url of urls) if (!this.relays.has(url)) { try { this.relays.set(url, await Relay.connect(url)); } catch { /* down */ } }
    return [...this.relays.keys()];
  }
  onlineRelays() { return [...this.relays.values()].filter((r) => r.connected); }
  learn(e, via = "file") {
    if (!verifyEvent(structuredClone(e))) return false;
    if (!this.via.has(e.id)) this.via.set(e.id, new Set());
    this.via.get(e.id).add(via);
    if (this.known.has(e.id)) return false;
    this.known.set(e.id, e);
    if (e.pubkey === this.key) this.last = e.id;
    return true;
  }
  listen(filter, onEvent) { return this.onlineRelays().map((r) => r.subscribe([filter], { onevent: (e) => { if (this.learn(e, r.url)) onEvent(e); } })); }
  attend(notice) { this.meeting = notice; this.learn(notice, "notice"); }

  links() {
    const named = new Set(), others = [];
    for (const e of this.known.values()) for (const t of e.tags) if (t[0] !== "E") t.slice(1).forEach((v) => named.add(v));
    for (const e of this.known.values()) if (e.pubkey !== this.key && e.id !== this.meeting.id && !named.has(e.id) && e.tags.some((t) => t[0] === "E" && t[1] === this.meeting.id)) others.push(e.id);
    return [["E", this.meeting.id, "", this.meeting.pubkey], ...(this.last ? [["prev", this.last]] : []), ...(others.length ? [["seen", ...others.sort().slice(0, 32)]] : [])];
  }
  async send(kind, tags, content = "", created_at = now()) {
    const e = finalizeEvent({ kind, created_at, tags, content }, this.sk), plain = { id: e.id, pubkey: e.pubkey, created_at, kind, tags, content, sig: e.sig };
    this.learn(plain, "own");
    this.sent = {};
    await Promise.all(this.onlineRelays().map((r) => Promise.race([r.publish(plain), new Promise((_, no) => setTimeout(no, 3000, "no answer"))]).then(() => { this.sent[r.url] = "accepted"; }, (why) => { this.sent[r.url] = String(why); })));
    return plain;
  }
  /** An ordinary NIP-22 comment. The act is the only thing about it that a common client would not write. */
  comment(content, { to = this.meeting, act, tags = [] } = {}) {
    return this.send(1111, [...this.links(), ["K", "9910"], ["P", this.meeting.pubkey], ["e", to.id, "", to.pubkey], ["k", String(to.kind)], ["p", to.pubkey], ...(act ? [["act", act]] : []), ...tags], content);
  }
  own(kind, tags, content = "") { return this.send(kind, [["swarm-meeting", "1"], ...this.links(), ...tags], content); }
  record({ only = () => true, cutoff = now(), previous = [], missing = [] } = {}) {
    const list = [...this.known.values()].filter((e) => (e.id === this.meeting.id || e.tags.some((t) => t[0] === "E" && t[1] === this.meeting.id)) && only(e)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const id = (e) => Buffer.from(e.id, "hex"), root = (leaf) => tree(list.map(leaf)).toString("hex");
    return this.own(9912, [["roots", root(id), root((e) => Buffer.concat([id(e), Buffer.from(e.sig, "hex")])), String(list.length)], ["cutoff", String(cutoff)], ...previous.map((r) => ["previous", r.id]), ...(missing.length ? [["missing", ...missing]] : [])], JSON.stringify(list.map((e) => e.id)));
  }
  minutes(record, summary, entries, { previous = [] } = {}) { return this.own(9913, [["record", record.id], ...previous.map((m) => ["previous", m.id])], JSON.stringify({ summary, entries })); }
  close() { for (const r of this.relays.values()) r.close(); }
}

module.exports = { NostrParticipant };
