# Run on a public testnet

`scripts/sepolia-evidence.cjs` deploys the registry and the example contract, takes one meeting through every function of the registry, and lets the example contract pay for one of the two proposals of that meeting. It has been rehearsed on a local chain with the chain id of Sepolia. The run on Sepolia itself is still to be done; its results will be in `deployments/`.

## What it does

| Step | Transaction | What it shows |
|---|---|---|
| 1 | deploy `SwarmMeetingRegistry` | |
| 2 to 4 | `registerMethod` for the three example methods | the descriptors can be recovered from the log by their identifiers |
| 5 | deploy `PilotBudget` with 1000 wei, which calls `declareTerms` | an application says beforehand which meeting and whose report it accepts |
| - | a meeting of three is held off chain; its Notice names the terms, and each of its two proposals names a payment | no participant touches the chain |
| 6 | `registerMeeting` | the contract checks identifier and BIP-340 signature of the Notice |
| 7 | `nominate` | the contract finds the terms in the Notice |
| 8 | `report` | the report stands under the terms, as a claim of its reporter |
| 9 to 12 | `PilotBudget.show` for the support of A and B, for both proposals | the application checks each signed answer and its place in the reported Record |
| 13 | `show` for the opposition of C to the first proposal | an answer against needs its signature only |
| 14 | `show` for B, who withdraws its support for the second proposal after the report | the reported Record cannot list this answer, and it counts all the same |
| 15 | `linkFollowUp` | an undertaking is linked to the report |
| 16 | `PilotBudget.spend` for the first proposal | the budget pays what the proposal says, a minute after the report |

Under the method of this meeting positions are final, so a reader ignores the withdrawal in step 14 and reports two supporters for both proposals. The budget has a stricter rule of its own for spending money, and refuses the second one.

The script also asks, without sending a transaction, for the second proposal, for another amount, for another recipient and for the same payment again. All four are refused.

In the rehearsal this took 6.6 million gas in 16 transactions. At 2 gwei that is 0.013 ETH.

## How to run it

```
npm ci
npx hardhat compile
RPC_URL=<Sepolia endpoint> DEPLOYER_PK=<key of the funded account> node scripts/sepolia-evidence.cjs
```

It writes `deployments/11155111.json` with addresses, transactions and identifiers, and `deployments/11155111-bundle.json` with the signed events of the meeting. Anyone can read that bundle with either reader:

```
node assets/erc-8589/reference/swarm-meeting.cjs deployments/11155111-bundle.json <unix time>
python3 assets/erc-8589/reference/swarm_meeting.py deployments/11155111-bundle.json <unix time>
```

The key of the account is read from the environment and written nowhere.
