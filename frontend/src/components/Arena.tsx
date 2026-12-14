import { Suspense, lazy } from "react";
import { ROUNDS_TO_WIN } from "../abi";
import { sameAddr, short } from "../lib/chain";
import type { MatchState, RoundResult } from "../lib/game";
import type { Role } from "../useGame";
import { WEAPONS } from "../abi";
import type { CardView, StageView } from "../stage/bridge";
import { gradientFor } from "./Header";

// Phaser is ~1 MB, so it loads only once a match is on screen.
const PhaserStage = lazy(() => import("../stage/PhaserStage"));

type Props = {
  match: MatchState;
  matchId: string;
  rounds: RoundResult[];
  role: Role;
  account: string | null;
  myPick: number | null;
  opening: boolean;
};

export function Arena({ match, matchId, rounds, role, account, myPick, opening }: Props) {
  const last = rounds[rounds.length - 1];
  const midRound = match.p1Committed || match.p2Committed;
  // Between rounds, keep the previous reveal on the table until someone seals the next pick.
  const showLast = !midRound && !!last;
  const turn = showLast && last ? last.round + 1 : match.roundsPlayed + 1;

  const card = (side: 1 | 2): CardView => {
    const committed = side === 1 ? match.p1Committed : match.p2Committed;
    const mine = (side === 1 && role === "p1") || (side === 2 && role === "p2");
    if (committed) {
      return {
        kind: "sealed",
        mine,
        label: mine && myPick !== null ? `Your pick: ${WEAPONS[myPick]}` : "Encrypted on-chain",
        handle: side === 1 ? match.p1Handle : match.p2Handle,
      };
    }
    if (showLast && last) {
      return { kind: "revealed", weapon: side === 1 ? last.weapon1 : last.weapon2, tie: last.outcome === 3, won: last.outcome === side, round: last.round };
    }
    return { kind: "empty" };
  };

  const view: StageView = {
    p1: card(1),
    p2: card(2),
    ready: match.roundReady,
    opening,
    winnerSide: match.finished ? (sameAddr(match.winner, match.player1) ? 1 : 2) : 0,
  };

  const status = (() => {
    if (match.finished) return `${sameAddr(match.winner, match.player1) ? "Player 1" : "Player 2"} wins the match`;
    if (opening) return "Opening both cards";
    if (match.roundReady) return "Both picks sealed. Ready to open";
    if (midRound) return "One pick sealed. Waiting on the other player";
    if (last) return last.outcome === 3 ? "Tie. Nobody scores" : `Player ${last.outcome} took round ${last.round + 1}`;
    return "Waiting for both players to seal a weapon";
  })();

  return (
    <section className="arena" aria-label="Duel arena">
      <div className="arena-head">
        <span className="pill">Match #{matchId}</span>
        <span className="pill muted">{match.finished ? "Finished" : `Round ${turn} of 3`}</span>
      </div>

      <div className="fighters">
        <Fighter side={1} addr={match.player1} wins={match.wins1} isYou={role === "p1"} winner={view.winnerSide === 1} account={account} />
        <Fighter side={2} addr={match.player2} wins={match.wins2} isYou={role === "p2"} winner={view.winnerSide === 2} account={account} />
      </div>

      <Suspense fallback={<div className="phaser-host loading" />}>
        <PhaserStage view={view} />
      </Suspense>

      <p className="status" role="status">
        {status}
      </p>
    </section>
  );
}

function Fighter({ side, addr, wins, isYou, winner, account }: { side: 1 | 2; addr: string; wins: number; isYou: boolean; winner: boolean; account: string | null }) {
  return (
    <div className={`fighter s${side} ${winner ? "winner" : ""}`}>
      <span className="avatar lg" style={{ background: gradientFor(addr) }} />
      <div className="who">
        <strong>
          Player {side}
          {isYou && account && <em className="you">You</em>}
        </strong>
        <code>{short(addr, 8, 6)}</code>
      </div>
      <div className="pips" aria-label={`${wins} of ${ROUNDS_TO_WIN} rounds won`}>
        <span className="score">{wins}</span>
        {Array.from({ length: ROUNDS_TO_WIN }).map((_, i) => (
          <i key={i} className={i < wins ? "on" : ""} />
        ))}
      </div>
    </div>
  );
}
