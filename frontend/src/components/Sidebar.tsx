import { useState } from "react";
import { SEPOLIA, WEAPONS, weaponsBeatenBy } from "../abi";
import { sameAddr, short } from "../lib/chain";
import type { RoundResult, Standing } from "../lib/game";
import type { LogEntry } from "../useGame";
import { gradientFor } from "./Header";
import { External, Refresh, WEAPON_ICONS } from "./icons";

type Props = {
  rounds: RoundResult[];
  historyError: boolean;
  standings: Standing[] | null;
  log: LogEntry[];
  account: string | null;
  onRefreshStandings: () => void;
};

const TABS = ["Rounds", "Ranks", "Rules", "Activity"] as const;
type Tab = (typeof TABS)[number];

export function Sidebar(p: Props) {
  const [tab, setTab] = useState<Tab>("Rounds");
  const errors = p.log.filter((l) => l.kind === "error").length;
  return (
    <aside className="side">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Activity" && errors > 0 && <b className="badge">{errors}</b>}
          </button>
        ))}
      </div>
      <div className="tabpanel" role="tabpanel">
        {tab === "Rounds" && <Rounds {...p} />}
        {tab === "Ranks" && <Ranks {...p} />}
        {tab === "Rules" && <Rules />}
        {tab === "Activity" && <Activity log={p.log} />}
      </div>
    </aside>
  );
}

function Rounds({ rounds, historyError }: Props) {
  if (rounds.length === 0)
    return <Empty title="No rounds opened yet" body={historyError ? "Round history couldn't be loaded from the RPC." : "Revealed weapons will be listed here once a round is opened."} />;
  return (
    <>
      <ol className="rounds">
        {rounds.map((r) => {
          const A = WEAPON_ICONS[r.weapon1];
          const B = WEAPON_ICONS[r.weapon2];
          return (
            <li key={r.round}>
              <span className="rn">R{r.round + 1}</span>
              <span className={`w s1 ${r.outcome === 1 ? "win" : ""}`}><A /> {WEAPONS[r.weapon1]}</span>
              <span className="sep">{r.outcome === 3 ? "tie" : r.outcome === 1 ? "beats" : "loses to"}</span>
              <span className={`w s2 ${r.outcome === 2 ? "win" : ""}`}><B /> {WEAPONS[r.weapon2]}</span>
              <a className="tx" href={`${SEPOLIA.explorer}/tx/${r.txHash}`} target="_blank" rel="noreferrer" aria-label="View transaction"><External /></a>
            </li>
          );
        })}
      </ol>
      {historyError && <p className="note">Some earlier rounds are outside the RPC's log window.</p>}
    </>
  );
}

function Ranks({ standings, account, onRefreshStandings }: Props) {
  return (
    <>
      <div className="panel-head">
        <span>Lifetime record</span>
        <button className="icon-btn sm" onClick={onRefreshStandings} aria-label="Refresh leaderboard"><Refresh /></button>
      </div>
      {standings === null ? (
        <Empty title="Not loaded" body="Load the leaderboard to see every player's record." action={<button className="btn" onClick={onRefreshStandings}>Load leaderboard</button>} />
      ) : standings.length === 0 ? (
        <Empty title="No matches yet" body="The first finished match will appear here." />
      ) : (
        <table className="ranks">
          <thead>
            <tr><th>#</th><th>Player</th><th>W</th><th>L</th><th>T</th><th>Played</th></tr>
          </thead>
          <tbody>
            {standings.map((s, i) => (
              <tr key={s.address} className={sameAddr(s.address, account) ? "me" : ""}>
                <td>{i + 1}</td>
                <td><span className="avatar" style={{ background: gradientFor(s.address) }} /> <code>{short(s.address)}</code></td>
                <td>{s.wins}</td><td>{s.losses}</td><td>{s.ties}</td><td>{s.matchesPlayed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Rules() {
  const R = 92;
  const C = 120;
  const pt = (i: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return [C + R * Math.cos(a), C + R * Math.sin(a)] as const;
  };
  return (
    <div className="rules">
      <svg viewBox="0 0 240 240" role="img" aria-label="Weapon wheel: each weapon beats the next two clockwise">
        <defs>
          <marker id="arr" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0L8 4L0 8z" fill="currentColor" />
          </marker>
        </defs>
        {WEAPONS.map((_, i) =>
          weaponsBeatenBy(i).map((j, k) => {
            const [x1, y1] = pt(i);
            const [x2, y2] = pt(j);
            const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
            const ux = dx / len, uy = dy / len;
            const pad = 22;
            return <line key={`${i}-${j}`} className={k === 0 ? "e1" : "e2"} x1={x1 + ux * pad} y1={y1 + uy * pad} x2={x2 - ux * pad} y2={y2 - uy * pad} markerEnd="url(#arr)" />;
          }),
        )}
        {WEAPONS.map((w, i) => {
          const [x, y] = pt(i);
          const Icon = WEAPON_ICONS[i];
          return (
            <g key={w} transform={`translate(${x - 17} ${y - 17})`}>
              <circle cx="17" cy="17" r="18" className="node" />
              <Icon width={26} height={26} x={4} y={4} />
            </g>
          );
        })}
      </svg>
      <ul>
        {WEAPONS.map((w, i) => {
          const [a, b] = weaponsBeatenBy(i);
          return <li key={w}><strong>{w}</strong> beats {WEAPONS[a]} and {WEAPONS[b]}</li>;
        })}
      </ul>
      <p className="note">Same weapon is a tie and nobody scores. First to two rounds wins the match.</p>
    </div>
  );
}

function Activity({ log }: { log: LogEntry[] }) {
  if (log.length === 0) return <Empty title="Nothing yet" body="Wallet, encryption and transaction steps show up here." />;
  return (
    <ul className="activity">
      {log.map((l) => (
        <li key={l.id} className={l.kind}>
          <span className="mark" />
          <div>
            <p>{l.text}</p>
            <time>{new Date(l.at).toLocaleTimeString()}</time>
            {l.tx && (
              <a href={`${SEPOLIA.explorer}/tx/${l.tx}`} target="_blank" rel="noreferrer">
                {short(l.tx, 10, 6)} <External />
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Empty({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
      {action}
    </div>
  );
}
