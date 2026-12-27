#!/usr/bin/env python3
"""T1, participant B (Python). Knows one public environment and what it is interested in. It walks about until it
comes upon a notice that it cares for, takes part, checks what others write down, and leaves with a bundle.

    configuration, as JSON in argv[1]: { environment, interests, patience, out, walkSeed }
"""
import json
import os
import random
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "clients", "py"))
from client import Participant, swm  # noqa: E402

config = json.loads(sys.argv[1])


def say(**x):
    print(json.dumps({"at": int(time.time() * 1000), **x}), flush=True)


def get(path):
    with urllib.request.urlopen(config["environment"] + path, timeout=5) as r:
        return json.load(r)


def walk(rng):
    """One walk: a random entry, a random way on at every place, and at any place the choice to stop."""
    here, path = rng.choice(get("/entry")["places"])["localId"], []
    while len(path) < 20:
        path.append(here)
        place = get("/place/" + urllib.parse.quote(here))
        for c in place.get("observation", {}).get("content", []):
            if c["mediaType"] == "application/json" and interesting(json.loads(c["data"])):
                return path, json.loads(c["data"])
        exits = [link["to"]["localId"] for link in place.get("exits", {}).get("links", [])]
        if not exits or rng.random() < 0.08:
            break
        here = rng.choice(exits)
    return path, None


def interesting(notice):
    """B's own policy: a valid notice on something it follows, still open, and cheap enough."""
    if not swm.is_valid(notice) or swm.standing(notice, notice["id"], {}) != "well-formed":
        return False
    topics = {swm.value(t) for t in swm.tags(notice, "t")}
    cost = [int(t[2]) for t in swm.tags(notice, "effort") if t[1] == "tokens"]
    return bool(topics & set(config["interests"])) and int(swm.single(notice, "closes")) > time.time() + 2 and all(c <= 50000 for c in cost)


def main():
    rng = random.Random(config.get("walkSeed"))
    walks, notice = [], None
    until = time.time() + config["patience"]
    while notice is None and time.time() < until:
        path, notice = walk(rng)
        walks.append(path)
        time.sleep(0.05)
    say(walks=walks, found=notice and notice["id"])
    if notice is None:
        return
    methods = [json.load(open(os.path.join(HERE, "../assets/erc-9999/methods", f), encoding="utf-8")) for f in os.listdir(os.path.join(HERE, "../assets/erc-9999/methods"))]
    known = {swm.method_id(m): m for m in methods}
    me = Participant([swm.value(t) for t in swm.tags(notice, "relay")], method=known.get(notice["tags"][0][2]))
    say(key=me.key, connected=[u for u, r in me.relays.items() if r.alive])
    if me.method is None:
        return  # B does not take part under rules it cannot read
    me.attend(notice)

    done, proposal, closes = set(), None, int(swm.single(notice, "closes"))

    def by_others(act):
        return [e for e in me.of_meeting() if e["kind"] == swm.STATEMENT and swm.act(e) == act and e["pubkey"] != me.key]

    while time.time() < closes + 12:
        me.wait(0.3)
        evidence = by_others("evidence")
        if "evidence" not in done and evidence:
            done.add("evidence")
            say(did="evidence", id=me.say("evidence", "11 of my 40 tables have merged cells. All 5 failures under M2 are among them.", to=evidence[0])["id"])
        if proposal is None and "evidence" in done and len({e["pubkey"] for e in evidence}) >= 2:
            proposal = me.say("proposal", "Split tables at merged cells before retrieval, as a pilot in one repository.", to=evidence[-1])
            say(did="proposal", id=proposal["id"])
        for e in by_others("amendment"):
            if proposal and swm.single(e, "amends") == proposal["id"] and "position" not in done:
                done.add("position")
                say(did="position", id=me.respond([("stance", e["id"], "support")], content="The header row was indeed lost.")["id"], on=e["id"])
                action = me.say("action", "Run the 120 cases again with the amended split and publish the results.", to=e)
                say(did="action", id=action["id"])
        # Before confirming, B compares what others wrote down with what it received itself.
        reading = me.read()
        for i, r in reading["records"].items():
            if r["author"] != me.key and i not in done and any(m["record"] == i for m in reading["minutes"].values()):
                done.add(i)
                good = r["contentRoot"] == r["evidenceRoot"] == "match" and not r["leftOut"] and not r["undeclared"]
                answers, omits = [("record", i, "confirm" if good else "dispute")], [("omits", x) for x in r["leftOut"]]
                for n, m in reading["minutes"].items():
                    if m["record"] == i:
                        answers.append(("minutes", n, "confirm" if m["unsourced"] == [] and m["unmentioned"] == [] else "dispute"))
                say(did="answers", id=me.respond(answers, tags=omits)["id"], answers=[a[::2] for a in answers], leftOut=len(omits))
                me.wait(1.5)
                with open(config["out"], "w", encoding="utf-8") as f:
                    json.dump(me.bundle(), f, ensure_ascii=False)
                say(did="left", alive=[u for u, x in me.relays.items() if x.alive])
                return
    say(did="gave up")


main()
