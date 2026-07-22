const SPECIAL_MUTATING_CHANNELS = new Set([
  'resourceTxn:create',
  'sessions:equipmentSave',
  'sessions:saveShootingConfig',
  'sessions:syncAthleteShooting',
  'sessions:finalizeInventory',
  'sessions:reopenInventory',
  'planFiles:add',
  'planFiles:delete',
  'teams:setCaptain',
  'teams:addMember',
  'teams:removeMember',
  'teams:duplicate',
  'teams:createSession',
  'teams:updateSession',
  'teams:createWithContent',
  'selectionPool:addAthletes',
  'selectionExamParticipants:addAthletes',
  'selectionExamParticipants:remove',
  'selectionExams:createForContent',
  'selectionExams:createWithParticipants',
]);

export function isPersistedMutation(channel: string): boolean {
  return /:(create|update|delete|save|link|unlink)$/.test(channel) || SPECIAL_MUTATING_CHANNELS.has(channel);
}
