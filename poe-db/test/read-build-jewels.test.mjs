import test from 'node:test';
import assert from 'node:assert/strict';
import {readBuild} from '../scripts/analysis-candidates.mjs';

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
<Build level="90" className="Witch" ascendClassName="Elementalist" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="3_30" nodes="1,26725,54127"><Sockets>
<Socket nodeId="26725" itemId="2"/><Socket nodeId="54127" itemId="0"/>
</Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true"><Gem nameSpec="Fireball" level="20" quality="0" enabled="true"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">Rarity: RARE
Doom Gyre
Sapphire Ring</Item><Item id="2">Rarity: RARE
Storm Eye
Cobalt Jewel</Item><ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet></Items>
</PathOfBuilding>`;

test('readBuild reads tree jewels from Spec > Sockets and skips empty sockets', () => {
  const b = readBuild(null, xml);
  assert.deepEqual([...b.jewels.keys()], [26725]);
  assert.match(b.jewels.get(26725), /Cobalt Jewel/);
  assert.equal(b.jewel_item_ids.get(26725), '2');
  assert.equal(b.jewel_item_ids.has(54127), false);
});
