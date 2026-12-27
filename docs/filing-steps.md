# Filing steps

## 1. Repository

Create the public repository `garyyang-finchip/swarm-meeting-protocol` with default branch `main` and upload the contents of this package.

Two files start with a dot, both at the root: `.gitattributes` and `.gitignore`. There are none in subdirectories. The web upload of GitHub takes at most 100 files at a time; this package has fewer.

## 2. Discussion thread

Post [`magicians-post.md`](magicians-post.md) in the ERCs category of Ethereum Magicians: title and body as given there. The address of the thread becomes `discussions-to`.

## 3. Put the thread address into the ERC text

Line 6 of `ERCS/erc-9999.md` carries a placeholder. It gets the address of the thread, in this repository and in the filing package:

```
discussions-to: https://ethereum-magicians.org/t/<slug>/<number>
```

The EIP linter accepts only this form.

## 4. Branch

In the fork `garyyang-finchip/ERCs`:

1. On `master`, use "Sync fork", so that the branch starts from the current upstream.
2. Create the branch `add-erc-swarm-meeting-protocol` from `master`.
3. On that branch, "Add file", "Upload files": upload the folders `ERCS` and `assets` of the filing package in one commit. Commit message: `Add ERC: Swarm Meeting Protocol`.

The branch then holds upstream `master` plus exactly the files of the package:

```
https://github.com/ethereum/ERCs/compare/master...garyyang-finchip:ERCs:add-erc-swarm-meeting-protocol
```

## 5. Pull request

Title:

```
Add ERC: Swarm Meeting Protocol
```

Body, with the address of the thread filled in:

```
Adds a draft ERC, Swarm Meeting Protocol.

It defines how autonomous agents hold a meeting in the open and what the meeting leaves behind: signed statements that can travel over any channel, records with known gaps, minutes with sources, positions on exact texts, and undertakings. Two implementations that hold the same events compute the same reading of a meeting. A registry holds how meetings are held and what was reported about them.

- requires: ERC-165, EIP-712, ERC-1271
- assets: registry contracts and a library that checks signed events onchain, two independent readers, JSON Schemas, test vectors, example methods, an optional extension and a simulation

Discussion: <address of the thread>
Reference repository: https://github.com/garyyang-finchip/swarm-meeting-protocol
```

Then add the address of the pull request to the last line of the first post, by editing that post.

The review bot of ethereum/ERCs calls a pull request a website change if it contains a file ending in `.js`, `.html` or `.css`. This package contains none.

## 6. The number

When the editors assign a number, `python3 scripts/make-filing-package.py --number <N>` renames everything in this repository from 9999 to that number and writes the package again. On the branch, delete `ERCS/erc-9999.md` and the folder `assets/erc-9999`, and upload the two folders of the new package.

Then retitle the thread `ERC-<N>: Swarm Meeting Protocol`, put its new address into the text and the pull request, and set the title of the pull request back to `Add ERC: Swarm Meeting Protocol`. Answer the editor's note inside its review conversation once the checks are green, and resolve the conversation there.

## 7. Checks before every upload

```
npm ci
npm test
npm run package
```

`npm run package` fails if the package contains a file that would make it a website change, CR line ends, CJK characters, an attribution line, a proposal number inside a code span or an asset link that does not resolve. With clones of ethereum/ERCs and ethereum/EIPs at hand it lints the text with the configuration of the CI; see the head of the script.
