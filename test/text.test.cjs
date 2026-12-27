"use strict";
// Keeps the text of the ERC and the files beside it in step.
const { expect } = require("chai");
const fs = require("node:fs"), path = require("node:path"), solc = require("solc");
const { execFileSync } = require("node:child_process");
const { ethers } = require("hardhat");
const { swm } = require("./room.cjs");

const root = path.join(__dirname, ".."), file = fs.readdirSync(path.join(root, "ERCS"))[0], number = file.match(/\d+/)[0];
const text = fs.readFileSync(path.join(root, "ERCS", file), "utf8"), assets = path.join(root, "assets/erc-" + number);
const section = (from, to) => text.slice(text.indexOf(from), text.indexOf(to));

describe("text of the ERC", () => {
  it("shows the interface that the contracts implement", async () => {
    const code = text.match(/```solidity\n(interface ISwarmMeetingRegistry[\s\S]*?)```/)[1];
    const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "x.sol": { content: "// SPDX-License-Identifier: CC0-1.0\npragma solidity ^0.8.20;\n" + code } }, settings: { outputSelection: { "*": { "*": ["abi"] } } } })));
    expect((out.errors || []).filter((e) => e.severity === "error")).to.deep.equal([]);
    const list = (abi, how) => new ethers.Interface(abi).fragments.filter((f) => ["function", "event"].includes(f.type)).map((f) => f.format(how)).sort();
    const shown = out.contracts["x.sol"].ISwarmMeetingRegistry.abi, abi = async (name) => (await require("hardhat").artifacts.readArtifact(name)).abi;
    expect(list(shown, "full"), "names, types and indexed parameters").to.deep.equal(list(await abi("ISwarmMeetingRegistry"), "full"));
    const real = list(await abi("SwarmMeetingRegistry"), "sighash");
    for (const f of list(shown, "sighash")) expect(real).to.include(f);
  });
  it("links only to files that exist", () => {
    const links = [...text.matchAll(/\]\((\.\.\/assets\/eip-(\d+)\/([^)#]+))\)/g)];
    expect(links.length).to.be.greaterThan(10);
    for (const [, , n, f] of links) { expect(n).to.equal(number); expect(fs.existsSync(path.join(assets, f)), f).to.equal(true); }
  });
  it("lists the tags that the readers follow when they look for named events", () => {
    const named = [...section("An event **names** another event", "A Notice names no event.").matchAll(/`([a-z]+)`/g)].map((m) => m[1]);
    const id = "ab".repeat(32), kinds = [1111, 9911, 9912, 9913, 9914];
    const follows = (kind, tag) => swm.namesOf({ kind, tags: [[tag, id]] }).length > 0;
    for (const t of new Set(named)) expect(kinds.some((k) => follows(k, t)), t).to.equal(true);
    const known = ["prev", "item", "amends", "evidence", "record", "minutes", "previous", "undertake", "supersedes", "omits", "scope", "excluded", "closing", "e", "seen", "missing", "stance"];
    expect([...new Set(named)].sort()).to.deep.equal([...known].sort());
    for (const t of ["E", "p", "seat", "witness", "roots", "manifest", "K", "title", "x", "url"]) expect(kinds.some((k) => follows(k, t)), t).to.equal(false);
  });
  it("gives the reasons of section 7.3 that the schema of Readings knows", () => {
    const reasons = [...section("Before it looks at positions", "#### 7.4").matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]);
    const schema = JSON.parse(fs.readFileSync(path.join(assets, "schemas/reading.schema.json"), "utf8"));
    expect([...new Set(reasons)].sort()).to.deep.equal([...schema.$defs.scope.oneOf[0].properties.why.enum].sort());
  });
  it("gives the members of a Reading that the schema requires", () => {
    const members = section("#### 9.2", "Wherever keys are given").split("\n").filter((l) => l.startsWith("| `")).flatMap((l) => [...l.split("|")[1].matchAll(/`([A-Za-z]+)`/g)].map((m) => m[1]));
    const schema = JSON.parse(fs.readFileSync(path.join(assets, "schemas/reading.schema.json"), "utf8"));
    expect(members.sort()).to.deep.equal([...schema.required].sort());
  });
  it("quotes the simulation correctly, and the simulation reproduces its results", function () {
    this.timeout(120000);
    const saved = fs.readFileSync(path.join(assets, "simulation/results.json"), "utf8"), r = JSON.parse(saved);
    expect(execFileSync("node", [path.join(assets, "simulation/omission.cjs")], { encoding: "utf8" })).to.equal(saved);
    const last = (n) => r.cases.find((c) => c.case.name === n)["the last statement of one author"], percent = (x) => (100 * x).toFixed(1);
    expect(text).to.include(`noticed in ${percent(last("base").noticedWithConfirmations)} percent of ${r.trials.toLocaleString("en-US")} trials`);
    expect(text).to.include(`it is ${percent(last("one relay each, sending only there").noticedWithConfirmations)} percent`);
    for (const c of r.cases) for (const t of ["one random statement", "the last statement of one author", "everything one author said"]) expect(c[t].noticedOnlyWithACounterPerSigner).to.equal(0);
    for (const c of r.cases) expect(c["the last statement of one author"].noticedInThose).to.equal(0);
    expect(r.cases.reduce((n, c) => n + c["the last statement of one author"].trialsInWhichItReachedNobody, 0)).to.be.greaterThan(1000);
  });
  it("counts the vectors correctly in the README and in the forum post", () => {
    const n = JSON.parse(fs.readFileSync(path.join(assets, "vectors/readings.json"), "utf8")).cases.length;
    expect(fs.readFileSync(path.join(root, "README.md"), "utf8")).to.include(`on ${n} vectors`);
    expect(fs.readFileSync(path.join(root, "docs/magicians-post.md"), "utf8")).to.include(`on ${n} vectors`);
  });
  it("counts the 64 cases correctly", () => { expect(text).to.include("covers 27 of 64 cases. In 19 of them somebody did not answer, in 8 nobody supported anything, and in 1 everybody supported"); });
  it("contains no Chinese and no control characters, as do all files of the repository", () => {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (["node_modules", "artifacts", "cache", ".venv", "__pycache__", ".git", "ercs-pr-package"].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []));
    for (const f of walk(root)) {
      const t = fs.readFileSync(f, "utf8");
      expect(/[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(t), f).to.equal(false);
      expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t), f).to.equal(false);
    }
  });
});
