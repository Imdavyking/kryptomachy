import Phaser from "phaser";
import { WEAPONS } from "../abi";
import { stageBridge, type CardView, type StageView } from "./bridge";
import { queueIconTextures, weaponKey, TINTS, type Tint } from "./svgTextures";

export const STAGE_W = 1440;
export const STAGE_W_COMPACT = 900; // phones: cards stay a readable size
export const STAGE_H = 520;
const CARD_W = 360;
const CARD_H = 470;
const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
const C = { amber: hex("#f5b83d"), amberDim: hex("#6e5420"), line: hex("#353e4b"), panel: hex("#1c222b"), sealed: hex("#17120a"), p1: hex("#5e94ff"), p2: hex("#ff6a3d") };
const DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';
const BODY = '"Instrument Sans", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

class CardNode {
  readonly root: Phaser.GameObjects.Container;
  private bg: Phaser.GameObjects.Graphics;
  private glow: Phaser.GameObjects.Graphics;
  private cipher: Phaser.GameObjects.Text;
  private plate: Phaser.GameObjects.Graphics;
  private lock: Phaser.GameObjects.Image;
  private icon: Phaser.GameObjects.Image;
  private title: Phaser.GameObjects.Text;
  private sub: Phaser.GameObjects.Text;
  private tick = 0;
  private sig = "";
  private view: CardView = { kind: "empty" };
  private live = false;
  private shake?: Phaser.Tweens.Tween;
  private pulse?: Phaser.Tweens.Tween;

  constructor(private scene: Phaser.Scene, x: number, y: number, private side: 1 | 2) {
    this.bg = scene.add.graphics();
    this.glow = scene.add.graphics().setAlpha(0);
    this.cipher = scene.add.text(0, 0, "", { fontFamily: MONO, fontSize: "21px", color: "#6e5420", align: "center", lineSpacing: 20 }).setOrigin(0.5).setAlpha(0.6);
    this.plate = scene.add.graphics();
    this.lock = scene.add.image(0, -52, "lock").setScale(0.9);
    this.icon = scene.add.image(0, -40, weaponKey(0, "neutral")).setScale(0.95);
    this.title = scene.add.text(0, 62, "", { fontFamily: DISPLAY, fontStyle: "800", fontSize: "62px", color: "#ece8dd" }).setOrigin(0.5);
    this.sub = scene.add.text(0, 118, "", { fontFamily: BODY, fontSize: "26px", color: "#8a93a1" }).setOrigin(0.5);
    this.root = scene.add.container(x, y, [this.bg, this.glow, this.cipher, this.plate, this.lock, this.icon, this.title, this.sub]);
    scene.time.addEvent({ delay: 140, loop: true, callback: () => this.advanceCipher() });
  }

  private handleHex = "";
  private advanceCipher() {
    if (this.view.kind !== "sealed") return;
    if (this.live) this.tick += 1;
    const h = (this.handleHex + this.handleHex).slice(0);
    const rows: string[] = [];
    for (let r = 0; r < 10; r++) {
      const off = (r * 7 + this.tick * (r % 2 ? 1 : -1) + 640) % 64;
      rows.push(h.slice(off, off + 20));
    }
    this.cipher.setText(rows.join("\n"));
  }

  private frame(fill: number, stroke: number, strokeW: number) {
    this.bg.clear().fillStyle(fill, 1).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
    this.bg.lineStyle(strokeW, stroke, 1).strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
  }

  render(view: CardView, ready: boolean, opening: boolean, animate: boolean) {
    const sig = JSON.stringify(view) + ready + opening;
    if (sig === this.sig) return;
    const prev = this.view;
    this.sig = sig;
    this.view = view;
    this.live = ready || opening;

    const flipIn = animate && view.kind === "revealed" && !(prev.kind === "revealed" && prev.round === view.round && prev.weapon === view.weapon);
    if (flipIn) {
      this.scene.tweens.killTweensOf(this.root);
      this.scene.tweens.add({
        targets: this.root, scaleX: 0, duration: 140, ease: "Quad.In",
        onComplete: () => {
          this.draw(view, ready);
          this.scene.tweens.add({ targets: this.root, scaleX: 1, duration: 320, ease: "Back.Out", onComplete: () => this.celebrate(view) });
        },
      });
    } else {
      this.draw(view, ready);
    }
    this.setShake(opening);
  }

  private setShake(on: boolean) {
    if (on && !this.shake) {
      this.shake = this.scene.tweens.add({ targets: this.root, angle: { from: -0.8, to: 0.8 }, duration: 70, yoyo: true, repeat: -1 });
    } else if (!on && this.shake) {
      this.shake.stop();
      this.shake = undefined;
      this.root.setAngle(0);
    }
  }

