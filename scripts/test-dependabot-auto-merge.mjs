// Проверки классификатора patch-only обновлений Dependabot.
import assert from 'node:assert/strict';
import { allPatch, semverPairs } from './dependabot-auto-merge.mjs';

assert.equal(allPatch('Bump vite from 7.3.8 to 7.3.9 in /frontend'), true);
assert.equal(allPatch('Bump typescript from 5.9.3 to 5.9.4'), true);
assert.equal(allPatch('Bump vite from 7.3.8 to 8.4.6 in /frontend'), false);
assert.equal(allPatch('Bump vite from 7.3.8 to 7.4.0 in /frontend'), false);
assert.equal(allPatch('Bumps the npm group with 2 updates: a, b\n\nUpdates a from 1.2.3 to 1.2.4\nUpdates b from 2.0.0 to 2.0.1'), true);
assert.equal(allPatch('Bumps group\n\nUpdates a from 1.2.3 to 1.2.4\nUpdates b from 2.0.0 to 2.1.0'), false);
assert.equal(allPatch('Bump foo from 1.2.3 to 1.2.3'), false);
assert.equal(allPatch('No version bump here'), false);
assert.deepEqual(semverPairs('from v1.2.3-beta.1 to v1.2.4+build.5'), [[1, 2, 3, 1, 2, 4]]);

console.log('OK: dependabot auto-merge tests passed');
