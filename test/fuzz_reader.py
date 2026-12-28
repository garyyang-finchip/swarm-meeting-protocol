"""Reads the cases that fuzz.cjs wrote and prints one Reading per line in canonical form."""
import functools
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "erc-8589", "reference"))
import swarm_meeting as sm  # noqa: E402

sm.verify = functools.lru_cache(maxsize=None)(sm.verify)  # every case is read three times
with open(sys.argv[1], encoding="utf-8") as f:
    for case in json.load(f):
        b = case["bundle"]
        for r in case["readings"]:
            print(sm.canonical(sm.read(b["meeting"], b["events"], r["asOf"], b["method"], b["blobs"], r["anchors"]), -5))
