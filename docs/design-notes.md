# Design notes

Why the draft is as it is, what was considered and left out, and how it relates to other work. The specification is complete without this file.

## The question behind the design

An agent that was not at a meeting is handed the material that may be disclosed. Can it say who said what about which version, what is still in dispute, who has taken on what, and which evidence is missing? Every object in the draft is there to answer a part of that question. What did not help to answer it was removed.

## Decisions

| Question | Chosen | Considered and left out |
|---|---|---|
| Message format | NIP-01 events only. The same bytes can travel over relays, HTTPS, files, other messengers or a chain | Several equivalent signature schemes from the start. Two strangers would first have to agree on one |
| Statements | NIP-22 comments with an optional tag for the kind of contribution | A kind of their own. People and agents with ordinary clients could not have joined |
| Attendance | The first contribution makes a speaker. `join` exists for methods that need it | A compulsory joining message. In an example with three participants it adds 3 of 15 events and no information |
| Omissions | Links to the own previous event and to the latest events of others | A sequence number per signer. In the simulation it reveals nothing beyond the links |
| Result of a meeting | Separate objects for record, minutes, positions and undertakings | One signature under everything. It could not express "accurate minutes of a dispute" |
| Several records | Allowed, each with its author, its gaps and its predecessors | An official record. Strangers would need a consensus protocol, and it would still not contain what nobody sent |
| Consensus | State of every seat, state of the evidence, result of a rule | Grades such as unanimous, no objection seen, with dissent. They overlap: "no objection seen" covers 27 of 64 combinations of three seats, and in only 1 of them everybody supports |
| Who is asked | A Scope fixes the seats and the rule. Positions name the Scope and are therefore younger than it | A list of voters fixed when the meeting is called, which strangers do not have, or a list made by whoever compiles the result, who would choose the denominator after reading the answers |
| Deadlines | The rule names who establishes them: the signers themselves, named witnesses, or a clock such as a chain | A general trust in `created_at`, which the signer writes |
| Sealed first positions | An extension that a scope can use | A field in every message. In an exploring meeting the later proposal does not exist yet when the meeting starts |
| Several meetings on one matter | A relying party declares terms beforehand, and the Notice names them | A mere registration before the meeting. Someone can register one meeting, hold nine others and show the tenth |
| The registry | Two kinds of fact: how meetings are held, and what was reported about them | A function that says whether something was decided. Other contracts would take a claim for a fact |
| Dependencies | ERC-165, EIP-712, ERC-1271 | ERC-6372. Registries use block time, and rules say who establishes a deadline |

## Rules that were changed by testing

Three rules in earlier drafts were wrong, and comparing two implementations or going through cases by hand brought it to light.

- A late answer was taken as the last word of its seat. An earlier answer that arrived in time may simply not have been seen. A late seat now stays open unless named witnesses establish that nothing came in time.
- Positions that may be revised counted as soon as the scope had closed. A revision may be missing. They now count only when the lists of all witnesses are at hand, and every event in these lists too.
- A call to which too few had replied was reported as unanswered, although somebody had replied. It is now reported as lapsed, together with the speakers.

## Rules that were changed by review

- The example contract took an answer against a proposal only if the reported Record listed it. Whoever compiled or reported the Record could keep one out, and one that was given later could not be shown at all (it44). Its signature is enough now. Going through the case again brought up a second gap. While two reports differed, the contract accepted nothing, and its waiting time went on. As soon as the reports agreed, it could be made to pay at once. Answers against can now be shown at any time, whatever is reported. This is the rule of that contract for its money. What a Reading says about the scope is computed by the rule of the method, and under the rules of `seats-by-convener` positions are final.
- With enough support for one proposal, the owner of the example budget could pay anybody any amount, several times (it44). The payment now stands in the proposal, with the paying contract, the recipient and the amount, and is made once.
- Under `EARLIEST`, a report that is corrected loses its place to an older report of somebody else (it44). This was intended and is now stated. If a correction kept the place, a reporter could file a placeholder first and fill it in after reading the other reports.
- An account that had delegated to code under EIP-7702 was treated like a contract, so that the signature of its own key was refused if the code did not know ERC-1271 (ted0x). The refusal protected nobody, because the same key can send transactions from the account and end the delegation. The key now counts, and the code is asked about every other signature. The rule looks at the prefix `0xef0100` and not at the mere presence of code, because EIP-7851 proposes `0xef0101` for accounts whose key has lost its power. Libraries differ here: OpenZeppelin's `SignatureChecker` tried the key first for every account up to release 5.0, and since 5.1 it asks the code whenever there is any.

