import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCards, tagSimilarity, designHints, ascendancyRows, baseGemName } from '../scripts/design-hints.mjs';
import { hintSupportOrder, hintKeystonePlan, requiredNodeIds } from '../scripts/design-generate.mjs';
import { balancedScore } from '../scripts/design-metrics.mjs';
import { neutralChanges, skillYardstick, strengthVs } from '../scripts/corpus-yardstick.mjs';
import { withYardstick, summarizeScoreboard } from '../scripts/scoreboard.mjs';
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
  assert.deepEqual(h.supports.slice(0, 2), [{ name: 'Elemental Focus', share: 0.667, own: 2 }, { name: 'Pinpoint', share: 0.667, own: 2 }]);
  assert.deepEqual(h.keystones, [{ name: 'Elemental Overload', share: 0.333, own: 1 }]);
  assert.deepEqual(h.uniques.Amulet, [{ name: 'Astramentis', share: 0.333, own: 1 }]);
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

test('unique layer: hinted gear slots only, budget needs a price line', async () => {
  const { hintUniqueTargets, affordable } = await import('../scripts/design-uniques.mjs');
  const t = hintUniqueTargets({ uniques: { Amulet: [{ name: 'A', share: 0.3 }, { name: 'B', share: 0.05 }], 'Jewel 61834': [{ name: 'J', share: 0.9 }], Boots: [{ name: 'A', share: 0.2 }] } });
  assert.deepEqual(t.map(x => x.slot + ':' + x.name), ['Amulet:A']);
  assert.equal(affordable(null, 1000).ok, false);
  assert.equal(affordable(600, 1000).ok, false);
  assert.equal(affordable(400, 1000).ok, true);
  assert.equal(affordable(null, null).ok, true);
});

test('hints: similar builds never narrow to the ascendancy and are counted apart from the own ones', () => {
  const tags = ['spell', 'chaos', 'duration'];
  const rows = [card('a', 'Essence Drain', 'Occultist', tags, { keystones: ['Zealot\'s Oath'] }),
    card('b', 'Blight', 'Occultist', tags, { keystones: ['Zealot\'s Oath'], ascendancy_notables: ['Profane Bloom'] }), card('c', 'Bane', 'Occultist', tags), card('d', 'Contagion', 'Trickster', tags, { ascendancy_notables: ['Escape Artist'] })];
  const h = designHints({ skill: 'Essence Drain', tags, ascendancy: 'Occultist', rows, yardstick: null });
  assert.equal(h.scope, 'skill'); assert.equal(h.same_skill, 1); assert.equal(h.similar, 3); assert.equal(h.yardstick, null);
  assert.deepEqual(h.keystones, [{ name: 'Zealot\'s Oath', share: 0.5, own: 1 }]);
  assert.deepEqual(h.ascendancy_notables.map(n => n.name), ['Profane Bloom']); // another ascendancy has no say
  assert.equal(ascendancyRows(rows, { skill: 'Essence Drain', tags, ascendancy: 'Trickster' }).length, 1);
  assert.match(hintKeystonePlan(h)[0].reason, /1 of 1 builds of the skill, weighted share 50% with 3 similar/);
});

test('yardstick: author combat conditions are reset, permanent choices stay', () => {
  const c = { assumptions: [{ key: 'usePowerCharges', value: true, default: false }, { key: 'multiplierWitheredStackCount', value: 15, default: 0 }, { key: 'bandit', value: 'Alira', default: 'None' }, { key: 'ruthlessSupportMode', value: 'MAX', default: 'AVERAGE' }],
    skills: { main_selection: { saved_group: 1, chosen_group: 3 } } };
  const n = neutralChanges(c);
  assert.deepEqual(n.changes, { config: { customMods: '', usePowerCharges: false, multiplierWitheredStackCount: 0, ruthlessSupportMode: 'AVERAGE' }, selection: { main_socket_group: 3 } });
  assert.deepEqual(n.reset, ['usePowerCharges', 'multiplierWitheredStackCount', 'ruthlessSupportMode']);
});

