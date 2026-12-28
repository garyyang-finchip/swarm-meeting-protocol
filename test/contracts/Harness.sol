// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.20;

import {SwarmMeetingEvents} from "../../assets/erc-8589/contracts/SwarmMeetingEvents.sol";
import {SwarmMeetingDelegation} from "../../assets/erc-8589/contracts/SwarmMeetingDelegation.sol";
import {ISwarmMeetingRegistry} from "../../assets/erc-8589/contracts/ISwarmMeetingRegistry.sol";

/// Makes the library functions callable from the tests.
contract Harness {
    function header(bytes calldata e) external pure returns (SwarmMeetingEvents.Header memory) {
        return SwarmMeetingEvents.header(e);
    }

    function hasTag(bytes calldata e, uint256 offset, bytes calldata tag) external pure returns (bool) {
        return SwarmMeetingEvents.hasTag(e, SwarmMeetingEvents.header(e).tagsAt, offset, tag);
    }

    function positionTag(bytes32 item, SwarmMeetingEvents.Position p, bytes32 scope) external pure returns (bytes memory) {
        return SwarmMeetingEvents.positionTag(item, p, scope);
    }

    function toDecimal(uint256 value) external pure returns (string memory) {
        return string(SwarmMeetingEvents.toDecimal(value));
    }

    function isSigned(bytes32 key, bytes32 id, bytes32 r, bytes32 s) external view returns (bool) {
        return SwarmMeetingEvents.isSigned(key, id, r, s);
    }

    function isListed(bytes32 root, bytes calldata leaf, uint256 index, uint256 size, bytes32[] calldata proof)
        external
        pure
        returns (bool)
    {
        return SwarmMeetingEvents.isListed(root, leaf, index, size, proof);
    }

    function digest(bytes32 key, bytes32 meetingId, uint256 acts, uint64 validUntil) external view returns (bytes32) {
        return SwarmMeetingDelegation.digest(block.chainid, key, meetingId, acts, validUntil);
    }

    function delegated(address account, bytes32 key, bytes32 meetingId, uint256 acts, uint64 until, bytes calldata sig)
        external
        view
        returns (bool)
    {
        return SwarmMeetingDelegation.isSignedBy(account, key, meetingId, acts, until, sig);
    }

    function isCodeDelegation(bytes calldata code) external pure returns (bool) {
        return SwarmMeetingDelegation.isCodeDelegation(code);
    }

    function interfaceId() external pure returns (bytes4) {
        return type(ISwarmMeetingRegistry).interfaceId;
    }
}

/// A contract account with one owner that can be replaced, which changes what it accepts from one block to the next.
contract Wallet {
    address public owner;

    constructor(address owner_) {
        owner = owner_;
    }

    function setOwner(address owner_) external {
        owner = owner_;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        (bytes32 r, bytes32 s) = abi.decode(sig[:64], (bytes32, bytes32));
        return ecrecover(hash, uint8(sig[64]), r, s) == owner ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}

/// Code to which an account can delegate and which accepts the signatures of one other key. The key is part of the code,
/// so it is also there when the code runs in the account.
contract SecondKey {
    address private immutable key;

    constructor(address key_) {
        key = key_;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        (bytes32 r, bytes32 s) = abi.decode(sig[:64], (bytes32, bytes32));
        return ecrecover(hash, uint8(sig[64]), r, s) == key ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}

/// An account whose answer has the wrong form.
contract BrokenWallet {
    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        assembly {
            mstore(0, shl(224, 0x1626ba7e))
            return(0, 4)
        }
    }
}
