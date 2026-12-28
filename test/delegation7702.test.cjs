"use strict";
// SwarmMeetingDelegation with an EOA that has delegated its code (EIP-7702). The account's key stays in control: it can
// send transactions and change or clear the delegation at any time. Section 4.4 says "If the account has code, the
// signature is checked with ERC-1271", and the library treats the 23-byte delegation indicator as code.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const fs = require("node:fs"), path = require("node:path");

const registry = JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/erc-9999/vectors/registry.json"), "utf8"));
const d = registry.delegation;

describe("SwarmMeetingDelegation and EIP-7702", () => {
  let h, owner, other, sponsor, executor, selfKey, acceptAll;
  const args = (sig) => [d.account, d.key, d.meetingId, d.acts, d.validUntil, sig];

  before(async () => {
    const [funder] = await ethers.getSigners();
    h = await (await ethers.getContractFactory("Harness")).deploy();
    executor = await (await ethers.getContractFactory("Executor7702")).deploy();
    selfKey = await (await ethers.getContractFactory("SelfKey7702")).deploy();
    acceptAll = await (await ethers.getContractFactory("AcceptAll7702")).deploy();
    // the account of the delegation vector
    owner = new ethers.Wallet(ethers.sha256(ethers.toUtf8Bytes(registry.description.match(/'([^']*)'/)[1])), ethers.provider);
    expect(owner.address).to.equal(d.account);
    other = ethers.Wallet.createRandom();
    sponsor = ethers.Wallet.createRandom().connect(ethers.provider);
    for (const w of [owner, sponsor]) await (await funder.sendTransaction({ to: w.address, value: ethers.parseEther("1") })).wait();
  });

  // The owner's key signs an EIP-7702 authorization and the sponsor sends it.
  async function delegateTo(target) {
    const auth = await owner.authorize({ address: target, nonce: await owner.getNonce(), chainId: (await ethers.provider.getNetwork()).chainId });
    await (await sponsor.sendTransaction({ type: 4, to: sponsor.address, authorizationList: [auth], gasLimit: 100000 })).wait();
    return ethers.provider.getCode(d.account);
  }
  const indicator = async (c) => ("0xef0100" + (await c.getAddress()).slice(2)).toLowerCase();

  afterEach(async () => { await delegateTo(ethers.ZeroAddress); });

  it("refuses the key's own signature once the key delegates to code without isValidSignature", async () => {
    expect(await h.delegated(...args(d.signature)), "before delegating").to.equal(true);
    expect(await delegateTo(await executor.getAddress())).to.equal(await indicator(executor));
    expect(await h.delegated(...args(d.signature)), "same signature, same key").to.equal(false);
    // the key is still in control of the account
    await (await owner.sendTransaction({ to: sponsor.address, value: 1n })).wait();
  });

  it("lets the key undo that refusal by clearing the delegation in one transaction", async () => {
    await delegateTo(await executor.getAddress());
    expect(await h.delegated(...args(d.signature))).to.equal(false);
    expect(await delegateTo(ethers.ZeroAddress)).to.equal("0x");
    expect(await h.delegated(...args(d.signature))).to.equal(true);
  });

  it("answers with whatever code the key delegates to", async () => {
    const junk = await other.signMessage("not a delegation");
    await delegateTo(await selfKey.getAddress());
    expect(await h.delegated(...args(d.signature)), "delegate checks the account's key").to.equal(true);
    expect(await h.delegated(...args(junk))).to.equal(false);
    await delegateTo(await acceptAll.getAddress());
    expect(await h.delegated(...args(junk)), "delegate accepts anything").to.equal(true);
  });
});
