import { isAddress, ZeroAddress } from "ethers";
import { readContract } from "./chain";

export type MatchState = {
  player1: string;
  player2: string;
  wins1: number;
  wins2: number;
  roundsPlayed: number;
  p1Committed: boolean;
  p2Committed: boolean;
  roundReady: boolean;
  finished: boolean;
  winner: string;
  p2Staked: boolean;
  p1Handle: string;
  p2Handle: string;
};

export type RoundResult = {
  round: number;
  weapon1: number;
  weapon2: number;
  outcome: number; // 1 = player1, 2 = player2, 3 = tie
  wins1: number;
  wins2: number;
  txHash: string;
};

export type Standing = { address: string; wins: number; losses: number; ties: number; matchesPlayed: number };

/** Reads the full match, including the two ciphertext handles, in a single call. */
export async function fetchMatch(matchId: bigint, runner?: any): Promise<MatchState | null> {
  const m = await readContract(runner).matches(matchId);
  if (m.player1 === ZeroAddress) return null; // never created
  return {
    player1: m.player1,
    player2: m.player2,
    wins1: Number(m.wins1),
    wins2: Number(m.wins2),
    roundsPlayed: Number(m.roundsPlayed),
    p1Committed: m.p1Committed,
    p2Committed: m.p2Committed,
    roundReady: m.roundReady,
    finished: m.finished,
    winner: m.winner,
    p2Staked: m.p2Staked,
    p1Handle: m.p1Weapon,
    p2Handle: m.p2Weapon,
  };
}

export async function fetchStandings(): Promise<Standing[]> {
  const [players, stats] = await readContract().leaderboard();
  const rows: Standing[] = [...players].map((address: string, i: number) => ({
    address,
    wins: Number(stats[i].wins),
    losses: Number(stats[i].losses),
    ties: Number(stats[i].ties),
    matchesPlayed: Number(stats[i].matchesPlayed),
  }));
  return rows.sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.matchesPlayed - a.matchesPlayed);
}

/**
 * Round history comes from RoundResolved logs (filtered by the indexed matchId). Public RPCs cap
 * eth_getLogs ranges, so scan backwards from the head in bounded chunks and stop once we have
 * as many rounds as the contract says were played.
 */
export async function fetchRounds(matchId: bigint, expected: number): Promise<RoundResult[]> {
  if (expected === 0) return [];
  const c = readContract();
  const provider = c.runner!.provider!;
  const head = await provider.getBlockNumber();
  const CHUNK = 9_000;
  const MAX_CHUNKS = 12; // ~15 days of Sepolia blocks
  const found = new Map<number, RoundResult>();
  const filter = c.filters.RoundResolved(matchId);
  for (let i = 0; i < MAX_CHUNKS && found.size < expected; i++) {
    const to = head - i * CHUNK;
    const from = Math.max(0, to - CHUNK + 1);
    if (to < 0) break;
    const logs = await c.queryFilter(filter, from, to);
    for (const l of logs as any[]) {
      const a = l.args;
      found.set(Number(a.round), {
        round: Number(a.round),
        weapon1: Number(a.weapon1),
        weapon2: Number(a.weapon2),
        outcome: Number(a.outcome),
        wins1: Number(a.wins1),
        wins2: Number(a.wins2),
        txHash: l.transactionHash,
      });
    }
    if (from === 0) break;
  }
  return [...found.values()].sort((a, b) => a.round - b.round);
}

export const isValidAddress = (v: string) => isAddress(v.trim());
