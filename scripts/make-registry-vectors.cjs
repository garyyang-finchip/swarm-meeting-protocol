"use strict";
// Writes assets/erc-9999/vectors/registry.json. Run with: npx hardhat run scripts/make-registry-vectors.cjs
const fs = require("node:fs"), path = require("node:path");
const { ethers } = require("hardhat");
const { Room, swm } = require("../test/room.cjs");
const { offsetOf, halves } = require("../test/chain.cjs");

async function main() {
  const [deployer, relying] = await ethers.getSigners();
  const registry = await (await ethers.getContractFactory("SwarmMeetingRegistry", deployer)).deploy();
  const harness = await (await ethers.getContractFactory("Harness")).deploy();
  const { chainId } = await ethers.provider.getNetwork(), address = await registry.getAddress();
  const method = JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/erc-9999/methods/seats-by-convener.json"), "utf8"));

  // terms are identified by chain, registry, relying party and a counter that starts at 0
  const termsId = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "address", "uint256"], [chainId, address, relying.address, 0]));
  const room = new Room();
  const reliance = ["reliance", `eip155:${chainId}:${address.toLowerCase()}`, termsId.slice(2)];
  const notice = room.notice("A", { method, title: "Which retry policy for the pilot?", topics: ["agent-skills"], content: "Say \"yes\" or [\"no\"].", tags: [reliance] });
  room.now += 30; const item = room.say("B", "proposal", "Retry twice, then stop.");
  room.now += 30; const scope = room.scope("A", item, "two-seats", ["A", "B", "C"], { seen: [item] });
  room.now += 30; const answer = room.respond("B", [["stance", item, "support", scope]], { seen: [scope] });
  room.now += 30; const record = room.record("A", [notice, item, scope, answer], { seen: [answer] });
  const listed = [notice, item, scope, answer].sort((a, b) => (a.id < b.id ? -1 : 1)), index = listed.indexOf(answer);
  const x = (s) => "0x" + s, text = swm.serialize(notice), response = swm.serialize(answer), roots = record.tags.find((t) => t[0] === "roots");
  const positionTag = JSON.stringify(["stance", item.id, "support", scope.id]);

  const wallet = new ethers.Wallet("0x" + swm.hex(swm.sha256("swarm-meeting-protocol test account")));
  const acts = 2 + 8 + 16, validUntil = room.now + 86400, key = room.key("C");
  const domain = { name: "Swarm Meeting Protocol", version: "1", chainId }, types = { Delegation: [{ name: "key", type: "bytes32" }, { name: "meetingId", type: "bytes32" }, { name: "acts", type: "uint256" }, { name: "validUntil", type: "uint64" }] };
  const message = { key: x(key), meetingId: x(notice.id), acts, validUntil }, signature = await wallet.signTypedData(domain, types, message);

  const out = {
    description: "Section 10 and section 4.4. Values without 0x are written as they occur in events. The private key of the delegating account is the SHA-256 hash of the UTF-8 text 'swarm-meeting-protocol test account'; the other keys are those of events.json. termsId is keccak256(abi.encode(chainId, registry, relyingParty, n)) in the reference registry; other registries can choose another way.",
    interfaceId: await harness.interfaceId(),
    chainId: Number(chainId), registry: address, relyingParty: relying.address, termsId,
    notice: { serialized: text, r: halves(notice)[0], s: halves(notice)[1], meetingId: x(notice.id), methodId: x(swm.methodIdOf(method)), convener: x(notice.pubkey), claimedAt: notice.created_at, relianceTag: JSON.stringify(reliance), tagOffset: offsetOf(text, JSON.stringify(reliance)) },
    answer: { serialized: response, r: halves(answer)[0], s: halves(answer)[1], id: x(answer.id), key: x(answer.pubkey), item: x(item.id), position: "support", scope: x(scope.id), positionTag, tagOffset: offsetOf(response, positionTag), evidenceRoot: x(roots[2]), index, size: listed.length, path: swm.inclusionProof(swm.evidenceLeaves(listed), index).map(x) },
    delegation: { account: wallet.address, chainId: Number(chainId), ...message, domainSeparator: ethers.TypedDataEncoder.hashDomain(domain), structHash: ethers.TypedDataEncoder.hashStruct("Delegation", types, message), digest: ethers.TypedDataEncoder.hash(domain, types, message), signature,
      tag: ["as", `eip155:${chainId}:${wallet.address.toLowerCase()}`, String(acts), String(validUntil), notice.id, signature] },
  };
  fs.writeFileSync(path.join(__dirname, "../assets/erc-9999/vectors/registry.json"), JSON.stringify(out, null, 2) + "\n");
  console.log("registry.json", out.interfaceId, out.registry);
}
main().catch((e) => { console.error(e); process.exit(1); });
