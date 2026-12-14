// src/lib/wallet.ts (new file)
type Announced = {
  info: { uuid: string; name: string; rdns: string; icon: string };
  provider: any;
};

const found = new Map<string, Announced>();

if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e: any) =>
    found.set(e.detail.info.rdns, e.detail),
  );
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

/** MetaMask first, then any announced wallet, then whatever window.ethereum is. */
export function getEthereum(): any {
  const pick = found.get("io.metamask") ?? [...found.values()][0];
  return pick?.provider ?? (window as any).ethereum;
}
export const listWallets = () => [...found.values()].map((w) => w.info);
