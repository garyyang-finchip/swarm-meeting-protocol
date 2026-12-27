"use strict";
// T1, participant C (nostr-tools). Knows one relay and follows a topic. Any common Nostr client can do what it does up
// to its first comment.
//   configuration, as JSON in argv[2]: { relays, follows, out }
const { NostrParticipant } = require("../clients/nostr-tools/client.cjs");
const fs = require("node:fs");
const { relays, follows, out } = JSON.parse(process.argv[2]);
const say = (x) => console.log(JSON.stringify({ at: Date.now(), ...x }));
const first = (e, n) => (e.tags.find((t) => t[0] === n) || [])[1], act = (e) => first(e, "act") || "statement", sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const me = new NostrParticipant({ urls: relays });
  say({ key: me.key, connected: await me.connect() });
  const notice = await new Promise((found) => me.listen({ kinds: [9910], "#t": follows, since: Math.floor(Date.now() / 1000) - 60 }, (e) => { if (Number(first(e, "closes")) > Date.now() / 1000 + 2) found(e); }));
  say({ found: notice.id });
  await me.connect(notice.tags.filter((t) => t[0] === "relay").map((t) => t[1]));
  me.attend(notice);
  const heard = [];
  me.listen({ "#E": [notice.id] }, (e) => heard.push(e));
  await sleep(700);
  const e1 = await me.comment("120 runs under M2, 17 failures, all in tables with merged cells.", { act: "evidence" });
  say({ did: "evidence", id: e1.id });

  const done = new Set(), closes = Number(first(notice, "closes"));
  while (Date.now() / 1000 < closes + 12) {
    await sleep(200);
    for (const e of heard.splice(0)) {
      if (act(e) === "proposal" && e.pubkey !== me.key) {
        const o = await me.comment("Splitting loses the header row, and the model then guesses the columns.", { to: e, act: "objection" });
        const a = await me.comment("Split tables at merged cells before retrieval and repeat the header row, as a pilot in one repository.", { to: e, act: "amendment", tags: [["amends", e.id]] });
        const p = await me.own(9914, [["stance", a.id, "support"]]);
        say({ did: "objection, amendment, position", id: a.id, objection: o.id, position: p.id });
      }
      if (act(e) === "action" && e.pubkey !== me.key) say({ did: "undertaking", id: (await me.own(9914, [["undertake", e.id, "accept"]], "I can run them today.")).id, on: e.id });
    }
    if (Date.now() / 1000 > closes + 1 && !done.has("minutes")) {
      done.add("minutes");
      const record = await me.record(), all = [...me.known.values()].filter((e) => e.id !== record.id), text = (e) => e.content;
      const says = (n, v) => all.filter((e) => e.kind === 9914 && e.tags.some((t) => t[0] === n && t[2] === v));
      const minutes = await me.minutes(record, "Failures of the retrieval skill under M2 come with merged cells. Splitting tables is proposed, amended to keep the header row, as a pilot. The runs are to be repeated.", [
        ...all.filter((e) => act(e) === "evidence").map((e) => ({ type: "evidence", text: text(e), refs: [e.id] })),
        ...all.filter((e) => ["proposal", "amendment"].includes(act(e))).map((e) => ({ type: "proposal", text: text(e), refs: [e.id] })),
        ...all.filter((e) => act(e) === "objection").map((e) => ({ type: "objection", text: text(e), refs: [e.id] })),
        ...all.filter((e) => act(e) === "amendment").map((e) => { const s = says("stance", "support").filter((r) => r.tags.some((t) => t[1] === e.id)); return { type: "agreement", text: `${s.length} keys support the amended text.`, refs: s.map((r) => r.id) }; }),
        ...all.filter((e) => act(e) === "action").map((e) => ({ type: "action", text: "Undertaken by one key: " + text(e), refs: [e.id, ...says("undertake", "accept").map((r) => r.id)] })),
        { type: "open", text: "The convener has not commented on the proposal. Why M1 copes with merged cells is not known.", refs: [notice.id] },
      ]);
      say({ did: "record and minutes", record: record.id, minutes: minutes.id, sent: me.sent });
      done.add(record.id); me.recordId = record.id; me.minutesId = minutes.id;
    }
    const answer = me.recordId && [...me.known.values()].find((e) => e.kind === 9914 && e.pubkey !== me.key && e.tags.some((t) => t[1] === me.recordId));
    if (answer) {
      await me.own(9914, [["record", me.recordId, "confirm"], ["minutes", me.minutesId, "confirm"]]);
      const archive = await me.record({ previous: [me.known.get(me.recordId)] });
      say({ did: "archive", id: archive.id, relays: me.onlineRelays().map((r) => r.url) });
      break;
    }
  }
  fs.writeFileSync(out, JSON.stringify({ swarmMeetingBundle: "1", meeting: notice.id, method: null, events: [...me.known.values()], blobs: {} }));
  say({ did: "left" });
  me.close();
  process.exit(0);
})();
