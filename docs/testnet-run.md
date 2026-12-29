# Run on Sepolia

On 28 December 2026 the contracts of version 0.2.0 ran on Sepolia. One meeting went through every function of the registry. The example contract paid for one of its two proposals and refuses to pay for the other. One participant spoke for an account that had delegated to code (EIP-7702), and a contract checked that claim.

This can be checked without a key:

```
npm ci
npx hardhat compile
RPC_URL=<any Sepolia endpoint> node scripts/check-evidence.cjs
```

The script compares the 20 transactions, the code of the four contracts and the answers to nine calls with [`deployments/11155111.json`](../deployments/11155111.json). It also reads the recorded meeting, [`deployments/11155111-bundle.json`](../deployments/11155111-bundle.json), with both readers.

## Contracts

| Contract | Address | Sourcify |
|---|---|---|
| `SwarmMeetingRegistry` | [`0x04330387F183Be2eA876096B336Ea3a33d4D749D`](https://sepolia.etherscan.io/address/0x04330387F183Be2eA876096B336Ea3a33d4D749D) | [source](https://repo.sourcify.dev/11155111/0x04330387F183Be2eA876096B336Ea3a33d4D749D) |
| `PilotBudget` | [`0xC1DE6421ac135c177e78Bf9058D92b0BED5055C4`](https://sepolia.etherscan.io/address/0xC1DE6421ac135c177e78Bf9058D92b0BED5055C4) | [source](https://repo.sourcify.dev/11155111/0xC1DE6421ac135c177e78Bf9058D92b0BED5055C4) |
| `Harness` | [`0x99f65c6015ae49E9eB343154A013FDFf75Fc345a`](https://sepolia.etherscan.io/address/0x99f65c6015ae49E9eB343154A013FDFf75Fc345a) | [source](https://repo.sourcify.dev/11155111/0x99f65c6015ae49E9eB343154A013FDFf75Fc345a) |
| `SecondKey` | [`0x8Cf876339f4Fb143AA59628282a82674e80f75c6`](https://sepolia.etherscan.io/address/0x8Cf876339f4Fb143AA59628282a82674e80f75c6) | [source](https://repo.sourcify.dev/11155111/0x8Cf876339f4Fb143AA59628282a82674e80f75c6) |

They were compiled from commit [`6468406`](https://github.com/garyyang-finchip/swarm-meeting-protocol/tree/6468406726b05c803684bcc9af4de72100880b4e) of this repository, and Sourcify reports an exact match for all four. `Harness` is the test contract that makes the functions of the libraries callable. `SecondKey` is code to which an account can delegate and which accepts the signatures of one other key.

## What happened

One account, [`0x59e84CBb2dA74939835e20893A58479B29a04D66`](https://sepolia.etherscan.io/address/0x59e84CBb2dA74939835e20893A58479B29a04D66), sent all transactions. It played the application, the reporter and the sender. The script played the three participants, A, B and C, each with a key of its own.

| UTC | Step | Transaction | What it shows |
|---|---|---|---|
| 23:33:36 | deploy `SwarmMeetingRegistry` | [`0x9ade95cf`](https://sepolia.etherscan.io/tx/0x9ade95cf99d7530832331284a01d03765065562ab549ef8a54c4e9c98dd6f5d9) |  |
| 23:33:48 | `registerMethod` for the three example methods | [`0x148c89b7`](https://sepolia.etherscan.io/tx/0x148c89b72f27cb2ef2d90c88f986b4679391fb451a9b229b64d782d6d7aeec43), [`0x77a11daa`](https://sepolia.etherscan.io/tx/0x77a11daa0e6c8462281f687cb98600b23c7f2ca09f3ef36e6c8fa2bea079f635), [`0xcb1f9345`](https://sepolia.etherscan.io/tx/0xcb1f934575e11aba5b735ec1ab6c85cc841931fc7778140e92cff2a6dba18a06) | the descriptors can be recovered from the log by their identifiers |
| 23:34:24 | deploy `PilotBudget` with 1000 wei, which calls `declareTerms` | [`0x50a333e1`](https://sepolia.etherscan.io/tx/0x50a333e1142a830d348b1edb7175497dd7ab1c89790a19278e951d662632f637) | an application says beforehand which meeting and whose report it accepts |
| 23:34:36 | deploy `Harness` | [`0x16ecd824`](https://sepolia.etherscan.io/tx/0x16ecd8244e6c73cda105abe0f0628de1cd4833196bdb7eb5dbb3c2c541b06287) |  |
| 23:34:48 | the account for which C will speak delegates to the registry | [`0x0cbee4f6`](https://sepolia.etherscan.io/tx/0x0cbee4f6b28f62f508d0e90abb58df2d45210d0e4a1cc32b04299c2d4f2ff18d) | the account now has code, and this code knows nothing of signatures |
| 23:34:54 | a meeting of three is held | none | no participant touches the chain. The Notice names the terms, each of the two proposals names a payment, and the answer of C carries the claim to speak for the account |
| 23:35:36 | `registerMeeting` | [`0xcfe75111`](https://sepolia.etherscan.io/tx/0xcfe75111563b6c0af34cee4853597548a2fbc5daaba3354235e20c7065a58e82) | the contract checks identifier and BIP-340 signature of the Notice |
| 23:35:48 | `nominate` | [`0x49a4afaa`](https://sepolia.etherscan.io/tx/0x49a4afaaff02731463459621767190b6162ca04c73d2dd70736406386f59af99) | the contract finds the terms in the Notice |
| 23:36:00 | `show` for the opposition of C to the first proposal, the pilot | [`0xe79f5c0d`](https://sepolia.etherscan.io/tx/0xe79f5c0dcee1343490a3dbf44a418fa818d17fae30b79586f4831d270470d435) | an answer against needs its signature only. There is no report yet |
| 23:36:12 | `report` | [`0x2244d349`](https://sepolia.etherscan.io/tx/0x2244d349039e857989a4240d3b7235ebd60db350284c981f537a788722acf358) | the report stands under the terms, as a claim of its reporter |
| 23:36:23 | B withdraws its support for the second proposal, the review | none | the reported Record cannot list this answer |
| 23:37:36 | `show` for the support of A and B, for both proposals | [`0x1a086fd5`](https://sepolia.etherscan.io/tx/0x1a086fd5bde304a99e38afe3456744d1b5abb11f561983daea85275294c91076), [`0x87b9c3ef`](https://sepolia.etherscan.io/tx/0x87b9c3eff4981daf9137ff9f730a7409a9f01a25f91b2e2b6886e78d981d13c1), [`0x859a7ffc`](https://sepolia.etherscan.io/tx/0x859a7ffc860862cc82ef2439cc750ecf9415dfdb2023e459c49526600be00e01), [`0x94469a38`](https://sepolia.etherscan.io/tx/0x94469a38fc541e665dd6ee35c55c5dd29fa19acae0192fd1b19f8aca59529866) | the application checks each signed answer and its place in the reported Record |
| 23:38:24 | `show` for the withdrawal of B | [`0x0a69693d`](https://sepolia.etherscan.io/tx/0x0a69693de0e2052adbbbd761e40662c70ea21e80c7994f310a6e74a5baa7b9a3) | it counts, although it is younger than the report |
| 23:38:36 | `linkFollowUp` | [`0x652c0389`](https://sepolia.etherscan.io/tx/0x652c038902d399cae04dd6adf598e65cdf1044846bba5b611356a5d6798cdcbe) | the undertaking of C is linked to the report |
| 23:38:48 | deploy `SecondKey` | [`0xb81c4bde`](https://sepolia.etherscan.io/tx/0xb81c4bde3727e90f5ec659a929895447b221b4a8df59124c9017238031fcc142) |  |
| 23:39:00 | the account changes its delegation to `SecondKey` | [`0x666d7161`](https://sepolia.etherscan.io/tx/0x666d7161966d665d81899fc1792a51d7f20106673fd816ba3917ecb89b5ca394) | the account now has code that accepts another key |
| 23:39:12 | `spend` for the pilot | [`0xaa422c2c`](https://sepolia.etherscan.io/tx/0xaa422c2c03ce9d30cd57daca1da17b7135d2bd3786ee8e3b94f5ed9ad41830fd) | the budget pays what the proposal says, to whom it says |

## How the contracts answer now

`deployments/11155111.json` has the data of these calls, so that they can be repeated with `eth_call`.

| Call | Answer |
|---|---|
| `supporters` of the pilot | 2 |
| `supporters` of the review | 1, because the withdrawal of B counts |
| `spend` for the review | refused with `NotYet` |
| `spend` for the pilot, with another amount or to somebody else | refused with `NotInTheProposal` |
| `spend` for the pilot again | refused with `AlreadyPaid` |
| `delegated` for the claim of C, signed by the account's own key | true, although the account has code |
| the same claim, signed by the key that `SecondKey` accepts | true, because the code of the account says so |
| the same claim, signed by a stranger | false |

While the account had delegated to the registry, from block 12432998 to block 12433018, the signature of its own key was valid and that of the other key was not.

Under the method of this meeting positions are final. A reader therefore ignores the withdrawal and reports two supporters for both proposals. The budget has a stricter rule of its own for spending money.

## How it was run

`scripts/sepolia-evidence.cjs` makes and signs everything. The machine on which it ran could not reach a Sepolia endpoint. The script therefore worked on a local chain with the chain id of Sepolia, and its transactions were passed on to Sepolia unchanged. It went on only when the first delegation of the account and the report were in a block of Sepolia, so that the times above are in the order in which things happened. Every call that the script makes was repeated on Sepolia at the same point. The answers were the same, apart from block times and the balance of the sender. Blocks, gas and costs in `deployments/` are those of Sepolia.

The 20 transactions took 47.0 million gas and cost 0.0047 ETH at 0.1 gwei. On a local chain with the rules of Prague they take 8.2 million gas. Sepolia charges more for new code and new storage, by [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037), since the Glamsterdam upgrade. Mainnet had not activated that upgrade at the time.

The keys of the participants and of the account that C spoke for were made for this run and not kept.

To run it again with a funded account:

```
RPC_URL=<Sepolia endpoint> DEPLOYER_PK=<key of the funded account> node scripts/sepolia-evidence.cjs
```

The key is read from the environment and written nowhere.
