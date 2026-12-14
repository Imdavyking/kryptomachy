import Phaser from "phaser";
import { duelEvents, type DuelEvent } from "./eventBridge";

const WEAPON_EMOJI = ["🔫", "💥", "⚔️", "💣", "🏹"] as const;
const P1_COLOR = 0x4ea8ff;
const P2_COLOR = 0xff8a4e;

// Audio files this scene *wants* to play. They're generated once, offline,
// by `npm run gen:voice` (see scripts/generate-voice.ts) with the ElevenLabs
// TTS API, and ship as static files under public/audio/ — no ElevenLabs API
// key or network call ever happens in the browser at runtime.
//
// Until those files exist, every play() call below is wrapped so a missing
// clip just plays nothing instead of throwing — the game is fully playable
// with silent audio, and gets voiced the moment the mp3s are dropped in.
const VOICE_KEYS = ["round-start", "lock-in", "reveal", "round-win", "round-tie", "match-win"] as const;
type VoiceKey = (typeof VOICE_KEYS)[number];

export class DuelScene extends Phaser.Scene {
  private p1!: Phaser.GameObjects.Text;
  private p2!: Phaser.GameObjects.Text;
  private p1Weapon!: Phaser.GameObjects.Text;
  private p2Weapon!: Phaser.GameObjects.Text;
  private p1Lock!: Phaser.GameObjects.Text;
  private p2Lock!: Phaser.GameObjects.Text;
  private p1Glow!: Phaser.GameObjects.Arc;
  private p2Glow!: Phaser.GameObjects.Arc;
  private banner!: Phaser.GameObjects.Text;
  private countdown!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private vignette!: Phaser.GameObjects.Rectangle;
  private particles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private wins1 = 0;
  private wins2 = 0;
  private unsubscribe?: () => void;
  private pendingReveal: Extract<DuelEvent, { type: "roundResolved" }> | null = null;

  constructor() {
    super("duel");
  }

  preload() {
    for (const key of VOICE_KEYS) {
      this.load.audio(key, `/audio/${key}.mp3`);
    }
    this.load.on("loaderror", () => {
      /* expected until voice lines are generated — ignore */
    });

    // A single soft white dot, generated at runtime, is all the particle
    // system needs — recolored per-use via emitter config, no art asset.
    const dot = this.make.graphics({ x: 0, y: 0 }, false);
    dot.fillStyle(0xffffff, 1);
    dot.fillCircle(4, 4, 4);
    dot.generateTexture("spark", 8, 8);
    dot.destroy();
  }

  create() {
    const { width, height } = this.scale;

    this.add.rectangle(0, 0, width, height, 0x1b1024).setOrigin(0, 0);
    this.add.rectangle(0, height - 60, width, 60, 0x2a1836).setOrigin(0, 0);
    this.vignette = this.add.rectangle(0, 0, width, height, 0x000000, 0).setOrigin(0, 0);

    this.p1Glow = this.add.circle(width * 0.22, 150, 56, P1_COLOR, 0).setDepth(-1);
    this.p2Glow = this.add.circle(width * 0.78, 150, 56, P2_COLOR, 0).setDepth(-1);

    this.banner = this.add
      .text(width / 2, 24, "Waiting for both players to lock in…", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "16px",
        color: "#e6d9f2",
      })
      .setOrigin(0.5, 0);

