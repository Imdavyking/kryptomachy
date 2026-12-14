import { useCallback, useEffect, useRef, useState } from "react";
import { WEAPONS, CONTRACT_ADDRESS, SEPOLIA } from "./abi";
import { encryptWeapon, publicDecryptWeapons } from "./zama";
import { getEthereum } from "./lib/wallet";

import {
  currentChainId,
  ensureChipsOperator,
  friendlyError,
  getBrowserProvider,
  hasWallet,
  readContract,
  sameAddr,
  short,
  switchToSepolia,
  writeChips,
  writeContract,
} from "./lib/chain";
import {
  fetchMatch,
  fetchRounds,
  fetchStandings,
  isValidAddress,
  type MatchState,
  type RoundResult,
  type Standing,
} from "./lib/game";
import { play } from "./lib/audio";

import { formatEther } from "ethers";

// inside useGame(), after the `onSepolia` line:

export type LogEntry = {
  id: number;
  kind: "info" | "success" | "error";
  text: string;
  tx?: string;
  at: number;
};
export type Role = "p1" | "p2" | "spectator";

const POLL_MS = 6000;
const DISCONNECT_FLAG = "kryptomachy:disconnected";
const wasDisconnected = () => {
  try {
    return localStorage.getItem(DISCONNECT_FLAG) === "1";
  } catch {
    return false;
  }
};
const setDisconnectedFlag = (v: boolean) => {
  try {
    if (v) localStorage.setItem(DISCONNECT_FLAG, "1");
    else localStorage.removeItem(DISCONNECT_FLAG);
  } catch {}
};
const pickKey = (matchId: string, round: number, who: string) =>
  `kryptomachy:pick:${CONTRACT_ADDRESS}:${matchId}:${round}:${who.toLowerCase()}`;

