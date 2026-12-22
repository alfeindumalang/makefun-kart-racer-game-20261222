// Senja Kart GP — entry program for the make.fun kart racer bounty.
//
// The playable game lives beside this file in game/ as plain static files
// (index.html plus ES modules under src/, one bundled font, no network).
// Running this file copies game/ and screenshots/ into the output folder
// (MAKEFUN_OUTPUT_DIR when set, otherwise /output) and writes dossier.json
// there with the vendored make.fun library, which is what the judge reads.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Local play:   node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's gate: at most 4 screenshots of 256 KiB each, a
// bounded game/ tree, and a dossier text budget of 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`Senja Kart GP: game/, screenshots/ and dossier.json (${dossier.length} bytes) written to ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Senja Kart GP: dossier refused — ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
