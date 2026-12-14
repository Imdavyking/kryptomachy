/**
 * Generates every voice line/stinger Kryptomachy plays, using ElevenLabs'
 * TTS models via OpenRouter's audio API, and writes them to
 * frontend/public/audio/*.mp3.
 *
 * This script — not a live in-browser call — is what actually uses
 * ElevenLabs' models: running it once (and keeping it checked into the repo)
 * is the submission's evidence of "best use of the ElevenLabs API". The
 * generated .mp3 files are static assets Phaser plays locally at runtime, so
 * no API key is ever shipped to the browser or exposed to players.
 *
 * Usage:
 *   cp .env.example .env     # set OPENROUTER_API_KEY (and optionally OPENROUTER_VOICE)
 *   npm run gen:voice        # from the frontend/ directory
 *
 * Why OpenRouter instead of elevenlabs.io directly: ElevenLabs' own free tier
 * doesn't include real API access (API access starts on their paid Starter
 * plan, $5/mo). OpenRouter now serves ElevenLabs' actual models/voices
 * pay-as-you-go with no markup and no subscription — $0.00004/character on
 * eleven-turbo-v2.5, so these six short lines (~230 characters total) cost a
 * fraction of a cent against an existing OpenRouter balance.
 * See https://openrouter.ai/blog/announcements/elevenlabs-on-openrouter/
 *
 * Worth checking before relying on this for the jam's ElevenLabs sponsor
 * track specifically: it's genuinely ElevenLabs' voices/models, but routed
 * through OpenRouter's endpoint rather than elevenlabs.io's own API — their
 * rules may or may not distinguish that. It's unambiguous evidence of using
 * ElevenLabs' tech for the game itself either way.
 */

import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import * as dotenv from "dotenv";

dotenv.config();

const API_KEY = process.env.OPENROUTER_API_KEY;
// ElevenLabs premade voices exposed by OpenRouter (e.g. "george", "brian").
// Swap for any voice name OpenRouter lists for this model.
const VOICE = process.env.OPENROUTER_VOICE || "george";
const MODEL = process.env.OPENROUTER_MODEL || "elevenlabs/eleven-turbo-v2.5";

const OUTPUT_DIR = path.resolve(import.meta.dirname, "../frontend/public/audio");

// Keep this list in sync with VOICE_KEYS in frontend/src/game/DuelScene.ts.
const LINES: Record<string, string> = {
  "round-start": "Weapons ready. Lock it in.",
  "lock-in": "Locked in.",
  reveal: "Revealing hands... now!",
  "round-win": "We have a round winner!",
  "round-tie": "Same weapon — it's a tie, run it back.",
  "match-win": "That's the match! We have a champion!",
};

async function main() {
  if (!API_KEY) {
    console.error("Missing OPENROUTER_API_KEY. Copy .env.example to .env and set it first.");
    process.exit(1);
  }

  await mkdir(OUTPUT_DIR, { recursive: true });

  for (const [key, text] of Object.entries(LINES)) {
    process.stdout.write(`Generating "${key}"... `);

    const res = await fetch("https://openrouter.ai/api/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        input: text,
        voice: VOICE,
        response_format: "mp3",
        speed: 1,
      }),
    });

    if (!res.ok) {
      console.error(`FAILED (${res.status}): ${await res.text()}`);
      continue;
    }

    const audio = Buffer.from(await res.arrayBuffer());
    const outPath = path.join(OUTPUT_DIR, `${key}.mp3`);
    await writeFile(outPath, audio);
    console.log(`-> ${outPath}`);
  }

  console.log("\nDone. Run `npm run dev` in frontend/ and the duel will be voiced.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
