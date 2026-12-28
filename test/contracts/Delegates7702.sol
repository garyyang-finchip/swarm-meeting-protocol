// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.20;

/// Delegate code for an EOA (EIP-7702) that batches calls and has no isValidSignature, like many executors.
contract Executor7702 {
    function execute(address to, uint256 value, bytes calldata data) external payable {
        require(msg.sender == address(this), "only the account");
        (bool ok,) = to.call{value: value}(data);
        require(ok, "call failed");
    }
}

/// Delegate code that answers ERC-1271 with the account's own key, as most 7702 delegates do.
contract SelfKey7702 {
    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        if (sig.length != 65) return 0xffffffff;
        (bytes32 r, bytes32 s) = abi.decode(sig[:64], (bytes32, bytes32));
        return ecrecover(hash, uint8(sig[64]), r, s) == address(this) ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}

/// Delegate code that accepts every signature.
contract AcceptAll7702 {
    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        return 0x1626ba7e;
    }
}
