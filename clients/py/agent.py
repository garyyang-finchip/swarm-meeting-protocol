#!/usr/bin/env python3
"""Runs a Python participant that takes one JSON command per line and answers with one JSON line."""
import json
import ssl
import sys
import urllib.request

from client import Participant, swm


def main():
    me = None
    for line in sys.stdin:
        c = json.loads(line)
        do, out = c["do"], None
        if do == "start":
            me = Participant(c["relays"], method=c.get("method"))
            out = {"key": me.key, "connected": [u for u, r in me.relays.items() if r.alive]}
        elif do == "attend":
            me.attend(c["notice"])
            out = True
        elif do == "wait":
            out = [e["id"] for e in me.wait(c["seconds"])]
        elif do == "say":
            out = me.say(c["act"], c["content"], to=me.known.get(c.get("to")), tags=c.get("tags", []))
        elif do == "respond":
            out = me.respond(c["answers"], tags=c.get("tags", []), content=c.get("content", ""))
        elif do == "record":
            skip = set(c.get("without", []))
            out = me.record(only=lambda e: e["id"] not in skip, previous=[me.known[i] for i in c.get("previous", [])])
        elif do == "minutes":
            out = me.minutes(me.known[c["record"]], c["summary"], c["entries"], previous=[me.known[i] for i in c.get("previous", [])])
        elif do == "fetch":  # the same signed events by another way
            with urllib.request.urlopen(c["url"], context=ssl.create_default_context(cafile=c["ca"]), timeout=5) as r:
                out = sum(me.learn(e, "https") for e in json.load(r)["events"])
        elif do == "read":
            out = me.read(c.get("asOf"))
        elif do == "bundle":
            out = me.bundle()
        elif do == "via":
            out = sorted(me.via.get(c["id"], []))
        print(json.dumps(out, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
