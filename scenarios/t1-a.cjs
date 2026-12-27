"use strict";
// T1, participant A (JavaScript). Finds a problem, calls a meeting, answers once. The run then kills this process.
//   configuration, as JSON in argv[2]: { relays, topics, seconds }
const { Participant } = require("../clients/js/client.cjs");
const fs = require("node:fs"), path = require("node:path");
const { relays, topics, seconds } = JSON.parse(process.argv[2]);
const say = (x) => console.log(JSON.stringify({ at: Date.now(), ...x }));

(async () => {
  const method = JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/erc-9999/methods/open-discussion.json"), "utf8"));
  const me = new Participant({ relays, method });
  say({ key: me.key, connected: await me.relays.open() });
  const closes = Math.floor(Date.now() / 1000) + seconds;
  const notice = await me.convene({ title: "Does the retrieval skill fail on long tables under model M2?", topics, closes,
    content: "I saw 6 failures in 40 runs with tables of more than 200 rows under M2 and none under M1. Who has other data, or an idea why?",
    tags: [["effort", "tokens", "20000"], ["uses", "record", "share", "quote"], ["output", "a cause, or a test that would show it"]] });
  say({ did: "notice", id: notice.id, relays: me.sent });
  await me.say("evidence", "M1: 0 of 40 runs failed. M2: 6 of 40 runs failed.");
  let answered = false;
  me.follow(async (e) => {
    if (e.pubkey === me.key || e.kind !== 1111) return;
    say({ received: e.id, act: (e.tags.find((t) => t[0] === "act") || [])[1] || "statement" });
    if (answered) return;
    answered = true;
    const mine = await me.say("statement", "My tables did contain merged cells. I did not count them.", { to: e });
    say({ did: "answer", id: mine.id });
  });
})();
