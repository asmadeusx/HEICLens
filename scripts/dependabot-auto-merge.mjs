// Авто-мерж patch-обновлений Dependabot после успешного CI.
// Запускается из workflow_run (workflows: ["CI"], types: [completed]).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

export function semverPairs(text) {
  const pairs = [];
  const re = /\bfrom\s+v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?\s+to\s+v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?/g;
  for (const m of text.matchAll(re)) {
    pairs.push(m.slice(1, 7).map(Number));
  }
  return pairs;
}

export function allPatch(text) {
  const pairs = semverPairs(text);
  if (!pairs.length) return false;
  return pairs.every(([a1, a2, a3, b1, b2, b3]) => a1 === b1 && a2 === b2 && a3 !== b3);
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function main() {
  const repo = process.env.REPO;
  const sha = process.env.SHA;
  if (!repo || !sha) throw new Error('REPO and SHA are required');
  let prs = [];
  try {
    prs = JSON.parse(gh(['api', `repos/${repo}/commits/${sha}/pulls`]));
  } catch (e) {
    console.error(`failed to list pulls for ${sha}: ${e.message}`);
    process.exit(1);
  }
  for (const pr of prs) {
    if (pr.state !== 'open' || pr.user?.login !== 'dependabot[bot]') continue;
    if (pr.head?.sha !== sha) continue;
    if (pr.head?.repo?.full_name && pr.head.repo.full_name !== repo) continue;
    const view = JSON.parse(
      gh(['pr', 'view', String(pr.number), '--repo', repo, '--json', 'title,body,isDraft,mergeable,headRefOid']),
    );
    if (view.isDraft || view.mergeable !== 'MERGEABLE' || view.headRefOid !== sha) {
      console.log(`PR #${pr.number}: not ready (draft/mergeable/head changed), skip`);
      continue;
    }
    const body = view.body ?? '';
    if (/Maintainer changes/i.test(body)) {
      console.log(`PR #${pr.number}: contains maintainer changes, skip`);
      continue;
    }
    const text = `${view.title}\n${body}`;
    if (!allPatch(text)) {
      console.log(`PR #${pr.number}: not a patch-only update, skip: ${view.title}`);
      continue;
    }
    console.log(`PR #${pr.number}: patch update after green CI, merging: ${view.title}`);
    execFileSync('gh', ['pr', 'merge', String(pr.number), '--repo', repo, '--squash', '--delete-branch'], {
      stdio: 'inherit',
    });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
