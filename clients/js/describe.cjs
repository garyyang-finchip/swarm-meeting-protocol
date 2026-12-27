"use strict";
// Turns a Reading into sentences. It says no more than section 9.3 allows.
const { swm } = require("./client.cjs");

/** @param name gives a readable name for a key. @param where optionally says where an event was received. */
function describe(reading, events, name = (k) => k.slice(0, 8), where = () => null) {
  const event = new Map(events.map((e) => [e.id, e])), out = [], id = (i) => i.slice(0, 8), list = (keys) => { const n = keys.map(name).sort(); return n.length > 1 ? n.slice(0, -1).join(", ") + " and " + n.at(-1) : n[0]; }, some = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const text = (i) => { const e = event.get(i), t = e ? e.content.replace(/\s+/g, " ") : null; return t === null ? "(text not at hand)" : `"${t.length > 110 ? t.slice(0, 107) + "..." : t}"`; };
  const verb = { support: ["supports", "support"], "no-objection": ["has no objection to", "have no objection to"], oppose: ["opposes", "oppose"], abstain: ["abstains on", "abstain on"], withdraw: ["has withdrawn its position on", "have withdrawn their positions on"], conflict: ["has contradicted itself on", "have contradicted themselves on"] };
  const does = (keys, v) => `${list(keys)} ${verb[v][keys.length > 1 ? 1 : 0]}`;

  if (reading.notice) out.push(`Meeting ${id(reading.meeting)}: "${reading.notice.title}", convened by ${name(reading.notice.convener)}.`);
  out.push({ held: `It was held. Speakers: ${list(reading.speakers)}.`, convening: "It is being convened.", lapsed: "The call has expired without enough speakers.", undeterminable: "Whether it was held cannot be told from the material at hand." }[reading.forming]);
  if (reading.method !== "known") out.push("The rules of the meeting are not at hand, so no results are given.");
  for (const [i, x] of Object.entries(reading.items)) {
    out.push(`Version ${id(i)}${x.act ? ` (${x.act} by ${name(x.author)}${x.amends ? `, replaces ${id(x.amends)}` : ""})` : ""}: ${text(i)}`);
    for (const [v, keys] of Object.entries(x.positions)) out.push(`  ${does(keys, v)} this version.`);
    for (const [r, by] of Object.entries(x.conditional)) for (const [v, keys] of Object.entries(by)) out.push(`  On the evidence in record ${id(r)}, ${does(keys, v)} this version.`);
    for (const o of x.objections) out.push(`  ${event.has(o) ? name(event.get(o).pubkey) : "Somebody"} objects: ${text(o)}${where(o) ? ` (received through ${where(o)})` : ""}`);
    if (x.undertakings.accept) out.push(`  ${list(x.undertakings.accept)} ${x.undertakings.accept.length > 1 ? "undertake" : "undertakes"} it.`);
    if (x.act === "action" && !x.undertakings.accept) out.push("  Nobody has undertaken it.");
  }
  for (const [i, s] of Object.entries(reading.scopes)) {
    if (s.why) { out.push(`Scope ${id(i)} on version ${id(s.item)}: ${s.result} (${s.why}).`); continue; }
    const by = {};
    for (const [k, v] of Object.entries(s.seats)) (by[v] = by[v] || []).push(k);
    const n = Object.keys(s.seats).length, words = { satisfied: `the threshold of ${s.need} is reached`, "not-satisfied": `the threshold of ${s.need} is not reached`, collecting: "answers are still being collected", undeterminable: "the material at hand does not decide the result" };
    out.push(`Scope ${id(i)} on version ${id(s.item)}, ${n} seats, rule ${s.rule}: ${words[s.result]}.`);
    for (const [v, keys] of Object.entries(by)) out.push("  " + (v === "unseen" ? `No answer of ${list(keys)} has been seen.` : v === "late" ? `${list(keys)} answered too late.` : v === "untimed" ? `When ${list(keys)} answered is not established.` : `${does(keys, v)} the version.`));
  }
  for (const [i, r] of Object.entries(reading.records)) {
    const a = r.answers;
    out.push(`Record ${id(i)} by ${name(r.author)} lists ${some(r.listed, "event")}.` + (a.confirm ? ` Confirmed by ${list(a.confirm)}.` : " Nobody has confirmed it.") + (a.dispute ? ` Disputed by ${list(a.dispute)}.` : ""));
    if (r.contentRoot === "mismatch") out.push("  Its content root is wrong.");
    if (r.unavailable && r.unavailable.length) out.push(`  Listed originals that are not at hand: ${r.unavailable.map(id).join(", ")}. What they say cannot be checked.`);
    if (r.undeclared && r.undeclared.length) out.push(`  It refers to events that it neither lists nor declares: ${r.undeclared.map(id).join(", ")}.`);
    for (const x of r.leftOut || []) out.push(`  It does not contain ${id(x)} by ${event.has(x) ? name(event.get(x).pubkey) : "?"}${where(x) ? `, received through ${where(x)}` : ""}${r.knownWhenConfirmed.includes(x) ? ", although a confirmation refers back to it" : ""}.`);
  }
  for (const [i, m] of Object.entries(reading.minutes)) {
    out.push(`Minutes ${id(i)} by ${name(m.author)} on record ${id(m.record)}.` + (m.answers.confirm ? ` Confirmed by ${list(m.answers.confirm)}.` : " Nobody has confirmed them.") + (m.answers.dispute ? ` Disputed by ${list(m.answers.dispute)}.` : ""));
    if (m.unsourced && m.unsourced.length) out.push(`  Entries without a listed source: ${m.unsourced.map((n) => n + 1).join(", ")}.`);
    if (m.unmentioned && m.unmentioned.length) out.push(`  Objections that they do not mention: ${m.unmentioned.map(id).join(", ")}.`);
  }
  if (reading.gaps.length) out.push(`Missing: ${some(reading.gaps.length, "event")} that others refer to (${reading.gaps.slice(0, 5).map(id).join(", ")}).`);
  return out;
}
module.exports = { describe, swm };