test('yardstick: own builds from three on, else similar ones as a weak reference; unknown stays unknown', () => {
  const y = (dps, ehp) => ({ boss_dps: dps, ehp, balanced: balancedScore(dps, ehp) });
  const table = { a: y(1e6, 1e5), b: y(4e6, 1e5), c: y(9e6, 1e5), d: y(1e8, 1e5), e: { boss_dps: null, ehp: 1, balanced: null } };
  const own = ['a', 'b', 'c'].map(pob => ({ pob, basis: 'same_skill' })), sim = [{ pob: 'd', basis: 'similar_tags' }, { pob: 'e', basis: 'similar_tags' }, { pob: 'missing', basis: 'similar_tags' }];
  const strong = skillYardstick([...own, ...sim], table);
  assert.equal(strong.basis, 'same_skill'); assert.equal(strong.builds, 3); assert.equal(strong.median_boss_dps, 4e6); assert.equal(strong.weak_reference, false);
  const weak = skillYardstick([own[0], ...sim], table);
  assert.equal(weak.basis, 'similar_tags'); assert.equal(weak.builds, 2); assert.equal(weak.own, 1); assert.equal(weak.weak_reference, true);
  const noisy = skillYardstick([...own, { pob: 'z', basis: 'same_skill' }, { pob: 'a2', basis: 'same_skill' }], { ...table, z: y(0, 1e5), a2: y(1e6, 1e5) });
  assert.equal(noisy.builds, 3); assert.equal(noisy.median_boss_dps, 4e6);
  assert.equal(strengthVs({ boss_dps: 1e6, ehp: 1e5 }, strong), 0.5);
  assert.equal(strengthVs({ boss_dps: null, ehp: 1e5 }, strong), null);
  assert.equal(strengthVs({ boss_dps: 1, ehp: 1 }, skillYardstick([], table)), null);
});

test('scoreboard: ratio to the yardstick is informational, a missing prototype stays null', () => {
  const gems = new Map([['x', { name: 'Arc', tags: ['spell'] }]]);
  const base = { task: 't', tier: 'validation', status: 'passed', constraints: {}, criteria: [], unknowns: {}, calculations: {} };
  const rows = withYardstick([{ ...base, metrics: { boss_dps: 1e6, ehp: 1e5 }, build: { main_gems: [{ name: 'Arc' }] } }, { ...base, task: 'u', status: 'no_prototype', metrics: {}, build: null }],
    { gems, hintsOf: () => ({ yardstick: { median_balanced: 632456, weak_reference: false, builds: 3, basis: 'same_skill' } }) });
  assert.equal(rows[0].yardstick.ratio, 0.5); assert.equal(rows[1].yardstick, null);
  assert.deepEqual(summarizeScoreboard(rows).yardstick, { median_ratio: 0.5, median_ratio_strong: null, below_quarter: [], weak_reference: [], rated: 1 });
});

test('unique layer: a Foulborn hint probes the ordinary unique once, the amulet of one gem is never a confirmed price', async () => {
  const { hintUniqueTargets } = await import('../scripts/design-uniques.mjs');
  const { deliveredExtras } = await import('../scripts/price-market-confirm.mjs');
  const t = hintUniqueTargets({ uniques: { Helmet: [{ name: "Foulborn Devoto's Devotion", share: 0.4 }, { name: "Devoto's Devotion", share: 0.2 }] } });
  assert.deepEqual(t, [{ slot: 'Helmet', name: "Devoto's Devotion", share: 0.4, hinted_as: "Foulborn Devoto's Devotion" }]);
  assert.deepEqual(deliveredExtras("Rarity: UNIQUE\nReplica Dragonfang's Flight\nOnyx Amulet"), ['gem_variant']);
});

test('unique layer: items that raise the curse limit are recognised by their line', async () => {
  const { CURSE_LIMIT_LINE } = await import('../scripts/design-uniques.mjs');
  for (const l of ['Your Curse Limit is equal to your maximum Power Charges', 'You can apply an additional Curse', 'Enemies can have 1 additional Curse']) assert.match(l, CURSE_LIMIT_LINE);
  assert.doesNotMatch('You can apply one fewer Curse', CURSE_LIMIT_LINE);
});
