/**
 * Render taste-oracle variants for a coarse/fine round.
 *
 * Usage:
 *   bun taste/scripts/render-round.mjs coarse/round-01
 *
 * Policies (round-01):
 *   A = router at c219814 (pre-#29)
 *   B = router at HEAD (post-#29)
 */

import { readdirSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
const ROUND = process.argv[2] ?? 'coarse/round-01';
const ROUND_DIR = join(ROOT, 'taste', ROUND);
const SCENARIOS = join(ROUND_DIR, 'scenarios');
const RENDERS = join(ROUND_DIR, 'renders');
const RENDER_ONE = join(ROOT, 'taste/scripts/render-one.mjs');
const POLICY_A_COMMIT = 'c219814';

function sh(cmd) {
  return execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }).trim();
}

function listScenarios() {
  return readdirSync(SCENARIOS)
    .filter((f) => f.endsWith('.flow'))
    .map((f) => f.replace(/\.flow$/, ''))
    .sort();
}

function renderAll(label) {
  const ids = listScenarios();
  for (const id of ids) {
    const inFlow = join(SCENARIOS, `${id}.flow`);
    const outDir = join(RENDERS, id);
    mkdirSync(outDir, { recursive: true });
    const svg = join(outDir, `${label}.svg`);
    const png = join(outDir, `${label}.png`);
    // Fresh process each time so router.ts is re-read from disk
    execSync(`bun "${RENDER_ONE}" "${inFlow}" "${svg}" "${png}"`, {
      cwd: ROOT,
      stdio: 'inherit',
    });
    console.log(`  ${id} → ${label}`);
  }
}

function main() {
  if (!existsSync(SCENARIOS)) {
    console.error('No scenarios at', SCENARIOS);
    process.exit(1);
  }
  mkdirSync(RENDERS, { recursive: true });
  const ids = listScenarios();
  console.log(`Round ${ROUND}: ${ids.length} scenarios`);

  try {
    console.log(`\nPolicy A (router @ ${POLICY_A_COMMIT})…`);
    sh(`git checkout ${POLICY_A_COMMIT} -- src/layout/router.ts`);
    renderAll('A');

    console.log('\nPolicy B (router @ HEAD)…');
    sh('git checkout HEAD -- src/layout/router.ts');
    renderAll('B');
  } finally {
    sh('git checkout HEAD -- src/layout/router.ts');
    console.log('\nRestored router.ts from HEAD');
  }

  const meta = {
    round: ROUND,
    generatedAt: new Date().toISOString(),
    head: sh('git rev-parse --short HEAD'),
    policies: {
      A: { commit: POLICY_A_COMMIT, note: 'pre-#29 router' },
      B: { commit: sh('git rev-parse --short HEAD'), note: 'post-#29 router (HEAD)' },
    },
    scenarios: ids,
  };
  writeFileSync(join(ROUND_DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log(`\nDone. Fill taste/${ROUND}/rankings.md`);
}

main();
