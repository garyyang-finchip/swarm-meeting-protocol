"use strict";
const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const fs = require("node:fs"), path = require("node:path");
const { Room, swm } = require("./room.cjs");
const { bytes, offsetOf, halves } = require("./chain.cjs");

const assets = path.join(__dirname, "../assets/erc-8589");
const vectors = (n) => JSON.parse(fs.readFileSync(path.join(assets, "vectors", n + ".json"), "utf8"));
const method = JSON.parse(fs.readFileSync(path.join(assets, "methods/seats-by-convener.json"), "utf8"));
const descriptor = bytes(swm.canonical(method)), methodId = "0x" + swm.methodIdOf(method), ZERO = ethers.ZeroHash, x = (s) => "0x" + s;
const now = async () => (await ethers.provider.getBlock("latest")).timestamp;
const later = async (s) => { await network.provider.send("evm_increaseTime", [s]); await network.provider.send("evm_mine"); };

async function fails(promise, contract, name, ...args) {
  let caught = null;
  try { const tx = await promise; if (tx && tx.wait) await tx.wait(); } catch (e) { caught = e; }
  expect(caught, "expected " + name).to.not.equal(null);
  const data = caught.data || (caught.error && caught.error.data) || (caught.info && caught.info.error && caught.info.error.data), raw = typeof data === "object" && data ? data.data : data;
  const parsed = contract.interface.parseError(raw);
  expect(parsed && parsed.name, caught.message).to.equal(name);
  if (args.length) expect([...parsed.args]).to.deep.equal(args);
}
async function event(tx, contract, name) {
  const receipt = await (await tx).wait();
  return receipt.logs.map((l) => { try { return contract.interface.parseLog(l); } catch { return null; } }).find((l) => l && l.name === name).args;
}

