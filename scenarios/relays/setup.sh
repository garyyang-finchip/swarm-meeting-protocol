#!/bin/sh
# Installs the two relays of the scenarios: one in Python, one for Node.js. They are unrelated projects by other
# people and know nothing about meetings.
set -e
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/pip install --quiet "nostr-relay==1.14"
npm install --no-audit --no-fund
