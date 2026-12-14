// ABI subset for Kryptomachy — regenerate from artifacts/contracts/Kryptomachy.sol/Kryptomachy.json
// after `npm run compile`, and paste the full ABI here (or import the JSON directly).
export const KRYPTOMACHY_ABI = [
  "function createMatch(address opponent) external returns (uint256 matchId)",
  "function commitWeapon(uint256 matchId, bytes32 encWeapon, bytes calldata inputProof) external",
  "function resolveRound(uint256 matchId, bytes calldata clearValues, bytes calldata decryptionProof) external",
  "function getMatch(uint256 matchId) external view returns (address player1, address player2, uint8 wins1, uint8 wins2, uint8 roundsPlayed, bool p1Committed, bool p2Committed, bool roundReady, bool finished, address winner)",
  "function leaderboard() external view returns (address[] players, tuple(uint32 wins, uint32 losses, uint32 ties, uint32 matchesPlayed)[] playerStats)",
  "event MatchCreated(uint256 indexed matchId, address indexed player1, address indexed player2)",
  "event WeaponCommitted(uint256 indexed matchId, address indexed player, uint8 round)",
  "event RoundReady(uint256 indexed matchId, uint8 round, bytes32 p1Handle, bytes32 p2Handle)",
  "event RoundResolved(uint256 indexed matchId, uint8 round, uint8 weapon1, uint8 weapon2, uint8 outcome, uint8 wins1, uint8 wins2)",
  "event MatchFinished(uint256 indexed matchId, address winner, uint8 wins1, uint8 wins2)",
];

export const WEAPONS = ["Pistol", "Shotgun", "Sword", "Grenade", "Bow"] as const;

// TODO: paste your deployed Sepolia address after `npm run deploy:sepolia`.
export const CONTRACT_ADDRESS = "0xbD98bD21330F35EE4701d54EF0bA82900e758234";
