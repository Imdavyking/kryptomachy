import { useEffect, useRef } from "react";
import Phaser from "phaser";
import { DuelScene } from "./DuelScene";

/// Mounts the Phaser canvas once and leaves it running for the lifetime of the
/// page. All game state still lives in React/ethers/the Zama SDK (unchanged);
/// this component only owns pixels and sound, driven by `duelEvents`.
export function PhaserGame() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    if (!containerRef.current || gameRef.current) return;

    gameRef.current = new Phaser.Game({
      type: Phaser.AUTO,
      width: 560,
      height: 360,
      backgroundColor: "#1b1024",
      parent: containerRef.current,
      scene: [DuelScene],
    });

    return () => {
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, []);

  return <div ref={containerRef} style={{ borderRadius: 8, overflow: "hidden", margin: "16px 0" }} />;
}
