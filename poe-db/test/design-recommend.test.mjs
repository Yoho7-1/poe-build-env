import test from 'node:test';
import assert from 'node:assert/strict';
import { cardFacts, themeMatch, skillMatch, filterFacts, scoreFacts, diversify, percentiles, pickUniqueLine, variantTokens, rerankVerified, PRIORITY_WEIGHTS } from '../scripts/design-recommend.mjs';
import { guideRu } from '../scripts/design-deliver.mjs';

const card = (o = {}) => ({
  signature: o.sig ?? 's' + (o.id ?? 1),
  features: { class: o.cls ?? 'Witch', ascendancy: o.asc ?? 'Elementalist', main_skill: o.skill ?? 'Fireball', primary_form: o.form ?? 'hit', defense_pool: 'life', keystones: [], uniques: o.uniques ?? [] },
  identity: { pob_sha256: (o.sha ?? String(o.id ?? 1)).padEnd(64, '0'), level: o.level ?? 95, file: 'x.xml', source: 'https://pobb.in/x', origin: o.origin ? { origin_patch: o.origin } : undefined, patch: '3.30' },
  skills: { main: { name: o.skill ?? 'Fireball', tags: o.tags ?? ['spell', 'fire', 'projectile'], supports: [], minion: !!o.minion } },
  damage: { effective_dps: o.dps ?? 1e6, scope: o.minion ? 'minion' : 'player', types: o.types ?? { Fire: 1 }, parts: o.parts ?? { hit: 1 } },
  defense: { ehp: o.ehp ?? 5e4, max_hit: { Physical: o.mh ?? 8000, Fire: 20000 }, life: o.life ?? 5000, energy_shield: 0 },
  resources: { sustained: o.sustained ?? true }, buttons: { estimate: o.buttons ?? 3 }, quality: { engine_warnings: [], unparsed_item_modifiers: 0, skill_disabled_reason: o.disabled ?? null },
  assumptions: []
});
const facts = list => list.map(o => cardFacts(card(o), { xmlDir: '.' }));
const req = (o = {}) => ({ classes: [], themes: [], avoid_themes: [], skill: null, buttons: { max: null }, minimum_requirements: null, ...o });

test('card facts read the BuildCard fields the ranking uses', () => {
  const [c] = facts([{ id: 7, mh: 9000, origin: '3.29' }]);
  assert.equal(c.weakest_max_hit, 9000);
  assert.equal(c.origin_patch, '3.29');
  assert.equal(c.pob_sha256.length, 64);
});

test('themes: met, not met and unknown are distinct', () => {
  const [fire, minion, poison] = facts([{ id: 1 }, { id: 2, minion: true, tags: ['minion', 'spell'], types: { Physical: 1 } }, { id: 3, form: 'poison', parts: { poison: 0.9 }, types: { Chaos: 1 }, tags: ['attack'] }]);
  assert.equal(themeMatch(fire, 'fire'), true);
  assert.equal(themeMatch(fire, 'minion'), false);
  assert.equal(themeMatch(minion, 'minion'), true);
  assert.equal(themeMatch(poison, 'damage_over_time'), true);
  assert.equal(themeMatch(poison, 'poison'), true);
  assert.equal(themeMatch(fire, 'explosion'), null);
});

test('skill match accepts transfigured variants of the base skill', () => {
  const [c] = facts([{ skill: 'Cyclone of Tumult' }]);
  assert.ok(skillMatch(c, 'Cyclone'));
  assert.ok(skillMatch(c, 'cyclone of tumult'));
  assert.ok(!skillMatch(c, 'Fireball'));
});

test('filters: ascendancy, utility main skill, buttons, minimums and known cost over budget', () => {
  const list = facts([{ id: 1 }, { id: 2, asc: 'Necromancer', cls: 'Witch' }, { id: 3, tags: ['movement', 'spell'] }, { id: 4, buttons: 7 }, { id: 5, life: 2000 }, { id: 6 }]);
  const prices = new Map([[list[5].pob_sha256, { known_chaos: 900, estimate_low_chaos: 5000 }]]);
  const { kept, excluded } = filterFacts(list, req({ classes: [{ ascendancy: 'Elementalist' }], buttons: { max: 4 }, minimum_requirements: { life: 3000 } }), { budgetChaos: 3000, prices });
  assert.deepEqual(kept.map(k => k.id), [list[0].id]);
  const reasons = Object.fromEntries(excluded.map(e => [e.id, e.reasons]));
  assert.ok(reasons[list[1].id].includes('ascendancy'));
  assert.ok(reasons[list[2].id].includes('main_skill_is_utility'));
  assert.ok(reasons[list[3].id].includes('buttons'));
  assert.ok(reasons[list[4].id].includes('minimum:life'));
  assert.ok(reasons[list[5].id].includes('known_parts_over_budget'), 'the lower bound (confirmed + unique floor) decides');
});

test('unknown price never excludes and never counts as cheap', () => {
  const list = facts([{ id: 1 }]);
  const { kept } = filterFacts(list, req(), { budgetChaos: 10, prices: new Map() });
  assert.equal(kept.length, 1);
  const [s] = scoreFacts(kept, list, { priority: 'cost', prices: new Map() });
  assert.equal(s.score_parts.cost, null);
});

