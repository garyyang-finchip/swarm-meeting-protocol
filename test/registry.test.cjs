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
  it("counts only listed, signed answers of its own advisors and waits for contrary ones", async () => {
    const [owner, relayer, reporter, payee] = await ethers.getSigners(), chainId = (await ethers.provider.getNetwork()).chainId;
    const reg = await (await ethers.getContractFactory("SwarmMeetingRegistry")).deploy(), address = await reg.getAddress();
    await (await reg.registerMethod(descriptor, "")).wait();
    const r = new Room(), key = (n) => x(r.key(n)), t = await now();
    const budget = await (await ethers.getContractFactory("PilotBudget")).deploy(address, ["A", "B", "C"].map(key), 2,
      { matter: ethers.id("pilot"), round: 1, methodId, conveners: [key("A")], maxMeetings: 1, nominateBy: t + 1000, reporters: [reporter.address], reportBy: t + 5000, onConflict: 0 }, { value: 1000 });
    const termsId = await budget.termsId(), tag = ["reliance", `eip155:${chainId}:${address.toLowerCase()}`, termsId.slice(2)];
    const n = r.notice("A", { method, tags: [tag] }), text = bytes(swm.serialize(n));
    const pilot = r.say("B", "proposal", "Retry twice, as a pilot."), full = r.say("B", "amendment", "Retry twice, everywhere.", { to: pilot, tags: [["amends", pilot.id]] });
    const s = r.scope("A", pilot, "two-seats", ["A", "B", "C", "X"]);
    const a = { A: r.respond("A", [["stance", pilot, "support", s]]), B: r.respond("B", [["stance", pilot, "support", s]]), C: r.respond("C", [["stance", pilot, "oppose", s]]), X: r.respond("X", [["stance", pilot, "support", s]]) };
    const change = r.respond("B", [["stance", pilot, "oppose", s]]), unlisted = r.respond("C", [["stance", pilot, "support", s]]);
    const list = [n, pilot, full, s, ...Object.values(a), change].sort((p, q) => (p.id < q.id ? -1 : 1)), record = r.record("A", list), roots = record.tags.find((q) => q[0] === "roots");
    await (await reg.registerMeeting(text, ...halves(n))).wait();
    await (await reg.nominate(termsId, text, offsetOf(text, JSON.stringify(tag)))).wait();
    const answer = (e, position, item = pilot) => { const m = swm.serialize(e), i = list.findIndex((q) => q.id === e.id); return { response: bytes(m), r: halves(e)[0], s: halves(e)[1], tagOffset: Math.max(0, offsetOf(m, JSON.stringify(["stance", item.id, position, s.id]))), index: Math.max(0, i), path: i < 0 ? [] : swm.inclusionProof(swm.evidenceLeaves(list), i).map(x) }; };
    const show = (e, position, item = pilot) => budget.connect(relayer).show(x(item.id), x(s.id), ["support", "no-objection", "oppose", "abstain", "withdraw"].indexOf(position), answer(e, position, item));

    await fails(show(a.A, "support"), budget, "NoSingleReport");
    await (await reg.connect(reporter).report({ meetingId: x(n.id), termsId, recordId: x(record.id), contentRoot: x(roots[1]), evidenceRoot: x(roots[2]), listed: list.length, minutesId: ZERO, corrects: ZERO, uri: "" })).wait();
    const reportId = (await reg.standingUnder(termsId))[1], question = await budget.questionOf(reportId, x(pilot.id), x(s.id)), votes = () => budget.supporters(question);

    await (await show(a.A, "support")).wait(); await (await show(a.A, "support")).wait();
    expect(await votes()).to.equal(1n);
    await fails(show(a.X, "support"), budget, "NotAnAnswer"); // a seat in the scope is not an advisor of this contract
    await fails(show(a.C, "support"), budget, "NotAnAnswer"); // C opposed
    await fails(show(a.B, "support", full), budget, "NotAnAnswer"); // support for the pilot is not support for the full introduction
    await fails(show(unlisted, "support"), budget, "NotListed");
    const forged = answer(a.B, "support"); forged.s = answer(a.A, "support").s;
    await fails(budget.show(x(pilot.id), x(s.id), 0, forged), budget, "BadSignature");
    await (await show(a.B, "support")).wait();
    expect(await votes()).to.equal(2n);
    const spend = (from) => budget.connect(from).spend(x(pilot.id), x(s.id), payee.address, 400);
    await fails(spend(owner), budget, "NotYet"); // enough support, but the time for contrary answers has not passed
    await fails(spend(relayer), budget, "NotTheOwner");
    const snapshot = await network.provider.send("evm_snapshot");
    await later(86400 + 10);
    const before = await ethers.provider.getBalance(payee.address);
    await (await spend(owner)).wait();
    expect((await ethers.provider.getBalance(payee.address)) - before).to.equal(400n);
    await fails(budget.spend(x(full.id), x(s.id), payee.address, 1), budget, "NotYet");
    await network.provider.send("evm_revert", [snapshot]);
    await (await show(change, "oppose")).wait(); // B contradicted itself, and somebody shows it
    expect(await votes()).to.equal(1n);
    await (await show(a.B, "support")).wait();
    expect(await votes()).to.equal(1n);
    await later(86400 + 10);
    await fails(spend(owner), budget, "NotYet");
  });
});
