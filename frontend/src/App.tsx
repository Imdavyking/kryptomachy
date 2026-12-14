import { useState } from "react";
import { Contract } from "ethers";
import { KRYPTOMACHY_ABI, CONTRACT_ADDRESS, WEAPONS } from "./abi";
import { encryptWeapon, getBrowserProvider, publicDecryptWeapons } from "./zama";
import { PhaserGame } from "./game/PhaserGame";
import { duelEvents } from "./game/eventBridge";

type MatchState = {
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
};

type LogEntry = { text: string; kind: "info" | "error" };

type LeaderboardRow = { address: string; wins: number; losses: number; ties: number; matchesPlayed: number };

const OUTCOME_LABEL = ["Pending", "Player 1 wins round", "Player 2 wins round", "Tie"];

export default function App() {
  const [address, setAddress] = useState<string | null>(null);
  const [opponent, setOpponent] = useState("");
  const [matchId, setMatchId] = useState<string>("");
  const [match, setMatch] = useState<MatchState | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null); // human label of the in-flight action, or null
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[] | null>(null);

  const appendLog = (text: string) => setLog((prev) => [...prev, { text, kind: "info" }]);
  const appendError = (text: string) => setLog((prev) => [...prev, { text, kind: "error" }]);

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    try {
      return await fn();
    } catch (err: any) {
      appendError(err?.shortMessage || err?.message || String(err));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function getContract(withSigner = false) {
    const provider = await getBrowserProvider();
    if (withSigner) {
      const signer = await provider.getSigner();
      return new Contract(CONTRACT_ADDRESS, KRYPTOMACHY_ABI, signer);
    }
    return new Contract(CONTRACT_ADDRESS, KRYPTOMACHY_ABI, provider);
  }

  async function connect() {
    await run("Connecting wallet", async () => {
      const provider = await getBrowserProvider();
      const [acct] = await provider.send("eth_requestAccounts", []);
      setAddress(acct);
    });
  }

  async function createMatch() {
    if (!opponent) return;
    await run("Creating match", async () => {
      const contract = await getContract(true);
      const tx = await contract.createMatch(opponent);
      const receipt = await tx.wait();
      const created = receipt.logs
        .map((l: any) => {
          try {
            return contract.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e: any) => e && e.name === "MatchCreated");
      if (created) {
        setMatchId(created.args.matchId.toString());
        appendLog(`Match ${created.args.matchId} created vs ${opponent}`);
      }
    });
  }

  async function refreshMatch() {
    if (matchId === "") return undefined;
    return run("Loading match", async () => {
      const contract = await getContract(false);
      const m = await contract.getMatch(matchId);
      const next: MatchState = {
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
      };
      setMatch(next);
      duelEvents.emit({ type: "matchLoaded", wins1: next.wins1, wins2: next.wins2 });
      return next;
    });
  }

  async function commit(weaponIndex: number) {
    if (!address || matchId === "") return;
    await run(`Locking in ${WEAPONS[weaponIndex]}`, async () => {
      appendLog(`Encrypting weapon pick (${WEAPONS[weaponIndex]}) off-chain...`);
      const { handle, inputProof } = await encryptWeapon(CONTRACT_ADDRESS, address, weaponIndex);
      const contract = await getContract(true);
      const tx = await contract.commitWeapon(matchId, handle, inputProof);
      const receipt = await tx.wait();
      appendLog(`Weapon locked in — hidden until your opponent also commits.`);

      const isP1 = match ? address.toLowerCase() === match.player1.toLowerCase() : true;
      duelEvents.emit({ type: "weaponCommitted", who: isP1 ? "p1" : "p2" });

      const parsed = receipt.logs
        .map((l: any) => {
          try {
            return contract.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e: any) => e && e.name === "RoundReady");
      if (parsed) {
        duelEvents.emit({ type: "roundReady" });
      }

      await refreshMatch();
    });
  }

  async function resolveRound() {
    if (!match?.roundReady) return;
    await run("Revealing round", async () => {
      const contract = await getContract(false);
      const filter = contract.filters.RoundReady(matchId);
      const events = await contract.queryFilter(filter);
      const last = events[events.length - 1] as any;
      const { p1Handle, p2Handle } = last.args;

      appendLog("Both hands locked — fetching public-decryption proof from the Zama relayer...");
      const { abiEncodedClearValues, decryptionProof } = await publicDecryptWeapons(p1Handle, p2Handle);

      const signerContract = await getContract(true);
      const tx = await signerContract.resolveRound(matchId, abiEncodedClearValues, decryptionProof);
      const receipt = await tx.wait();

      const resolved = receipt.logs
        .map((l: any) => {
          try {
            return signerContract.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e: any) => e && e.name === "RoundResolved");

      if (resolved) {
        const { weapon1, weapon2, outcome, wins1, wins2 } = resolved.args;
        appendLog(
          `Revealed: P1 played ${WEAPONS[Number(weapon1)]}, P2 played ${WEAPONS[Number(weapon2)]} — ${
            OUTCOME_LABEL[Number(outcome)]
          }`,
        );
        duelEvents.emit({
          type: "roundResolved",
          weapon1: Number(weapon1),
          weapon2: Number(weapon2),
          outcome: Number(outcome),
          wins1: Number(wins1),
          wins2: Number(wins2),
        });
      }

      const finishedEvent = receipt.logs
        .map((l: any) => {
          try {
            return signerContract.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e: any) => e && e.name === "MatchFinished");

      const next = await refreshMatch();
      if (finishedEvent && next) {
        duelEvents.emit({ type: "matchFinished", winnerIsP1: finishedEvent.args.winner === next.player1 });
        appendLog(`🏆 Match finished. Winner: ${finishedEvent.args.winner}`);
        fetchLeaderboard();
      }
    });
  }

  async function fetchLeaderboard() {
    await run("Loading leaderboard", async () => {
      const contract = await getContract(false);
      const [players, playerStats] = await contract.leaderboard();
      const rows: LeaderboardRow[] = players.map((addr: string, i: number) => ({
        address: addr,
        wins: Number(playerStats[i].wins),
        losses: Number(playerStats[i].losses),
        ties: Number(playerStats[i].ties),
        matchesPlayed: Number(playerStats[i].matchesPlayed),
      }));
      rows.sort((a, b) => b.wins - a.wins || a.losses - b.losses);
      setLeaderboard(rows);
    });
  }

  const isBusy = busy !== null;

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "40px auto", padding: 16 }}>
      <h1>🥷 Kryptomachy</h1>
      <p style={{ color: "#555" }}>
        Confidential best-of-3 weapon duel on the Zama Protocol. Weapon picks stay encrypted until both players
        have committed — nobody, not even this page, can peek at your opponent's hand early.
      </p>

      <PhaserGame />

      {isBusy && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            background: "#2a1836",
            color: "#e6d9f2",
            borderRadius: 6,
            fontSize: 13,
            margin: "8px 0",
          }}
        >
          <Spinner /> {busy}…
        </div>
      )}

      {!address ? (
        <button disabled={isBusy} onClick={connect}>
          Connect wallet
        </button>
      ) : (
        <p>
          Connected as <code>{address}</code>
        </p>
      )}

      <section style={{ marginTop: 24 }}>
        <h2>1. Start or load a match</h2>
        <input
          placeholder="Opponent address"
          value={opponent}
          onChange={(e) => setOpponent(e.target.value)}
          style={{ width: "100%", padding: 8, marginBottom: 8 }}
        />
        <button disabled={isBusy || !address} onClick={createMatch}>
          Create match
        </button>{" "}
        <input
          placeholder="Match ID"
          value={matchId}
          onChange={(e) => setMatchId(e.target.value)}
          style={{ width: 120, padding: 8, marginLeft: 8 }}
        />{" "}
        <button disabled={isBusy} onClick={refreshMatch}>
          Load match
        </button>
      </section>

      {match && (
        <section style={{ marginTop: 24 }}>
          <h2>2. Duel</h2>
          <p>
            Score: Player 1 ({match.player1.slice(0, 6)}…) <b>{match.wins1}</b> — <b>{match.wins2}</b> Player 2 (
            {match.player2.slice(0, 6)}…)
          </p>
          <p>Round {match.roundsPlayed + 1} of up to 3.</p>

          {match.finished ? (
            <p>
              🏆 Match finished. Winner: <code>{match.winner}</code>
            </p>
          ) : match.roundReady ? (
            <button disabled={isBusy} onClick={resolveRound}>
              Both committed — reveal & resolve round
            </button>
          ) : (
            <div>
              <p>Pick your weapon (encrypted client-side before it ever leaves your browser):</p>
              {WEAPONS.map((w, i) => (
                <button key={w} disabled={isBusy} onClick={() => commit(i)} style={{ marginRight: 8 }}>
                  {w}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section style={{ marginTop: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>🏆 Leaderboard</h2>
          <button disabled={isBusy} onClick={fetchLeaderboard}>
            Refresh
          </button>
        </div>
        {leaderboard === null ? (
          <p style={{ color: "#888", fontSize: 14 }}>No data loaded yet — click Refresh.</p>
        ) : leaderboard.length === 0 ? (
          <p style={{ color: "#888", fontSize: 14 }}>No matches played yet.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                <th style={{ padding: "4px 6px" }}>Player</th>
                <th style={{ padding: "4px 6px" }}>Wins</th>
                <th style={{ padding: "4px 6px" }}>Losses</th>
                <th style={{ padding: "4px 6px" }}>Ties</th>
                <th style={{ padding: "4px 6px" }}>Matches</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row) => (
                <tr key={row.address} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "4px 6px" }}>
                    <code>
                      {row.address.slice(0, 8)}…{row.address.slice(-4)}
                    </code>
                  </td>
                  <td style={{ padding: "4px 6px" }}>{row.wins}</td>
                  <td style={{ padding: "4px 6px" }}>{row.losses}</td>
                  <td style={{ padding: "4px 6px" }}>{row.ties}</td>
                  <td style={{ padding: "4px 6px" }}>{row.matchesPlayed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>Log</h2>
        <div
          style={{
            background: "#111",
            color: "#d6d6d6",
            borderRadius: 6,
            padding: 10,
            fontFamily: "ui-monospace, Menlo, monospace",
            fontSize: 12,
            maxHeight: 220,
            overflowY: "auto",
          }}
        >
          {log.length === 0 && <div style={{ color: "#666" }}>Nothing yet.</div>}
          {log.map((entry, i) => (
            <div key={i} style={{ color: entry.kind === "error" ? "#ff8a8a" : "#9be89b", marginBottom: 2 }}>
              {entry.kind === "error" ? "⚠ " : "› "}
              {entry.text}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Spinner() {
  return (
    <span
      style={{
        display: "inline-block",
        width: 12,
        height: 12,
        border: "2px solid rgba(255,255,255,0.3)",
        borderTopColor: "#fff",
        borderRadius: "50%",
        animation: "kryptomachy-spin 0.7s linear infinite",
      }}
    >
      <style>{"@keyframes kryptomachy-spin { to { transform: rotate(360deg); } }"}</style>
    </span>
  );
}
