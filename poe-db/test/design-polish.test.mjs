import test from 'node:test';
import assert from 'node:assert/strict';
import { detached, branches, planExchanges, exchangeValue } from '../scripts/design-polish.mjs';
import { clusterUsable } from '../scripts/design-cluster.mjs';
import { withQuality } from '../scripts/design-uniques.mjs';

// start 1 - 2 - 3(notable) and 2 - 4 - 5(notable, mastery 9); free: 3 - 6 - 7(notable)
const node = (id, type, links, group = id) => [id, { id, type, links: new Set(links), group }];
const t = { nodes: new Map([node(1, 'class_start', [2]), node(2, 'normal', [1, 3, 4]), node(3, 'notable', [2, 6]), node(4, 'normal', [2, 5]),
  node(5, 'notable', [4, 9], 50), node(6, 'normal', [3, 7]), node(7, 'notable', [6]), node(9, 'mastery', [5], 50)]) };
const live = new Set([2, 3, 4, 5]), masteries = [{ node: 9, effect: 1 }];

test('a branch takes everything behind it and the mastery of its group', () => {
  assert.deepEqual(detached(t, 1, new Set([3, 5])), [3, 5]);
  const b = branches(t, 1, live, masteries, new Set());
  assert.deepEqual(b.find(x => x.nodes.join() === '4,5'), { nodes: [4, 5], masteries: [9], points: 3 });
  assert.ok(!branches(t, 1, live, masteries, new Set([5])).some(x => x.nodes.includes(5)), 'protected nodes stay');
});
test('an exchange keeps the point total and the tree connected', () => {
  const removes = branches(t, 1, live, masteries, new Set()).map(b => ({ ...b, gain: b.nodes.includes(3) ? -30 : -1 }));
  const [s] = planExchanges({ t, start: 1, live, adds: [{ nodes: [6, 7], points: 2, gain: 20 }], removes });
  assert.ok(s.nodes.has(7) && s.nodes.has(3) && !s.nodes.has(5));
  assert.ok(s.nodes.size <= live.size); assert.deepEqual(detached(t, 1, s.nodes), []);
});
test('a losing exchange is not made', () => {
  const removes = branches(t, 1, live, masteries, new Set()).map(b => ({ ...b, gain: -50 }));
  assert.equal(planExchanges({ t, start: 1, live, adds: [{ nodes: [6, 7], points: 2, gain: 20 }], removes }).length, 0);
});
test('cluster passives limited to another weapon setup are not offered', () => {
  assert.equal(clusterUsable(['12% increased Attack Damage while holding a Shield'], 'Two Hand Axe', false), false);
  assert.equal(clusterUsable(['12% increased Attack Damage while Dual Wielding'], 'Bow', false), false);
  assert.equal(clusterUsable(['12% increased Damage with Bows'], 'Bow', false), true);
  assert.equal(clusterUsable(['10% increased Area Damage'], 'Bow', false), true);
});
test('a unique gets 20% quality once', () => {
  assert.match(withQuality('Rarity: UNIQUE\nX\nY\nImplicits: 0'), /Quality: 20\nImplicits: 0/);
  assert.equal(withQuality('Quality: 30\nImplicits: 0'), 'Quality: 30\nImplicits: 0');
});
test('an exchange may leave mana to the last repair but not an unpayable skill', () => {
  const v = { dps: 100, ehp: 100, ms: 1, sustain: 5, life: null, payable: true, unmet: 0 };
  assert.equal(exchangeValue({ ...v, dps: 140, sustain: -5 }, v).taken, true);
  assert.equal(exchangeValue({ ...v, dps: 108, sustain: -5 }, v).taken, false);
  assert.equal(exchangeValue({ ...v, dps: 140, payable: false }, v).taken, false);
});