test('scoring follows the priority and penalises migrated builds', () => {
  const list = facts([{ id: 1, dps: 1e8, ehp: 2e4 }, { id: 2, dps: 1e6, ehp: 5e5 }, { id: 3, dps: 1e7, ehp: 1e5 }]);
  assert.equal(scoreFacts(list, list, { priority: 'boss_dps' })[0].id, list[0].id);
  assert.equal(scoreFacts(list, list, { priority: 'ehp' })[0].id, list[1].id);
  const same = facts([{ id: 1, origin: '3.28' }, { id: 2 }]);
  const ranked = scoreFacts(same, same, {});
  assert.equal(ranked[0].id, same[1].id);
  assert.ok(ranked[1].penalties.some(p => p.reason === 'migrated_from_3.28'));
  assert.ok(Object.keys(PRIORITY_WEIGHTS).includes('balanced'));
});

test('percentiles are mid-rank and ignore non-finite values', () => {
  const p = percentiles([1, 2, 3, 4, null, NaN]);
  assert.equal(p(1), 0.125);
  assert.equal(p(4), 0.875);
  assert.equal(p(null), null);
});

test('diversify keeps one build per archetype and caps a skill', () => {
  const rows = facts([{ id: 1 }, { id: 2 }, { id: 3, asc: 'Hierophant', cls: 'Templar' }, { id: 4, asc: 'Inquisitor', cls: 'Templar' }, { id: 5, skill: 'Arc' }]);
  const out = diversify(rows, { perSkill: 2 });
  assert.deepEqual(out.map(r => r.skill + '|' + r.ascendancy), ['Fireball|Elementalist', 'Fireball|Hierophant', 'Arc|Elementalist']);
});

test('unique price: the variant named by the item text, else the cheapest line as a floor', () => {
  const lines = [{ chaos: 680000, variant: { variant: '5 Flasks' } }, { chaos: 73000, variant: { variant: '4 Flasks' } }, { chaos: 14600, variant: { variant: '2 Flasks' } }];
  const text = 'Rarity: UNIQUE\nMageblood\nHeavy Belt\nImplicits: 2\n+34 to Dexterity\nLeftmost 4 Magic Utility Flasks constantly apply their Flask Effects to you';
  assert.deepEqual(pickUniqueLine(lines, text), { chaos: 73000, class: 'unique_variant_match', variant: '4 Flasks' });
  assert.equal(pickUniqueLine(lines, 'Rarity: UNIQUE\nMageblood').class, 'unique_floor');
  assert.equal(pickUniqueLine(lines, 'Rarity: UNIQUE\nMageblood').chaos, 14600);
  assert.equal(pickUniqueLine([], 'x'), null);
  assert.deepEqual(variantTokens('4 Flasks'), ['4', 'Flasks']);
});

test('verified rows are re-ranked by standard-encounter metrics ahead of unverified rows', () => {
  const rows = [
    { rank: 1, metrics: { ehp: 1e5, weakest_max_hit: 1e4 }, verified: { boss_dps: 1e6, weakest_max_hit: 1e4 } },
    { rank: 2, metrics: { ehp: 1e5, weakest_max_hit: 1e4 }, verified: { boss_dps: 1e8, weakest_max_hit: 1e4 } },
    { rank: 3, metrics: { ehp: 1e5, weakest_max_hit: 1e4 }, verified: null }
  ];
  rerankVerified(rows, PRIORITY_WEIGHTS.boss_dps);
  assert.equal(rows[0].verified.boss_dps, 1e8);
  assert.deepEqual(rows.map(r => r.rank), [1, 2, 3]);
  assert.equal(rows[2].verified, null);
});

test('delivery guide states the lower bound, unknown parts and illegal items', () => {
  const r = { source: { url: 'https://pobb.in/x', origin_patch: '3.29' }, files: { code: 'out/pob-code.txt' }, main_skill: { slot: 'Body Armour', gems: ['Fireball 20/20'] },
    steps: { encounters: { map_tier: 16, boss_dps: 2e6, rare_dps: 3e6, weakest_max_hit: 9000, weakest_type: 'Physical', ehp: 6e4, life: 5000, energy_shield: 0, resists: { fire: 75, cold: 75, lightning: 75, chaos: 0 }, mana_sustain: 3 },
      price: { low_chaos: 5000, low_divine: 20, confirmed_chaos: 3000, divine_chaos: 250, priced: [{ name: 'Tattoo A', chaos: 10, cost_class: 'market_snapshot_confirmed' }, { name: 'Tattoo A', chaos: 10, cost_class: 'market_snapshot_confirmed' }], unknown: [{ id: 'item:Helmet', name: 'Doom Visor' }] },
      legality: { items: [{ slot: 'Ring 1', status: 'fail', reasons: ['mod_above_item_level'] }] }, coverage: { findings: [] } } };
  const md = guideRu(r, null, { ascendancy: 'Elementalist', level: 95 });
  assert.match(md, /Не меньше 5000 chaos/);
  assert.match(md, /Позиций без цены: 1 — это не ноль/);
  assert.match(md, /Tattoo A ×2/);
  assert.match(md, /Ring 1: fail/);
  assert.match(md, /сделан под 3\.29/);
});

test('a skill named in free text is found by its base name', async () => {
  const { skillInText } = await import('../scripts/design-recommend.mjs');
  const list = facts([{ id: 1, skill: 'Cyclone of Tumult' }, { id: 2, skill: 'Arc' }, { id: 3, skill: 'Ice Spear' }]);
  assert.equal(skillInText('a tanky cyclone slayer for bossing', list), 'Cyclone');
  assert.equal(skillInText('Ice Spear please', list), 'Ice Spear');
  assert.equal(skillInText('archer with arcs? no', list), null);
});