  private draw(view: CardView, ready: boolean) {
    this.pulse?.stop();
    this.glow.clear().setAlpha(0);
    this.plate.clear();
    this.cipher.setVisible(false);
    this.lock.setVisible(false);
    this.icon.setVisible(false);
    this.root.setScale(1, 1).setAlpha(1);
    const accent: Tint = this.side === 1 ? "p1" : "p2";
    const accentColor = this.side === 1 ? C.p1 : C.p2;

    if (view.kind === "empty") {
      this.frame(hex("#12161c"), C.line, 3);
      this.title.setText("").setVisible(false);
      this.sub.setText("Waiting for pick").setColor("#8a93a1").setY(0).setVisible(true);
      return;
    }

    if (view.kind === "sealed") {
      this.handleHex = (view.handle || "0x").replace(/^0x/, "").padEnd(64, "0");
      this.frame(C.sealed, ready ? C.amber : C.amberDim, ready ? 5 : 3);
      this.cipher.setVisible(true);
      this.advanceCipher();
      this.plate.fillStyle(0x17120a, 0.88).fillRoundedRect(-140, -118, 280, 236, 22);
      this.lock.setVisible(true).setY(-56);
      this.title.setText("SEALED").setColor("#f5b83d").setFontSize(50).setY(20).setVisible(true);
      this.sub.setText(view.label).setColor("#c9a24f").setFontSize(24).setY(76).setVisible(true);
      if (ready) {
        this.glow.lineStyle(14, C.amber, 0.35).strokeRoundedRect(-CARD_W / 2 - 6, -CARD_H / 2 - 6, CARD_W + 12, CARD_H + 12, 34);
        this.pulse = this.scene.tweens.add({ targets: this.glow, alpha: { from: 0.1, to: 1 }, duration: 800, yoyo: true, repeat: -1, ease: "Sine.InOut" });
      }
      return;
    }

    // revealed
    const tint: Tint = view.tie ? "neutral" : accent;
    this.frame(C.panel, view.won ? accentColor : C.line, view.won ? 6 : 3);
    this.icon.setTexture(weaponKey(view.weapon, tint)).setVisible(true).setY(-52);
    this.title.setText(WEAPONS[view.weapon].toUpperCase()).setColor("#ece8dd").setFontSize(62).setY(80).setVisible(true);
    this.sub.setText(view.tie ? "Tie" : view.won ? "Round won" : "Round lost").setColor(view.won ? TINTS[accent] : "#8a93a1").setFontSize(26).setY(138).setVisible(true);
    this.root.setAlpha(!view.tie && !view.won ? 0.6 : 1);
    if (view.won) {
      this.glow.lineStyle(18, accentColor, 0.28).strokeRoundedRect(-CARD_W / 2 - 8, -CARD_H / 2 - 8, CARD_W + 16, CARD_H + 16, 36).setAlpha(1);
    }
  }

  private celebrate(view: CardView) {
    if (view.kind !== "revealed" || !view.won) return;
    (this.scene as StageScene).burst(this.root.x, this.root.y - 40, this.side === 1 ? C.p1 : C.p2, 26);
    this.scene.cameras.main.shake(160, 0.004);
  }
}

export class StageScene extends Phaser.Scene {
  private cards!: Record<1 | 2, CardNode>;
  private countdown!: Phaser.GameObjects.Text;
  private particles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private applied: StageView | null = null;
  private firstApply = true;
  private unsub?: () => void;

  constructor() {
    super("stage");
  }

  preload() {
    queueIconTextures(this.load);
  }

  create() {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1).fillCircle(8, 8, 8).generateTexture("spark", 16, 16);
    g.destroy();

    const cy = STAGE_H / 2;
    const W = this.scale.width;
    const inset = W < 1000 ? 230 : 360;
    this.cards = { 1: new CardNode(this, inset, cy, 1), 2: new CardNode(this, W - inset, cy, 2) };
    this.add.text(W / 2, cy, "VS", { fontFamily: DISPLAY, fontStyle: "600", fontSize: "44px", color: "#5d6674" }).setOrigin(0.5);
    this.countdown = this.add.text(W / 2, cy, "", { fontFamily: DISPLAY, fontStyle: "800", fontSize: "260px", color: "#f5b83d" }).setOrigin(0.5).setDepth(10).setAlpha(0);
    this.particles = this.add.particles(0, 0, "spark", { lifespan: 800, speed: { min: 160, max: 520 }, scale: { start: 1.1, end: 0 }, alpha: { start: 1, end: 0 }, emitting: false }).setDepth(9);

    this.unsub = stageBridge.subscribe(() => stageBridge.view && this.apply(stageBridge.view));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsub?.());
    if (stageBridge.view) this.apply(stageBridge.view);
  }

  burst(x: number, y: number, tint: number, n: number) {
    this.particles.setConfig({ lifespan: 800, speed: { min: 160, max: 520 }, scale: { start: 1.1, end: 0 }, alpha: { start: 1, end: 0 }, tint, emitting: false });
    this.particles.explode(n, x, y);
  }

  private confetti() {
    this.particles.setConfig({ lifespan: 1600, speed: { min: 200, max: 640 }, gravityY: 500, scale: { start: 1.3, end: 0 }, tint: [0xf5b83d, 0x5e94ff, 0xff6a3d, 0x5fd38d], emitting: false });
    this.particles.explode(90, this.scale.width / 2, 60);
  }

  private runCountdown() {
    let i = 3;
    const step = () => {
      this.countdown.setText(String(i)).setScale(1.5).setAlpha(1);
      this.tweens.add({ targets: this.countdown, scale: 1, alpha: 0.9, duration: 380, ease: "Quad.Out" });
      i -= 1;
      if (i >= 1) this.time.delayedCall(450, step);
      else this.time.delayedCall(450, () => this.tweens.add({ targets: this.countdown, alpha: 0, duration: 200 }));
    };
    step();
  }

  private apply(v: StageView) {
    const prev = this.applied;
    const animate = !this.firstApply;
    this.cards[1].render(v.p1, v.ready, v.opening, animate);
    this.cards[2].render(v.p2, v.ready, v.opening, animate);
    if (v.opening && !prev?.opening) this.runCountdown();
    if (animate && v.winnerSide !== 0 && prev?.winnerSide === 0) this.confetti();
    this.applied = v;
    this.firstApply = false;
  }
}
