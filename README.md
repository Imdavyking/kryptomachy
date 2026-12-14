# Kryptomachy

A confidential best-of-3 weapon duel built on the Zama Protocol (FHEVM). Each round is a
simultaneous, sealed weapon pick — encrypted on submission, invisible to the opponent,
the contract, and any observer until both players have committed — then revealed and
settled on-chain against a cryptographic proof. No server decides who wins; the chain
verifies it.


## Why FHE, specifically

Confidentiality is what makes the duel fair in the first place: if both weapon picks
were visible on submission, the second player to commit would always win — they could
just read the first pick off the chain and counter it. That's not a cosmetic problem,
it's fatal to the entire premise of a duel, and it's exactly the kind of thing a
transparent smart contract can't solve on its own.

FHE fixes it cleanly: both picks are encrypted the moment they're submitted, and the
contract itself cannot read either value — it can store a ciphertext and reason about
it under encryption, but it can't branch on it or reveal it. Only once **both** players
have committed does the contract make the two picks publicly decryptable, and only then
can anyone fetch a KMS-signed decryption proof and settle the round on-chain. No trusted
server adjudicates the outcome, and no player can ever see the other's hand before
their own is already locked in.

## How it works

1. `createMatch(opponent)` opens a best-of-3 duel between two addresses.
2. Each player calls `commitWeapon(matchId, encryptedWeapon, inputProof)` with their pick
   (0–4) encrypted client-side via the Zama relayer SDK. The contract stores it as an
   `euint8` and never decrypts it on commit — `FHE.rem` even reduces it mod 5 homomorphically,
   so a bad/out-of-range client input can't leak anything about the pick either.
3. Once **both** players have committed, the contract calls `FHE.makePubliclyDecryptable`
   on both ciphertexts and emits `RoundReady` with their handles. Only now can anyone
   (either player, or a keeper) fetch the KMS-signed public-decryption proof from the
   relayer and call `resolveRound(matchId, clearValues, decryptionProof)`.
4. `resolveRound` verifies the proof on-chain with `FHE.checkSignatures` (this is what
   makes settlement trustless — it reverts on any forged or mismatched result), decodes
   both weapons, judges the round with a cyclic 5-weapon beats-rule, and updates the
   score. First to 2 round wins takes the match.

### Wagering with ERC-7984 chips

