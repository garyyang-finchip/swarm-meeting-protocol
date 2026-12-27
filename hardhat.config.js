require("@nomicfoundation/hardhat-ethers");
const { subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS } = require("hardhat/builtin-tasks/task-names");
const fs = require("node:fs");
const path = require("node:path");

// Compile with the solc-js build that npm installed, so that building needs no
// download of a native compiler.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
  const solc = require("solc");
  const longVersion = solc.version().replace(".Emscripten.clang", "");
  if (longVersion.startsWith(args.solcVersion + "+")) {
    return {
      compilerPath: require.resolve("solc/soljson.js"),
      isSolcJs: true,
      version: args.solcVersion,
      longVersion,
    };
  }
  return runSuper();
});

// The helper contracts of the tests are kept apart from the assets of the ERC.
subtask(TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS, async (args, hre, runSuper) => {
  const extra = path.join(hre.config.paths.root, "test", "contracts");
  return [...(await runSuper(args)), ...fs.readdirSync(extra).map((f) => path.join(extra, f))];
});

module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true },
  },
  // HARDHAT_CHAIN_ID lets a local node stand in for another chain when a
  // deployment script is rehearsed.
  networks: { hardhat: { chainId: process.env.HARDHAT_CHAIN_ID ? Number(process.env.HARDHAT_CHAIN_ID) : 31337 } },
  paths: {
    sources: "./assets/erc-9999/contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  mocha: { timeout: 120000 },
};
