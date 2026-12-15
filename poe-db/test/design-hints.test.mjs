import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCards, tagSimilarity, designHints, baseGemName } from '../scripts/design-hints.mjs';
import { hintSupportOrder, hintKeystonePlan, requiredNodeIds } from '../scripts/design-generate.mjs';
import { balancedScore } from '../scripts/design-metrics.mjs';
import { validateRequest } from '../scripts/design-blueprint.mjs';

const card = (id, skill, asc, tags, extra = {}) => ({ id, file: null, ascendancy: asc, class: null, skill, minion: false, tags,
  supports: [], keystones: [], ascendancy_notables: [], uniques: [], dps: 1e6, ehp: 5e4, pool: 'life', ...extra });

test('hints: same skill first, nearest by tags fill in with their similarity as weight', () => {
  const rows = [card('a', 'Fireball', 'Elementalist', ['spell', 'fire', 'projectile']),
    card('b', 'Fire Trap', 'Saboteur', ['spell', 'fire', 'trap']), card('c', 'Cyclone', 'Slayer', ['attack', 'melee'])];
  const m = matchCards(rows, { skill: 'Fireball', tags: ['spell', 'fire', 'projectile', 'area'], enough: 3 });
  assert.deepEqual(m.rows.map(r => [r.id, r.basis]), [['a', 'same_skill'], ['b', 'similar_tags']]);
  assert.equal(m.rows[1].weight, tagSimilarity(['spell', 'fire', 'projectile', 'area'], ['spell', 'fire', 'trap']));
  assert.equal(tagSimilarity(['grants_active_skill', 'intelligence'], ['spell']), 0);
  assert.equal(baseGemName('Awakened Added Fire Damage'), 'Added Fire Damage');
});

test('hints: weighted shares of supports, keystones and uniques per slot; ascendancy narrows only with enough builds', () => {
  const rows = [
    card('a', 'Fireball', 'Elementalist', ['spell'], { supports: ['Elemental Focus', 'Pinpoint'], keystones: ['Elemental Overload'], uniques: [{ slot: 'Amulet', name: 'Astramentis' }] }),
    card('b', 'Fireball', 'Elementalist', ['spell'], { supports: ['Elemental Focus'], keystones: [] }),
    card('c', 'Fireball', 'Hierophant', ['spell'], { supports: ['Pinpoint'] })];
  const h = designHints({ skill: 'Fireball', rows, ascendancy: 'Elementalist' });
  assert.equal(h.scope, 'skill');
  assert.equal(h.builds, 3);
  assert.deepEqual(h.supports.slice(0, 2), [{ name: 'Elemental Focus', share: 0.667 }, { name: 'Pinpoint', share: 0.667 }]);
  assert.deepEqual(h.keystones, [{ name: 'Elemental Overload', share: 0.333 }]);
  assert.deepEqual(h.uniques.Amulet, [{ name: 'Astramentis', share: 0.333 }]);
  assert.equal(h.tree_notables, null);
});

test('generator uses hints: hinted supports probed first, hinted keystones joined to the probe', () => {
  const pool = [{ name: 'Spell Echo' }, { name: 'Elemental Focus' }, { name: 'Pinpoint' }];
  const o = hintSupportOrder(pool, { supports: [{ name: 'Pinpoint', share: 0.8 }, { name: 'Elemental Focus', share: 0.5 }, { name: 'Not In Pool', share: 0.9 }] });
  assert.deepEqual(o.hinted.map(s => s.name), ['Pinpoint', 'Elemental Focus']);
  assert.deepEqual(o.rest.map(s => s.name), ['Spell Echo']);
  const plan = hintKeystonePlan({ keystones: [{ name: 'Iron Will', share: 0.5 }, { name: 'Chaos Inoculation', share: 0.4 }, { name: 'Resolute Technique', share: 0.1 }] }, ['Chaos Inoculation'], [{ active: true, kind: 'keystone', node: 'Iron Will' }]);
  assert.deepEqual(plan, []);
  const p2 = hintKeystonePlan({ keystones: [{ name: 'Pain Attunement', share: 0.3 }] });
  assert.equal(p2[0].action, 'probe');
  assert.equal(p2[0].prior, 'corpus_hint');
});

test('request: required nodes split into tree and ascendancy, balanced priority accepted', () => {
  const t = { nodes: new Map([[1, { id: 1, name: 'Elemental Overload', type: 'keystone', eligibility: 'tree_defined' }],
    [2, { id: 2, name: 'Shaper of Flames', type: 'notable', ascendancy: 'Elementalist', eligibility: 'tree_defined' }]]) };
  assert.deepEqual(requiredNodeIds(t, { required_nodes: ['elemental overload', 'Shaper of Flames', 'Nope'] }, 'Elementalist'), { main: [1], asc: [2], missing: ['Nope'] });
  assert.deepEqual(requiredNodeIds(t, { required_nodes: ['Shaper of Flames'] }, 'Occultist').missing, ['Shaper of Flames']);
  assert.equal(balancedScore(4e6, 1e5), 632456);
  assert.equal(balancedScore(null, 1e5), null);
  const r = validateRequest({ schema: 'poe-design-request/1', classes: [], level: 92, map_tier: 16, skill: 'Fireball', required_nodes: ['Elemental Overload'], preferences: { priority: 'balanced' } });
  assert.deepEqual(r.required_nodes, ['Elemental Overload']);
  assert.throws(() => validateRequest({ schema: 'poe-design-request/1', classes: [], level: 92, map_tier: 16, required_nodes: [3] }), /required_nodes/);
});

test('mana repair: sustained variant first, else one that halves the deficit without losing much damage', async () => {
  const { pickManaVariant } = await import('../scripts/design-generate.mjs');
  const base = { sustain: -100, dps: 1000, ehp: 100 };
  assert.equal(pickManaVariant(base, [{ kind: 'kit', sustain: 5, dps: 900, ehp: 100 }, { kind: 'lifetap', sustain: 0, dps: 950, ehp: 100, life_sustain: -3 }]).kind, 'kit');
  assert.equal(pickManaVariant(base, [{ kind: 'kit', sustain: 5, dps: 600, ehp: 100 }]), null);
  assert.equal(pickManaVariant(base, [{ kind: 'kit', sustain: -40, dps: 800, ehp: 100 }]).kind, 'kit');
  assert.equal(pickManaVariant(base, [{ kind: 'kit', sustain: -60, dps: 800, ehp: 100 }]), null);
});

test('unique layer: hinted gear slots only, budget needs a price line', async () => {
  const { hintUniqueTargets, affordable } = await import('../scripts/design-uniques.mjs');
  const t = hintUniqueTargets({ uniques: { Amulet: [{ name: 'A', share: 0.3 }, { name: 'B', share: 0.05 }], 'Jewel 61834': [{ name: 'J', share: 0.9 }], Boots: [{ name: 'A', share: 0.2 }] } });
  assert.deepEqual(t.map(x => x.slot + ':' + x.name), ['Amulet:A']);
  assert.equal(affordable(null, 1000).ok, false);
  assert.equal(affordable(600, 1000).ok, false);
  assert.equal(affordable(400, 1000).ok, true);
  assert.equal(affordable(null, null).ok, true);
});
