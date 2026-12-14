import {
  BrowserProvider,
  JsonRpcProvider,
  Contract,
  type ContractRunner,
} from "ethers";
import { KRYPTOMACHY_ABI, CHIPS_ABI, CHIPS_ADDRESS, CONTRACT_ADDRESS, SEPOLIA } from "../abi";
import { getEthereum } from "./wallet";

export const hasWallet = () => typeof window !== "undefined" && !!getEthereum();

let publicProvider: JsonRpcProvider | null = null;
/** Read-only provider so spectators (and anyone not connected) can load matches. */
export function getPublicProvider() {
  if (!publicProvider) {
    publicProvider = new JsonRpcProvider(SEPOLIA.rpcUrl, SEPOLIA.chainId, {
      staticNetwork: true,
    });
  }
  return publicProvider;
}

export function getBrowserProvider() {
  if (!hasWallet())
    throw new Error(
      "No injected wallet found. Install MetaMask or another EIP-1193 wallet.",
    );
  return new BrowserProvider(getEthereum(), "any");
}

export function readContract(runner?: ContractRunner) {
  return new Contract(
    CONTRACT_ADDRESS,
    KRYPTOMACHY_ABI,
    runner ?? getPublicProvider(),
  );
}

export async function writeContract() {
  const signer = await getBrowserProvider().getSigner();
  return new Contract(CONTRACT_ADDRESS, KRYPTOMACHY_ABI, signer);
}

export async function writeChips() {
  if (!CHIPS_ADDRESS)
    throw new Error("VITE_CHIPS_ADDRESS is not set. Deploy KryptomachyChips and add its address to .env.");
  const signer = await getBrowserProvider().getSigner();
  return new Contract(CHIPS_ADDRESS, CHIPS_ABI, signer);
}

/** Makes the duel contract an ERC-7984 operator for the connected wallet so it can escrow stakes. */
export async function ensureChipsOperator(account: string, onTx?: (hash: string) => void) {
  const chips = await writeChips();
  if (await chips.isOperator(account, CONTRACT_ADDRESS)) return;
  const until = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60; // 30 days
  const tx = await chips.setOperator(CONTRACT_ADDRESS, until);
  onTx?.(tx.hash);
  await tx.wait();
}

export async function currentChainId(): Promise<number> {
  const hex = await getEthereum().request({ method: "eth_chainId" });
  return parseInt(hex, 16);
}

/** Asks the wallet to move to Sepolia, adding the network first if the wallet doesn't know it. */
export async function switchToSepolia() {
  const eth = await getEthereum();
  try {
    await eth.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: SEPOLIA.chainIdHex }],
    });
  } catch (err: any) {
    if (err?.code === 4902 || err?.data?.originalError?.code === 4902) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: SEPOLIA.chainIdHex,
            chainName: "Sepolia",
            nativeCurrency: {
              name: "Sepolia Ether",
              symbol: "ETH",
              decimals: 18,
            },
            rpcUrls: [SEPOLIA.rpcUrl],
            blockExplorerUrls: [SEPOLIA.explorer],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

export const short = (a: string, head = 6, tail = 4) =>
  a ? `${a.slice(0, head)}…${a.slice(-tail)}` : "";
export const sameAddr = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Turns ethers / wallet / relayer errors into one plain sentence. */
export function friendlyError(err: any): string {
  const name: string | undefined = err?.revert?.name;
  const map: Record<string, string> = {
    NotAPlayer: "Only the two players in this match can do that.",
    AlreadyCommitted: "You already sealed a weapon for this round.",
    RoundNotReady:
      "Both players need to seal a weapon before the round can be opened.",
    AlreadyFinished: "This match is already finished.",
    InvalidOpponent: "Opponent must be a different, non-zero address.",
    AlreadyJoined: "The opponent already joined this duel.",
    NotJoined: "The opponent hasn't joined (staked) yet.",
    FaucetOnCooldown: "You already claimed chips recently. Try again in a bit.",
    ERC7984UnauthorizedSpender: "Approve the duel contract to use your chips first.",
  };
  if (name && map[name]) return map[name];
  if (err?.code === "ACTION_REJECTED" || err?.code === 4001)
    return "Transaction rejected in your wallet.";
  if (err?.code === "INSUFFICIENT_FUNDS")
    return "Not enough Sepolia ETH to pay for gas.";
  const msg: string =
    err?.shortMessage || err?.reason || err?.message || String(err);
  return msg.length > 220 ? msg.slice(0, 220) + "…" : msg;
}
