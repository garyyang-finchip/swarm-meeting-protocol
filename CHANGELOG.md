# Changelog

## 0.1.2 (2026-12-29)

- The editors assigned the number 8589. The specification is `ERCS/erc-8589.md`, its assets are in `assets/erc-8589/`, and the `$id` of the JSON Schemas has the number too. Contracts, readers, events, methods, vectors and results are unchanged.
- `discussions-to` has the new address of the discussion thread.

## 0.1.1 (2026-12-27)

- The event and registry vectors no longer contain private keys. They state the text from which each test key is made, so that everybody can still produce the same signatures. No event, identifier, signature, root or Reading has changed.
- `discussions-to` is the address of the discussion thread.
- `npm run package` fails if the package contains a private key.

## 0.1.0 (2026-12-27)

First complete version: specification, registry contracts, two independent readers, three participant clients, vectors, schemas, simulation and scenarios. The number 9999 was a placeholder.
