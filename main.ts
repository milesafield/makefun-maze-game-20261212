// main.ts — hand-in program for the Lantern Maze entry.
//
// It copies game/ and screenshots/ from this repository into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and
// writes dossier.json there with the kit library's buildDossier.
//
// Grader safety rules honoured here:
// - the output directory itself is never removed, renamed or chmodded
//   (it is root-owned and this program runs as an unprivileged user);
//   only the entries inside it are cleared;
// - existing entries are made writable before removal, because a copied
//   tree may keep read-only modes;
// - every written directory is chmodded 0755 and every file 0644,
//   explicitly, never relying on umask;
// - entries are processed in sorted order so two runs write identical
//   bytes.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const DIR_MODE = 0o755;
const FILE_MODE = 0o644;

// Make a tree removable: directories need write permission before their
// entries can be deleted, and read-only copies may not have it.
function makeRemovable(path: string): void {
  const stat = lstatSync(path);
  if (stat.isDirectory()) {
    chmodSync(path, 0o755);
    for (const entry of readdirSync(path).sort()) {
      makeRemovable(join(path, entry));
    }
  } else {
    chmodSync(path, 0o644);
  }
}

function clearOutput(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    return;
  }
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    makeRemovable(path);
    rmSync(path, { recursive: true, force: true });
  }
}

function copyTree(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true });
  chmodSync(targetDir, DIR_MODE);
  for (const entry of readdirSync(sourceDir).sort()) {
    const source = join(sourceDir, entry);
    const target = join(targetDir, entry);
    const stat = lstatSync(source);
    if (stat.isDirectory()) {
      copyTree(source, target);
    } else if (stat.isFile()) {
      copyFileSync(source, target);
      chmodSync(target, FILE_MODE);
    } else {
      throw new Error(`refusing to copy non-regular file: ${source}`);
    }
  }
}

function main(): void {
  clearOutput(outputDir);
  copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
  copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, FILE_MODE);
  console.log(`Lantern Maze handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) written to ${outputDir}`);
}

main();
