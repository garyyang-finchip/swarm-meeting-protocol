"use strict";
// What a caller has to work out before it shows an event to a contract.
const bytes = (text) => Buffer.from(text, "utf8");
/** Position of a serialized tag in a serialized event, in bytes. */
const offsetOf = (text, tag) => bytes(text).indexOf(bytes(tag));
/** The two halves of the signature. */
const halves = (e) => ["0x" + e.sig.slice(0, 64), "0x" + e.sig.slice(64)];
module.exports = { bytes, offsetOf, halves };