Every duel is a wager in **KCHIP**, `KryptomachyChips`: an [ERC-7984](https://eips.ethereum.org/EIPS/eip-7984)
confidential fungible token (OpenZeppelin's `ERC7984` on the Zama FHEVM). Balances,
stakes and the pot are all encrypted amounts.

1. A player calls `chips.faucet()` (testnet) for 1,000 KCHIP, then
   `chips.setOperator(duelContract, until)` so the duel can escrow their stake.
   The frontend does the approval automatically.
2. `createMatch(opponent)` escrows player 1's stake (100 KCHIP) via
   `confidentialTransferFrom`; the opponent calls `joinMatch(matchId)` to stake theirs.
   Weapons can't be committed until both stakes are in. Player 1 can `cancelMatch`
   an unjoined duel for a full refund.
3. ERC-7984 never reverts on insufficient funds, it transfers 0, so the contract
   escrows the *actually transferred* encrypted amount. When the match ends the pot is
   `2 × min(stake1, stake2)` (computed under encryption), paid to the winner; any
   over-staked excess is refunded, so a failed stake can't be exploited.

Every address that's played is also tracked on-chain (`stats` mapping — wins, losses,
tied rounds, matches played), surfaced via a `leaderboard()` view and a leaderboard
panel in the frontend, so there's a persistent reason to keep playing beyond one match.

## Project layout

- `contracts/Kryptomachy.sol` — the FHEVM duel contract (Solidity, `@fhevm/solidity`).
- `contracts/KryptomachyChips.sol` — the ERC-7984 confidential wager token (KCHIP).
- `test/Kryptomachy.ts` — Hardhat test using the FHEVM mock coprocessor, plays a full
  best-of-3 match end to end.
- `scripts/deploy.ts` — Sepolia deploy script.
- `frontend/` — React + Vite UI: connect wallet, create/join a match, pick a
  weapon (encrypted in-browser via `@zama-fhe/relayer-sdk`), reveal + resolve rounds,
  a leaderboard panel, a styled event log, loading states and error toasts.
  - `frontend/src/game/` — the Phaser visual layer (`DuelScene.ts`, `PhaserGame.tsx`)
    and the `eventBridge.ts` pub/sub that lets React (which still owns every wallet
    call, encryption call, and contract read/write) tell Phaser "this just happened
    on-chain, go animate/voice it." No game logic lives in Phaser. Includes a title
    card, a 3-2-1 reveal countdown, particle bursts, screen shake, and victory
    confetti — not just a static score display.
  - `frontend/public/audio/` — generated voice lines/stingers (see below).
- `scripts/generate-voice.ts` — one-off script that generates every voice line the
  duel plays using ElevenLabs' TTS models. See "ElevenLabs integration" below.

## Running it

```bash
npm install
npm run compile
npm test                      # full duel, via the FHEVM Hardhat mock
cp .env.example .env          # set PRIVATE_KEY + SEPOLIA_RPC_URL
npm run deploy:sepolia
```



## ElevenLabs integration

Every voice line Kryptomachy plays — "Weapons ready, lock it in," the per-commit
lock-in stinger, the reveal cue, round-win/tie calls, and the match-win line — is
generated by `scripts/generate-voice.ts` and written to `frontend/public/audio/*.mp3`.
Phaser (`DuelScene.ts`) just plays those static files locally on the matching
on-chain event; there's no TTS API call at runtime, so no API key ever ships to
the browser or is exposed to a player opening the page.

**Routing:** ElevenLabs' own free tier doesn't include real API access (that
starts on their paid Starter plan, $5/mo). Instead, the script calls ElevenLabs'
actual models/voices through [OpenRouter's audio API](https://openrouter.ai/blog/announcements/elevenlabs-on-openrouter/)
(`elevenlabs/eleven-turbo-v2.5`, voice `george` by default), which is pay-as-you-go
at ElevenLabs' own per-character rate with no markup and no subscription —
$0.00004/character, so these six short lines (~230 characters total) cost a
fraction of a cent against an existing OpenRouter balance. Set `OPENROUTER_MODEL`
/ `OPENROUTER_VOICE` in `.env` to use a different ElevenLabs model or voice.

That generation script, kept in the repo rather than discarded after running it
once, **is** the evidence of usage: it shows exactly which model and voice
produced each line. The game is fully playable with no audio at all before you
run it — `DuelScene` guards every `play()` call and skips silently if a clip
hasn't been generated yet.

One open question worth checking before you rely on this for the jam's
**specific ElevenLabs sponsor track**: it's genuinely ElevenLabs' voices and
models, but routed through OpenRouter's endpoint rather than an elevenlabs.io
API key directly. Their rules may or may not distinguish that — check the
track's full instructions page. It's unambiguous evidence of using ElevenLabs'
tech for the game itself either way, which is what matters for Best Game
Overall / the Fighting track.

## One thing to verify before you ship

`frontend/src/zama.ts` calls `instance.publicDecrypt(handles)` on the browser relayer
SDK to fetch the reveal proof — this mirrors the `fhevm.publicDecrypt([...])` helper
confirmed for the Hardhat test plugin in `test/Kryptomachy.ts`, but the exact browser-SDK
method name/return shape wasn't confirmed against live docs while building this. Check
that one call against the Zama SDK docs for whichever `@zama-fhe/relayer-sdk` version
you pin — everything else here (encrypted inputs, `FHE.fromExternal`,
`FHE.makePubliclyDecryptable`, `FHE.checkSignatures`) is confirmed against Zama's own
example contracts.

## Submission checklist — Zama Developer Program Season 5

- [x] Smart contract + frontend
- [ ] Deploy to Sepolia and paste the address into `frontend/src/abi.ts`
- [ ] Clear documentation (this README + inline NatSpec)
- [ ] 3-minute real-person video pitch
- [ ] X post introducing the project

## Submission checklist — OpenGame Game Jam #1

- [x] Playable browser game with a web export (Vite static build)
- [x] Phaser visual layer (arena, lock-in/reveal animation, scoreboard) wired to
      the existing on-chain duel
- [x] ElevenLabs sound design (`scripts/generate-voice.ts`) for the ElevenLabs
      sponsor track
- [ ] Run `npm run gen:voice` with a real `OPENROUTER_API_KEY` to produce the
      actual audio files (currently silent until generated)
- [ ] Deploy to Sepolia, paste the address into `frontend/src/abi.ts`, and
      confirm a full match plays through end to end with sound
- [ ] `npm run build` in `frontend/` and host the static output (the web export
      the jam requires)
- [ ] Enter under the **Fighting** genre track
- [ ] Check the ElevenLabs track's full instructions page for any specific
      disclosure format before final submission
- [ ] Upload to OpenGame by the submission deadline
