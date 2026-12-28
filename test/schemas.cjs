"use strict";
const fs = require("node:fs"), path = require("node:path");
const Ajv = require("ajv/dist/2020").default;
const dir = path.join(__dirname, "../assets/erc-8589/schemas");
const ajv = new Ajv({ strict: true, strictTypes: false, strictRequired: false, allErrors: false });
for (const f of fs.readdirSync(dir)) ajv.addSchema(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const get = (n) => ajv.getSchema(`https://eips.ethereum.org/assets/eip-8589/schemas/${n}.schema.json`);
module.exports = { method: get("method"), minutes: get("minutes"), bundle: get("bundle"), reading: get("reading") };
