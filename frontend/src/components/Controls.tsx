import { useState } from "react";
import { STAKE_KCHIP, WEAPONS, weaponsBeatenBy } from "../abi";
import { isValidAddress, type MatchState } from "../lib/game";
import type { Role } from "../useGame";
import { Lock, Refresh, WEAPON_ICONS, Wallet } from "./icons";

type MatchBarProps = {
  canWrite: boolean;
  busy: boolean;
  matchId: string;
  onCreate: (opponent: string) => void;
  onOpen: (id: string) => void;
  onClaimChips: () => void;
};

/** Start a duel or open an existing one. */
export function MatchBar({ canWrite, busy, matchId, onCreate, onOpen, onClaimChips }: MatchBarProps) {
  const [opponent, setOpponent] = useState("");
  const [id, setId] = useState(matchId);
  const [prev, setPrev] = useState(matchId);
  if (matchId !== prev) {
    setPrev(matchId);
    setId(matchId);
  }
  const oppInvalid = opponent.trim() !== "" && !isValidAddress(opponent);

  return (
    <div className="matchbar">
      <form
        className="field-group"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(opponent);
        }}
      >
        <label htmlFor="opp">New duel</label>
        <div className="row">
          <input id="opp" className={oppInvalid ? "invalid" : ""} placeholder="Opponent wallet address (0x…)" value={opponent} onChange={(e) => setOpponent(e.target.value)} spellCheck={false} autoComplete="off" />
          <button className="btn primary" type="submit" disabled={busy || !canWrite || !opponent.trim() || oppInvalid}>
            Create match ({STAKE_KCHIP} KCHIP stake)
          </button>
          <button className="btn" type="button" onClick={onClaimChips} disabled={busy || !canWrite} title="Claim 1,000 testnet KCHIP (ERC-7984, encrypted balance)">
            Get chips
          </button>
        </div>
        {oppInvalid && <small className="err">That isn't a valid address.</small>}
      </form>

      <form
        className="field-group narrow"
        onSubmit={(e) => {
          e.preventDefault();
          onOpen(id);
        }}
      >
        <label htmlFor="mid">Open match</label>
        <div className="row">
          <input id="mid" inputMode="numeric" placeholder="ID" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ""))} />
          <button className="btn" type="submit" disabled={busy || id === ""}>
            Open
          </button>
        </div>
      </form>
    </div>
  );
}

type ActionProps = {
  match: MatchState;
  role: Role;
  account: string | null;
  onSepolia: boolean;
  busy: string | null;
  iCommitted: boolean;
  opponentCommitted: boolean;
  onConnect: () => void;
  onSwitch: () => void;
  onCommit: (weapon: number) => void;
  onResolve: () => void;
  onRefresh: () => void;
  onRematch: () => void;
  onJoin: () => void;
  onCancel: () => void;
};

export function ActionPanel(p: ActionProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const { match, role } = p;
  const isBusy = p.busy !== null;

  if (match.finished) {
    return (
      <div className="action center">
        <h2>Match over</h2>
        <p>Final score {match.wins1} to {match.wins2}. Stats are on the Ranks tab.</p>
        {role !== "spectator" && (
          <button className="btn primary" onClick={p.onRematch} disabled={isBusy}>
            Rematch with the same opponent
          </button>
        )}
      </div>
    );
  }

  if (!p.account) {
    return (
      <div className="action center">
        <h2>You're watching</h2>
        <p>Connect a wallet to play. Picks are encrypted in your browser before they are sent.</p>
        <button className="btn primary" onClick={p.onConnect}>
          <Wallet /> Connect wallet
        </button>
      </div>
    );
  }
  if (!p.onSepolia) {
    return (
      <div className="action center">
        <h2>Switch to Sepolia</h2>
        <p>The contract lives on Sepolia. Your wallet is on a different network.</p>
        <button className="btn primary" onClick={p.onSwitch}>Switch network</button>
      </div>
    );
  }
  if (role === "spectator") {
    return (
      <div className="action center">
        <h2>Spectating</h2>
        <p>Only the two players can seal weapons. This view updates on its own as they play.</p>
      </div>
    );
  }

  if (!match.p2Staked) {
    return role === "p2" ? (
      <div className="action center">
        <h2>You've been challenged</h2>
        <p>Join by staking {STAKE_KCHIP} KCHIP. Stakes and the pot are encrypted ERC-7984 amounts; the winner takes the pot.</p>
        <button className="btn primary big" onClick={p.onJoin} disabled={isBusy}>
          {p.busy === "Joining duel" ? "Joining…" : `Join duel (${STAKE_KCHIP} KCHIP)`}
        </button>
      </div>
    ) : (
      <div className="action center">
        <h2>Waiting for your opponent to join</h2>
        <p>Your {STAKE_KCHIP} KCHIP stake is escrowed. Weapons unlock once they stake too.</p>
        <button className="btn" onClick={p.onCancel} disabled={isBusy}>
          Cancel and refund
        </button>
      </div>
    );
  }

  if (match.roundReady) {
    return (
      <div className="action center">
        <h2>Both picks are sealed</h2>
        <p>Either player can open the round. The Zama relayer decrypts both weapons together and the contract verifies the proof.</p>
        <button className="btn primary big" onClick={p.onResolve} disabled={isBusy}>
          {p.busy === "Opening round" ? "Opening…" : "Open round"}
        </button>
      </div>
    );
  }

  if (p.iCommitted) {
    return (
      <div className="action center">
        <h2>Your weapon is sealed</h2>
        <p>{p.opponentCommitted ? "Both picks are in." : "Waiting for your opponent. This page checks every few seconds."}</p>
        <button className="btn" onClick={p.onRefresh}>
          <Refresh /> Check now
        </button>
      </div>
    );
  }

  return (
    <div className="action">
      <div className="action-head">
        <h2>Choose your weapon</h2>
        <p>Each weapon beats the next two on the wheel. Your pick is encrypted before it leaves the browser.</p>
      </div>
      <div className="picker" role="radiogroup" aria-label="Weapon">
        {WEAPONS.map((w, i) => {
          const Icon = WEAPON_ICONS[i];
          const [a, b] = weaponsBeatenBy(i);
          return (
            <button key={w} role="radio" aria-checked={selected === i} className={`pick ${selected === i ? "on" : ""}`} onClick={() => setSelected(i)} disabled={isBusy}>
              <Icon className="pick-icon" />
              <strong>{w}</strong>
              <small>beats {WEAPONS[a]}, {WEAPONS[b]}</small>
            </button>
          );
        })}
      </div>
      <button className="btn primary big" disabled={selected === null || isBusy} onClick={() => selected !== null && p.onCommit(selected)}>
        <Lock /> {p.busy?.startsWith("Sealing") ? "Sealing…" : selected === null ? "Select a weapon" : `Seal ${WEAPONS[selected]}`}
      </button>
    </div>
  );
}
