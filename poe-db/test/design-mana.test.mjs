import test from 'node:test';
import assert from 'node:assert/strict';
import { MANA_CLASSES, MANA_PASSES, manaClass, pickManaMeasure, manaCandidates, repairManaLast } from '../scripts/design-mana.mjs';
import { itemKit } from '../scripts/design-kit.mjs';

const args = { attr: 'int', family: 'caster', damageTypes: ['Chaos'], form: 'damage_over_time', axes: [{ axis: 'spell', pattern: /spell damage/i, weight: 1 }], fill: ['IncreasedMana', 'AllResistances'] };
const gem = (name, extra = {}) => ({ name, is_support: false, pob_known: true, types: [], ...extra });
const gems = new Map([gem('Inspiration', { is_support: true }), gem('Clarity', { types: ['HasReservation'] }), gem('Wrath', { types: ['HasReservation'] })].map(g => [g.name, g]));
const setup = () => {
  const kit = itemKit(args);
  return { ctx: { gemSpec: g => ({ name: g.name }) }, t: { nodes: new Map(), classes: [] }, gems, row: {}, request: {}, comps: null, proto: { gem: gem('Bolt', { types: ['Spell'] }), kitArgs: args },
    finalChanges: { replace_items: kit.replace_items, skills: { add_groups: [{ label: 'Main', slot: 'Body Armour', gems: ['Bolt', 'A', 'B', 'C', 'D', 'E'].map(name => ({ name })) }, { label: 'Aura', slot: 'Gloves', gems: [{ name: 'Wrath' }] }] } } };
};

test('mana: the classes follow the user order, Eldritch Battery is last', () => {
  assert.deepEqual(MANA_CLASSES, ['leech', 'cost', 'regeneration', 'eldritch_battery']);
  assert.equal(manaClass('0.5% of Attack Damage Leeched as Mana'), 'leech');
  assert.equal(manaClass('10% reduced Mana Cost of Skills'), 'cost');
  assert.equal(manaClass('20% increased Mana Cost Efficiency'), 'cost');
  assert.equal(manaClass('30% increased Mana Regeneration Rate'), 'regeneration');
  assert.equal(manaClass('20% increased Mana Reservation Efficiency of Skills'), null);
  assert.equal(manaClass('10% reduced Mana Cost of Skills during Flask Effect'), null);
});

test('mana: a cost support only replaces another support and spells have no leech source', () => {
  const x = setup();
  assert.deepEqual(manaCandidates({ ...x, cls: 'leech' }), []);
  const cost = manaCandidates({ ...x, cls: 'cost' }), swaps = cost.filter(c => c.key === 'support:Inspiration');
  assert.equal(swaps.length, 5);
  for (const c of swaps) { const main = c.changes.skills.add_groups[0].gems; assert.equal(main.length, 6); assert.equal(main[0].name, 'Bolt'); }
  const bench = cost.find(c => c.key === 'bench:ManaCostTotalNonChannelled:3');
  assert.equal(bench.changes.replace_items.filter(i => /\{crafted\}Non-Channelling Skills have -\d/.test(i.text)).length, 3);
  assert.match(cost.find(c => c.key === 'eldritch:cost').changes.replace_items.find(i => i.slot === 'Helmet').text, /Mana Cost Efficiency/);
  const clarity = manaCandidates({ ...x, cls: 'regeneration' }).filter(c => c.key === 'active:Clarity');
  assert.ok(clarity.some(c => /instead of Wrath/.test(c.label)));
});

test('mana: cheap measures first, the loss is bounded by the share of the deficit closed', () => {
  const v = (sustain, dps = 1000) => ({ sustain, dps }), now = v(-100), row = (id, sustain, total, dps) => ({ id, ok: true, v: v(sustain, dps ?? 1000), gain: { total } });
  const pick = (rows, pass = MANA_PASSES[0]) => pickManaMeasure(rows, now, now, pass)?.id ?? null;
  assert.equal(pick([row('full', 5, -10), row('half', -50, -1)]), 'full');
  assert.equal(pick([row('dear', -50, -30), row('cheap', -80, 0)]), 'cheap');
  assert.equal(pick([row('dear', -50, -30)]), null);
  assert.equal(pick([row('dear', -50, -30)], MANA_PASSES[1]), 'dear');
  assert.equal(pick([row('weak', 5, -5, 500)], MANA_PASSES[1]), null);
  assert.equal(pick([{ ...row('broken', 5, 0), ok: false }]), null);
});

test('mana: measures accumulate until the build is sustained', () => {
  const x = setup(), out = c => ({ output: { CombinedDPS: 1000, TotalEHP: 1000, ManaCost: 10, ManaPerSecondCost: 100, ManaUnreserved: 500,
    ManaRegenRecovery: 40 + (JSON.stringify(c).includes('Inspiration') ? 30 : 0) + (JSON.stringify(c).includes('Clarity') ? 35 : 0) } });
  let left = 200; const budget = { left: () => left, take: n => { left -= n; } };
  x.ctx.batch = (_f, list) => { left -= list.length; return new Map(list.map(c => [c, out(c)])); };
  const r = repairManaLast({ ...x, file: '-', budget, final: out(x.finalChanges), cards: [] });
  assert.deepEqual(r.steps.filter(s => s.step === 'mana').map(s => s.class), ['cost', 'regeneration']);
  assert.equal(r.steps.at(-1).sustained, true);
  assert.equal(r.finalChanges.skills.add_groups[0].gems.length, 6);
});