    this.scoreText = this.add
      .text(width / 2, 50, "0 — 0", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "22px",
        color: "#ffffff",
      })
      .setOrigin(0.5, 0);

    this.p1 = this.add.text(width * 0.22, 150, "🥷", { fontSize: "72px" }).setOrigin(0.5);
    this.p2 = this.add
      .text(width * 0.78, 150, "🥷", { fontSize: "72px" })
      .setOrigin(0.5)
      .setFlipX(true);

    this.p1Weapon = this.add.text(width * 0.22, 230, "❔", { fontSize: "40px" }).setOrigin(0.5);
    this.p2Weapon = this.add.text(width * 0.78, 230, "❔", { fontSize: "40px" }).setOrigin(0.5);

    this.p1Lock = this.add
      .text(width * 0.22, 270, "", { fontFamily: "system-ui, sans-serif", fontSize: "13px", color: "#8ef58e" })
      .setOrigin(0.5);
    this.p2Lock = this.add
      .text(width * 0.78, 270, "", { fontFamily: "system-ui, sans-serif", fontSize: "13px", color: "#8ef58e" })
      .setOrigin(0.5);

    this.countdown = this.add
      .text(width / 2, height / 2 - 10, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "56px",
        fontStyle: "bold",
        color: "#ffffff",
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.particles = this.add.particles(0, 0, "spark", {
      lifespan: 700,
      speed: { min: 120, max: 320 },
      scale: { start: 1.4, end: 0 },
      emitting: false,
    });

    this.unsubscribe = duelEvents.subscribe((event) => this.handleEvent(event));
    this.showTitleCard();
  }

  shutdown() {
    this.unsubscribe?.();
  }

  private showTitleCard() {
    const { width, height } = this.scale;
    const curtain = this.add.rectangle(0, 0, width, height, 0x0b0612, 1).setOrigin(0, 0).setDepth(20);
    const title = this.add
      .text(width / 2, height / 2, "🥷 KRYPTOMACHY", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "40px",
        fontStyle: "bold",
        color: "#ffffff",
      })
      .setOrigin(0.5)
      .setDepth(21);
    const sub = this.add
      .text(width / 2, height / 2 + 40, "a confidential duel", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "16px",
        color: "#b9a6cf",
      })
      .setOrigin(0.5)
      .setDepth(21);

    this.time.delayedCall(1100, () => {
      this.tweens.add({
        targets: [curtain, title, sub],
        alpha: 0,
        duration: 400,
        onComplete: () => {
          curtain.destroy();
          title.destroy();
          sub.destroy();
          this.playSafe("round-start");
        },
      });
    });
  }

  private playSafe(key: VoiceKey) {
    try {
      if (this.cache.audio.exists(key)) this.sound.play(key);
    } catch {
      // No audio yet — fine, the visuals carry the beat on their own.
    }
  }

  private handleEvent(event: DuelEvent) {
    switch (event.type) {
      case "matchLoaded":
        this.wins1 = event.wins1;
        this.wins2 = event.wins2;
        this.scoreText.setText(`${this.wins1} — ${this.wins2}`);
        break;

      case "weaponCommitted": {
        const label = event.who === "p1" ? this.p1Lock : this.p2Lock;
        const avatar = event.who === "p1" ? this.p1 : this.p2;
        const glow = event.who === "p1" ? this.p1Glow : this.p2Glow;
        label.setText("LOCKED IN");
        this.tweens.add({ targets: avatar, scale: 1.15, duration: 120, yoyo: true });
        this.tweens.add({ targets: glow, alpha: { from: 0, to: 0.35 }, duration: 250, yoyo: true, repeat: 1 });
        this.playSafe("lock-in");
        break;
      }

      case "roundReady":
        this.banner.setText("Both hands locked. Reveal when ready!");
        break;

      case "roundResolved":
        // Hold the actual reveal behind a short countdown for suspense — the
        // outcome is already decided on-chain, we're just pacing the drama.
        this.pendingReveal = event;
        this.runCountdown();
        break;

      case "matchFinished": {
        this.banner.setText(event.winnerIsP1 ? "🏆 Player 1 wins the match!" : "🏆 Player 2 wins the match!");
        this.bump(event.winnerIsP1 ? this.p1 : this.p2, 1.4);
        this.cameras.main.shake(350, 0.01);
        this.burstConfetti();
        this.playSafe("match-win");
        break;
      }
    }
  }

  private runCountdown() {
    this.playSafe("reveal");
    const steps = ["3", "2", "1", "REVEAL!"];
    let i = 0;
    const tick = () => {
      this.countdown.setText(steps[i]);
      this.countdown.setScale(0.6).setAlpha(1);
      this.tweens.add({ targets: this.countdown, scale: 1.1, alpha: 0, duration: 420, ease: "Quad.Out" });
      i += 1;
      if (i < steps.length) {
        this.time.delayedCall(260, tick);
      } else {
        this.time.delayedCall(200, () => this.doReveal());
      }
    };
    tick();
  }

  private doReveal() {
    const event = this.pendingReveal;
    this.pendingReveal = null;
    if (!event) return;

    this.p1Weapon.setText(WEAPON_EMOJI[event.weapon1] ?? "❔");
    this.p2Weapon.setText(WEAPON_EMOJI[event.weapon2] ?? "❔");
    this.p1Lock.setText("");
    this.p2Lock.setText("");
    this.wins1 = event.wins1;
    this.wins2 = event.wins2;
    this.scoreText.setText(`${this.wins1} — ${this.wins2}`);

    this.tweens.add({
      targets: [this.p1Weapon, this.p2Weapon],
      scale: { from: 0.4, to: 1 },
      duration: 300,
      ease: "Back.Out",
    });

    this.particles.setPosition(this.scale.width / 2, 150);

    if (event.outcome === 1) {
      this.banner.setText("Round to Player 1!");
      this.bump(this.p1);
      this.flash(this.p1Glow);
      this.particles.setConfig({ tint: P1_COLOR, lifespan: 700, speed: { min: 120, max: 320 } });
      this.particles.explode(24);
      this.cameras.main.shake(180, 0.006);
      this.playSafe("round-win");
    } else if (event.outcome === 2) {
      this.banner.setText("Round to Player 2!");
      this.bump(this.p2);
      this.flash(this.p2Glow);
      this.particles.setConfig({ tint: P2_COLOR, lifespan: 700, speed: { min: 120, max: 320 } });
      this.particles.explode(24);
      this.cameras.main.shake(180, 0.006);
      this.playSafe("round-win");
    } else {
      this.banner.setText("Tie — same weapon, no winner this round.");
      this.playSafe("round-tie");
    }
  }

  private flash(glow: Phaser.GameObjects.Arc) {
    this.tweens.add({ targets: glow, alpha: { from: 0, to: 0.5 }, duration: 160, yoyo: true, repeat: 2 });
  }

  private burstConfetti() {
    const { width } = this.scale;
    this.particles.setPosition(width / 2, 80);
    this.particles.setConfig({
      tint: [0xffd166, 0x4ea8ff, 0xff8a4e, 0x8ef58e],
      lifespan: 1100,
      speed: { min: 150, max: 420 },
      gravityY: 220,
    });
    this.particles.explode(60);
  }

  private bump(target: Phaser.GameObjects.Text, scale = 1.25) {
    this.tweens.add({ targets: target, y: target.y - 24, scale, duration: 220, yoyo: true, ease: "Quad.Out" });
  }
}