describe("SwarmMeetingEvents", () => {
  const events = vectors("events"), roots = vectors("roots"), reg = vectors("registry");
  let h;
  before(async () => { h = await (await ethers.getContractFactory("Harness")).deploy(); });

  it("reads the header of every valid event and computes its identifier", async () => {
    for (const { event: e, serialized } of events.valid) {
      const got = await h.header(bytes(serialized));
      expect([got.id, got.key, Number(got.createdAt), Number(got.kind)]).to.deep.equal([x(e.id), x(e.pubkey), e.created_at, e.kind]);
      expect(serialized[Number(got.tagsAt)]).to.equal("[");
    }
  });
  it("refuses bytes that do not begin as a serialized event", async () => {
    const s = events.valid[0].serialized;
    const broken = ["", "[0,\"", s.slice(0, 79), s.replace("[0,", "[1,"), " " + s, s.replace("[0,", "[0, "), s.toUpperCase(), s.replace(/,1800000000,/, ",01800000000,"), s.replace(/,1800000000,/, ",,"), s.replace(/,1800000000,/, ",1.8e9,"),
      s.replace(/,1800000000,/, ",-1,"), s.replace(/,1800000000,/, ",18446744073709551616,"), s.replace(/,1800000000,/, "," + "9".repeat(40) + ","), s.replace(",9910,", ",65536,"), s.replace(",9910,[", ",9910,{"), s.slice(0, 80) + "0".repeat(20)];
    for (const b of broken) await fails(h.header(bytes(b)), h, "MalformedEvent");
  });
  it("finds a tag at its place and nowhere else", async () => {
    const { event: e, serialized: s } = events.valid[0];
    for (const t of e.tags) {
      const tag = JSON.stringify(t), at = offsetOf(s, tag);
      expect(await h.hasTag(bytes(s), at, bytes(tag))).to.equal(true);
      expect(await h.hasTag(bytes(s), at + 1, bytes(tag))).to.equal(false);
      expect(await h.hasTag(bytes(s), at, bytes(tag.slice(0, -1)))).to.equal(false);
    }
    expect(await h.hasTag(bytes(s), s.length * 4, bytes(JSON.stringify(e.tags[0])))).to.equal(false);
    const part = JSON.stringify(e.tags[0]).slice(JSON.stringify(e.tags[0]).indexOf(',"1"')); // ends like a tag and does not begin like one
    expect(await h.hasTag(bytes(s), offsetOf(s, part), bytes(part))).to.equal(false);
    const flat = `[0,"${e.pubkey}",1,9914,["stance","a","support"],""]`; // a tag where the list of tags should be
    expect(await h.hasTag(bytes(flat), Number((await h.header(bytes(flat))).tagsAt), bytes('["stance","a","support"]'))).to.equal(false);
    expect(await h.hasTag(bytes(s), Number((await h.header(bytes(s))).tagsAt), bytes(JSON.stringify(e.tags)))).to.equal(false);
  });
  it("does not take text for a tag", async () => {
    const room = new Room(), tag = ["stance", "11".repeat(32), "support", "22".repeat(32)], text = JSON.stringify(tag);
    room.notice("A", { method });
    const e = room.respond("B", [["stance", "11".repeat(32), "oppose", "22".repeat(32)]], { content: text + " " + JSON.stringify(text), tags: [["note", text], ["note", text.replace(/"/g, "'")], ["note", "["], ["stance[", "x"]] }), s = bytes(swm.serialize(e));
    const plain = [];
    for (let i = 0; i < s.length; i++) if (s.subarray(i, i + 10).toString().startsWith("[")) plain.push(i);
    for (const i of plain) expect(await h.hasTag(s, i, bytes(text))).to.equal(false);
    // the end of a value that ends with a bracket, taken for the beginning of a tag
    const odd = '["],["stance["';
    expect(await h.hasTag(s, s.indexOf(odd), bytes('["],["stance[","x"]'))).to.equal(false);
    expect(plain.length).to.be.greaterThan(10);
  });
  it("builds position tags", async () => {
    for (const [i, p] of ["support", "no-objection", "oppose", "abstain", "withdraw"].entries()) {
      expect(ethers.toUtf8String(await h.positionTag(x("ab".repeat(32)), i, x("0c".repeat(32))))).to.equal(JSON.stringify(["stance", "ab".repeat(32), p, "0c".repeat(32)]));
    }
  });
  it("writes numbers in decimal digits", async () => {
    for (const n of [0n, 7n, 10n, 99n, 100n, 11155111n, 10n ** 18n, ethers.MaxUint256]) expect(await h.toDecimal(n)).to.equal(n.toString());
  });
  it("verifies signatures as BIP-340 does", async () => {
    for (const { event: e } of events.valid) expect(await h.isSigned(x(e.pubkey), x(e.id), ...halves(e))).to.equal(true);
    const { event: e } = events.valid[0], [r, s] = halves(e), N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, P = 2n ** 256n - 2n ** 32n - 977n, word = (n) => ethers.toBeHex(n, 32);
    const wrong = [[x(e.id), x(e.id), r, s], [x(e.pubkey), x(e.pubkey), r, s], [x(e.pubkey), x(e.id), s, r], [x(e.pubkey), x(e.id), r, word(N - BigInt(s))], [x(e.pubkey), x(e.id), word((BigInt(r) + 1n) % P), s],
      [ZERO, x(e.id), r, s], [x(e.pubkey), x(e.id), ZERO, s], [x(e.pubkey), x(e.id), r, ZERO], [x(e.pubkey), x(e.id), r, word(N)], [x(e.pubkey), x(e.id), word(P), s], [word(N), x(e.id), r, s], [ethers.MaxUint256, x(e.id), r, s].map((v) => (typeof v === "bigint" ? word(v) : v))];
    for (const w of wrong) expect(await h.isSigned(...w)).to.equal(false);
  });
  it("agrees with the official BIP-340 vectors", async () => {
    const rows = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/bip340.json"), "utf8"));
    expect(rows.length).to.equal(15);
    for (const v of rows) expect(await h.isSigned(x(v.key), x(v.message), x(v.signature.slice(0, 64)), x(v.signature.slice(64))), v.comment).to.equal(v.valid);
  });
  it("checks inclusion proofs", async () => {
    for (const l of roots.lists) for (const p of l.proofs) {
      const e = l.events[p.index], n = l.events.length, proof = p.evidence.map(x);
      expect(await h.isListed(x(l.evidenceRoot), x(e.id + e.sig), p.index, n, proof)).to.equal(true);
      expect(await h.isListed(x(l.contentRoot), x(e.id), p.index, n, p.content.map(x))).to.equal(true);
      expect(await h.isListed(x(l.contentRoot), x(e.id + e.sig), p.index, n, proof)).to.equal(false);
      expect(await h.isListed(x(l.evidenceRoot), x(e.id + e.sig), n, n, proof)).to.equal(false);
      expect(await h.isListed(x(l.evidenceRoot), x(e.id + e.sig), p.index, n, [...proof, ZERO])).to.equal(false);
      if (n > 1) expect(await h.isListed(x(l.evidenceRoot), x(e.id + e.sig), p.index, n, proof.slice(1))).to.equal(false);
      if (n === 1) expect(await h.isListed(x(l.evidenceRoot), x(e.id + e.sig), 0, 2, []), "too short for the size").to.equal(false);
    }
  });
  it("agrees with the registry vectors", async () => {
    const a = reg.answer, got = await h.header(bytes(a.serialized));
    expect([got.id, got.key, Number(got.kind)]).to.deep.equal([a.id, a.key, 9914]);
    expect(await h.isSigned(a.key, a.id, a.r, a.s)).to.equal(true);
    expect(ethers.toUtf8String(await h.positionTag(a.item, 0, a.scope))).to.equal(a.positionTag);
    expect(await h.hasTag(bytes(a.serialized), a.tagOffset, bytes(a.positionTag))).to.equal(true);
    expect(await h.isListed(a.evidenceRoot, ethers.concat([a.id, a.r, a.s]), a.index, a.size, a.path)).to.equal(true);
  });
});

describe("SwarmMeetingDelegation", () => {
  const d = vectors("registry").delegation;
  let h, owner, other;
  before(async () => { h = await (await ethers.getContractFactory("Harness")).deploy(); owner = new ethers.Wallet(ethers.sha256(ethers.toUtf8Bytes(vectors("registry").description.match(/'([^']*)'/)[1]))); other = ethers.Wallet.createRandom(); });
  const sign = async (w) => w.signTypedData({ name: "Swarm Meeting Protocol", version: "1", chainId: d.chainId }, { Delegation: [{ name: "key", type: "bytes32" }, { name: "meetingId", type: "bytes32" }, { name: "acts", type: "uint256" }, { name: "validUntil", type: "uint64" }] }, { key: d.key, meetingId: d.meetingId, acts: d.acts, validUntil: d.validUntil });

  it("agrees with the vector", async () => {
    expect(owner.address).to.equal(d.account);
    expect(await h.digest(d.key, d.meetingId, d.acts, d.validUntil)).to.equal(d.digest);
    expect(await h.delegated(d.account, d.key, d.meetingId, d.acts, d.validUntil, d.signature)).to.equal(true);
    expect(await sign(owner)).to.equal(d.signature);
  });
  it("covers the key, the meeting, the acts and the time", async () => {
    for (const a of [[d.account, d.meetingId, d.meetingId, d.acts, d.validUntil], [d.account, d.key, ZERO, d.acts, d.validUntil], [d.account, d.key, d.meetingId, d.acts + 1, d.validUntil], [d.account, d.key, d.meetingId, d.acts, d.validUntil + 1], [other.address, d.key, d.meetingId, d.acts, d.validUntil]]) {
      expect(await h.delegated(...a, d.signature)).to.equal(false);
    }
    expect(await h.delegated(d.account, d.key, d.meetingId, d.acts, d.validUntil, "0x")).to.equal(false);
    const s = ethers.Signature.from(d.signature), N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, high = ethers.concat([s.r, ethers.toBeHex(N - BigInt(s.s), 32), ethers.toBeHex(s.v === 27 ? 28 : 27, 1)]);
    expect(await h.delegated(d.account, d.key, d.meetingId, d.acts, d.validUntil, high), "second form of the same signature").to.equal(false);
  });
  it("asks a contract account, whose answer can change", async () => {
    const wallet = await (await ethers.getContractFactory("Wallet")).deploy(owner.address), at = await wallet.getAddress(), args = [at, d.key, d.meetingId, d.acts, d.validUntil, d.signature];
    expect(await h.delegated(...args)).to.equal(true);
    const block = await ethers.provider.getBlockNumber();
    await (await wallet.setOwner(other.address)).wait();
    expect(await h.delegated(...args)).to.equal(false);
    expect(await h.delegated(...args, { blockTag: block }), "the earlier block").to.equal(true);
    expect(await h.delegated(...args.slice(0, 5), await sign(other))).to.equal(true);
  });
  it("accepts the key of an account that has delegated to code (EIP-7702), and asks the code about every other signature", async () => {
    const [funder] = await ethers.getSigners(), account = owner.connect(ethers.provider), sender = ethers.Wallet.createRandom().connect(ethers.provider), snapshot = await network.provider.send("evm_snapshot");
    for (const to of [owner.address, sender.address]) await (await funder.sendTransaction({ to, value: ethers.parseEther("1") })).wait();
    const claimed = [d.account, d.key, d.meetingId, d.acts, d.validUntil], byOther = await sign(other), byStranger = await sign(ethers.Wallet.createRandom());
    const answers = async () => { const got = []; for (const s of [d.signature, byOther, byStranger]) got.push(await h.delegated(...claimed, s)); return got; };
    const delegate = async (to) => {
      const authorization = await account.authorize({ address: to, nonce: await account.getNonce(), chainId: d.chainId });
      await (await sender.sendTransaction({ type: 4, to: sender.address, authorizationList: [authorization], gasLimit: 200000 })).wait();
      expect(await ethers.provider.getCode(d.account)).to.equal(to === ethers.ZeroAddress ? "0x" : "0xef0100" + to.slice(2).toLowerCase());
    };
    const second = await (await ethers.getContractFactory("SecondKey")).deploy(other.address);
    expect(await answers(), "no code").to.deep.equal([true, false, false]);
    await delegate(await h.getAddress());
    expect(await answers(), "code that knows nothing of signatures").to.deep.equal([true, false, false]);
    expect(await h.delegated(d.account, d.key, d.meetingId, d.acts + 1, d.validUntil, d.signature), "more than was signed").to.equal(false);
    await delegate(await second.getAddress());
    expect(await answers(), "code that accepts another key").to.deep.equal([true, true, false]);
    await delegate(ethers.ZeroAddress);
    expect(await answers(), "delegation taken back").to.deep.equal([true, false, false]);
    await network.provider.send("evm_revert", [snapshot]);
  });
  it("does not accept the key of an account with any other code", async () => {
    const second = await (await ethers.getContractFactory("SecondKey")).deploy(other.address), code = await ethers.provider.getCode(await second.getAddress()), snapshot = await network.provider.send("evm_snapshot");
    const claimed = [d.account, d.key, d.meetingId, d.acts, d.validUntil], byOther = await sign(other);
    for (const [what, set, expected] of [["a contract", code, true], ["a contract of 23 bytes", "0x" + "00".repeat(23), false]]) {
      await network.provider.send("hardhat_setCode", [d.account, set]);
      expect(await ethers.provider.getCode(d.account), what).to.equal(set);
      expect([await h.delegated(...claimed, d.signature), await h.delegated(...claimed, byOther)], what).to.deep.equal([false, expected]);
    }
    await network.provider.send("evm_revert", [snapshot]);
    // the prefixes that can only stand for accounts, and that a contract cannot begin with
    for (const [prefix, bytesAfter, expected] of [["ef0100", 20, true], ["ef0100", 19, false], ["ef0100", 21, false], ["ef0101", 20, false], ["ef0001", 20, false], ["", 0, false]]) {
      expect(await h.isCodeDelegation("0x" + prefix + "11".repeat(bytesAfter)), prefix + " " + bytesAfter).to.equal(expected);
    }
  });
  it("is false for an account that answers in another form or not at all", async () => {
    const broken = await (await ethers.getContractFactory("BrokenWallet")).deploy();
    for (const c of [broken, h]) expect(await h.delegated(await c.getAddress(), d.key, d.meetingId, d.acts, d.validUntil, d.signature)).to.equal(false);
  });
});

describe("SwarmMeetingRegistry", () => {
  let reg, address, accounts, chainId;
  before(async () => { accounts = await ethers.getSigners(); chainId = (await ethers.provider.getNetwork()).chainId; });
  beforeEach(async () => { reg = await (await ethers.getContractFactory("SwarmMeetingRegistry")).deploy(); address = await reg.getAddress(); });

  const room = new Room();
  const terms = async (over = {}) => ({ matter: ethers.id("retry policy"), round: 1, methodId, conveners: [x(room.key("A"))], maxMeetings: 1, nominateBy: (await now()) + 1000, reporters: [accounts[2].address], reportBy: (await now()) + 5000, onConflict: 0, ...over });
  const declare = async (over) => (await event(reg.connect(accounts[1]).declareTerms(await terms(over)), reg, "TermsDeclared")).termsId;
  const convene = async (who, termsId, over = {}) => {
    const r = new Room(), tag = ["reliance", `eip155:${chainId}:${address.toLowerCase()}`, termsId.slice(2)];
    const e = r.notice(who, { method, title: "T " + Math.random(), tags: termsId === ZERO ? [] : [tag], ...over }), s = swm.serialize(e);
    return { room: r, e, id: x(e.id), text: bytes(s), offset: Math.max(0, offsetOf(s, JSON.stringify(tag))), record: () => reg.registerMeeting(bytes(s), ...halves(e)) };
  };
  const claim = (m, over = {}) => ({ meetingId: m.id, termsId: ZERO, recordId: ethers.id("record"), contentRoot: ethers.id("content"), evidenceRoot: ethers.id("evidence"), listed: 5, minutesId: ZERO, corrects: ZERO, uri: "https://example.com/bundle.json", ...over });
  const file = async (from, r) => (await event(reg.connect(from).report(r), reg, "OutcomeReported")).reportId;

  it("has the interface identifier of the ERC", async () => {
    const id = vectors("registry").interfaceId;
    expect(await reg.supportsInterface(id)).to.equal(true);
    expect(await reg.supportsInterface("0x01ffc9a7")).to.equal(true);
    expect(await reg.supportsInterface("0xffffffff")).to.equal(false);
    expect(fs.readFileSync(path.join(__dirname, "../ERCS/" + fs.readdirSync(path.join(__dirname, "../ERCS"))[0]), "utf8")).to.include("`" + id + "`");
  });
  it("registers a method, emits its bytes and keeps the first time", async () => {
    const e = await event(reg.registerMethod(descriptor, "ipfs://one"), reg, "MethodRegistered"), first = await reg.methodRegisteredAt(methodId);
    expect([e.methodId, e.descriptor, e.by]).to.deep.equal([methodId, ethers.hexlify(descriptor), accounts[0].address]);
    expect(Number(first)).to.equal(await now());
    await later(100);
    await (await reg.connect(accounts[3]).registerMethod(descriptor, "ipfs://two")).wait();
    expect(await reg.methodRegisteredAt(methodId)).to.equal(first);
    expect(await reg.methodRegisteredAt(ethers.id("x"))).to.equal(0n);
    await fails(reg.registerMethod("0x", ""), reg, "EmptyDescriptor");
  });
  it("records what a signed Notice says, whoever sends it", async () => {
    const m = await convene("A", ZERO), e = await event(reg.connect(accounts[5]).registerMeeting(m.text, ...halves(m.e)), reg, "MeetingRegistered"), got = await reg.meetingOf(m.id);
    expect([e.meetingId, e.methodId, e.convener, Number(e.claimedAt)]).to.deep.equal([m.id, methodId, x(m.e.pubkey), m.e.created_at]);
    expect([got.methodId, got.convener, Number(got.claimedAt), Number(got.registeredAt)]).to.deep.equal([methodId, x(m.e.pubkey), m.e.created_at, await now()]);
    await later(10);
    const again = await (await m.record()).wait();
    expect(again.logs.length).to.equal(0);
    expect((await reg.meetingOf(m.id)).registeredAt).to.equal(got.registeredAt);
  });
  it("refuses everything that is not a signed Notice of version 1", async () => {
    const m = await convene("A", ZERO), [r, s] = halves(m.e), text = m.text.toString(), library = await ethers.getContractAt("Harness", address);
    await fails(reg.registerMeeting(m.text, s, r), reg, "BadSignature");
    await fails(reg.registerMeeting(bytes(text.replace("T 0", "T 1")), r, s), reg, "BadSignature");
    await fails(reg.registerMeeting(bytes(text.replace(m.e.pubkey, room.key("B"))), r, s), reg, "BadSignature");
    const signed = (kind, tags) => { const e = room.sign("A", kind, tags, "", { keep: false }); return [bytes(swm.serialize(e)), ...halves(e)]; };
    for (const [kind, tags] of [[9911, m.e.tags], [9910, m.e.tags.slice(1)], [9910, [["swarm-meeting", "2", methodId.slice(2)], ...m.e.tags.slice(1)]], [9910, [["swarm-meeting", "1", methodId.slice(2), "x"], ...m.e.tags.slice(1)]], [9910, [["swarm-meeting", "1"]]], [9910, []]]) {
      await fails(reg.registerMeeting(...signed(kind, tags)), reg, "NotANotice");
    }
    await fails(reg.registerMeeting(...signed(9910, [["swarm-meeting", "1", methodId.slice(2).toUpperCase()], ["t", "x"]])), library, "MalformedEvent");
  });
  it("fixes terms, for a registered method only", async () => {
    const wanted = await terms();
    await fails(reg.declareTerms(wanted), reg, "UnknownMethod", methodId);
    await (await reg.registerMethod(descriptor, "")).wait();
    const past = (await now()) - 1, many = (n) => Array.from({ length: n }, (_, i) => ethers.toBeHex(i + 1, 32));
    for (const bad of [{ conveners: [] }, { conveners: many(17) }, { reporters: [] }, { reporters: Array(9).fill(accounts[2].address) }, { maxMeetings: 0 }, { maxMeetings: 9 }, { nominateBy: past }, { reportBy: (await now()) + 999 }]) {
      await fails(reg.declareTerms(await terms(bad)), reg, "InvalidTerms");
    }
    const id = await declare({ round: 3 }), [by, t] = await reg.termsOf(id);
    expect([by, t.matter, Number(t.round), t.methodId, [...t.conveners], [...t.reporters]]).to.deep.equal([accounts[1].address, ethers.id("retry policy"), 3, methodId, [x(room.key("A"))], [accounts[2].address]]);
    expect(await declare()).to.not.equal(id);
    await fails(reg.termsOf(ethers.id("none")), reg, "UnknownTerms");
  });
  it("nominates only meetings that name the terms and keep to them", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    const id = await declare(), good = await convene("A", id), stranger = await convene("B", id), unnamed = await convene("A", ZERO), second = await convene("A", id);
    const other = await convene("A", id, { method: { ...method, name: "another" } });
    await fails(reg.nominate(id, good.text, good.offset), reg, "UnknownMeeting", good.id);
    for (const m of [good, stranger, unnamed, second, other]) await (await m.record()).wait();
    await fails(reg.nominate(id, unnamed.text, offsetOf(unnamed.text, '["title"')), reg, "TermsNotNamed");
    await fails(reg.nominate(id, good.text, good.offset + 1), reg, "TermsNotNamed");
    await fails(reg.nominate(id, stranger.text, stranger.offset), reg, "OutsideTerms");
    await fails(reg.nominate(id, other.text, other.offset), reg, "OutsideTerms");
    const e = await event(reg.connect(accounts[7]).nominate(id, good.text, good.offset), reg, "MeetingNominated");
    expect([e.termsId, e.meetingId, e.position]).to.deep.equal([id, good.id, 0n]);
    await fails(reg.nominate(id, good.text, good.offset), reg, "OutsideTerms");
    await fails(reg.nominate(id, second.text, second.offset), reg, "OutsideTerms");
    expect([...(await reg.nominationsOf(id))]).to.deep.equal([good.id]);
    const pair = await declare({ maxMeetings: 2 }), once = await convene("A", pair);
    await (await once.record()).wait(); await (await reg.nominate(pair, once.text, once.offset)).wait();
    await fails(reg.nominate(pair, once.text, once.offset), reg, "OutsideTerms"); // room for one more, but not for the same one
    const two = await declare({ maxMeetings: 2 }), late = await convene("A", two);
    await (await late.record()).wait();
    await later(1001);
    await fails(reg.nominate(two, late.text, late.offset), reg, "OutsideTerms");
    await fails(reg.nominate(ethers.id("none"), late.text, late.offset), reg, "UnknownTerms");
  });
  it("does not accept terms of another registry or chain", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    const id = await declare();
    for (const where of [`eip155:1:${address.toLowerCase()}`, `eip155:${chainId}:${accounts[0].address.toLowerCase()}`, `eip155:${chainId}:${address}`]) {
      const tag = ["reliance", where, id.slice(2)], m = await convene("A", ZERO, { tags: [tag] });
      await (await m.record()).wait();
      await fails(reg.nominate(id, m.text, offsetOf(m.text, JSON.stringify(tag))), reg, "TermsNotNamed");
    }
  });
  it("keeps a report as the claim of its reporter", async () => {
    const m = await convene("A", ZERO), id = await file(accounts[4], claim(m, { minutesId: ethers.id("minutes") })), [by, at, corrected, r] = await reg.reportOf(id);
    expect([by, Number(at), corrected, r.meetingId, r.recordId, Number(r.listed), r.uri]).to.deep.equal([accounts[4].address, await now(), ZERO, m.id, ethers.id("record"), 5, "https://example.com/bundle.json"]);
    for (const missing of [{ meetingId: ZERO }, { recordId: ZERO }, { contentRoot: ZERO }, { evidenceRoot: ZERO }, { listed: 0 }]) await fails(reg.report(claim(m, missing)), reg, "IncompleteReport");
    await fails(reg.reportOf(ethers.id("none")), reg, "UnknownReport");
    // somebody else can report something else about the same meeting; neither replaces the other
    const second = await file(accounts[5], claim(m, { recordId: ethers.id("another record") }));
    expect((await reg.reportOf(id))[2]).to.equal(ZERO);
    expect(second).to.not.equal(id);
  });
  it("lets only the reporter correct a report, once, and only on the same meeting and terms", async () => {
    const m = await convene("A", ZERO), n = await convene("A", ZERO), first = await file(accounts[4], claim(m));
    await fails(reg.connect(accounts[5]).report(claim(m, { corrects: first })), reg, "CannotCorrect", first);
    await fails(reg.connect(accounts[4]).report(claim(n, { corrects: first })), reg, "CannotCorrect", first);
    await fails(reg.connect(accounts[4]).report(claim(m, { corrects: ethers.id("none") })), reg, "CannotCorrect");
    const second = await file(accounts[4], claim(m, { corrects: first, listed: 6 }));
    expect((await reg.reportOf(first))[2]).to.equal(second);
    expect(Number((await reg.reportOf(first))[3].listed)).to.equal(5);
    await fails(reg.connect(accounts[4]).report(claim(m, { corrects: first })), reg, "CannotCorrect", first);
  });
  it("accepts reports under terms only from their reporters, on nominated meetings, in time", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    const id = await declare({ reporters: [accounts[2].address, accounts[3].address] }), m = await convene("A", id), other = await convene("A", id);
    for (const k of [m, other]) await (await k.record()).wait();
    await fails(reg.connect(accounts[2]).report(claim(m, { termsId: id })), reg, "OutsideTerms");
    await (await reg.nominate(id, m.text, m.offset)).wait();
    await fails(reg.connect(accounts[4]).report(claim(m, { termsId: id })), reg, "OutsideTerms");
    await fails(reg.connect(accounts[2]).report(claim(other, { termsId: id })), reg, "OutsideTerms");
    await fails(reg.connect(accounts[2]).report(claim(m, { termsId: ethers.id("none") })), reg, "UnknownTerms");
    expect([...(await reg.standingUnder(id))]).to.deep.equal([0n, ZERO]);
    const first = await file(accounts[2], claim(m, { termsId: id }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([1n, first]);
    await fails(reg.connect(accounts[2]).report(claim(m, { termsId: id, listed: 9 })), reg, "MustCorrect", first);
    await fails(reg.connect(accounts[2]).report(claim(m, { corrects: first })), reg, "CannotCorrect", first);
    // a second reporter agrees, then a correction makes them differ, then agree again
    const second = await file(accounts[3], claim(m, { termsId: id, uri: "https://elsewhere.example" }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([1n, first]);
    const third = await file(accounts[2], claim(m, { termsId: id, corrects: first, listed: 6 }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([2n, ZERO]);
    const fourth = await file(accounts[3], claim(m, { termsId: id, corrects: second, listed: 6 }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([1n, third]);
    expect(fourth).to.not.equal(third);
    await later(6000);
    await fails(reg.connect(accounts[3]).report(claim(m, { termsId: id, corrects: fourth })), reg, "OutsideTerms");
  });
  it("names the earliest report if the terms say so, and none otherwise", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    for (const [onConflict, expected] of [[0, () => ZERO], [1, (a) => a]]) {
      const id = await declare({ onConflict, maxMeetings: 2, reporters: [accounts[2].address] }), m = await convene("A", id), n = await convene("A", id);
      for (const k of [m, n]) { await (await k.record()).wait(); await (await reg.nominate(id, k.text, k.offset)).wait(); }
      const first = await file(accounts[2], claim(m, { termsId: id })), second = await file(accounts[2], claim(n, { termsId: id }));
      expect([...(await reg.standingUnder(id))]).to.deep.equal([2n, expected(first)]);
      expect(second).to.not.equal(first);
    }
  });
  it("gives a correction the place of its own filing", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    const id = await declare({ onConflict: 1, reporters: [accounts[2].address, accounts[3].address] }), m = await convene("A", id);
    await (await m.record()).wait(); await (await reg.nominate(id, m.text, m.offset)).wait();
    const first = await file(accounts[2], claim(m, { termsId: id })), second = await file(accounts[3], claim(m, { termsId: id, listed: 6 }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([2n, first]);
    const corrected = await file(accounts[2], claim(m, { termsId: id, listed: 7, corrects: first }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([2n, second]); // whoever comes first with a report that it changes later does not stay first
    await file(accounts[3], claim(m, { termsId: id, listed: 8, corrects: second }));
    expect([...(await reg.standingUnder(id))]).to.deep.equal([2n, corrected]);
  });
  it("treats reports as different if any fact in them differs, and only then", async () => {
    await (await reg.registerMethod(descriptor, "")).wait();
    const id = await declare({ reporters: [accounts[2].address, accounts[3].address] }), m = await convene("A", id);
    await (await m.record()).wait(); await (await reg.nominate(id, m.text, m.offset)).wait();
    await file(accounts[2], claim(m, { termsId: id }));
    let last = ZERO;
    for (const [change, standing] of [[{ uri: "elsewhere" }, 1n], [{ recordId: ethers.id("r") }, 2n], [{ contentRoot: ethers.id("c") }, 2n], [{ evidenceRoot: ethers.id("e") }, 2n], [{ listed: 6 }, 2n], [{ minutesId: ethers.id("m") }, 2n], [{}, 1n]]) {
      last = await file(accounts[3], claim(m, { termsId: id, corrects: last, ...change }));
      expect((await reg.standingUnder(id))[0], JSON.stringify(change)).to.equal(standing);
    }
  });
  it("links follow-ups as statements of whoever makes them", async () => {
    const m = await convene("A", ZERO), id = await file(accounts[4], claim(m)), relation = ethers.encodeBytes32String("task");
    const e = await event(reg.connect(accounts[6]).linkFollowUp(id, ethers.id("item"), relation, "eip155:1:0xabc/7"), reg, "FollowUpLinked");
    expect([e.reportId, e.subject, e.by, e.relation, e.target]).to.deep.equal([id, ethers.id("item"), accounts[6].address, relation, "eip155:1:0xabc/7"]);
    await fails(reg.linkFollowUp(ethers.id("none"), ZERO, relation, "x"), reg, "UnknownReport");
  });
  it("agrees with the registry vectors", async () => {
    const v = vectors("registry"), code = await ethers.provider.getCode(address);
    await network.provider.send("hardhat_setCode", [v.registry, code]);
    const at = await ethers.getContractAt("SwarmMeetingRegistry", v.registry);
    expect(ethers.toUtf8String(await at.relianceTag(v.termsId))).to.equal(v.notice.relianceTag);
    const e = await event(at.registerMeeting(bytes(v.notice.serialized), v.notice.r, v.notice.s), at, "MeetingRegistered");
    expect([e.meetingId, e.methodId, e.convener, Number(e.claimedAt)]).to.deep.equal([v.notice.meetingId, v.notice.methodId, v.notice.convener, v.notice.claimedAt]);
  });
  it("has no function that says something was agreed, and holds no value", () => {
    const names = reg.interface.fragments.filter((f) => f.type === "function").map((f) => f.name);
    for (const n of names) expect(/pass|agree|approv|decid|consensus|final|accept|valid/i.test(n), n).to.equal(false);
    for (const f of reg.interface.fragments) expect(f.payable || false).to.equal(false);
  });
});

describe("PilotBudget", () => {
  const WINDOW = 86400, POSITIONS = ["support", "no-objection", "oppose", "abstain", "withdraw"];
  let owner, relayer, reporter, second, payee, elsewhere;
  before(async () => { [owner, relayer, reporter, second, payee, elsewhere] = await ethers.getSigners(); });

  // A budget of 1000 wei with the advisors A, B and C, of whom two have to agree, and a meeting under its terms in which
  // B proposes a payment of 400 wei to the payee.
  async function open({ advisors = ["A", "B", "C"], reporters = [reporter] } = {}) {
    const chainId = (await ethers.provider.getNetwork()).chainId, reg = await (await ethers.getContractFactory("SwarmMeetingRegistry")).deploy(), address = (await reg.getAddress()).toLowerCase();
    await (await reg.registerMethod(descriptor, "")).wait();
    const r = new Room(), key = (n) => x(r.key(n)), t = await now();
    const budget = await (await ethers.getContractFactory("PilotBudget")).deploy(address, advisors.map(key), 2, WINDOW,
      { matter: ethers.id("pilot"), round: 1, methodId, conveners: [key("A")], maxMeetings: 1, nominateBy: t + 1000, reporters: reporters.map((a) => a.address), reportBy: t + 50 * WINDOW, onConflict: 0 }, { value: 1000 });
    const at = (await budget.getAddress()).toLowerCase(), termsId = await budget.termsId(), tag = ["reliance", `eip155:${chainId}:${address}`, termsId.slice(2)];
    const payTag = (to = payee.address, amount = 400, from = `eip155:${chainId}:${at}`) => ["pay", from, to.toLowerCase(), String(amount)];
    const n = r.notice("A", { method, tags: [tag] }), text = bytes(swm.serialize(n));
    const pilot = r.say("B", "proposal", "Retry twice, as a pilot. It costs 400.", { tags: [payTag()] }), s = r.scope("A", pilot, "two-seats", ["A", "B", "C", "X"]);
    await (await reg.registerMeeting(text, ...halves(n))).wait();
    await (await reg.nominate(termsId, text, offsetOf(text, JSON.stringify(tag)))).wait();

    const stand = (who, position, item = pilot, scope = s) => r.respond(who, [["stance", item, position, scope]]);
    /** A Record of these events, and the report on it. */
    const compile = (...events) => {
      const list = [n, pilot, s, ...events].sort((p, q) => (p.id < q.id ? -1 : 1)), record = r.record("A", list), roots = record.tags.find((q) => q[0] === "roots");
      return { list, facts: { meetingId: x(n.id), termsId, recordId: x(record.id), contentRoot: x(roots[1]), evidenceRoot: x(roots[2]), listed: list.length, minutesId: ZERO, corrects: ZERO, uri: "" } };
    };
    const file = async (from, record, corrects = ZERO) => (await event(reg.connect(from).report({ ...record.facts, corrects }), reg, "OutcomeReported")).reportId;
    const answer = (e, position, record, item = pilot, scope = s) => {
      const m = swm.serialize(e), i = record ? record.list.findIndex((q) => q.id === e.id) : -1;
      return { response: bytes(m), r: halves(e)[0], s: halves(e)[1], tagOffset: Math.max(0, offsetOf(m, JSON.stringify(["stance", item.id, position, scope.id]))), index: Math.max(0, i), path: i < 0 ? [] : swm.inclusionProof(swm.evidenceLeaves(record.list), i).map(x) };
    };
    const show = (e, position, record, item = pilot, scope = s) => budget.connect(relayer).show(x(item.id), x(scope.id), POSITIONS.indexOf(position), answer(e, position, record, item, scope));
    const votes = async (item = pilot, scope = s) => budget.supporters((await reg.standingUnder(termsId))[1], x(item.id), x(scope.id));
    const spend = ({ item = pilot, tag: paid = payTag(), to = payee.address, amount = 400, by = owner, scope = s } = {}) => { const m = swm.serialize(item); return budget.connect(by).spend(bytes(m), Math.max(0, offsetOf(m, JSON.stringify(paid))), x(scope.id), to, amount); };
    return { reg, budget, r, n, s, pilot, payTag, stand, compile, file, answer, show, votes, spend };
  }
  const shown = async (tx) => (await tx).wait();

  it("counts only listed, signed support of its own advisors", async () => {
    const m = await open(), full = m.r.say("B", "amendment", "Retry twice, everywhere.", { to: m.pilot, tags: [["amends", m.pilot.id]] });
    const [a, b, c, stranger] = [m.stand("A", "support"), m.stand("B", "support"), m.stand("C", "oppose"), m.stand("X", "support")], unlisted = m.stand("C", "support"), record = m.compile(full, a, b, c, stranger);
    await fails(m.show(a, "support", record), m.budget, "NoSingleReport");
    await m.file(reporter, record);
    await shown(m.show(a, "support", record)); await shown(m.show(a, "support", record));
    expect(await m.votes()).to.equal(1n);
    await fails(m.show(stranger, "support", record), m.budget, "NotAnAnswer"); // a seat in the scope is not an advisor of this contract
    await fails(m.show(c, "support", record), m.budget, "NotAnAnswer"); // C opposed
    await fails(m.show(b, "support", record, full), m.budget, "NotAnAnswer"); // support for the pilot is not support for the full introduction
    await fails(m.show(unlisted, "support", record), m.budget, "NotListed");
    const forged = m.answer(b, "support", record); forged.s = m.answer(a, "support", record).s;
    await fails(m.budget.show(x(m.pilot.id), x(m.s.id), 0, forged), m.budget, "BadSignature");
    await shown(m.show(b, "support", record));
    expect(await m.votes()).to.equal(2n);
    const e = await event(m.show(b, "support", record), m.budget, "AnswerShown");
    expect([e.proposal, e.scope, e.advisor, e.position]).to.deep.equal([x(m.pilot.id), x(m.s.id), x(b.pubkey), 0n]);
  });
  it("takes any other answer of an advisor on its signature alone, also one that the report leaves out", async () => {
    const m = await open(), a = m.stand("A", "support"), b = m.stand("B", "support"), record = m.compile(a, b);
    await m.file(reporter, record);
    for (const e of [a, b]) await shown(m.show(e, "support", record));
    await later(WINDOW + 10);
    for (const position of POSITIONS.slice(1)) {
      const snapshot = await network.provider.send("evm_snapshot"), change = m.stand("B", position); // signed after the report, or left out of it
      const forged = m.answer(change, position); forged.r = m.answer(b, "support").r;
      await fails(m.budget.show(x(m.pilot.id), x(m.s.id), POSITIONS.indexOf(position), forged), m.budget, "BadSignature");
      await shown(m.show(change, position));
      expect(await m.votes(), position).to.equal(1n);
      await fails(m.spend(), m.budget, "NotYet");
      await shown(m.show(b, "support", record)); // showing the support again does not bring it back
      expect(await m.votes(), position).to.equal(1n);
      await network.provider.send("evm_revert", [snapshot]);
    }
    await fails(m.show(m.stand("X", "oppose"), "oppose"), m.budget, "NotAnAnswer"); // only advisors can stand in the way
    const other = m.r.say("B", "proposal", "Something else."), scope = m.r.scope("A", other, "two-seats", ["A", "B", "C"]);
    await shown(m.show(m.stand("B", "oppose", other, scope), "oppose", null, other, scope));
    expect(await m.votes(), "an answer on another proposal").to.equal(2n);
    await shown(m.spend());
  });
  it("can be shown other answers before there is a report and while reports differ, and keeps them", async () => {
    const m = await open({ reporters: [reporter, second] }), a = m.stand("A", "support"), b = m.stand("B", "support"), c = m.stand("C", "support"), no = m.stand("C", "withdraw"), change = m.stand("B", "oppose");
    await shown(m.show(no, "withdraw")); // nothing has been reported yet
    const one = m.compile(a, b, c), two = m.compile(a, b);
    await m.file(reporter, one);
    const wrong = await m.file(second, two);
    await fails(m.show(a, "support", one), m.budget, "NoSingleReport");
    await shown(m.show(change, "oppose"));
    // the reports agree again after more than the waiting time: whoever objects has had the time to show it
    await later(WINDOW + 10);
    await m.file(second, one, wrong);
    for (const e of [a, b, c]) await shown(m.show(e, "support", one));
    expect(await m.votes()).to.equal(1n);
    await fails(m.spend(), m.budget, "NotYet");
  });
  it("pays what the proposal says, to whom it says, and once", async () => {
    const m = await open(), foreign = "eip155:1:" + (await m.budget.getAddress()).toLowerCase(), other = "eip155:31337:" + elsewhere.address.toLowerCase();
    const loose = m.r.say("B", "proposal", "Pay 400 to the payee.", { tags: [m.payTag(payee.address, 400, foreign), m.payTag(payee.address, 400, other)] }), scope = m.r.scope("A", loose, "two-seats", ["A", "B", "C"]);
    const [a, b, p, q] = [m.stand("A", "support"), m.stand("B", "support"), m.stand("A", "support", loose, scope), m.stand("B", "support", loose, scope)], record = m.compile(loose, scope, a, b, p, q), id = await m.file(reporter, record);
    for (const e of [a, b]) await shown(m.show(e, "support", record));
    for (const e of [p, q]) await shown(m.show(e, "support", record, loose, scope));
    expect([await m.votes(), await m.votes(loose, scope)]).to.deep.equal([2n, 2n]);
    await later(WINDOW + 10);
    await fails(m.spend({ to: elsewhere.address }), m.budget, "NotInTheProposal");
    await fails(m.spend({ amount: 401 }), m.budget, "NotInTheProposal");
    await fails(m.spend({ amount: 40 }), m.budget, "NotInTheProposal");
    for (const from of [foreign, other]) await fails(m.spend({ item: loose, scope, tag: m.payTag(payee.address, 400, from) }), m.budget, "NotInTheProposal"); // a payment by a contract on another chain, or by another contract
    const before = await ethers.provider.getBalance(payee.address), e = await event(m.spend(), m.budget, "Paid");
    expect([e.proposal, e.to, e.amount, (await ethers.provider.getBalance(payee.address)) - before]).to.deep.equal([x(m.pilot.id), payee.address, 400n, 400n]);
    await fails(m.spend(), m.budget, "AlreadyPaid");
    const again = m.compile(loose, scope, a, b, p, q, m.stand("C", "abstain"));
    await m.file(reporter, again, id); // a corrected report makes no second payment
    for (const v of [a, b]) await shown(m.show(v, "support", again));
    await later(WINDOW + 10);
    expect(await m.votes()).to.equal(2n);
    await fails(m.spend(), m.budget, "AlreadyPaid");
  });
  it("waits after the report and after each correction, and pays only for its owner", async () => {
    const m = await open(), a = m.stand("A", "support"), b = m.stand("B", "support"), record = m.compile(a, b), id = await m.file(reporter, record);
    for (const e of [a, b]) await shown(m.show(e, "support", record));
    await fails(m.spend(), m.budget, "NotYet"); // enough support, but the time for other answers has not passed
    await later(WINDOW + 10);
    await fails(m.spend({ by: relayer }), m.budget, "NotTheOwner");
    const better = m.compile(a, b, m.stand("C", "oppose"));
    await m.file(reporter, better, id);
    expect(await m.votes(), "support belongs to the report that lists it").to.equal(0n);
    await fails(m.show(a, "support", record), m.budget, "NotListed");
    for (const e of [a, b]) await shown(m.show(e, "support", better));
    await fails(m.spend(), m.budget, "NotYet");
    await later(WINDOW + 10);
    await shown(m.spend());
  });
  it("counts an advisor that is named twice once", async () => {
    const m = await open({ advisors: ["A", "A", "B"] }), a = m.stand("A", "support"), b = m.stand("B", "support"), record = m.compile(a, b);
    await m.file(reporter, record);
    await shown(m.show(a, "support", record));
    expect(await m.votes()).to.equal(1n);
    await shown(m.show(b, "support", record));
    expect(await m.votes()).to.equal(2n);
  });
});
