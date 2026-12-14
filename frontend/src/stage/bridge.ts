// React owns all wallet / contract state. It publishes a plain "view" of the table here and the
// Phaser scene animates toward it. Nothing about game rules flows through this file.
export type CardView =
  | { kind: "empty" }
  | { kind: "sealed"; mine: boolean; label: string; handle: string }
  | { kind: "revealed"; weapon: number; won: boolean; tie: boolean; round: number };

export type StageView = {
  p1: CardView;
  p2: CardView;
  ready: boolean;
  opening: boolean;
  winnerSide: 0 | 1 | 2;
};

class StageBridge {
  view: StageView | null = null;
  private listeners = new Set<() => void>();
  set(v: StageView) {
    this.view = v;
    this.listeners.forEach((l) => l());
  }
  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
export const stageBridge = new StageBridge();
