// Plays the pre-generated voice lines in /public/audio. Missing files or blocked autoplay never throw.
type Clip = "round-start" | "lock-in" | "reveal" | "round-win" | "round-tie" | "match-win";

let muted = false;
try {
  muted = localStorage.getItem("kryptomachy:muted") === "1";
} catch {}

export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try {
    localStorage.setItem("kryptomachy:muted", v ? "1" : "0");
  } catch {}
}
export function play(clip: Clip) {
  if (muted) return;
  try {
    const a = new Audio(`/audio/${clip}.mp3`);
    a.volume = 0.7;
    void a.play().catch(() => {});
  } catch {}
}
