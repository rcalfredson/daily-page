// Historical reads include every ID. Missing lifecycle fields mean active for legacy rooms.
export const activeRooms = Object.freeze({ archived: Object.freeze({ $ne: true }) });

export function isActiveRoom(room) {
  return Boolean(room && room.archived !== true);
}
