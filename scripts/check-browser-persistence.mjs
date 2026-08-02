import assert from 'node:assert/strict';

import { isPersistedMutation } from '../src/renderer/src/lib/persistence-channels.ts';

const selectionMutations = [
  'selectionPool:addAthletes',
  'selectionPool:delete',
  'selectionExams:createForContent',
  'selectionExams:createWithParticipants',
  'selectionExams:update',
  'selectionExams:delete',
  'selectionExamParticipants:addAthletes',
  'selectionExamParticipants:update',
  'selectionExamParticipants:remove',
];

for (const channel of selectionMutations) {
  assert.equal(isPersistedMutation(channel), true, `${channel} must persist before reload`);
}

assert.equal(isPersistedMutation('selectionPool:listDetailed'), false);
assert.equal(isPersistedMutation('selectionExams:getDetail'), false);
assert.equal(isPersistedMutation('analytics:alertSettings:update'), true);
assert.equal(isPersistedMutation('analytics:alertSettings:get'), false);
assert.equal(isPersistedMutation('sessionRecords:saveBatch'), true);
assert.equal(isPersistedMutation('sessionRecords:listBySession'), false);
assert.equal(isPersistedMutation('athleteTags:create'), true);
assert.equal(isPersistedMutation('athleteTags:update'), true);
assert.equal(isPersistedMutation('athleteTags:archive'), true);
assert.equal(isPersistedMutation('athleteTags:list'), false);
assert.equal(isPersistedMutation('athleteTags:summary'), false);

console.log('Browser persistence channel check passed');
