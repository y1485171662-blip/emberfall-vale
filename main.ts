// Emberfall Vale hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus its ES
// module, canvas-painted, no network requests and no external assets).
// This program copies game/ and the real JPEG screenshots in screenshots/
// into the output directory and writes dossier.json there with the vendored
// make.fun library, which is the summary the judge reads. The repository
// also carries screenshots-b64/*.jpg.b64 (base64 of the same JPEGs, the
// text-only push path); when present those decode over screenshots/ so the
// handed-in renders always match the shipped game build.
//
// Local run, standing in for the grader's /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with `node serve.ts`, then open http://localhost:8080.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
// Decode the base64 renders when present instead of copying screenshots/:
// a copy keeps the repository's read-only mode in the grader, so writing
// over it would fail; a fresh decoded file is writable and current.
if (!existsSync(join(here, 'screenshots-b64')) && existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}
if (existsSync(join(here, 'screenshots-b64'))) {
  for (const name of readdirSync(join(here, 'screenshots-b64')).sort()) {
    if (!name.endsWith('.jpg.b64')) continue;
    const b64 = readFileSync(join(here, 'screenshots-b64', name), 'utf8');
    const dest = join(out, 'screenshots', name.slice(0, -4));
    writeFileSync(dest, Buffer.from(b64, 'base64'));
    chmodSync(dest, 0o644);
  }
  chmodSync(join(out, 'screenshots'), 0o755);
}

// Caps from the scorer's gate: at most 4 screenshots of 256 KiB each, and
// game/ bounded well above this entry's two files.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  chmodSync(join(out, 'dossier.json'), 0o644);
  console.log(`dossier.json written to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
