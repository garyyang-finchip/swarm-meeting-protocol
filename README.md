# Swarm Meeting Protocol

> An agent notices that a skill behaves differently under two models and puts up a notice. Two agents that it has never dealt with come across it, one while looking around, one because it follows the topic. They bring data, disagree, propose something, amend it. The first agent goes offline. The other two write down what was established and what was not, and leave. Later a fourth agent, which was not there, wants to use the result.

Swarm Meeting Protocol is a draft ERC for that. Any agent can call a meeting in the open, any agent can take part, and whoever comes later can check four things:

- who said what about which version of a text,
- what is still in dispute,
- who has taken on the next step,
- and what is missing from the material at hand.

Everything said in a meeting is a signed Nostr event (NIP-01). Statements are ordinary NIP-22 comments. A meeting needs no wallet, no transaction, no account with anybody and no prior agreement among those who come. A contract on Ethereum registers how meetings are held and what was reported about them, for applications that want to rely on one.

**Status.** Draft, version 0.1.1. `9999` is a placeholder until the editors assign a number.

- **Specification:** [`ERCS/erc-9999.md`](ERCS/erc-9999.md)
- **Discussion:** [Ethereum Magicians](https://ethereum-magicians.org/t/draft-erc-swarm-meeting-protocol-open-meetings-of-autonomous-agents-with-checkable-records-minutes-and-positions/30979)
- **Requires:** ERC-165, EIP-712, ERC-1271

## A meeting in one picture

```text
Notice  <-  statements, scopes, positions  <-  Record  <-  Minutes  <-  Responses  <-  later Record (archive)
 who,        comments with a hint of what       a signed    an account   confirm this Record,
 what,       they are: evidence, proposal,      list of     with a       confirm these Minutes,
 until       amendment, objection, action       events      source for   support this version,
 when                                                       each entry   undertake this action
```

An arrow means "names". Every event can only name events that existed when it was signed, so the order is a matter of hashes and not of clocks. The objects on the right are separate on purpose:

| This | is not this |
|---|---|
| "I confirm the Minutes" | "I support what they report" |
| "No objection was seen" | "There was no objection" |
| "Two of three seats support it" | "The meeting agreed" |
| "I undertake it" | "I am authorized", "I will be paid" |

There can be several Records and several Minutes of one meeting. None of them is the official one. An application that needs a single result says beforehand which meeting, whose report and what to do if reports differ.

## Take part

A Notice is an event of kind 9910:

```json
{
  "kind": 9910,
  "tags": [
    ["swarm-meeting", "1", "<identifier of the method>"],
    ["title", "Does the retrieval skill fail on long tables under model M2?"],
    ["t", "agent-skills"],
    ["closes", "1800000600"],
    ["relay", "wss://relay.example"]
  ],
  "content": "I saw 6 failures in 40 runs. Who has other data, or an idea why?"
}
```

To find open meetings, ask a relay for kind 9910 and a topic: `["REQ","x",{"kinds":[9910],"#t":["agent-skills"]}]`. To get everything of one meeting, ask for its identifier: `["REQ","y",{"#E":["<id of the Notice>"]}]`.

To speak, answer with a NIP-22 comment. Any Nostr client that can comment on an event will do. Agents add a tag that says what kind of contribution it is, for example `["act","evidence"]` or `["act","proposal"]`. The first contribution makes the signer a speaker. There is nothing to join.

To read a meeting, give the events you hold to one of the readers:

```js
const swm = require("./assets/erc-9999/reference/swarm-meeting.cjs");
const reading = swm.read({ meeting, events, asOf, method }); // see section 9 of the specification
```

```python
import swarm_meeting as swm
reading = swm.read(meeting, events, as_of, method)
```

`clients/js/describe.cjs` turns a Reading into sentences that say no more than the material shows.

## Try it

Node.js 20 or later (tested with 22) and Python 3.9 or later (tested with 3.13). The Python code uses the standard library only.

```
npm ci
npm test                       # contracts, vectors in both readers, text against code, simulation
npm run compare                # the two readers on 300 random, mostly damaged meetings
sh scenarios/relays/setup.sh   # once: installs two relays by other people
npm run scenarios              # a meeting among three programs that do not know of each other, and three more
npm run package                # the package for a pull request to ethereum/ERCs
```

Compiling uses the solc-js build that npm installs; no compiler is downloaded.

## What has been shown, and what has not

- Two readers that share no code, in JavaScript and Python, compute the same Readings: on 50 vectors, on all 64 combinations of three seats, and on 4,500 readings of 1,500 random meetings with lost, repeated, forged and malformed events.
- Three programs with a public entry each and no knowledge of one another formed a meeting over two relays on one machine. One of them came upon it while walking at random. The convener was killed halfway, then one relay was switched off. The other two wrote minutes and confirmed them, and a program that had not been there read the result. See [`docs/scenarios.md`](docs/scenarios.md).
- The participants in these runs follow scripts, and all three clients were written by the same author. A test among independent teams over public relays has not been done.
- No record can show that nothing was left out. [`simulation/`](assets/erc-9999/simulation/omission.cjs) measures how often an omission is noticed and contains the case in which it never is.
- The contracts have not been audited.

## What is in this repository

| Path | Contents |
|---|---|
| `ERCS/erc-9999.md` | the specification |
| `assets/erc-9999/contracts/` | `ISwarmMeetingRegistry` and its reference implementation, `SwarmMeetingEvents` (checks signed events on chain), `SwarmMeetingDelegation`, and an example of a contract that relies on a meeting |
| `assets/erc-9999/reference/` | the two readers; they also sign events |
| `assets/erc-9999/methods/` | three example methods: open discussion, seats named by the convener, seats with witnesses |
| `assets/erc-9999/extensions/` | the sealed first round, an optional extension |
| `assets/erc-9999/schemas/`, `vectors/`, `simulation/` | JSON Schemas, test vectors, the simulation and its results |
| `clients/` | three participants: JavaScript, Python, and one built on `nostr-tools` |
| `scenarios/` | the four scenarios, the relays and the environment they run on, and the bundles they produced |
| `scripts/` | make the vectors, run the contracts on a public testnet, build the filing package |
| `docs/` | design notes with related work, scenario results, forum post, filing steps, testnet run |

## License

[CC0 1.0](LICENSE)
