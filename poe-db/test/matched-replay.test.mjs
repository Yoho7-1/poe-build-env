import test from 'node:test';
import assert from 'node:assert/strict';
import { supportRelevance } from '../scripts/matched-replay.mjs';
test('support review distinguishes measurable damage from conditional utility and missing metrics',()=>{
 assert.equal(supportRelevance({CombinedDPS:100},{CombinedDPS:70}).loss_percent,30);
 assert.equal(supportRelevance({CombinedDPS:100},{CombinedDPS:100}).status,'utility_condition_or_unmodelled_review');
 assert.equal(supportRelevance({CombinedDPS:100},{CombinedDPS:110}).status,'utility_condition_or_unmodelled_review');
 assert.equal(supportRelevance({},{}).status,'unknown');
});
