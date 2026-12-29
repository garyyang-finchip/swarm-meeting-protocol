# Changelog

## 0.2.0 on Sepolia (2026-12-29)

Specification, contracts, readers and vectors are unchanged.

- `deployments/` has the run of version 0.2.0 on Sepolia, and `docs/testnet-run.md` describes it.
- `scripts/check-evidence.cjs` compares that run with the chain. It needs no key.
- `scripts/sepolia-evidence.cjs` also shows an answer against before there is a report, and has a contract check a claim to speak for an account that has delegated to code.

## 0.2.0 (2026-12-29)

Changes after the first reviews in the discussion thread, by it44 and ted0x.

Specification:

- Section 4.4: a signature by the key of an account that has delegated to code under EIP-7702 is valid without asking the code. Other signatures for such an account, and all signatures for contract accounts, are still checked with ERC-1271. Whoever reports a check names the block whose state was read.
- Section 10.4 says that a corrected report has the place of its own filing. The registry has done so from the start.
- Section 10.6: a contract that acts on answers should count an answer against on its signature alone, and should give support no effect beyond the text that was supported.

Contracts:

- `SwarmMeetingDelegation.isSignedBy` follows section 4.4.
- `PilotBudget`, the example: an answer against needs no proof that a report lists it, can be shown at any time and stays when a report is corrected. A proposal names its payment in a tag, and is paid once. The waiting time is set when the contract is made.
- `SwarmMeetingEvents.toDecimal` is new. The registry used a private copy of it before. Interface, identifier and behaviour of the registry are unchanged.

The testnet script shows a withdrawal that is younger than the report, and one payment.

## 0.1.2 (2026-12-29)

- The editors assigned the number 8589. The specification is `ERCS/erc-8589.md`, its assets are in `assets/erc-8589/`, and the `$id` of the JSON Schemas has the number too. Contracts, readers, events, methods, vectors and results are unchanged.
- `discussions-to` has the new address of the discussion thread.

## 0.1.1 (2026-12-27)

- The event and registry vectors no longer contain private keys. They state the text from which each test key is made, so that everybody can still produce the same signatures. No event, identifier, signature, root or Reading has changed.
- `discussions-to` is the address of the discussion thread.
- `npm run package` fails if the package contains a private key.

## 0.1.0 (2026-12-27)

First complete version: specification, registry contracts, two independent readers, three participant clients, vectors, schemas, simulation and scenarios. The number 9999 was a placeholder.
