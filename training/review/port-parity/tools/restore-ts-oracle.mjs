#!/usr/bin/env node
// Restores the commented-out TypeScript original into a SEPARATE folder so it can be
// run as the "oracle" side of the port-parity contract.
//
// Why this exists: every source file under globalhire-lite/apps and packages/ starts with
// "// MIGRATION_NOTE: Original implementation commented out during C#/.NET migration" and every
// following line is prefixed with "// " (index.html / index.css use one block comment instead).
// The repo's own copy is never modified.
//
// Usage:  node training/review/port-parity/tools/restore-ts-oracle.mjs <empty-target-dir-outside-repo>
// Then:   cd <target> && npm install && npm --workspace @globalhire/api run db:generate
//         (npm ci fails: the committed package-lock.json is out of sync with package.json, e.g. @babel/types)
//         Live oracle: Postgres (docker-compose.yml or a native PG), set apps/api/.env from .env.example,
//         then inside apps/api: npx prisma db push && npx tsx prisma/seed.ts && npx tsx src/server.ts  (PORT=4391)
//         npm --workspace @globalhire/api test          (unit tests with a mocked db, no Postgres)
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');
const source = join(repoRoot, 'globalhire-lite');
const target = process.argv[2] && resolve(process.argv[2]);
if (!target) {
  console.error('usage: restore-ts-oracle.mjs <target-dir-outside-the-repo>');
  process.exit(2);
}
if (target.toLowerCase().startsWith(repoRoot.toLowerCase())) {
  console.error('refusing: target must be OUTSIDE the VGdemo repo');
  process.exit(2);
}
if (existsSync(target) && readdirSync(target).length > 0) {
  console.error(`refusing: ${target} is not empty (this tool never deletes anything)`);
  process.exit(2);
}

const SKIP = new Set(['node_modules', 'migrated-dotnet', 'docs', 'prep', 'dist', 'coverage']);
cpSync(source, target, {
  recursive: true,
  filter: (src) => !SKIP.has(src.split(/[\\/]/).pop()) && !src.endsWith('.log'),
});

const LINE_MARKER = '// MIGRATION_NOTE:';
const BLOCK_MARKER = /^(<!--|\/\*) MIGRATION_NOTE/;
const EOL = /\r?\n/;
let restored = 0;

const restoreBlock = (text) => {
  const lines = text.split(EOL).slice(1);
  const closer = text.startsWith('<!--') ? '-->' : '*/';
  const last = lines.map((l) => l.trim()).lastIndexOf(closer);
  if (last >= 0) lines.splice(last, 1);
  return lines.join('\n');
};

const restoreLines = (text) =>
  text
    .split(EOL)
    .slice(1)
    .map((line) => (line.startsWith('// ') ? line.slice(3) : line === '//' ? '' : line))
    .join('\n');

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    const text = readFileSync(full, 'utf8');
    if (BLOCK_MARKER.test(text)) {
      writeFileSync(full, restoreBlock(text));
      restored += 1;
    } else if (text.startsWith(LINE_MARKER)) {
      writeFileSync(full, restoreLines(text));
      restored += 1;
    }
  }
};
for (const root of ['apps', 'packages']) walk(join(target, root));
console.log(`restored ${restored} files into ${target}`);
