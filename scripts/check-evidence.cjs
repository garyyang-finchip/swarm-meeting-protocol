"use strict";
// Compares deployments/<chain id>.json with the chain, and reads the recorded meeting with both readers.
//
//   npx hardhat compile
//   RPC_URL=<url> node scripts/check-evidence.cjs
//
// Sends no transaction and needs no key.
const fs = require("node:fs"), path = require("node:path"), { execFileSync } = require("node:child_process");
const { ethers } = require("ethers");
const swm = require("../clients/js/client.cjs").swm;

const root = path.join(__dirname, ".."), number = fs.readdirSync(path.join(root, "ERCS"))[0].match(/\d+/)[0], json = (...f) => JSON.parse(fs.readFileSync(path.join(root, ...f), "utf8"));
const sources = { SwarmMeetingRegistry: `assets/erc-${number}/contracts/SwarmMeetingRegistry.sol`, PilotBudget: `assets/erc-${number}/contracts/examples/PilotBudget.sol`, Harness: "test/contracts/Harness.sol", SecondKey: "test/contracts/Harness.sol" };
let failed = 0, checked = 0;
const check = (what, ok) => { console.log((ok ? "ok      " : "FAILED  ") + what); checked++; if (!ok) failed++; };

/** The code of a contract as compiled here, and as it is on the chain without the values that the constructor put in. */
async function codes(provider, name, address) {
  const file = sources[name], info = json("artifacts", file, json("artifacts", file, name + ".dbg.json").buildInfo).output.contracts[file][name].evm.deployedBytecode;
  let there = (await provider.getCode(address)).slice(2);
  for (const { start, length } of Object.values(info.immutableReferences || {}).flat()) there = there.slice(0, 2 * start) + "00".repeat(length) + there.slice(2 * (start + length));
  return [info.object, there];
}

async function main() {
  if (!process.env.RPC_URL) throw new Error("set RPC_URL");
  const provider = new ethers.JsonRpcProvider(process.env.RPC_URL), chainId = Number((await provider.getNetwork()).chainId), run = json(`deployments/${chainId}.json`), bundleFile = path.join(root, `deployments/${chainId}-bundle.json`);
  for (const t of run.transactions) { const r = await provider.getTransactionReceipt(t.hash); check(`transaction ${t.hash.slice(0, 10)}, ${t.what}`, r !== null && r.status === 1 && r.blockNumber === t.block && Number(r.gasUsed) === t.gas); }
  for (const { name, address } of run.contracts) { const [here, there] = await codes(provider, name, address); check(`${name} at ${address} is the contract of this repository`, here === there); }
  for (const c of run.calls) {
    let got; try { got = { returns: await provider.call({ from: c.from, to: c.to, data: c.data }) }; } catch (e) { got = { reverts: e.data }; }
    check(c.what, got.returns === c.returns && got.reverts === c.reverts);
  }
  const asOf = String(run.asOf), first = JSON.parse(execFileSync("node", [path.join(root, `assets/erc-${number}/reference/swarm-meeting.cjs`), bundleFile, asOf])), second = JSON.parse(execFileSync("python3", [path.join(root, `assets/erc-${number}/reference/swarm_meeting.py`), bundleFile, asOf]));
  check("both readers give the same Reading of the recorded meeting", swm.canonical(first) === swm.canonical(second));
  const record = first.records[run.meeting.recordId.slice(2)] || {};
  check("the reported Record is in it, and its roots agree with its list", record.contentRoot === "match" && record.evidenceRoot === "match");
  check("it names the claim to speak for the account, unchecked", first.claims.some((c) => c[1] === `eip155:${chainId}:${run.meeting.spokenFor.toLowerCase()}`));
  console.log(failed ? `${failed} of ${checked} checks failed` : `all ${checked} checks passed`);
  provider.destroy();
  if (failed) process.exitCode = 1;
}
main().catch((e) => { console.error(e.shortMessage || e.message); process.exit(1); });
