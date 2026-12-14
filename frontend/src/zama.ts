import { BrowserProvider } from "ethers";

// Thin wrapper around the Zama relayer SDK. Two calls in here are the ones to
// double-check against whatever @zama-fhe/relayer-sdk version you pin, since
// the SDK's public surface has moved between releases:
//   1. `createInstance(SepoliaConfig)` — stable across recent releases, used
//      the same way in Zama's own FHEVM examples and the fhevm-hardhat-template.
//   2. `instance.publicDecrypt(handles)` — the browser-side counterpart to the
//      `fhevm.publicDecrypt([...])` helper used in the Hardhat test plugin
//      (see test/Kryptomachy.ts). Confirm the exact method name / return shape
//      ({ abiEncodedClearValues, decryptionProof } here) against
//      https://docs.zama.org/protocol/sdk for the SDK version in package.json
//      before deploying — this is the one integration point this skeleton
//      could not pin down against live docs.
let instancePromise: Promise<any> | null = null;

export async function getZamaInstance() {
  if (!instancePromise) {
    instancePromise = (async () => {
      const { createInstance, SepoliaConfig } = await import("@zama-fhe/relayer-sdk/web");
      return createInstance(SepoliaConfig);
    })();
  }
  return instancePromise;
}

export async function getBrowserProvider() {
  if (!(window as any).ethereum) {
    throw new Error("No injected wallet found (e.g. MetaMask).");
  }
  return new BrowserProvider((window as any).ethereum);
}

/// Encrypts a single weapon pick (0-4) for `contractAddress`/`userAddress`,
/// returning the ciphertext handle + input proof expected by commitWeapon().
export async function encryptWeapon(contractAddress: string, userAddress: string, weapon: number) {
  const instance = await getZamaInstance();
  const input = instance.createEncryptedInput(contractAddress, userAddress);
  input.add8(weapon);
  const { handles, inputProof } = await input.encrypt();
  return { handle: handles[0], inputProof };
}

/// Fetches the KMS-signed public-decryption proof for the two weapon handles
/// emitted by `RoundReady`, ready to pass straight into `resolveRound`.
export async function publicDecryptWeapons(p1Handle: string, p2Handle: string) {
  const instance = await getZamaInstance();
  const { abiEncodedClearValues, decryptionProof } = await instance.publicDecrypt([p1Handle, p2Handle]);
  return { abiEncodedClearValues, decryptionProof };
}
