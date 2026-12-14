import { useEffect, useRef } from "react";
import Phaser from "phaser";
import { stageBridge, type StageView } from "./bridge";
import { StageScene, STAGE_H, STAGE_W, STAGE_W_COMPACT } from "./StageScene";

/** Mounts one Phaser canvas for the lifetime of the open match. All pixels, no game rules. */
export default function PhaserStage({ view }: { view: StageView }) {
  const host = useRef<HTMLDivElement>(null);
  const stageW = useRef(typeof window !== "undefined" && window.innerWidth < 640 ? STAGE_W_COMPACT : STAGE_W).current;

  // Publish before the game boots so the scene's first frame already shows the right state.
  stageBridge.view = view;

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let dead = false;
    (async () => {
      // Canvas text bakes in whatever font is loaded at draw time, so wait for the webfonts.
      const fonts = (document as any).fonts;
      if (fonts?.load) {
        await Promise.race([
          Promise.all([fonts.load('800 48px "Big Shoulders Display"'), fonts.load('400 20px "Instrument Sans"'), fonts.load('400 20px "JetBrains Mono"')]),
          new Promise((r) => setTimeout(r, 2000)),
        ]).catch(() => {});
      }
      if (dead || !host.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        width: stageW,
        height: STAGE_H,
        transparent: true,
        audio: { noAudio: true },
        scale: { mode: Phaser.Scale.FIT, expandParent: false },
        scene: [StageScene],
      });
    })();
    return () => {
      dead = true;
      game?.destroy(true);
    };
  }, []);

  const sig = JSON.stringify(view);
  useEffect(() => {
    stageBridge.set(view);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="phaser-host" style={{ aspectRatio: `${stageW} / ${STAGE_H}` }} role="img" aria-label="Duel table showing both players' cards" />;
}
