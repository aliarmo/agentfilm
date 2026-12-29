import test from 'node:test'; import assert from 'node:assert'; import { check } from '../src/check.mjs';
const d = { stats: {}, events: [{ id: 'E1', min: 0, kind: 'user', text: 'I want 5' }, { id: 'E2', min: 3, kind: 'say', text: '3 are done' }] };
const run = change => { const s = { title: 'T', cast: [], scenes: [{ at: 'E1', caption: 'Wants 5', actors: ['user'], evidence: ['E1'] }, { at: 'E2', caption: 'Got 3', actors: ['main'], evidence: ['E2'] }] }; change(s); return check(d, s).join('; ') };
test('a correct script passes', () => assert.equal(run(() => {}), ''));
for (const [name, change, want] of [
  ['time going backwards', s => s.scenes.reverse(), /back in time/],
  ['a made-up number', s => s.scenes[1].caption = 'Got 4', /number 4/],
  ['a spelled-out number', s => s.scenes[1].caption = 'Got four', /as digits/],
  ['a made-up event', s => s.scenes[0].evidence = ['E9'], /does not exist/],
  ['an unknown actor', s => s.scenes[0].actors = ['X'], /not in cast/],
  ['a long caption', s => s.scenes[0].caption = 'x'.repeat(59), /limit 58/],
]) test(`catches ${name}`, () => assert.match(run(change), want));
