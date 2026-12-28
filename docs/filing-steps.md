# Filing steps

## 1. Where things are

| | |
|---|---|
| Repository | `garyyang-finchip/swarm-meeting-protocol`, branch `main` |
| Discussion thread | [https://ethereum-magicians.org/t/erc-8589-swarm-meeting-protocol/30979](https://ethereum-magicians.org/t/erc-8589-swarm-meeting-protocol/30979) |
| Branch | `add-erc-swarm-meeting-protocol` in the fork `garyyang-finchip/ERCs` |
| Pull request | [ethereum/ERCs#2434](https://github.com/ethereum/ERCs/pull/2434), `Add ERC: Swarm Meeting Protocol` |
| Number | ERC-8589, assigned in the review of that pull request |

The branch holds upstream `master` plus exactly the files of the package. The text and the assets are the same bytes on the branch and in this repository.

## 2. Changing something while the pull request is open

1. Change it in this repository. Raise the version in `package.json`, `package-lock.json` and `README.md`, and say in `CHANGELOG.md` what is different.
2. Run the checks of section 3. `npm run package` writes `ercs-pr-package/`.
3. Upload the changed files of this repository to `main`, and the changed files of `ercs-pr-package/` to the branch.
4. Answer an editor's note inside its review conversation once the checks are green, and resolve the conversation there.

After the merge, a change is a new pull request with the title `Update ERC-8589: <what changes>`.

## 3. Checks before every upload

```
npm ci
npm test
npm run package
```

`npm run package` fails if the package contains a file that would make it a website change, CR line ends, CJK characters, an attribution line, a private key, a proposal number inside a code span or an asset link that does not resolve. With clones of ethereum/ERCs and ethereum/EIPs at hand it lints the text with the configuration of the CI; see the head of the script.

## 4. What else turns a check red

GitGuardian looks through every commit of a pull request, not only through the files as they are at the end. A private key in a test vector turns that check red, and a later commit that removes the key does not turn it green again: the commit has to leave the history of the branch. The vectors therefore state how their keys are made and contain none.

The review bot of ethereum/ERCs calls a pull request a website change if it contains a file ending in `.js`, `.html` or `.css`. This package contains none.

The EIP linter accepts the address of the thread only in the form `https://ethereum-magicians.org/t/<slug>/<number>`. `python3 scripts/make-filing-package.py --thread <URL>` puts a new address into the text and the package.
