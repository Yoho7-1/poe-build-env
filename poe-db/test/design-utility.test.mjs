import test from 'node:test';
import assert from 'node:assert/strict';
import { utilityKind, freeSockets, placeFor, movementSkill, utilityVerdict } from '../scripts/design-utility.mjs';

const gem = (name, types, extra = {}) => ({ id: name, name, types, tags: [], is_support: false, pob_known: true, eligibility: 'released_in_client', ...extra });
test('utility: role of a gem beside the main skill', () => {
  assert.equal(utilityKind(gem('Grace', ['Aura', 'HasReservation'])), 'reservation');
  assert.equal(utilityKind(gem('Despair', ['Hex', 'AppliesCurse'])), 'curse');
  assert.equal(utilityKind(gem('Assassin', ['Mark'])), 'curse'); // one curse limit: a mark and a hex exclude each other
  assert.equal(utilityKind(gem('Steelskin', ['Guard'])), 'guard');
  assert.equal(utilityKind(gem('Fireball', ['Spell'])), null);
  assert.equal(utilityKind(gem('Vaal Grace', ['Aura', 'HasReservation', 'Vaal'])), null);
  assert.equal(utilityKind(gem('Blasphemy', ['HasReservation'], { is_support: true })), null);
  // Offensive layer of attack builds: warcries (exert) and self buffs without reservation.
  assert.equal(utilityKind(gem("General's Cry", ['Buff', 'Area', 'Duration', 'Warcry', 'Cooldown'])), 'warcry');
  assert.equal(utilityKind(gem('Blood Rage', ['Spell', 'Buff', 'Duration', 'Instant', 'Physical', 'Cooldown'])), 'buff');
  assert.equal(utilityKind(gem('Righteous Fire', ['Spell', 'Buff', 'Instant', 'Cooldown', 'CausesBurning'])), null);
  assert.equal(utilityKind(gem('Withering Step', ['Travel', 'Buff', 'Instant', 'Cooldown', 'Blink'])), null);
  assert.equal(utilityKind(gem('Convocation', ['Spell', 'Buff', 'Instant', 'Cooldown', 'Minion'])), null);
});
test('utility: groups go only into free sockets', () => {
  const c = { replace_items: ['Gloves', 'Boots', 'Helmet'].map(slot => ({ slot, text: slot })), skills: { add_groups: [{ slot: 'Gloves', gems: [1, 2, 3] }, { slot: 'Boots', gems: [1, 2, 3, 4] }] } };
  const free = freeSockets(c, () => null);
  assert.deepEqual(free, { Gloves: 1, Boots: 0, Helmet: 4, 'Weapon 2': 0, 'Weapon 1': 0 });
  assert.equal(placeFor(free, 1), 'Gloves'); assert.equal(placeFor(free, 2), 'Helmet'); assert.equal(placeFor(free, 5), null);
});
test('utility: movement skill follows the corpus among usable gems', () => {
  const gems = [gem('Frostblink', ['Blink']), gem('Flame Dash', ['Blink', 'Travel']), gem('Leap Slam', ['Travel'], { weapon_restrictions: ['Two Hand Mace'] }), gem('Shield Charge', ['Travel', 'RequiresShield'], { weapon_restrictions: ['Shield'] })];
  const hints = { utility: [{ name: 'Shield Charge', share: 0.6 }, { name: 'Leap Slam', share: 0.5 }, { name: 'Flame Dash', share: 0.2 }] };
  assert.equal(movementSkill(gems, hints, { weaponClass: 'Two Hand Mace' }).g.name, 'Leap Slam');
  assert.equal(movementSkill(gems, hints, { shield: true }).g.name, 'Shield Charge');
  assert.equal(movementSkill(gems, hints).g.name, 'Flame Dash');
  assert.equal(movementSkill(gems, null).g.name, 'Frostblink');
});
test('utility: a gem never breaks mana, life reservation or attributes', () => {
  const v = (dps, sustain = 5, unmet = 0) => ({ dps, ehp: 100, ms: 1, sustain, unmet });
  assert.equal(utilityVerdict(v(100), v(110)).ok, true);
  assert.equal(utilityVerdict(v(100), v(100.5)).ok, false);
  assert.equal(utilityVerdict(v(100), v(150, -2)).ok, false);
  assert.equal(utilityVerdict(v(100, -90), v(150, -90)).ok, true); // an existing deficit is not made worse
  assert.equal(utilityVerdict(v(100, -90), v(150, -95)).ok, false);
  assert.equal(utilityVerdict(v(100), v(150, 5, 1)).ok, false);
  assert.equal(utilityVerdict(v(100), v(150), { payable: false }).ok, false);
  assert.equal(utilityVerdict(v(100), v(150), { life: 0 }).ok, false);
});
test('utility: reservation packages pair a refused aura with a reservation source', async () => {
  const U = await import('../scripts/design-utility.mjs');
  assert.equal(U.RESERVE_ENABLER, 'Enlighten');
  assert.equal(typeof U.probeReservePackages, 'function');
  assert.ok(U.RESERVE_NODES.includes('Sovereignty') && U.RESERVE_NODES.includes('Charisma'));
  assert.equal(U.utilityVerdict({ dps: 1, ehp: 1, ms: 1, sustain: 1, life: null, unmet: 0 }, { dps: 2, ehp: 1, ms: 1, sustain: 1, life: null, unmet: 0 }, { payable: false }).guard, U.RESERVATION_GUARD);
});
test('utility: the Whispers of Doom anoint of the curse package is recognised for later layers', async () => {
  const { carriesCurseSlot } = await import('../scripts/design-layers.mjs');
  assert.equal(carriesCurseSlot('Onyx Amulet\nImplicits: 2\n{crafted}Allocates Whispers of Doom\n+10 to all Attributes'), true);
  assert.equal(carriesCurseSlot('Onyx Amulet\nImplicits: 2\n{crafted}Allocates Testudo'), false);
});

