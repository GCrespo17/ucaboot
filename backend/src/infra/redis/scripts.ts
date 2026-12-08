// Atomically deletes KEYS[1] only when its value matches ARGV[1].
// Used by RedisRoomLock (release only if owner token matches) and
// RedisRoomStateStore (delete host open-room pointer only if PIN matches).
export const DELETE_IF_MATCH_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;