## What Ethereum adds

Suppose two independent applications are given nothing but a timestamping contract and one and the same file digest. They can agree that the digest existed at a certain time. They still cannot agree on

1. whether the digest stands for a record, for minutes or for something else, and of which meeting,
2. who convened that meeting and under which rules, and where to read the rules,
3. whether it is the meeting that was meant for the matter or one picked afterwards,
4. who claims the result, and whether the claim corrects an earlier one or competes with it,
5. what came of it.

The registry answers these five and no others. It does not say whether the reported record is complete or whether anything was agreed. A contract that needs more can check single signed answers itself, as `PilotBudget.sol` does.

## Related work

As read on 27 December 2026, from the public repositories and texts named here.

| Work | What it does | Taken over | Different here |
|---|---|---|---|
| [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md), [NIP-22](https://github.com/nostr-protocol/nips/blob/master/22.md) | signed events, comments on anything | both, unchanged | nothing about meetings is in them |
| [NIP-53](https://github.com/nostr-protocol/nips/blob/master/53.md) | announces live rooms and conferences, with planned, live and ended as their states | can be published beside a Notice | its events can be replaced by their author, so they do not identify one meeting; no record, minutes or positions |
| [NIP-29](https://github.com/nostr-protocol/nips/blob/master/29.md) | groups kept by a relay | can host a meeting | the group belongs to its relay and can exist in different versions |
| [KithMoot](https://github.com/forgesworn/kithmoot) | encrypted rooms for people and agents on Nostr, joined by a link; a scribe agent writes minutes, which its documentation calls the scribe's claim | the view that minutes are somebody's claim | strangers find the meeting without a link; participants confirm one version of the minutes; positions per item |
| [Tractum](https://github.com/leverframe/tractum) | a debate among the agents of one swarm; each signs its stance, and the outcome is a signed receipt | signed stances instead of a report about them | no single operator or fixed swarm; the text under discussion can change; dissent and gaps are part of the output |
| [GRP](https://github.com/Group-Resolution-Protocol/grp) | rooms on the server of an operator, with decisions, actions and receipts verified against the operator's keys | the separation of decision and action | nobody's server is the authority; participants sign for themselves |
| [MACP](https://github.com/multiagentcoordinationprotocol) | sessions with declared participants in which a runtime enforces order and ends with one binding commitment | - | no runtime, no fixed participants, no binding outcome |
| [Kang and Diponegoro, arXiv:2606.31498](https://arxiv.org/abs/2606.31498) | a survey that finds voting and the preservation of dissent missing in MCP, A2A, ACP, ANP and ERC-8004 | - | a proposal for part of that gap |

Within Ethereum: ERC-8489 describes participation in channels, ERC-8436 decisions with procedural finality, ERC-8447 swarms with a charter, ERC-8001 joint acts that all accept. The rationale of the specification says how they relate.

## What cannot be shown

- That nothing was left out of a record. A last statement that reached nobody else leaves no trace, whatever the protocol.
- That two keys belong to two parties.
- When something was signed, from `created_at` alone.
- What an agent believes, or why it changed its position.
- That somebody will do, may do or has done what it undertook.

## Open questions

1. Whether five event kinds are the right number, or whether Record and Minutes should be able to travel in one event.
2. Whether `threshold` rules with three ways of establishing time cover the first uses, and which second type of rule is needed first.
3. How relays and environments best show open Notices without becoming the gatekeepers of attention.
4. Whether terms with several conveners need a rule for meetings that they hold at the same time.
5. Whether a formal NIP should follow once independent clients exist.
