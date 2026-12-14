import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Lock, WEAPON_ICONS } from "../components/icons";

export const TINTS = { p1: "#5e94ff", p2: "#ff6a3d", neutral: "#ece8dd", amber: "#f5b83d" } as const;
export type Tint = keyof typeof TINTS;

/** Renders one of the React SVG icons to a data URL Phaser can load, with currentColor resolved. */
function dataUrl(Icon: (p: any) => any, color: string, size: number) {
  const svg = renderToStaticMarkup(createElement(Icon, { width: size, height: size }))
    .replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"')
    .replaceAll("currentColor", color);
  // Phaser decodes SVG data URLs with atob(), so it needs the base64 form.
  return "data:image/svg+xml;base64," + btoa(svg);
}

export const weaponKey = (weapon: number, tint: Tint) => `w${weapon}-${tint}`;

export function queueIconTextures(load: Phaser.Loader.LoaderPlugin) {
  WEAPON_ICONS.forEach((Icon, w) => {
    (Object.keys(TINTS) as Tint[]).forEach((t) => load.svg(weaponKey(w, t), dataUrl(Icon, TINTS[t], 220), { width: 220, height: 220 }));
  });
  load.svg("lock", dataUrl(Lock, TINTS.amber, 72), { width: 72, height: 72 });
}
