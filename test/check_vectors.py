#!/usr/bin/env python3
"""Checks the Python reader against the vectors."""
import functools
import hashlib
import json
import os
import re
import sys

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "erc-9999")
sys.path.insert(0, os.path.join(ASSETS, "reference"))
import swarm_meeting as sm  # noqa: E402

sm.verify = functools.lru_cache(maxsize=None)(sm.verify)


def load(name):
    with open(os.path.join(ASSETS, "vectors", name + ".json"), encoding="utf-8") as f:
        return json.load(f)


def main():
    failures, checks = [], 0

    def check(ok, what):
        nonlocal checks
        checks += 1
        if not ok:
            failures.append(what)

    events = load("events")
    text = re.search(r"'([^']*)A'", events["description"]).group(1)
    private_keys = {}
    for name, k in events["keys"].items():
        made = hashlib.sha256((text + name).encode()).hexdigest()
        check(sm.public_key(made) == k["public"], "key of " + name)
        private_keys[k["public"]] = made
    for v in events["valid"]:
        e = v["event"]
        check(sm.is_valid(e) and sm.serialize(e) == v["serialized"], v["name"])
        check(sm.sign_event(private_keys[e["pubkey"]], e["kind"], e["created_at"], e["tags"], e["content"], bytes(32)) == e, "signing: " + v["name"])
    for v in events["invalid"]:
        check(not sm.is_valid(v["event"]), "invalid: " + v["name"])
    for x in load("roots")["lists"]:
        check(sm.content_root([e["id"] for e in x["events"]]) == x["contentRoot"], "content root")
        check(sm.evidence_root(x["events"]) == x["evidenceRoot"], "evidence root")

    readings = load("readings")
    for c in readings["cases"]:
        m = readings["meetings"][c["meeting"]]
        chosen = [m["events"][i] for i in c.get("events", range(len(m["events"])))]
        got = sm.read(m["meeting"], chosen[::-1] + chosen, c["asOf"], c.get("method", m["method"]), c.get("blobs", m["blobs"]), c.get("anchors", []))
        check(sm.canonical(got, -5) == sm.canonical(c["reading"], -5), c["meeting"] + ": " + c["name"])
    t = readings["threeSeats"]
    m = readings["meetings"][t["meeting"]]
    names = ["support", "oppose", "abstain"]
    for row in t["rows"]:
        chosen = m["events"][:3] + [m["events"][3 + 3 * i + names.index(s)] for i, s in enumerate(row[:3]) if s != "unseen"]
        got = sm.read(m["meeting"], chosen, t["asOf"][1], m["method"], m["blobs"])
        check(got["scopes"][t["scope"]]["result"] == row[8] and sm.method_id(got) == row[9], "three seats: " + " ".join(row[:3]))

    folder = os.path.join(ASSETS, "methods")
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name), encoding="utf-8") as f:
            check(sm.method_has_form(json.load(f)), name)

    for f in failures:
        print("FAILED", f)
    print(f"Python reader: {checks - len(failures)} of {checks} checks passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
