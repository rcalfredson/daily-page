import catalog from '../../config/rooms/m1e/en.json' with { type: 'json' };
import { prepareRoomPicker } from '../db/roomService.js';

// M1E stores the English topic as the base field. Never key fragments or copy
// by a localized display label, array position or a separately maintained ID list.
const topicKeys = new Map(Object.entries(catalog.topics).map(([key, label]) => [label, key]));

export function roomDirectory(topics, starredIds = [], recentIds = []) {
  const { groups } = prepareRoomPicker(topics);
  const choices = new Map();
  for (const [index, group] of groups.entries()) {
    group.key = topicKeys.get(topics[index].rooms[0]?.topic) || group.rooms[0]?.id;
    for (const room of group.rooms) choices.set(room.id, room);
  }
  const active = ids => [...new Set(ids)].map(id => choices.get(id)).filter(Boolean);
  return {
    groups,
    starred: active(starredIds).slice(0, 3),
    recent: active(recentIds).slice(0, 5)
  };
}

export function roomContext(room, topics) {
  const topicKey = topicKeys.get(room.topic);
  const group = topics.find(g => g.rooms.some(r => r._id === room._id));
  const related = (group?.rooms || [])
    .filter(r => r._id !== room._id && !r.archived)
    .slice(0, 3);
  return { topicKey, related, illustrated: !room.archived && Object.hasOwn(catalog.rooms, room._id) };
}
