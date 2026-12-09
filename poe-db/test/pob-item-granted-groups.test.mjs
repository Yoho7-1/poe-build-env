// replace_items of an item that grants a skill: PoB re-creates the item-granted group at the end of the list without
// adjusting mainSocketGroup; the worker must keep the group in place and the main index on the same group.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runPob, newPob } from '../scripts/pob.mjs';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'poe-pob-granted-'));
test.after(() => fs.rmSync(temp, { recursive: true, force: true }));
const ring = name => `Rarity: RARE\n${name}\nPaua Ring\nImplicits: 0\n+20 to maximum Life\nGrants Level 10 Vulnerability Skill`;
const gems = [{ name: 'Fireball', level: 20 }, { name: 'Controlled Destruction', level: 20 }];

test('replacing an item with a granted skill keeps the main group and its supports', { timeout: 180000 }, () => {
  const xml = path.join(temp, 'base.xml');
  newPob({ className: 'Witch', level: 90, saveXml: xml, changes: {
    skills: { add_groups: [{ label: 'Main', main: true, gems }] },
    replace_items: [{ slot: 'Ring 1', text: ring('Loop One') }] } });
  const input = fs.readFileSync(xml);
  // Author main removed and re-added at the end, after the item-granted group (as design generation does).
  const changes = withRing => ({ skills: { remove_groups: [1], add_groups: [{ label: 'Main', main: true, gems }] },
    ...(withRing ? { replace_items: [{ slot: 'Ring 1', text: ring('Loop Two') }] } : {}) });
  const runs = [false, true].map(withRing => runPob({ input, scenario: 'sustained', changes: changes(withRing), full: true }));
  for (const r of runs) {
    assert.equal(r.error ?? null, null);
    const main = r.groups[r.selection.main_socket_group - 1];
    assert.equal(main.label, 'Main');
    assert.deepEqual(r.groups.map(g => (g.gems ?? []).map(x => x.name ?? x)[0]), ['Vulnerability', 'Fireball']);
    assert.ok((r.applied_supports ?? []).some(s => s.name === 'Controlled Destruction'));
    assert.ok(r.output.CombinedDPS > 0);
  }
  assert.equal(runs[1].edit_report?.item_group_restore?.main_socket_group_after, 2);
});
