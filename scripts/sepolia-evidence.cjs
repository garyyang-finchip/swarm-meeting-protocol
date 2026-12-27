"use strict";
// Deploys the reference contracts and takes one meeting through all registry functions.
//
//   npx hardhat compile
//   RPC_URL=<url> DEPLOYER_PK=<key> node scripts/sepolia-evidence.cjs
//
// The account behind DEPLOYER_PK pays for everything and plays the application, the reporter and the sender. The
// participants of the meeting have keys of their own, made for this run, and never touch the chain. Writes
// deployments/<chain id>.json and deployments/<chain id>-bundle.json. Runs again from the start if it is interrupted.
const fs = require("node:fs"), path = require("node:path");
const { ethers } = require("ethers");
const { Participant, swm } = require("../clients/js/client.cjs");
const { bytes, offsetOf, halves } = require("../test/chain.cjs");

const root = path.join(__dirname, ".."), number = fs.readdirSync(path.join(root, "ERCS"))[0].match(/\d+/)[0], x = (h) => "0x" + h;
const artifact = (f) => JSON.parse(fs.readFileSync(path.join(root, `artifacts/assets/erc-${number}/contracts`, f), "utf8"));

async function main() {
  const { RPC_URL, DEPLOYER_PK } = process.env;
  if (!RPC_URL || !DEPLOYER_PK) throw new Error("set RPC_URL and DEPLOYER_PK");
  const provider = new ethers.JsonRpcProvider(RPC_URL), wallet = new ethers.NonceManager(new ethers.Wallet(DEPLOYER_PK, provider)), account = await wallet.getAddress();
  const chainId = Number((await provider.getNetwork()).chainId), startBalance = await provider.getBalance(account);
  console.log(`chain ${chainId}, account ${account}, balance ${ethers.formatEther(startBalance)} ETH`);
  const out = { chainId, account, date: new Date().toISOString(), contracts: {}, transactions: [] };
  const done = async (what, tx) => { const r = await (await tx).wait(); out.transactions.push({ what, hash: r.hash, block: r.blockNumber, gas: Number(r.gasUsed) }); console.log(`${what}: ${r.hash} (${r.gasUsed} gas)`); return r; };
  const deploy = async (name, file, ...args) => { const a = artifact(file), c = await new ethers.ContractFactory(a.abi, a.bytecode, wallet).deploy(...args); await done("deploy " + name, Promise.resolve(c.deploymentTransaction())); out.contracts[name] = await c.getAddress(); return c; };
  const check = (what, ok) => { if (!ok) throw new Error("check failed: " + what); console.log("  checked: " + what); };

  const registry = await deploy("SwarmMeetingRegistry", "SwarmMeetingRegistry.sol/SwarmMeetingRegistry.json"), address = await registry.getAddress();
  const methods = fs.readdirSync(path.join(root, `assets/erc-${number}/methods`)).map((f) => JSON.parse(fs.readFileSync(path.join(root, `assets/erc-${number}/methods`, f), "utf8")));
  for (const m of methods) await done("registerMethod " + m.name, registry.registerMethod(bytes(swm.canonical(m)), ""));
  const method = methods.find((m) => m.name === "seats-by-convener");

  // an application states beforehand which meeting it will take into account
  const [a, b, c] = [1, 2, 3].map(() => new Participant({ method })), all = [a, b, c], share = (e) => { for (const p of all) p.learn(e, "local"); return e; };
  const latest = (await provider.getBlock("latest")).timestamp;
  const budget = await deploy("PilotBudget", "examples/PilotBudget.sol/PilotBudget.json", address, all.map((p) => x(p.key)), 2, { matter: ethers.id("pilot of the table splitter"), round: 1, methodId: x(swm.methodIdOf(method)), conveners: [x(a.key)], maxMeetings: 1, nominateBy: latest + 86400, reporters: [account], reportBy: latest + 7 * 86400, onConflict: 0 });
  const termsId = await budget.termsId(), tag = ["reliance", `eip155:${chainId}:${address.toLowerCase()}`, termsId.slice(2)];

  // the meeting itself, off chain
  const now = Math.floor(Date.now() / 1000);
  const notice = share(await a.convene({ title: "Introduce the table splitter?", content: "Evidence run for the reference registry.", topics: ["agent-skills"], closes: now + 3600, relays: ["wss://relay.example"], tags: [tag] })); b.attend(notice); c.attend(notice);
  const item = share(await b.say("proposal", "Introduce the splitter as a pilot in one repository.")), task = share(await b.say("action", "Measure the failure rate again after two weeks.")), scope = share(await a.open(item, "two-seats", all.map((p) => p.key), now + 3600));
  const ya = share(await a.respond([["stance", item.id, "support", scope.id]])), yb = share(await b.respond([["stance", item.id, "support", scope.id]])), nc = share(await c.respond([["stance", item.id, "oppose", scope.id], ["undertake", task.id, "accept"]], { content: "Not ready, but I will measure." }));
  const record = share(await a.record()), minutes = share(await c.minutes(record, "A and B support a pilot, C opposes it and will measure the failure rate.", [{ type: "agreement", text: "A and B support the pilot.", refs: [ya.id, yb.id] }, { type: "disagreement", text: "C opposes it: not ready.", refs: [nc.id] }, { type: "action", text: "C will measure the failure rate.", refs: [task.id, nc.id] }]));
  share(await a.respond([["record", record.id, "confirm"], ["minutes", minutes.id, "confirm"]]));

  const text = bytes(swm.serialize(notice)), roots = record.tags.find((t) => t[0] === "roots"), listed = JSON.parse(record.content).map((i) => a.known.get(i));
  await done("registerMeeting", registry.registerMeeting(text, ...halves(notice)));
  await done("nominate", registry.nominate(termsId, text, offsetOf(text, JSON.stringify(tag))));
  await done("report", registry.report({ meetingId: x(notice.id), termsId, recordId: x(record.id), contentRoot: x(roots[1]), evidenceRoot: x(roots[2]), listed: Number(roots[3]), minutesId: x(minutes.id), corrects: ethers.ZeroHash, uri: "" }));
  const [standing, reportId] = await registry.standingUnder(termsId);
  check("one report stands under the terms", standing === 1n && (await registry.reportOf(reportId))[0] === account);
  check("the registry holds the convener and the method of the notice", (await registry.meetingOf(x(notice.id))).convener === x(a.key));
  const answer = (e, p) => { const s = swm.serialize(e), i = listed.findIndex((l) => l.id === e.id); return { response: bytes(s), r: halves(e)[0], s: halves(e)[1], tagOffset: offsetOf(s, JSON.stringify(["stance", item.id, p, scope.id])), index: i, path: swm.inclusionProof(swm.evidenceLeaves(listed), i).map(x) }; };
  await done("show the support of A", budget.show(x(item.id), x(scope.id), 0, answer(ya, "support")));
  await done("show the support of B", budget.show(x(item.id), x(scope.id), 0, answer(yb, "support")));
  await done("show the opposition of C", budget.show(x(item.id), x(scope.id), 2, answer(nc, "oppose")));
  check("the example contract has checked two supporting answers itself", (await budget.supporters(await budget.questionOf(reportId, x(item.id), x(scope.id)))) === 2n);
  await done("linkFollowUp", registry.linkFollowUp(reportId, x(task.id), ethers.encodeBytes32String("undertaking"), "nostr:" + nc.id));

  out.meeting = { meetingId: x(notice.id), termsId, reportId, recordId: x(record.id), contentRoot: x(roots[1]), evidenceRoot: x(roots[2]), minutesId: x(minutes.id), item: x(item.id), scope: x(scope.id) };
  out.gas = out.transactions.reduce((n, t) => n + t.gas, 0);
  out.spent = ethers.formatEther(startBalance - (await provider.getBalance(account)));
  fs.mkdirSync(path.join(root, "deployments"), { recursive: true });
  fs.writeFileSync(path.join(root, `deployments/${chainId}.json`), JSON.stringify(out, null, 2) + "\n");
  fs.writeFileSync(path.join(root, `deployments/${chainId}-bundle.json`), JSON.stringify(a.bundle(), null, 1) + "\n");
  console.log(`total ${out.gas} gas, ${out.spent} ETH`);
  provider.destroy();
}
main().catch((e) => { console.error(e.shortMessage || e.message); process.exit(1); });
