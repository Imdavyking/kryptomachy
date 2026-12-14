// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import { FHE, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { ERC7984 } from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title KryptomachyChips — an ERC-7984 confidential fungible token
/// @notice The wager currency for Kryptomachy duels. Balances and transfers are encrypted
///         end to end (OpenZeppelin's reference ERC-7984 implementation on the Zama FHEVM):
///         nobody but a chip-holder — not the opponent, not the contract, not a block
///         explorer — ever learns how many chips they hold or stake. A duel's pot stays
///         just as sealed as the weapon picks that decide it.
/// @dev `faucet()` is a testnet-only convenience so players can get chips to wager without
///      a separate funding flow. It mints a fixed, public amount (the amount itself isn't
///      secret — only balances and transfers are); gate or remove it before a real deploy.
contract KryptomachyChips is ERC7984, ZamaEthereumConfig {
    /// @dev 1,000.000000 KCHIP per claim (ERC7984's recommended 6 decimals).
    uint64 public constant FAUCET_AMOUNT = 1_000_000_000;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    mapping(address => uint256) public nextFaucetClaim;

    error FaucetOnCooldown(uint256 availableAt);

    constructor() ERC7984("Kryptomachy Chips", "KCHIP", "") {}

    /// @notice Mints a fresh batch of chips to the caller for testnet play, rate-limited
    ///         per address so the faucet can't be drained in one go.
    function faucet() external {
        if (block.timestamp < nextFaucetClaim[msg.sender]) {
            revert FaucetOnCooldown(nextFaucetClaim[msg.sender]);
        }
        nextFaucetClaim[msg.sender] = block.timestamp + FAUCET_COOLDOWN;

        euint64 amount = FHE.asEuint64(FAUCET_AMOUNT);
        FHE.allowThis(amount);
        _mint(msg.sender, amount);
    }
}