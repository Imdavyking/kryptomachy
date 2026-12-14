// Human-readable ABI that mirrors contracts/Kryptomachy.sol exactly.
// `matches(uint256)` is the auto-generated getter of the public `matches` mapping;
// it is the only place the two ciphertext handles (p1Weapon / p2Weapon) are exposed.
export const KRYPTOMACHY_ABI = [
  "function chips() view returns (address)",
  "function STAKE() view returns (uint64)",
  "function createMatch(address opponent) returns (uint256 matchId)",
  "function joinMatch(uint256 matchId)",
  "function cancelMatch(uint256 matchId)",
  "function commitWeapon(uint256 matchId, bytes32 encWeapon, bytes inputProof)",
  "function resolveRound(uint256 matchId, bytes clearValues, bytes decryptionProof)",
  "function getMatch(uint256 matchId) view returns (address player1, address player2, uint8 wins1, uint8 wins2, uint8 roundsPlayed, bool p1Committed, bool p2Committed, bool roundReady, bool finished, address winner, bool p2Staked)",
  "function matches(uint256) view returns (address player1, address player2, uint8 wins1, uint8 wins2, uint8 roundsPlayed, bool p1Committed, bool p2Committed, bool roundReady, bool finished, address winner, bytes32 p1Weapon, bytes32 p2Weapon, bool p2Staked, bytes32 stake1, bytes32 stake2)",
  "function matchCount() view returns (uint256)",
  "function leaderboard() view returns (address[] players, tuple(uint32 wins, uint32 losses, uint32 ties, uint32 matchesPlayed)[] playerStats)",
  "event MatchCreated(uint256 indexed matchId, address indexed player1, address indexed player2)",
  "event WeaponCommitted(uint256 indexed matchId, address indexed player, uint8 round)",
  "event RoundReady(uint256 indexed matchId, uint8 round, bytes32 p1Handle, bytes32 p2Handle)",
  "event RoundResolved(uint256 indexed matchId, uint8 round, uint8 weapon1, uint8 weapon2, uint8 outcome, uint8 wins1, uint8 wins2)",
  "event MatchJoined(uint256 indexed matchId, address indexed player2)",
  "event MatchCancelled(uint256 indexed matchId)",
  "event MatchFinished(uint256 indexed matchId, address winner, uint8 wins1, uint8 wins2)",
  "error NotAPlayer()",
  "error AlreadyCommitted()",
  "error RoundNotReady()",
  "error AlreadyFinished()",
  "error InvalidOpponent()",
  "error AlreadyJoined()",
  "error NotJoined()",
  "error InvalidChipsToken()",
];

// KryptomachyChips (KCHIP): the ERC-7984 confidential token duels are wagered in.
// Amounts and balances are encrypted handles; players must make the duel contract an
// operator (setOperator) so it can escrow their stake.
export const CHIPS_ABI = [
  "function faucet()",
  "function nextFaucetClaim(address) view returns (uint256)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function symbol() view returns (string)",
  "error FaucetOnCooldown(uint256 availableAt)",
];
export const STAKE_KCHIP = 100; // mirrors Kryptomachy.STAKE (100.000000 KCHIP)

// Index order is part of the contract: 0 Pistol | 1 Shotgun | 2 Sword | 3 Grenade | 4 Bow.
// Rule in Kryptomachy._judge: weapon `a` beats `b` iff (b - a) mod 5 is 1 or 2.
export const WEAPONS = ["Pistol", "Shotgun", "Sword", "Grenade", "Bow"] as const;
export const WEAPON_COUNT = WEAPONS.length;
export const ROUNDS_TO_WIN = 2;

export function beats(a: number, b: number): boolean {
  const diff = (b - a + WEAPON_COUNT) % WEAPON_COUNT;
  return diff === 1 || diff === 2;
}
export function weaponsBeatenBy(a: number): [number, number] {
  return [(a + 1) % WEAPON_COUNT, (a + 2) % WEAPON_COUNT];
}

// Set VITE_CONTRACT_ADDRESS / VITE_RPC_URL in .env to override.
export const CONTRACT_ADDRESS: string =
  import.meta.env.VITE_CONTRACT_ADDRESS || "0xbD98bD21330F35EE4701d54EF0bA82900e758234";

// Set VITE_CHIPS_ADDRESS to the KryptomachyChips address printed by `npm run deploy:sepolia`.
export const CHIPS_ADDRESS: string = import.meta.env.VITE_CHIPS_ADDRESS || "";

export const SEPOLIA = {
  chainId: 11155111,
  chainIdHex: "0xaa36a7",
  name: "Sepolia",
  explorer: "https://sepolia.etherscan.io",
  rpcUrl: import.meta.env.VITE_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
};
