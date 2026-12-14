import { useState } from "react";
import { SEPOLIA } from "./abi";
import { Arena } from "./components/Arena";
import { ActionPanel, MatchBar } from "./components/Controls";
import { Header } from "./components/Header";
import { Sidebar } from "./components/Sidebar";
import { isMuted, setMuted } from "./lib/audio";
import { useGame } from "./useGame";

export default function App() {
  const g = useGame();
  const [muted, setMutedState] = useState(isMuted());
  const busy = g.busy !== null;

  return (
    <div className="shell">
      <Header
        balance={g.balance}
        account={g.account}
        onSepolia={g.onSepolia}
        chainKnown={g.chainId !== null}
        muted={muted}
        busy={busy}
        onConnect={g.connect}
        onSwitch={g.switchNetwork}
        onDisconnect={g.disconnect}
        onToggleMute={() => {
          setMuted(!muted);
          setMutedState(!muted);
        }}
      />

      <main className="layout">
        <div className="main-col">
          <MatchBar
            canWrite={!!g.account && !busy}
            busy={busy}
            matchId={g.matchId}
            onCreate={g.createMatch}
            onOpen={g.openMatch}
            onClaimChips={g.claimChips}
          />

          {g.match ? (
            <>
              <Arena
                match={g.match}
                matchId={g.matchId}
                rounds={g.rounds}
                role={g.role}
                account={g.account}
                myPick={g.myPick}
                opening={g.opening}
              />
              <ActionPanel
                match={g.match}
                role={g.role}
                account={g.account}
                onSepolia={g.onSepolia}
                busy={g.busy}
                iCommitted={g.iCommitted}
                opponentCommitted={g.opponentCommitted}
                onConnect={g.connect}
                onSwitch={g.switchNetwork}
                onCommit={g.commitWeapon}
                onResolve={g.resolveRound}
                onJoin={g.joinMatch}
                onCancel={g.cancelMatch}
                onRefresh={() => g.refresh()}
                onRematch={() =>
                  g.createMatch(
                    g.role === "p1" ? g.match!.player2 : g.match!.player1,
                  )
                }
              />
            </>
          ) : (
            <section className="hero">
              <h2>Pick in secret. Reveal together.</h2>
              <p>
                Both players commit an encrypted weapon. Nobody, including the
                contract, can read either pick until both are in. Then the Zama
                network decrypts them together and the contract settles the
                round.
              </p>
              <ol className="how">
                <li>
                  <strong>Seal</strong>
                  <span>
                    Your weapon is encrypted in your browser and committed
                    on-chain.
                  </span>
                </li>
                <li>
                  <strong>Open</strong>
                  <span>
                    Once both are sealed, the pair is made decryptable and a
                    signed proof is fetched.
                  </span>
                </li>
                <li>
                  <strong>Settle</strong>
                  <span>
                    The contract verifies the proof and scores the round. First
                    to two wins.
                  </span>
                </li>
              </ol>
              <p className="hint">
                Create a duel above with a second wallet's address, or open an
                existing match by ID.
              </p>
            </section>
          )}

          {g.busy && (
            <div className="busy" role="status">
              <span className="spinner" /> {g.busy}…
            </div>
          )}
        </div>

        <Sidebar
          rounds={g.rounds}
          historyError={g.historyError}
          standings={g.standings}
          log={g.log}
          account={g.account}
          onRefreshStandings={g.refreshStandings}
        />
      </main>

      <footer className="foot">
       <span>This project is not audited, endorsed or operated by Zama. Use at your own risk</span>
        <span>Runs on {SEPOLIA.name} with the Zama Protocol</span>
        <a
          href={`${SEPOLIA.explorer}/address/${
            import.meta.env.VITE_CONTRACT_ADDRESS ||
            "0xbD98bD21330F35EE4701d54EF0bA82900e758234"
          }`}
          target="_blank"
          rel="noreferrer"
        >
          View contract
        </a>
      </footer>
    </div>
  );
}