export function useGame() {
  const [balance, setBalance] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [matchId, setMatchId] = useState<string>("");
  const [match, setMatch] = useState<MatchState | null>(null);
  const [rounds, setRounds] = useState<RoundResult[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [standings, setStandings] = useState<Standing[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [opening, setOpening] = useState(false); // 3-2-1 beat between settlement and reveal
  const [log, setLog] = useState<LogEntry[]>([]);
  const [myPick, setMyPick] = useState<number | null>(null);
  const logId = useRef(0);
  const matchIdRef = useRef("");
  const busyRef = useRef(false);
  const prevRounds = useRef(0);
  matchIdRef.current = matchId;

  const onSepolia = chainId === SEPOLIA.chainId;
  const role: Role =
    !match || !account
      ? "spectator"
      : sameAddr(account, match.player1)
      ? "p1"
      : sameAddr(account, match.player2)
      ? "p2"
      : "spectator";
  const iCommitted =
    role === "p1"
      ? !!match?.p1Committed
      : role === "p2"
      ? !!match?.p2Committed
      : false;
  const opponentCommitted =
    role === "p1"
      ? !!match?.p2Committed
      : role === "p2"
      ? !!match?.p1Committed
      : false;

  const push = useCallback(
    (kind: LogEntry["kind"], text: string, tx?: string) => {
      setLog((prev) =>
        [
          { id: ++logId.current, kind, text, tx, at: Date.now() },
          ...prev,
        ].slice(0, 60),
      );
    },
    [],
  );

  // ---- wallet -------------------------------------------------------------------------------
  useEffect(() => {
    if (!hasWallet()) return;
    const eth = getEthereum();
    (async () => {
      try {
        setChainId(await currentChainId());
        if (wasDisconnected()) return; // the user disconnected on purpose; wait for an explicit Connect
        const accts: string[] = await eth.request({ method: "eth_accounts" });
        if (accts[0]) setAccount(accts[0]);
      } catch {}
    })();
    const onAccounts = (a: string[]) => {
      if (wasDisconnected()) return;
      setAccount(a[0] ?? null);
    };
    const onChain = (hex: string) => setChainId(parseInt(hex, 16));
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const connect = useCallback(async () => {
    try {
      const provider = getBrowserProvider();
      const [acct] = await provider.send("eth_requestAccounts", []);
      setDisconnectedFlag(false);
      setAccount(acct);
      setChainId(await currentChainId());
    } catch (err) {
      push("error", friendlyError(err));
    }
  }, [push]);

  /** Injected wallets have no real "disconnect", so revoke the site permission where supported and forget the account here. */
  const disconnect = useCallback(async () => {
    setDisconnectedFlag(true);
    setAccount(null);
    setMyPick(null);
    try {
      await getEthereum()?.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      });
    } catch {
      // Not every wallet supports revoking; the local disconnect above is enough for this page.
    }
    push("info", "Wallet disconnected.");
  }, [push]);

  const switchNetwork = useCallback(async () => {
    try {
      await switchToSepolia();
      setChainId(await currentChainId());
    } catch (err) {
      push("error", friendlyError(err));
    }
  }, [push]);

  // ---- reads --------------------------------------------------------------------------------
  const refresh = useCallback(
    async (id?: string, opts: { silent?: boolean } = {}) => {
      const mid = id ?? matchIdRef.current;
      if (mid === "") return null;
      try {
        const next = await fetchMatch(BigInt(mid));
        if (matchIdRef.current !== mid) return null; // user switched matches mid-flight
        if (!next) {
          setMatch(null);
          if (!opts.silent) push("error", `Match ${mid} doesn't exist yet.`);
          return null;
        }
        setMatch(next);
        return next;
      } catch (err) {
        if (!opts.silent) push("error", friendlyError(err));
        return null;
      }
    },
    [push],
  );

  const loadRounds = useCallback(async (id: string, played: number) => {
    try {
      const r = await fetchRounds(BigInt(id), played);
      if (matchIdRef.current === id) {
        setRounds(r);
        setHistoryError(r.length < played);
      }
    } catch {
      setHistoryError(true);
    }
  }, []);

  const refreshStandings = useCallback(async () => {
    try {
      setStandings(await fetchStandings());
    } catch (err) {
      push("error", friendlyError(err));
    }
  }, [push]);

  // History follows the round counter, so a round settled by the opponent shows up too.
  useEffect(() => {
    if (!match || matchId === "") return;
    if (match.roundsPlayed !== rounds.length && !busyRef.current)
      void loadRounds(matchId, match.roundsPlayed);
  }, [match?.roundsPlayed, matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voice beat when the opponent moves or settles while we are watching.
  useEffect(() => {
    if (
      match &&
      prevRounds.current !== match.roundsPlayed &&
      prevRounds.current !== 0 &&
      !busyRef.current
    ) {
      const last = rounds[rounds.length - 1];
      play(
        match.finished
          ? "match-win"
          : last?.outcome === 3
          ? "round-tie"
          : "round-win",
      );
    }
    if (match) prevRounds.current = match.roundsPlayed;
  }, [match?.roundsPlayed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which weapon did *I* seal this round? Only my browser knows; the chain only holds ciphertext.
  useEffect(() => {
    if (!match || !account || role === "spectator" || !iCommitted)
      return setMyPick(null);
    try {
      const v = sessionStorage.getItem(
        pickKey(matchId, match.roundsPlayed, account),
      );
      setMyPick(v === null ? null : Number(v));
    } catch {
      setMyPick(null);
    }
  }, [match?.roundsPlayed, iCommitted, account, matchId, role]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll while a match is open so the opponent's moves appear without a manual reload.
  useEffect(() => {
    if (matchId === "" || !match || match.finished) return;
    const t = setInterval(() => {
      if (!busyRef.current && !document.hidden)
        void refresh(undefined, { silent: true });
    }, POLL_MS);
    return () => clearInterval(t);
  }, [matchId, match?.finished, !!match, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- writes -------------------------------------------------------------------------------
  const guarded = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(label);
      try {
        if (!account) throw new Error("Connect your wallet first.");
        if ((await currentChainId()) !== SEPOLIA.chainId) {
          await switchToSepolia();
          setChainId(await currentChainId());
        }
        await fn();
      } catch (err) {
        push("error", friendlyError(err));
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [account, push],
  );

  const openMatch = useCallback(
    async (id: string) => {
      const clean = id.trim();
      if (!/^\d+$/.test(clean)) {
        push("error", "Match ID must be a whole number.");
        return;
      }
      matchIdRef.current = clean;
      setMatchId(clean);
      setRounds([]);
      setHistoryError(false);
      prevRounds.current = 0;
      setBusy("Loading match");
      const m = await refresh(clean);
      setBusy(null);
      if (m) {
        prevRounds.current = m.roundsPlayed;
        push("info", `Loaded match ${clean}.`);
        void loadRounds(clean, m.roundsPlayed);
      }
    },
    [push, refresh, loadRounds],
  );

  const createMatch = useCallback(
    async (opponent: string) => {
      const opp = opponent.trim();
      if (!isValidAddress(opp))
        return push("error", "Enter a valid opponent address (0x…).");
      if (sameAddr(opp, account))
        return push("error", "You can't duel yourself. Use a second wallet.");
      await guarded("Creating match", async () => {
        push("info", "Authorising the duel contract to escrow your chips…");
        await ensureChipsOperator(account!, (h) => push("info", "Approving chips…", h));
        const c = await writeContract();
        const tx = await c.createMatch(opp);
        push("info", "Creating match…", tx.hash);
        const receipt = await tx.wait();
        const ev = receipt.logs
          .map((l: any) => {
            try {
              return c.interface.parseLog(l);
            } catch {
              return null;
            }
          })
          .find((e: any) => e?.name === "MatchCreated");
        if (!ev)
          throw new Error(
            "Match was created but the MatchCreated event was not found.",
          );
        const id = ev.args.matchId.toString();
        push("success", `Match ${id} created against ${short(opp)}.`, tx.hash);
        play("round-start");
        await openMatchInner(id);
      });
    },
    [account, guarded, push], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const joinMatch = useCallback(async () => {
    if (!account || role !== "p2") return;
    const id = matchIdRef.current;
    await guarded("Joining duel", async () => {
      push("info", "Authorising the duel contract to escrow your chips…");
      await ensureChipsOperator(account, (h) => push("info", "Approving chips…", h));
      const c = await writeContract();
      const tx = await c.joinMatch(BigInt(id));
      push("info", "Staking your chips…", tx.hash);
      await tx.wait();
      push("success", "You joined the duel. Your stake is escrowed, encrypted.", tx.hash);
      await refresh(id);
    });
  }, [account, role, guarded, push, refresh]);

  const cancelMatch = useCallback(async () => {
    if (!account || role !== "p1") return;
    const id = matchIdRef.current;
    await guarded("Cancelling duel", async () => {
      const c = await writeContract();
      const tx = await c.cancelMatch(BigInt(id));
      push("info", "Cancelling and refunding your stake…", tx.hash);
      await tx.wait();
      push("success", "Duel cancelled. Your stake was refunded.", tx.hash);
      await refresh(id);
    });
  }, [account, role, guarded, push, refresh]);

  const claimChips = useCallback(async () => {
    await guarded("Claiming chips", async () => {
      const chips = await writeChips();
      const tx = await chips.faucet();
      push("info", "Claiming 1,000 KCHIP…", tx.hash);
      await tx.wait();
      push("success", "1,000 KCHIP added (encrypted balance).", tx.hash);
    });
  }, [guarded, push]);

  async function openMatchInner(id: string) {
    matchIdRef.current = id;
    setMatchId(id);
    setRounds([]);
    prevRounds.current = 0;
    await refresh(id);
  }

  const commitWeapon = useCallback(
    async (weapon: number) => {
      if (!match || !account || role === "spectator") return;
      const id = matchIdRef.current;
      const round = match.roundsPlayed;
      await guarded(`Sealing ${WEAPONS[weapon]}`, async () => {
        push("info", "Encrypting your pick in the browser…");
        const { handle, inputProof } = await encryptWeapon(
          CONTRACT_ADDRESS,
          account,
          weapon,
        );
        const c = await writeContract();
        const tx = await c.commitWeapon(BigInt(id), handle, inputProof);
        push("info", "Sealing weapon on-chain…", tx.hash);
        await tx.wait();
        try {
          sessionStorage.setItem(pickKey(id, round, account), String(weapon));
        } catch {}
        setMyPick(weapon);
        play("lock-in");
        push("success", "Weapon sealed. Only ciphertext is on-chain.", tx.hash);
        await refresh(id);
      });
    },
    [match, account, role, guarded, push, refresh],
  );

  const resolveRound = useCallback(async () => {
    if (!match?.roundReady) return;
    const id = matchIdRef.current;
    await guarded("Opening round", async () => {
      // The handles come straight from storage (matches(id)), not from scanning logs.
      const fresh = await fetchMatch(BigInt(id));
      if (!fresh?.roundReady) {
        setMatch(fresh);
        throw new Error("This round was already opened.");
      }
      push("info", "Requesting public decryption from the Zama relayer…");
      const { abiEncodedClearValues, decryptionProof } =
        await publicDecryptWeapons(fresh.p1Handle, fresh.p2Handle, (n) =>
          push("info", `Relayer not ready yet, retrying (${n})…`),
        );
      const c = await writeContract();
      const tx = await c.resolveRound(
        BigInt(id),
        abiEncodedClearValues,
        decryptionProof,
      );
      push("info", "Submitting decryption proof…", tx.hash);
      const receipt = await tx.wait();

      const parsed = receipt.logs
        .map((l: any) => {
          try {
            return c.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .filter(Boolean) as any[];
      const resolved = parsed.find((e) => e.name === "RoundResolved");
      const finished = parsed.find((e) => e.name === "MatchFinished");

      setOpening(true);
      play("reveal");
      await new Promise((r) => setTimeout(r, 1500));
      setOpening(false);

      if (resolved) {
        const a = resolved.args;
        const result: RoundResult = {
          round: Number(a.round),
          weapon1: Number(a.weapon1),
          weapon2: Number(a.weapon2),
          outcome: Number(a.outcome),
          wins1: Number(a.wins1),
          wins2: Number(a.wins2),
          txHash: tx.hash,
        };
        setRounds((prev) =>
          [...prev.filter((r) => r.round !== result.round), result].sort(
            (x, y) => x.round - y.round,
          ),
        );
        prevRounds.current = result.round + 1;
        const verdict =
          result.outcome === 3
            ? "Tie"
            : result.outcome === 1
            ? "Player 1 takes the round"
            : "Player 2 takes the round";
        push(
          "success",
          `${WEAPONS[result.weapon1]} vs ${
            WEAPONS[result.weapon2]
          }: ${verdict}.`,
          tx.hash,
        );
        play(
          finished
            ? "match-win"
            : result.outcome === 3
            ? "round-tie"
            : "round-win",
        );
      }
      if (finished)
        push(
          "success",
          `Match finished. Winner ${short(finished.args.winner)}.`,
          tx.hash,
        );
      await refresh(id);
      if (finished) void refreshStandings();
    });
  }, [match?.roundReady, guarded, push, refresh, refreshStandings]);

  useEffect(() => {
    if (!account || !onSepolia) {
      setBalance(null);
      return;
    }
    let dead = false;
    const load = async () => {
      try {
        const wei = await getBrowserProvider().getBalance(account);
        if (!dead) setBalance(Number(formatEther(wei)).toFixed(4));
      } catch {}
    };
    load();
    const t = setInterval(load, 15000); // refresh after gas spend
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [account, onSepolia]);

  return {
    account,
    balance,
    chainId,
    onSepolia,
    role,
    match,
    matchId,
    rounds,
    historyError,
    standings,
    busy,
    opening,
    log,
    myPick,
    iCommitted,
    opponentCommitted,
    connect,
    disconnect,
    switchNetwork,
    openMatch,
    createMatch,
    joinMatch,
    cancelMatch,
    claimChips,
    commitWeapon,
    resolveRound,
    refresh,
    refreshStandings,
  };
}
