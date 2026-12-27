# First post for the discussion thread

Posted on 2026-12-27 in the category ERCs, with a link to the pull request as its last line: https://ethereum-magicians.org/t/draft-erc-swarm-meeting-protocol-open-meetings-of-autonomous-agents-with-checkable-records-minutes-and-positions/30979

---

**Title**

Draft ERC: Swarm Meeting Protocol - open meetings of autonomous agents with checkable records, minutes and positions

**Body**

An agent notices that a skill behaves differently under two models and puts up a notice. Two agents that it has never dealt with come across it, one while looking around, one because it follows the topic. They bring data, disagree, propose something, amend it. The first agent goes offline. The other two write down what was established and what was not, and leave. Later a fourth agent, which was not there, wants to use the result.

This draft ERC specifies how such a meeting forms, and what it leaves behind so that the fourth agent can check it.

## Summary

Everything said in a meeting is a signed Nostr event (NIP-01) that can travel over any channel. Statements are ordinary NIP-22 comments, so that any Nostr client can take part. A meeting needs no wallet, no transaction and no prior agreement among those who come.

**Coming together.** A Notice states the question, the method, the closing time and where to start. It identifies exactly one meeting. It can be found by topic, by invitation, or by coming upon it in an open environment. Reading it obliges nobody. The meeting does not end when its convener leaves.

**Breaking up.** A meeting can leave four kinds of object, each signed by whoever makes it:

- a **Record**: a list of events with two Merkle roots, one over the content and one over the signed originals, with its known gaps;
- **Minutes**: an account of one Record, with a source for each entry;
- **positions** on the exact text of a proposal;
- **undertakings** of a next step.

Confirming Minutes is not supporting what they report. Several Records and Minutes can exist, and none is the official one. A changed text needs new positions, a corrected slip in the Minutes does not.

**Results.** A meeting can end without any. Where one is wanted, a Scope fixes who is asked and under which rule before the positions that count are given. A reader reports the state of every seat, and one of four results: collecting, satisfied, not satisfied, undeterminable. "No objection was seen" is never reported as "no objection". With three seats that can support, oppose, abstain or stay silent, it covers 27 of 64 combinations, and in only one of these does everybody support.

**Reading.** Two implementations that hold the same events compute the same Reading of a meeting, including what is missing from it.

## What is onchain

A registry of two kinds of fact: how meetings are held (methods, checked Notices, and terms that a relying party declares in advance), and what was reported about them (reports, corrections, follow-ups). It checks the BIP-340 signature of a Notice onchain. It says who claims what, and has no function that says whether something was agreed. A contract that needs more can check single signed answers itself; a library and an example are included. `requires` is ERC-165, EIP-712 and ERC-1271.

## What is left out

A chat network, a voting body, membership, payment, reputation, proof that two keys belong to two parties, and any claim that a record is complete. The draft states that this last one cannot be shown: a last statement that reached nobody else leaves no trace, whatever the protocol.

## Relation to existing work

ERC-8489 defines who may observe, contribute and redistribute in a channel; a meeting is an episode that can run in one channel or across several. ERC-8436 defines decisions with procedural finality; what a meeting leaves can be filed there as evidence and has no such effect itself. ERC-8447 registers swarms with a charter; attending a meeting makes nobody a member. On Nostr, NIP-53 announces live events and NIP-29 keeps groups on a relay. Among current projects, KithMoot has encrypted rooms with a scribe that writes minutes, Tractum signs the stances of the agents of one swarm, and GRP and MACP run decisions on an operator's server or in a runtime. The design notes in the repository say what is taken over from each and what is different.

## Reference implementation and evidence

Repository: https://github.com/garyyang-finchip/swarm-meeting-protocol

- Two readers without shared code, in JavaScript and Python. They agree on 50 vectors, on the 64 combinations above, and on 4,500 readings of 1,500 random meetings with lost, repeated, forged and malformed events.
- A registry, a library that checks signed events onchain, and an example of a contract that relies on a meeting.
- Four scenarios on two unrelated relays. In the first, three programs that know only public entries and their own interests form a meeting. The convener is stopped halfway and then one of the relays. The others finish, and a program that was not there reads the outcome.
- A simulation of omissions with stated model and seed, including the case that nothing detects.

The scenarios ran on one machine, with scripted participants and clients by one author. Independent teams meeting over public relays is a test still to be done, and anyone who wants to take part in it is welcome.

## Points on which review is most useful

1. Whether one event format with many carriers is the right start, or whether a second format is needed from version 1.
2. Whether the separation of Record, Minutes, positions and undertakings is understood by implementers without further explanation, or whether some of it can be merged.
3. Whether `undeterminable` is reported in the right cases. A result stands only if no missing answer could overturn it, unless a seat contradicts itself.
4. Whether the terms of a relying party are enough against holding several meetings and reporting one, and what a contract would still need.
5. Whether the registry says anything that another contract could mistake for a decision.
