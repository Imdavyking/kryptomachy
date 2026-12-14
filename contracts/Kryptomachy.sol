// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, euint8, euint64, externalEuint8 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { IERC7984 } from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @title Kryptomachy — a confidential best-of-3 weapon duel on the Zama Protocol
/// @notice Each round is a simultaneous-commit weapon duel: both players submit an
///         *encrypted* weapon pick, and neither pick can be inspected by the opponent,
///         the contract, or any observer until BOTH picks are locked in. Once both are
///         locked, the picks are made publicly decryptable and settled on-chain against
///         a Zama KMS signature proof — no trusted server, no early peek, no re-pick
///         after seeing the opponent's hand.
///         Every duel is a wager in KCHIP (`KryptomachyChips`, an ERC-7984 confidential
///         token): both players escrow a stake, held and paid out as *encrypted* amounts,
///         so balances, stakes and the pot are never visible on-chain.
/// @dev Deploy to Sepolia testnet per the Zama Developer Program Season 5 (Confidential
///      Gaming) rules: https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming
contract Kryptomachy is ZamaEthereumConfig {
    // ---------------------------------------------------------------------
    // Weapons — 5 weapons, cyclic "beats the next two" rule (RPS-5 style).
    // 0 Pistol | 1 Shotgun | 2 Sword | 3 Grenade | 4 Bow
    // Pistol beats Sword & Grenade; Shotgun beats Grenade & Bow; Sword beats
    // Bow & Pistol; Grenade beats Pistol & Shotgun; Bow beats Shotgun & Sword.
    // ---------------------------------------------------------------------
    uint8 public constant WEAPON_COUNT = 5;
    uint8 public constant ROUNDS_TO_WIN = 2; // best-of-3

    /// @notice Stake each player escrows per duel: 100.000000 KCHIP (6 decimals). The rule is
    ///         public; what stays confidential is whether a stake actually went through,
    ///         each player's balance, and the resulting pot/payout.
    uint64 public constant STAKE = 100_000_000;

    /// @notice The ERC-7984 wager token. Players must first call
    ///         `chips.setOperator(address(this), until)` so the duel can escrow their stake.
    IERC7984 public immutable chips;

    enum Outcome {
        Pending,
        Player1,
        Player2,
        Tie
    }

    struct Match {
        address player1;
        address player2;
        uint8 wins1;
        uint8 wins2;
        uint8 roundsPlayed;
        bool p1Committed;
        bool p2Committed;
        bool roundReady; // both committed, awaiting public-decrypt settlement
        bool finished;
        address winner; // address(0) until finished, or if the match was cancelled
        euint8 p1Weapon;
        euint8 p2Weapon;
        bool p2Staked; // player1 stakes in createMatch; player2 stakes in joinMatch
        euint64 stake1; // encrypted chips actually escrowed (0 if the transfer failed)
        euint64 stake2;
    }

    struct PlayerStats {
        uint32 wins;
        uint32 losses;
        uint32 ties; // tied rounds played, across all matches
        uint32 matchesPlayed;
    }

    uint256 public matchCount;
    mapping(uint256 => Match) public matches;

    mapping(address => PlayerStats) public stats;
    address[] public knownPlayers;
    mapping(address => bool) private isKnownPlayer;

    event MatchCreated(uint256 indexed matchId, address indexed player1, address indexed player2);
    event MatchJoined(uint256 indexed matchId, address indexed player2);
    event MatchCancelled(uint256 indexed matchId);
    event WeaponCommitted(uint256 indexed matchId, address indexed player, uint8 round);
    event RoundReady(uint256 indexed matchId, uint8 round, bytes32 p1Handle, bytes32 p2Handle);
    event RoundResolved(
        uint256 indexed matchId,
        uint8 round,
        uint8 weapon1,
        uint8 weapon2,
        Outcome outcome,
        uint8 wins1,
        uint8 wins2
    );
    event MatchFinished(uint256 indexed matchId, address winner, uint8 wins1, uint8 wins2);

    error NotAPlayer();
    error AlreadyCommitted();
    error RoundNotReady();
    error AlreadyFinished();
    error InvalidOpponent();
    error AlreadyJoined();
    error NotJoined();
    error InvalidChipsToken();

    constructor(IERC7984 chips_) {
        if (address(chips_) == address(0)) revert InvalidChipsToken();
        chips = chips_;
    }

    /// @notice Starts a new confidential duel between the caller and `opponent`, escrowing
    ///         the caller's encrypted KCHIP stake. Requires a prior `chips.setOperator`.
    function createMatch(address opponent) external returns (uint256 matchId) {
        if (opponent == address(0) || opponent == msg.sender) revert InvalidOpponent();

        matchId = matchCount++;
        Match storage m = matches[matchId];
        m.player1 = msg.sender;
        m.player2 = opponent;

        m.stake1 = _escrow(msg.sender);

        _registerPlayer(msg.sender);
        _registerPlayer(opponent);

        emit MatchCreated(matchId, msg.sender, opponent);
    }

    /// @notice The invited opponent accepts the duel by escrowing their own encrypted
    ///         KCHIP stake. Weapons can't be committed until both stakes are in.
    function joinMatch(uint256 matchId) external {
        Match storage m = matches[matchId];
        if (m.finished) revert AlreadyFinished();
        if (msg.sender != m.player2) revert NotAPlayer();
        if (m.p2Staked) revert AlreadyJoined();

        m.stake2 = _escrow(msg.sender);
        m.p2Staked = true;

        emit MatchJoined(matchId, msg.sender);
    }

    /// @notice Player1 can withdraw from a duel nobody joined; their stake is refunded.
    function cancelMatch(uint256 matchId) external {
        Match storage m = matches[matchId];
        if (m.finished) revert AlreadyFinished();
        if (msg.sender != m.player1) revert NotAPlayer();
        if (m.p2Staked) revert AlreadyJoined();

        m.finished = true;
        _payout(m.player1, m.stake1);

        emit MatchCancelled(matchId);
    }

    /// @dev Pulls STAKE chips from `player` into this contract via ERC-7984's
    ///      `confidentialTransferFrom`. ERC-7984 never reverts on insufficient balance — it
    ///      transfers 0 — so the returned encrypted `transferred` amount is what we escrow.
    function _escrow(address player) internal returns (euint64 transferred) {
        euint64 amount = FHE.asEuint64(STAKE);
        FHE.allowTransient(amount, address(chips));
        transferred = chips.confidentialTransferFrom(player, address(this), amount);
        FHE.allowThis(transferred);
    }

    /// @dev Sends an encrypted `amount` of chips from this contract to `to`.
    function _payout(address to, euint64 amount) internal {
        FHE.allowThis(amount);
        FHE.allowTransient(amount, address(chips));
        chips.confidentialTransfer(to, amount);
    }

    /// @dev Settles the wager once a winner is known. The pot is twice the smaller of the two
    ///      escrowed stakes (so a failed/short stake can't be exploited), any excess is
    ///      refunded to whoever over-staked, and everything stays encrypted throughout.
    function _settleStakes(Match storage m, address winner, address loser) internal {
        bool p1Wins = winner == m.player1;
        euint64 winnerStake = p1Wins ? m.stake1 : m.stake2;
        euint64 loserStake = p1Wins ? m.stake2 : m.stake1;

        euint64 effective = FHE.min(winnerStake, loserStake);
        euint64 winnerRefund = FHE.sub(winnerStake, effective);
        euint64 loserRefund = FHE.sub(loserStake, effective);
        euint64 pot = FHE.add(effective, effective);

        _payout(winner, FHE.add(pot, winnerRefund));
        _payout(loser, loserRefund);
    }

    function _registerPlayer(address player) internal {
        if (!isKnownPlayer[player]) {
            isKnownPlayer[player] = true;
            knownPlayers.push(player);
        }
    }

    /// @notice Commits an encrypted weapon pick for the current round. The pick stays
    ///         fully confidential — not even this contract can branch on it in the clear —
    ///         until both players have committed, at which point `RoundReady` fires and
    ///         either player (or a keeper) can fetch the public-decryption proof and call
    ///         `resolveRound`.
    function commitWeapon(uint256 matchId, externalEuint8 encWeapon, bytes calldata inputProof) external {
        Match storage m = matches[matchId];
        if (m.finished) revert AlreadyFinished();
        if (msg.sender != m.player1 && msg.sender != m.player2) revert NotAPlayer();
        if (!m.p2Staked) revert NotJoined();

        bool isP1 = msg.sender == m.player1;
        if (isP1 && m.p1Committed) revert AlreadyCommitted();
        if (!isP1 && m.p2Committed) revert AlreadyCommitted();

        euint8 weapon = FHE.fromExternal(encWeapon, inputProof);
        // Reduce to a valid weapon index [0, WEAPON_COUNT) without ever revealing the
        // pick in the clear — a plaintext modulo of an encrypted value.
        weapon = FHE.rem(weapon, WEAPON_COUNT);
        FHE.allowThis(weapon);

        if (isP1) {
            m.p1Weapon = weapon;
            m.p1Committed = true;
        } else {
            m.p2Weapon = weapon;
            m.p2Committed = true;
        }

        emit WeaponCommitted(matchId, msg.sender, m.roundsPlayed);

        if (m.p1Committed && m.p2Committed) {
            m.roundReady = true;
            // Both hands are locked in — only now do we allow the pair to be opened,
            // and only together, so neither player ever sees the other's hand first.
            FHE.makePubliclyDecryptable(m.p1Weapon);
            FHE.makePubliclyDecryptable(m.p2Weapon);
            emit RoundReady(matchId, m.roundsPlayed, FHE.toBytes32(m.p1Weapon), FHE.toBytes32(m.p2Weapon));
        }
    }

    /// @notice Settles the current round using the Zama relayer's public-decryption proof
    ///         for the two committed weapon handles, then advances the match state.
    ///         Callable by anyone holding a valid proof — no privileged "server" required.
    /// @param clearValues ABI-encoded (uint8 weapon1, uint8 weapon2) as returned by the
    ///        relayer SDK's public-decryption call for [p1Handle, p2Handle].
    /// @param decryptionProof KMS signature proof for `clearValues`, from the same call.
    function resolveRound(uint256 matchId, bytes calldata clearValues, bytes calldata decryptionProof) external {
        Match storage m = matches[matchId];
        if (m.finished) revert AlreadyFinished();
        if (!m.roundReady) revert RoundNotReady();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(m.p1Weapon);
        handles[1] = FHE.toBytes32(m.p2Weapon);

        // Reverts unless `clearValues` is the genuine KMS-signed decryption of exactly
        // these two ciphertext handles — this is what makes settlement trustless.
        FHE.checkSignatures(handles, clearValues, decryptionProof);

        (uint8 weapon1, uint8 weapon2) = abi.decode(clearValues, (uint8, uint8));

        Outcome outcome = _judge(weapon1, weapon2);
        if (outcome == Outcome.Player1) {
            m.wins1 += 1;
        } else if (outcome == Outcome.Player2) {
            m.wins2 += 1;
        } else {
            stats[m.player1].ties += 1;
            stats[m.player2].ties += 1;
        }
        m.roundsPlayed += 1;

        emit RoundResolved(matchId, m.roundsPlayed - 1, weapon1, weapon2, outcome, m.wins1, m.wins2);

        // Reset for the next round.
        m.p1Committed = false;
        m.p2Committed = false;
        m.roundReady = false;

        if (m.wins1 == ROUNDS_TO_WIN || m.wins2 == ROUNDS_TO_WIN) {
            m.finished = true;
            m.winner = m.wins1 == ROUNDS_TO_WIN ? m.player1 : m.player2;

            address loser = m.winner == m.player1 ? m.player2 : m.player1;
            stats[m.winner].wins += 1;
            stats[m.winner].matchesPlayed += 1;
            stats[loser].losses += 1;
            stats[loser].matchesPlayed += 1;

            _settleStakes(m, m.winner, loser);

            emit MatchFinished(matchId, m.winner, m.wins1, m.wins2);
        }
    }

    /// @notice Returns every address that has ever played a match, and their lifetime
    ///         stats, for a client-side leaderboard (sort/paginate off-chain — this
    ///         stays a simple unsorted dump to keep gas and contract size down).
    function leaderboard() external view returns (address[] memory players, PlayerStats[] memory playerStats) {
        uint256 n = knownPlayers.length;
        players = new address[](n);
        playerStats = new PlayerStats[](n);
        for (uint256 i = 0; i < n; i++) {
            players[i] = knownPlayers[i];
            playerStats[i] = stats[knownPlayers[i]];
        }
    }

    /// @dev Cyclic 5-weapon beats-rule, evaluated in the clear on already-revealed picks.
    ///      Weapon `a` beats `b` iff `b` is 1 or 2 steps ahead of `a` mod WEAPON_COUNT.
    function _judge(uint8 weapon1, uint8 weapon2) internal pure returns (Outcome) {
        if (weapon1 == weapon2) return Outcome.Tie;
        uint8 diff = uint8((uint16(weapon2) + WEAPON_COUNT - weapon1) % WEAPON_COUNT);
        if (diff == 1 || diff == 2) return Outcome.Player1;
        return Outcome.Player2;
    }

    function getMatch(
        uint256 matchId
    )
        external
        view
        returns (
            address player1,
            address player2,
            uint8 wins1,
            uint8 wins2,
            uint8 roundsPlayed,
            bool p1Committed,
            bool p2Committed,
            bool roundReady,
            bool finished,
            address winner,
            bool p2Staked
        )
    {
        Match storage m = matches[matchId];
        return (
            m.player1,
            m.player2,
            m.wins1,
            m.wins2,
            m.roundsPlayed,
            m.p1Committed,
            m.p2Committed,
            m.roundReady,
            m.finished,
            m.winner,
            m.p2Staked
        );
    }
}
