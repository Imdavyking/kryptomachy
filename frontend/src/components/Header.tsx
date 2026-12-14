import { useEffect, useRef, useState } from "react";
import { SEPOLIA } from "../abi";
import { short } from "../lib/chain";
import { Copy, External, Logo, Power, Speaker, Wallet } from "./icons";

type Props = {
  account: string | null;
  balance: string | null;
  onSepolia: boolean;
  chainKnown: boolean;
  muted: boolean;
  busy: boolean;
  onConnect: () => void;
  onSwitch: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
};

export function Header({
  account,
  balance,
  onSepolia,
  chainKnown,
  muted,
  busy,
  onConnect,
  onSwitch,
  onDisconnect,
  onToggleMute,
}: Props) {
  return (
    <header className="top">
      <div className="brand">
        <Logo className="brand-mark" />
        <div>
          <h1>Kryptomachy</h1>
          <p>Best-of-3 duels, sealed with FHE</p>
        </div>
      </div>
      <div className="top-actions">
        <button
          className="icon-btn"
          onClick={onToggleMute}
          aria-label={muted ? "Unmute voice lines" : "Mute voice lines"}
          title={muted ? "Unmute" : "Mute"}
        >
          <Speaker off={muted} />
        </button>
        {account && chainKnown && (
          <button
            className={`chain ${onSepolia ? "ok" : "bad"}`}
            onClick={onSepolia ? undefined : onSwitch}
            disabled={onSepolia}
          >
            <span className="dot" />
            {onSepolia ? SEPOLIA.name : "Wrong network, switch to Sepolia"}
          </button>
        )}
        {account ? (
          <AccountMenu
            account={account}
            balance={balance}
            onDisconnect={onDisconnect}
          />
        ) : (
          <button className="btn primary" onClick={onConnect} disabled={busy}>
            <Wallet /> Connect wallet
          </button>
        )}
      </div>
    </header>
  );
}

/** Deterministic two-stop gradient so every address has a recognisable avatar. */
export function gradientFor(addr: string) {
  const n = parseInt(addr.slice(2, 10), 16) || 0;
  const h1 = n % 360;
  const h2 = (h1 + 60 + ((n >> 8) % 120)) % 360;
  return `linear-gradient(135deg, hsl(${h1} 70% 60%), hsl(${h2} 70% 45%))`;
}

function AccountMenu({
  account,
  balance,
  onDisconnect,
}: {
  account: string;
  balance: string | null;
  onDisconnect: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={ref}>
      <button
        className="acct"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={account}
      >
        <span className="avatar" style={{ background: gradientFor(account) }} />
        {short(account)}
        {balance && <span className="bal">{balance} ETH</span>}
        <span className="caret" aria-hidden />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <span
              className="avatar lg"
              style={{ background: gradientFor(account) }}
            />
            <code>{account}</code>
          </div>
          <button
            role="menuitem"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(account);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {}
            }}
          >
            <Copy /> {copied ? "Copied" : "Copy address"}
          </button>
          <a
            role="menuitem"
            href={`${SEPOLIA.explorer}/address/${account}`}
            target="_blank"
            rel="noreferrer"
          >
            <External /> View on Etherscan
          </a>
          <button
            role="menuitem"
            className="danger"
            onClick={() => {
              setOpen(false);
              onDisconnect();
            }}
          >
            <Power /> Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
