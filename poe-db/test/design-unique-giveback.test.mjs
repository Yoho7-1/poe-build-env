import test from 'node:test';
import assert from 'node:assert/strict';
import { giveBackUnique, pickGiveBack, reprobeList, MANA_REPROBE } from '../scripts/design-mana.mjs';

const changes = (amulet = 'Allocates Whispers of Doom') => ({ replace_items: [{ slot: 'Ring 1', text: 'Rarity: UNIQUE\nAnathema\nMoonstone Ring' }, { slot: 'Amulet', text: `Rarity: RARE\nX\nOnyx Amulet\nImplicits: 1\n{crafted}${amulet}` }],
  skills: { add_groups: [{ main: true, gems: [{ name: 'Fireball' }, { name: 'Added' }] }, { gems: [{ name: 'Enfeeble' }] }, { gems: [{ name: 'Despair' }] }] } });
const u = { name: 'Anathema', slot: 'Ring 1', curses: ['Despair'] }, kit = { slot: 'Ring 1', text: 'Rarity: RARE\nKit\nMoonstone Ring' };
const names = c => c.skills.add_groups.map(g => g.gems[0].name);

test('giving a unique back removes the curses its limit paid for, and the package curse gets its anoint back', () => {
  const c = giveBackUnique(changes(), u, kit, { curse_package: 'Enfeeble' });
  assert.match(c.replace_items[0].text, /Kit/);
  assert.deepEqual(names(c), ['Fireball', 'Enfeeble']);
  const back = giveBackUnique(changes('Allocates Corruption'), u, kit, { curse_package: 'Enfeeble' });
  assert.deepEqual(names(back), ['Fireball', 'Enfeeble']);
  assert.match(back.replace_items[1].text, /Allocates Whispers of Doom/);
});
test('a slot changed since, a two-handed unique or no kit item give nothing back; a unique amulet keeps the anoint', () => {
  assert.equal(giveBackUnique(changes(), { ...u, name: 'Nimis' }, kit), null);
  assert.equal(giveBackUnique(changes(), { ...u, twoHanded: true }, kit), null);
  assert.equal(giveBackUnique(changes(), u, undefined), null);
  const c = { ...changes(), replace_items: [{ slot: 'Amulet', text: 'Rarity: UNIQUE\nGem Amulet\nOnyx Amulet\nImplicits: 2\n{crafted}Allocates Corruption\n+10 to all Attributes' }] };
  assert.match(giveBackUnique(c, { name: 'Gem Amulet', slot: 'Amulet', curses: [] }, { slot: 'Amulet', text: 'Rarity: RARE\nKit\nOnyx Amulet\nImplicits: 1\n+10 to all Attributes' }).replace_items[0].text, /Kit[\s\S]*Allocates Corruption/);
});
test('an unpayable set gives back the cheapest payable unique, else the one closing most of the gap, else none', () => {
  const x = (name, sustain, total) => ({ name, sustain, gain: { total } });
  assert.equal(pickGiveBack([x('a', 5, -20), x('b', 1, -8), x('c', -1, 0)], -50).name, 'b');
  assert.equal(pickGiveBack([x('a', -20, -20), x('b', -40, -2)], -50).name, 'a');
  assert.equal(pickGiveBack([x('a', -45, 0)], -50), null);
});
test('later mana rounds probe the strongest measures of the former round and any new one', () => {
  const list = ['a', 'b', 'new'].map(key => ({ key }));
  assert.deepEqual(reprobeList(list, undefined).length, 3);
  assert.deepEqual(reprobeList(list, new Map([['a', 0], ['b', MANA_REPROBE]])).map(x => x.key), ['a', 'new']);
});
