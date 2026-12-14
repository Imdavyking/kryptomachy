import { getAddress } from "ethers";
import { getEthereum } from "./lib/wallet";


// Thin wrapper over @zama-fhe/relayer-sdk (web build).
//  - initSDK() loads the TFHE/KMS WASM and must run once before createInstance().
//  - SepoliaConfig has no `network`; it must be supplied (the injected wallet works).
let instancePromise: Promise<any> | null = null;

export function getZamaInstance(): Promise<any> {
  if (!instancePromise) {
    instancePromise = (async () => {
      const eth = getEthereum();
      if (!eth) throw new Error("No injected wallet found. Install MetaMask or another EIP-1193 wallet.");
      const { initSDK, createInstance, SepoliaConfig } = await import("@zama-fhe/relayer-sdk/web");
      await initSDK();
      return createInstance({ ...SepoliaConfig, network: eth });
    })().catch((err) => {
      instancePromise = null; // let the next click retry instead of caching the failure
      throw err;
    });
  }
  return instancePromise;
}

/** Encrypts one weapon index (0-4) for (contract, user). Returns what commitWeapon() expects. */
export async function encryptWeapon(contractAddress: string, userAddress: string, weapon: number) {
  const instance = await getZamaInstance();
  const input = instance.createEncryptedInput(getAddress(contractAddress), getAddress(userAddress));
  input.add8(weapon);
  const { handles, inputProof } = await input.encrypt();
  return { handle: handles[0] as Uint8Array, inputProof: inputProof as Uint8Array };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Public-decrypts the two weapon handles and returns the exact (clearValues, proof) pair that
 * resolveRound() verifies with FHE.checkSignatures. The coprocessor can take a few seconds to
 * register freshly-marked handles, so retry before surfacing an error.
 */
export async function publicDecryptWeapons(p1Handle: string, p2Handle: string, onRetry?: (n: number) => void) {
  const instance = await getZamaInstance();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await instance.publicDecrypt([p1Handle, p2Handle]);
      return {
        abiEncodedClearValues: res.abiEncodedClearValues as string,
        decryptionProof: res.decryptionProof as string,
      };
    } catch (err) {
      lastErr = err;
      onRetry?.(attempt + 1);
      await sleep(2500 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Public decryption failed.");
}
