import test from 'node:test';
import assert from 'node:assert/strict';
import { asciiLabel, trimTreeLeaves, reservingGroups } from '../scripts/design-seed.mjs';

test('asciiLabel keeps printable ASCII, maps arrows, drops the rest, caps at 100', () => {
  assert.equal(asciiLabel('Auras'), 'Auras');
  assert.equal(asciiLabel('Tree 3.29 → 3.30'), 'Tree 3.29 -> 3.30');
  assert.equal(asciiLabel('Ауры'), undefined);
  assert.equal(asciiLabel('Ауры Grace'), 'Grace');
  assert.equal(asciiLabel(''), undefined);
  assert.equal(asciiLabel(null), undefined);
  assert.equal(asciiLabel('x'.repeat(150)).length, 100);
  assert.match(asciiLabel('a\tbéc'), /^[\x20-\x7E]+$/);
});

// start(1) - 2 - 3(notable) - 4 - 5(normal leaf); 3 - 6(keystone leaf); 2 - 7(normal leaf); mastery 8 in group of notable 3
function tree() {
  const nodes = new Map();
  const add = (id, type, group = id) => nodes.set(id, { id, name: `N${id}`, type, group, ascendancy: null, links: new Set() });
  add(1, 'class_start'); add(2, 'normal'); add(3, 'notable', 30); add(4, 'normal'); add(5, 'normal'); add(6, 'keystone'); add(7, 'normal'); add(8, 'mastery', 30);
  add(9, 'notable'); nodes.get(9).ascendancy = 'Raider';
  const link = (a, b) => { nodes.get(a).links.add(b); nodes.get(b).links.add(a); };
  link(1, 2); link(2, 3); link(3, 4); link(4, 5); link(3, 6); link(2, 7);
  return { nodes };
}

test('trimTreeLeaves removes small leaves first and never cuts a path', () => {
  const t = tree();
  const all = new Set([2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(trimTreeLeaves(t, all, 2, { start: 1 }).map(n => n.id), [5, 4]);
  // 4 becomes a leaf after 5; 2/3 stay on the path to the keystone
  assert.deepEqual(trimTreeLeaves(t, all, 3, { start: 1 }).map(n => n.id), [5, 4, 7]);
  // the notable that carries the only mastery of its group stays; mastery goes before the keystone
  assert.deepEqual(trimTreeLeaves(t, all, 4, { start: 1 }).map(n => n.id), [5, 4, 7, 8]);
  // ascendancy nodes and kept nodes are never removed; stops when nothing is removable
  const r = trimTreeLeaves(t, all, 20, { start: 1, keep: new Set([6]) }).map(n => n.id);
  assert.ok(!r.includes(9) && !r.includes(6) && !r.includes(2));
});

test('trimTreeLeaves treats the class start as a neighbour even when it is not in the allocation', () => {
  const t = tree();
  // node 2 neighbours start and 3: removing it would disconnect 3
  const r = trimTreeLeaves(t, new Set([2, 3]), 1, { start: 1 }).map(n => n.id);
  assert.deepEqual(r, [3]);
});

test('reservingGroups lists non-main reserving groups, last first', () => {
  const gems = new Map([
    [1, { name: 'Grace', types: ['Aura', 'HasReservation'], is_support: false }],
    [2, { name: 'Leap Slam', types: ['Movement'], is_support: false }],
    [3, { name: 'Blasphemy', is_support: true, support_gem: { added_types: ['HasReservation'] } }],
    [4, { name: 'Despair', types: ['Curse'], is_support: false }],
    [5, { name: 'Fireball', types: ['Spell'], is_support: false }],
  ]);
  const groups = [
    { main: true, gems: [{ name: 'Fireball' }] },
    { gems: [{ name: 'Grace' }] },
    { gems: [{ name: 'Leap Slam' }] },
    { gems: [{ name: 'Despair' }, { name: 'Blasphemy' }] },
  ];
  assert.deepEqual(reservingGroups(groups, gems), [3, 1]);
});
