#!/usr/bin/env python3
"""Builds the package for a pull request to ethereum/ERCs, and gives the repository its number.

    python3 scripts/make-filing-package.py                       writes ercs-pr-package/ and checks it
    python3 scripts/make-filing-package.py --thread <URL>        first puts the discussion thread into the ERC text
    python3 scripts/make-filing-package.py --number <N>          first renames 9999 to N everywhere in this repository

--thread and --number change the repository itself, so that package and repository stay the same. The ERC text is
linted as the CI of ethereum/ERCs does it if eipw is on the PATH or named by the variable EIPW, and if ERCS_REPO and
EIPS_REPO name clones of ethereum/ERCs and ethereum/EIPs. If codespell is installed, it looks through the package.
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {"node_modules", "artifacts", "cache", ".venv", "__pycache__", ".git", "ercs-pr-package"}
# The review bot of ethereum/ERCs takes a pull request with such files for a change to the website.
WEBSITE = (".js", ".html", ".css")


def fail(message):
    print("FAILED: " + message)
    sys.exit(1)


def files_below(top):
    for base, dirs, names in os.walk(top):
        dirs[:] = sorted(d for d in dirs if d not in SKIP)
        for name in sorted(names):
            path = os.path.join(base, name)
            if not os.path.islink(path):
                yield path


def read(path):
    with open(path, "rb") as f:
        return f.read()


def write(path, data):
    with open(path, "wb") as f:
        f.write(data)


def current():
    names = os.listdir(os.path.join(ROOT, "ERCS"))
    if len(names) != 1:
        fail("ERCS/ should hold one file")
    return re.fullmatch(r"erc-([0-9]+)\.md", names[0]).group(1)


def renumber(old, new):
    pattern = re.compile(rb"(?i)\b(eip|erc)([-: ]+)" + old.encode() + rb"\b")
    for path in list(files_below(ROOT)):
        if os.path.basename(path) in ("package-lock.json", "make-filing-package.py"):
            continue
        data = read(path)
        out = pattern.sub(lambda m: m.group(1) + m.group(2) + new.encode(), data)
        if out != data:
            write(path, out)
    os.rename(os.path.join(ROOT, "assets", "erc-" + old), os.path.join(ROOT, "assets", "erc-" + new))
    os.rename(os.path.join(ROOT, "ERCS", f"erc-{old}.md"), os.path.join(ROOT, "ERCS", f"erc-{new}.md"))


def check(out, number):
    text = read(os.path.join(out, "ERCS", f"erc-{number}.md")).decode()
    if not text.startswith(f"---\neip: {number}\n"):
        fail("the text does not begin with its number")
    for path in files_below(out):
        rel, data = os.path.relpath(path, out), read(path)
        if rel.lower().endswith(WEBSITE):
            fail(rel + " has an extension by which the pull request would be taken for a website change")
        if b"\r" in data:
            fail(rel + " has CR line ends")
        body = data.decode("utf-8")
        if re.search("[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]", body):
            fail(rel + " contains CJK characters")
        if re.search(r"co-authored-by|generated with", body, re.I):
            fail(rel + " carries an attribution line")
        if re.search(r"""(?i)(secret|private|mnemonic|passw|seed)[a-z_]*["']?\s*[:=]\s*["'](0x)?[0-9a-f]{32,}""", body):
            fail(rel + " contains a private key")
    for target in re.findall(r"\]\((\.\./assets/[^)#]+)\)", text):
        if not target.startswith(f"../assets/eip-{number}/"):
            fail("asset links are written ../assets/eip-<N>/: " + target)
        if not os.path.isfile(os.path.join(out, "assets", "erc-" + number, target.split("/", 3)[3])):
            fail("asset link does not resolve: " + target)
    fenced = False
    for line in text.split("\n"):
        fenced ^= line.startswith("```")
        if not fenced and any(re.search(r"\b(?:eip|erc)-[0-9]+", span, re.I) for span in line.split("`")[1::2]):
            fail("a proposal number inside a code span: " + line)
    head = dict(re.findall(r"^([a-z-]+): (.*)$", text.split("---")[1], re.M))
    if len(head["title"]) > 44 or len(head["description"]) > 140 or ":" in head["description"]:
        fail("title or description is too long or contains a colon")
    if not re.fullmatch(r"https://ethereum-magicians\.org/t/[^/\s]+/[0-9]+", head["discussions-to"]):
        fail("discussions-to is not a thread URL of the form that the linter accepts")
    return head


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--number")
    p.add_argument("--thread")
    a = p.parse_args()
    number = current()
    if a.number and a.number != number:
        if not re.fullmatch("[1-9][0-9]*", a.number):
            fail("the number must be a positive integer")
        renumber(number, a.number)
        number = a.number
    source = os.path.join(ROOT, "ERCS", f"erc-{number}.md")
    if a.thread:
        write(source, re.sub(r"(?m)^discussions-to: .*$", "discussions-to: " + a.thread, read(source).decode(), count=1).encode())

    out = os.path.join(ROOT, "ercs-pr-package")
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(os.path.join(out, "ERCS"))
    shutil.copy(source, os.path.join(out, "ERCS"))
    shutil.copytree(os.path.join(ROOT, "assets", "erc-" + number), os.path.join(out, "assets", "erc-" + number), ignore=shutil.ignore_patterns(*SKIP))
    head = check(out, number)

    # the packaged readers work from where they are
    assets = os.path.join(out, "assets", "erc-" + number)
    script = ("const p=process.argv[1],m=require(p+'/reference/swarm-meeting.cjs'),v=require(p+'/vectors/readings.json');let n=0;"
              "for(const c of v.cases){const x=v.meetings[c.meeting],e=(c.events||x.events.map((_,i)=>i)).map((i)=>x.events[i]);"
              "const r=m.read({meeting:x.meeting,events:e,asOf:c.asOf,method:c.method===undefined?x.method:c.method,blobs:c.blobs||x.blobs,anchors:c.anchors||[]});"
              "if(m.canonical(r,-5)!==m.canonical(c.reading,-5))throw new Error(c.name);n++}console.log(n)")
    n = subprocess.run(["node", "-e", script, assets], check=True, capture_output=True, text=True).stdout.strip()
    subprocess.run([sys.executable, "-B", "-c", "import sys;sys.path.insert(0,sys.argv[1]);import swarm_meeting", os.path.join(assets, "reference")], check=True)

    linter, ercs, eips = os.environ.get("EIPW") or shutil.which("eipw"), os.environ.get("ERCS_REPO"), os.environ.get("EIPS_REPO")
    if linter and ercs and eips:
        with tempfile.TemporaryDirectory() as tmp:  # every proposal under the name eip-<N>.md, as in the CI
            for folder, prefix in ((os.path.join(eips, "EIPS"), "eip-"), (os.path.join(ercs, "ERCS"), "erc-")):
                for name in os.listdir(folder):
                    if name.startswith(prefix):
                        shutil.copy(os.path.join(folder, name), os.path.join(tmp, "eip-" + name[len(prefix):]))
            place = shutil.copy(source, os.path.join(tmp, f"erc-{number}.md"))
            shutil.copy(source, os.path.join(tmp, f"eip-{number}.md"))
            r = subprocess.run([linter, "--config", os.path.join(ercs, "config", "eipw.toml"), place], capture_output=True, text=True)
        print("eipw: " + ((r.stdout + r.stderr).strip().replace(tmp, "") or "no findings"))
        if r.returncode:
            fail("eipw")
        speller = shutil.which("codespell")
        if speller:
            r = subprocess.run([speller, "--check-filenames", "--ignore-words", os.path.join(ercs, "config", ".codespell-whitelist"), out], capture_output=True, text=True)
            print("codespell: " + (r.stdout.strip().replace(out, "") or "no findings"))
    else:
        print("eipw was not run")

    count = sum(1 for _ in files_below(out))
    size = sum(os.path.getsize(f) for f in files_below(out))
    print(f"{out}: ERC-{number}, {count} files, {size // 1024} KiB, {n} reading vectors pass, thread {head['discussions-to']}")


if __name__ == "__main__":
    main()