test('an item that raises the curse limit opens slots only for curses the build lacks', async () => {
  const { freeCurseSlots, fillCurseSlots } = await import('../scripts/design-utility.mjs');
  const hex = (id, name) => [id, { id, name, types: ['Spell', 'Hex', 'AppliesCurse'], tags: [], is_support: false, pob_known: true, eligibility: 'released_in_client' }];
  const gems = new Map([hex('a', 'Flammability'), hex('b', 'Despair'), hex('c', 'Enfeeble')]), byName = new Map([...gems.values()].map(g => [g.name, g]));
  const changes = { replace_items: ['Helmet', 'Gloves', 'Boots'].map(slot => ({ slot, text: 'Rarity: RARE\nX\nHubris Circlet\nSockets: B-B-B-B' })), skills: { add_groups: [{ label: 'Curse', slot: 'Helmet', gems: [{ name: 'Flammability' }] }] } };
  assert.equal(freeCurseSlots(3, changes, byName), 2);
  assert.equal(freeCurseSlots(1, changes, byName), 0);
  const out = dps => ({ output: { CombinedDPS: dps, TotalDPS: dps, TotalEHP: 1000, LifeUnreserved: 10 } });
  const ctx = { gemSpec: g => ({ name: g.name }), batch: (f, list) => new Map(list.map(c => [c, out(100 + 50 * c.skills.add_groups.filter(g => g.gems[0].name === 'Despair').length)])) };
  const budget = { left: () => 10, take() {} };
  const r = fillCurseSlots({ ctx, file: 'x', run: out(100), limit: 2, changes, row: {}, request: {}, gems, budget });
  assert.deepEqual(r.taken.map(t => t.gem), ['Despair']); // one free slot: the curse without a gain is left out
  assert.equal(fillCurseSlots({ ctx, file: 'x', run: out(100), limit: 1, changes, row: {}, request: {}, gems, budget }).taken.length, 0);
});
