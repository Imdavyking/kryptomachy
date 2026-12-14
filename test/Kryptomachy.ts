import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import type { Kryptomachy } from "../typechain-types";

// Weapons: 0 Pistol | 1 Shotgun | 2 Sword | 3 Grenade | 4 Bow
// Each weapon beats the next two (mod 5): diff = (w2 - w1) mod 5; diff 1 or 2 => P1 wins.
const PISTOL = 0;
const SHOTGUN = 1;
const SWORD = 2;
const BOW = 4;

describe("Kryptomachy", function () {
  let contract: Kryptomachy;
  let contractAddress: string;
  let player1: any;
  let player2: any;
  let player3: any;

  beforeEach(async () => {
    [player1, player2, player3] = await ethers.getSigners();

    const factory = await ethers.getContractFactory("Kryptomachy");
    contract = (await factory.deploy()) as unknown as Kryptomachy;
    await contract.waitForDeployment();
    contractAddress = await contract.getAddress();
  });

  async function commitWeapon(matchId: bigint, player: any, weapon: number) {
    const input = fhevm.createEncryptedInput(contractAddress, player.address);
    input.add8(weapon);
    const encrypted = await input.encrypt();
    return contract
      .connect(player)
      .commitWeapon(matchId, encrypted.handles[0], encrypted.inputProof);
  }

  async function resolveRound(matchId: bigint) {
    const state = await contract.getMatch(matchId);
    expect(state.roundReady).to.equal(true);

    // Grab the two publicly-decryptable handles from the latest RoundReady event,
    // the same way a frontend would.
    const events = await contract.queryFilter(
      contract.filters.RoundReady(matchId),
    );
    const last = events[events.length - 1];
    const { p1Handle, p2Handle } = last.args;

    const { abiEncodedClearValues, decryptionProof } =
      await fhevm.publicDecrypt([p1Handle, p2Handle]);

    return contract.resolveRound(
      matchId,
      abiEncodedClearValues,
      decryptionProof,
    );
  }

  async function playRound(matchId: bigint, w1: number, w2: number) {
    await commitWeapon(matchId, player1, w1);
    await commitWeapon(matchId, player2, w2);
    return resolveRound(matchId);
  }

  // ethers returns read-only Result objects; copy to plain arrays so chai can work with them.
  async function getLeaderboard() {
    const [playersRaw, statsRaw] = await contract.leaderboard();
    return { players: [...playersRaw] as string[], playerStats: [...statsRaw] };
  }

  it("plays out a full best-of-3 duel and settles a winner", async () => {
    await contract.connect(player1).createMatch(player2.address);
    const matchId = 0n;

    // Round 1: Pistol (0) vs Sword (2) -> diff 2 -> player1 wins
    await playRound(matchId, PISTOL, SWORD);

    let state = await contract.getMatch(matchId);
    expect(state.wins1).to.equal(1);
    expect(state.wins2).to.equal(0);
    expect(state.finished).to.equal(false);

    // Round 2: Sword (2) vs Bow (4) -> diff 2 -> player1 wins match 2-0
    await playRound(matchId, SWORD, BOW);

    state = await contract.getMatch(matchId);
    expect(state.wins1).to.equal(2);
    expect(state.wins2).to.equal(0);
    expect(state.finished).to.equal(true);
    expect(state.winner).to.equal(player1.address);

    const { players, playerStats } = await getLeaderboard();
    expect(players).to.have.members([player1.address, player2.address]);
    const winnerStats = playerStats[players.indexOf(player1.address)];
    const loserStats = playerStats[players.indexOf(player2.address)];
    expect(winnerStats.wins).to.equal(1);
    expect(winnerStats.matchesPlayed).to.equal(1);
    expect(loserStats.losses).to.equal(1);
    expect(loserStats.matchesPlayed).to.equal(1);
  });

  it("handles ties and lets player2 win a 2-1 comeback", async () => {
    await contract.connect(player1).createMatch(player2.address);
    const matchId = 0n;

    await playRound(matchId, SHOTGUN, SHOTGUN); // tie, nobody scores
    let state = await contract.getMatch(matchId);
    expect(state.wins1).to.equal(0);
    expect(state.wins2).to.equal(0);
    expect(state.roundsPlayed).to.equal(1);

    await playRound(matchId, PISTOL, SWORD); // P1 wins (diff 2)
    await playRound(matchId, PISTOL, BOW); // P2 wins (diff 4: Bow beats Pistol)
    await playRound(matchId, PISTOL, BOW); // P2 wins match 1-2

    state = await contract.getMatch(matchId);
    expect(state.wins1).to.equal(1);
    expect(state.wins2).to.equal(2);
    expect(state.roundsPlayed).to.equal(4);
    expect(state.finished).to.equal(true);
    expect(state.winner).to.equal(player2.address);

    const { players, playerStats } = await getLeaderboard();
    const p1 = playerStats[players.indexOf(player1.address)];
    const p2 = playerStats[players.indexOf(player2.address)];
    expect(p1.losses).to.equal(1);
    expect(p1.ties).to.equal(1);
    expect(p2.wins).to.equal(1);
    expect(p2.ties).to.equal(1);
  });

  it("emits RoundResolved with the decrypted weapons and reduces picks mod 5", async () => {
    await contract.connect(player1).createMatch(player2.address);
    const matchId = 0n;

    // 5 % 5 = 0 (Pistol) vs Sword (2) -> player1 wins
    await commitWeapon(matchId, player1, 5);
    await commitWeapon(matchId, player2, SWORD);

    await expect(resolveRound(matchId))
      .to.emit(contract, "RoundResolved")
      .withArgs(matchId, 0, 0, 2, 1, 1, 0); // round 0, weapons 0 & 2, Outcome.Player1, wins 1-0
  });

  it("enforces access and state rules", async () => {
    await expect(
      contract.connect(player1).createMatch(ethers.ZeroAddress),
    ).to.be.revertedWithCustomError(contract, "InvalidOpponent");
    await expect(
      contract.connect(player1).createMatch(player1.address),
    ).to.be.revertedWithCustomError(contract, "InvalidOpponent");

    await contract.connect(player1).createMatch(player2.address);
    const matchId = 0n;

    // Outsider cannot commit
    await expect(
      commitWeapon(matchId, player3, PISTOL),
    ).to.be.revertedWithCustomError(contract, "NotAPlayer");

    // Cannot resolve before both have committed
    await expect(
      contract.resolveRound(matchId, "0x", "0x"),
    ).to.be.revertedWithCustomError(contract, "RoundNotReady");

    // Cannot commit twice in the same round
    await commitWeapon(matchId, player1, PISTOL);
    await expect(
      commitWeapon(matchId, player1, SWORD),
    ).to.be.revertedWithCustomError(contract, "AlreadyCommitted");

    // Finished matches reject further commits
    await commitWeapon(matchId, player2, SWORD);
    await resolveRound(matchId);
    await playRound(matchId, SWORD, BOW);
    await expect(
      commitWeapon(matchId, player1, PISTOL),
    ).to.be.revertedWithCustomError(contract, "AlreadyFinished");
  });
});
