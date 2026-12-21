import test from 'node:test';
import assert from 'node:assert/strict';
import { cardQuality } from '../scripts/corpus-quality.mjs';
import { designHints, referenceRows } from '../scripts/design-hints.mjs';

const attrs = slack => ({ requirements_known: true, unmet: Object.keys(slack), ...Object.fromEntries(Object.entries(slack).map(([k, v]) => [k, { slack: v }])) });
const facts = ({ res = [75, 75, 75], slack = {}, sustain = 5, mana = {}, flasks = [], patch = '3.30' } = {}) => ({ identity: { origin: { origin_patch: patch } },
  defense: { resists: { Fire: res[0], Cold: res[1], Lightning: res[2] } }, foundation: { attributes: attrs(slack), mana: { applies: true, sources: ['regen'], cost_per_s: 100, ...mana } },
  resources: { mana_sustain_per_second: sustain }, items: { equipped: flasks.map(base => ({ slot: 'Flask 1', base, name: base })) } });
const ok = { boss_dps: 1e6, ehp: 5e4, author_dps: 2e6 };

test('quality: small gaps are minor, large ones broken, unknown is never a flaw', () => {
  assert.equal(cardQuality(facts(), ok).grade, 'sound');
  assert.equal(cardQuality(facts({ res: [74, 75, 75], slack: { str: -8 } }), ok).grade, 'minor');
  assert.deepEqual(cardQuality(facts({ res: [90, -20, 75] }), ok).broken, ['resist:95']); // surplus of one does not cover another
  assert.equal(cardQuality(facts({ slack: { str: -15, dex: -15 } }), ok).grade, 'broken');
  const u = cardQuality({}, null);
  assert.equal(u.grade, 'sound'); assert.deepEqual(u.unknown, ['resist', 'attributes', 'mana', 'ehp']); assert.equal(u.comparable, null); assert.equal(u.reference, true);
});

test('quality: a mana gap counts only where mana pays and nothing else covers it', () => {
  assert.equal(cardQuality(facts({ sustain: -80 }), ok).grade, 'broken');
  assert.equal(cardQuality(facts({ sustain: -10 }), ok).grade, 'minor');
  for (const x of [{ flasks: ['Eternal Mana Flask'] }, { mana: { sources: ['eldritch_battery'] } }, { mana: { applies: false } }]) assert.equal(cardQuality(facts({ sustain: -80, ...x }), ok).grade, 'sound');
});

test('quality: low damage is not a flaw, damage lost with the conditions is only noted', () => {
  assert.equal(cardQuality(facts(), { boss_dps: 1e4, ehp: 5e4, author_dps: 1.5e4 }).reference, true);
  const q = cardQuality(facts(), { boss_dps: 1e4, ehp: 5e4, author_dps: 1e6 });
  assert.equal(q.grade, 'sound'); assert.equal(q.comparable, false); assert.equal(q.reference, true);
});

test('hints: a broken build weighs less and leaves the strength reference', () => {
  const row = (id, f, ks) => ({ id, pob: id, skill: 'Arc', ascendancy: 'Elementalist', tags: ['spell'], supports: [], keystones: [ks], ascendancy_notables: [], uniques: [], facts: f });
  const rows = [row('a', facts(), 'A'), row('b', facts(), 'A'), row('c', facts(), 'A'), row('x', facts({ res: [0, 0, 0] }), 'X')];
  const y = (boss_dps, ehp) => ({ boss_dps, ehp, balanced: Math.sqrt(boss_dps * ehp), author_dps: boss_dps });
  const h = designHints({ skill: 'Arc', tags: ['spell'], rows, yardstick: { rows: { a: y(1e6, 1e5), b: y(1.1e6, 1e5), c: y(1.2e6, 1e5), x: y(1e3, 2e4) } } });
  assert.equal(h.yardstick.builds, 3); assert.equal(h.yardstick.left_out, 1); assert.equal(h.yardstick.median_boss_dps, 1.1e6);
  assert.equal(h.keystones.find(k => k.name === 'X').share, 0.091);
});

test('reference: gem family counts apart from the skill, ties at the similarity cut are all taken', () => {
  const r = (id, skill, tags, quality) => ({ id, skill, tags, quality });
  const rows = [r('a', 'Arc of Surging', ['spell', 'area']), r('b', 'Arc', ['spell', 'area']), r('c', 'Spark', ['spell', 'area']), r('d', 'Bane', ['spell', 'area']), r('e', 'Frostbolt', ['spell', 'area']), r('f', 'Cleave', ['area', 'attack', 'melee']), r('x', 'Arc', ['spell'], { reference: false })];
  const got = referenceRows(rows, { skill: 'Arc', tags: ['spell', 'area'], enough: 3, baseOf: n => n.replace(/ of .*/, '') });
  assert.deepEqual(got.map(x => x.id + ':' + x.basis), ['a:same_family', 'b:same_skill', 'c:similar_tags', 'd:similar_tags', 'e:similar_tags']);
});
