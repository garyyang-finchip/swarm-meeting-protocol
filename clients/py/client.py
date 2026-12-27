#!/usr/bin/env python3
"""A participant in Python: relays over WebSocket, meeting events, bundles. Standard library only."""

import base64
import json
import os
import queue
import secrets
import socket
import ssl
import struct
import sys
import threading
import time
import urllib.parse

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "erc-9999", "reference"))
import swarm_meeting as swm  # noqa: E402


class Relay:
    """One relay connection. Incoming messages go to a queue shared by all relays of a participant."""

    def __init__(self, url, inbox):
        self.url, self.inbox, self.alive = url, inbox, False
        u = urllib.parse.urlsplit(url)
        port = u.port or (443 if u.scheme == "wss" else 80)
        self.sock = socket.create_connection((u.hostname, port), timeout=3)
        if u.scheme == "wss":
            self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=u.hostname)
        nonce = base64.b64encode(secrets.token_bytes(16)).decode()
        self.sock.sendall((f"GET {u.path or '/'} HTTP/1.1\r\nHost: {u.hostname}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                           f"Sec-WebSocket-Key: {nonce}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        self.stream = self.sock.makefile("rb")
        if b" 101 " not in self.stream.readline():
            raise OSError("no websocket at " + url)
        while self.stream.readline().strip():
            pass
        self.sock.settimeout(None)
        self.alive = True
        threading.Thread(target=self._read, daemon=True).start()

    def _frame(self, opcode, payload):
        n, mask = len(payload), secrets.token_bytes(4)
        size = bytes([0x80 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n)
        self.sock.sendall(bytes([0x80 | opcode]) + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def send(self, message):
        if self.alive:
            try:
                self._frame(1, json.dumps(message, ensure_ascii=False).encode())
            except OSError:
                self.alive = False

    def _read(self):
        text = b""
        try:
            while True:
                head = self.stream.read(2)
                if len(head) < 2:
                    break
                size = head[1] & 127
                if size == 126:
                    size = struct.unpack(">H", self.stream.read(2))[0]
                elif size == 127:
                    size = struct.unpack(">Q", self.stream.read(8))[0]
                payload, opcode = self.stream.read(size), head[0] & 15
                if opcode == 9:
                    self._frame(10, payload)
                elif opcode == 8:
                    break
                elif opcode in (0, 1):
                    text += payload
                    if head[0] & 128:
                        self.inbox.put((self.url, json.loads(text)))
                        text = b""
        except (OSError, ValueError):
            pass
        self.alive = False
        self.inbox.put((self.url, ["GONE"]))


class Participant:
    def __init__(self, urls, secret=None, method=None):
        self.secret = secret or secrets.token_hex(32)
        self.key = swm.public_key(self.secret)
        self.method, self.meeting, self.last = method, None, None
        self.inbox, self.relays, self.known, self.via, self.n = queue.Queue(), {}, {}, {}, 0
        for url in urls:
            self.connect(url)

    def connect(self, url):
        if url not in self.relays or not self.relays[url].alive:
            try:
                self.relays[url] = Relay(url, self.inbox)
            except OSError:
                pass

    def learn(self, event, via="file"):
        if not swm.is_valid(event):
            return False
        self.via.setdefault(event["id"], set()).add(via)
        if event["id"] in self.known:
            return False
        self.known[event["id"]] = event
        if event["pubkey"] == self.key:
            self.last = event["id"]
        return True

    def subscribe(self, query):
        self.n += 1
        for relay in self.relays.values():
            relay.send(["REQ", f"q{self.n}", query])

    def wait(self, seconds):
        """Handles what arrives for a while. Returns the events that are new."""
        new, end = [], time.time() + seconds
        while True:
            try:
                url, message = self.inbox.get(timeout=max(0.0, end - time.time()))
            except queue.Empty:
                return new
            if message[0] == "EVENT" and len(message) > 2 and self.learn(message[2], url):
                new.append(message[2])

    def attend(self, notice):
        self.meeting = notice
        self.learn(notice, "notice")
        self.subscribe({"#E": [notice["id"]]})

    def of_meeting(self):
        return [e for e in self.known.values() if swm.standing(e, self.meeting["id"], {}) == "well-formed"]

    def links(self):
        events = self.of_meeting()
        named = set().union(*(swm.names_in(e) for e in events))
        heads = sorted(e["id"] for e in events if e["pubkey"] != self.key and e["id"] != self.meeting["id"] and e["id"] not in named)[:32]
        out = [["E", self.meeting["id"], "", self.meeting["pubkey"]]]
        if self.last:
            out.append(["prev", self.last])
        if heads:
            out.append(["seen"] + heads)
        return out

    def send(self, kind, tags, content="", at=None):
        event = swm.sign_event(self.secret, kind, int(time.time()) if at is None else at, tags, content)
        self.learn(event, "own")
        for relay in self.relays.values():
            relay.send(["EVENT", event])
        return event

    def say(self, act, content, to=None, tags=()):
        to = to or self.meeting
        return self.send(swm.STATEMENT, self.links() + [["K", "9910"], ["P", self.meeting["pubkey"]], ["e", to["id"], "", to["pubkey"]], ["k", str(to["kind"])],
                                                        ["p", to["pubkey"]], ["act", act]] + list(tags), content)

    def own(self, kind, tags, content=""):
        return self.send(kind, [["swarm-meeting", "1"]] + self.links() + tags, content)

    def respond(self, answers, tags=(), content=""):
        return self.own(swm.RESPONSE, [list(a) for a in answers] + [list(t) for t in tags], content)

    def record(self, only=lambda e: True, previous=()):
        events = sorted((e for e in self.of_meeting() if only(e)), key=lambda e: e["id"])
        ids = [e["id"] for e in events]
        missing = sorted(set().union(*(swm.names_in(e) for e in events)) - set(ids) - set(self.known))
        tags = [["roots", swm.content_root(ids), swm.evidence_root(events), str(len(ids))], ["cutoff", str(int(time.time()))]] + [["previous", r["id"]] for r in previous]
        return self.own(swm.RECORD, tags + ([["missing"] + missing] if missing else []), json.dumps(ids, separators=(",", ":")))

    def minutes(self, record, summary, entries, previous=()):
        return self.own(swm.MINUTES, [["record", record["id"]]] + [["previous", m["id"]] for m in previous], json.dumps({"summary": summary, "entries": entries}, ensure_ascii=False))

    def read(self, as_of=None):
        return swm.read(self.meeting["id"], list(self.known.values()), int(time.time()) if as_of is None else as_of, self.method)

    def bundle(self):
        events = [e for e in self.known.values() if swm.standing(e, self.meeting["id"], {}) != "foreign"]
        return {"swarmMeetingBundle": "1", "meeting": self.meeting["id"], "method": self.method, "events": events, "blobs": {}}
