// A tiny pub/sub bridge between the React layer (which owns the wallet, the
// FHE encryption calls, and all contract reads/writes — unchanged) and the
// Phaser scene (which owns rendering + sound only). React emits; the Phaser
// scene subscribes. Nothing about the on-chain game logic flows through here,
// only "this already happened, go animate/play it."

export type DuelEvent =
  | { type: "matchLoaded"; wins1: number; wins2: number }
  | { type: "weaponCommitted"; who: "p1" | "p2" }
  | { type: "roundReady" }
  | {
      type: "roundResolved";
      weapon1: number;
      weapon2: number;
      outcome: number; // 0 Pending, 1 Player1, 2 Player2, 3 Tie
      wins1: number;
      wins2: number;
    }
  | { type: "matchFinished"; winnerIsP1: boolean };

type Listener = (event: DuelEvent) => void;

class EventBridge {
  private listeners = new Set<Listener>();

  emit(event: DuelEvent) {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const duelEvents = new EventBridge();
