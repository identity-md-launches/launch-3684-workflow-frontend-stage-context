import { useEffect, useRef, useState } from "react";
import { useAccount, useConnect, useDisconnect, type Connector } from "wagmi";
import { WALLET_ICONS } from "./wallet-icons";
import { OPEN_IN, isMobileBrowser } from "./open-in";
import { short } from "../lib";
import { explainError } from "../lib";

const iconSrc = (svg?: string) => (svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : undefined);

/** The one connect control and its sheet. */
export function ConnectSheet({ wrongChain, chainName, onSwitch, switching }: { wrongChain: boolean; chainName: string; onSwitch: () => void; switching: boolean }) {
  const mobile = isMobileBrowser();
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending, variables, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); reset(); opener.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    sheet.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => { if (isConnected) setOpen(false); }, [isConnected]);

  const named = connectors.some((c) => c.type === "injected" && c.id !== "injected");
  const listed = [...connectors.filter((c) => c.type === "injected"), ...connectors.filter((c) => c.type !== "injected")]
    .filter((c) => !(c.id === "injected" && named));
  const label = (c: Connector) => (c.id === "injected" ? "Browser wallet" : c.id === "coinbaseWalletSDK" && mobile ? "Coinbase Smart Wallet" : c.name);
  const icon = (c: Connector) => c.icon ?? iconSrc(WALLET_ICONS[c.id]);

  if (isConnected && address) {
    if (wrongChain) return <button className="btn btn-primary" onClick={onSwitch} disabled={switching}>{switching ? "Check your wallet…" : `Switch to ${chainName}`}</button>;
    return <button className="btn" onClick={() => disconnect()} title={address}><span className="mono">{short(address)}</span> · Disconnect</button>;
  }
  return (
    <>
      <button ref={opener} className="btn btn-primary" onClick={() => setOpen(true)}>Connect</button>
      {open && (
        <div className="sheet-bg" onClick={close}>
          <div ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-labelledby="connect-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><h2 id="connect-title">Connect a wallet</h2><button className="x" aria-label="Close" onClick={close}>×</button></div>
            {mobile && OPEN_IN.map((w) => (
              <a key={w.id} className="row" href={w.href(location.href)}>
                <span className="ic"><img width={28} height={28} src={iconSrc(WALLET_ICONS[w.id])} alt="" /></span>
                <span>Open in {w.name}</span>
              </a>
            ))}
            {listed.filter((c) => !mobile || c.type !== "injected").map((c) => (
              <button key={c.uid} className="row" onClick={() => connect({ connector: c })} disabled={isPending}>
                <span className="ic">{icon(c) ? <img width={28} height={28} src={icon(c)} alt="" /> : null}</span>
                <span>{label(c)}{isPending && variables?.connector === c ? " · opening…" : ""}</span>
              </button>
            ))}
            {error && <p className="note" role="status">{explainError(error)}</p>}
          </div>
        </div>
      )}
    </>
  );
}
