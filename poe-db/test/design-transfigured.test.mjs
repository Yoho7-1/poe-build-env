import test from 'node:test';
import assert from 'node:assert/strict';
import { requestedSkill, transfiguredVariants, loadGems } from '../scripts/design-generate.mjs';

test('the requested gem is matched exactly; its transfigured variants are tried on the finished build', () => {
  const gems = [...loadGems().values()], byName = n => gems.find(g => g.name === n && !g.is_support);
  assert.equal(requestedSkill(byName('Cyclone of Tumult'), { skill: 'Cyclone' }), false);
  assert.equal(requestedSkill(byName('Cyclone'), { skill: 'cyclone' }), true);
  assert.deepEqual(transfiguredVariants(gems, byName('Cyclone'), { skill: 'Cyclone' }).map(g => g.name), ['Cyclone of Tumult']);
  assert.deepEqual(transfiguredVariants(gems, byName('Essence Drain'), {}).map(g => g.name).sort(), ['Essence Drain of Desperation', 'Essence Drain of Wickedness']);
  assert.deepEqual(transfiguredVariants(gems, byName('Cyclone'), { transfigured: false }), []);
  assert.deepEqual(transfiguredVariants(gems, byName('Cyclone of Tumult'), {}), []); // a requested variant is exact
});
