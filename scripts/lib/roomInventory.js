import { isDeepStrictEqual } from 'node:util';

// Native driver only. Never import the application or initialize Mongoose for a preview.
const collectionName = 'room-metadata';

export async function inspectRooms(db, session) {
  const options = { session, maxTimeMS: 30000 };
  const rooms = await db.collection(collectionName).find({}, options).sort({ _id: 1 }).toArray();
  const dependencies = Object.create(null);
  const count = async (collection, key, pipeline) => {
    for (const row of await db.collection(collection).aggregate(pipeline, options).toArray()) {
      if (!row._id) throw new Error('Unidentified reference in ' + collection);
      const refs = dependencies[row._id] ??= {};
      refs[key] = row.n;
      if (row.writing) refs.writing = row.writing;
    }
  };
  const group = field => ({ $group: { _id: '$' + field, n: { $sum: 1 } } });
  await count('blocks', 'blocks', [group('roomId')]); // Every language, status and visibility.
  await count('users', 'stars', [{ $unwind: '$starredRooms' }, group('starredRooms')]);
  await count('quests', 'quests', [
    { $project: { rooms: { $setUnion: [{ $ifNull: ['$allowedRoomIds', []] }, ['$defaultRoomId']] } } },
    { $unwind: '$rooms' }, group('rooms')
  ]);
  await count('session-data', 'sessions', [{ $match: { roomId: { $exists: true } } }, group('roomId')]);
  await count('pages', 'pages', [{
    $group: {
      _id: '$room', n: { $sum: 1 },
      writing: { $sum: { $cond: [{ $regexMatch: {
        input: { $ifNull: ['$content', ''] }, regex: '^(?:[\\s\\x{00a0}\\x{feff}]*|\\x{200b})$'
      } }, 0, 1] } }
    }
  }]);
  for (const collection of ['blocks', 'pages']) {
    await count(collection, collection + 'Links', [
      { $project: { paths: { $regexFindAll: {
        input: { $ifNull: ['$content', ''] }, regex: '/rooms/([a-zA-Z0-9-]+)'
      } } } },
      { $unwind: '$paths' },
      { $group: { _id: { $first: '$paths.captures' }, n: { $sum: 1 } } }
    ]);
  }
  for (const refs of Object.values(dependencies)) refs.links = (refs.blocksLinks || 0) + (refs.pagesLinks || 0);
  return { rooms, dependencies };
}

export async function writeChanges(db, session, changes) {
  const collection = db.collection(collectionName);
  for (const { id, before, after } of changes) {
    if (!before) {
      await collection.insertOne(after, { session });
      continue;
    }
    const fields = Object.fromEntries(Object.entries(after)
      .filter(([key, value]) => key !== '_id' && !isDeepStrictEqual(value, before[key])));
    const remove = Object.keys(before).filter(key => !(key in after));
    const patch = Object.keys(fields).length ? { $set: fields } : {};
    if (remove.length) patch.$unset = Object.fromEntries(remove.map(key => [key, '']));
    // The transaction first re-reads the reviewed snapshot. Concurrent edits to these
    // documents conflict at commit. Cross-collection writers must be drained separately.
    const result = await collection.updateOne({ _id: id }, patch, { session });
    if (result.matchedCount !== 1) throw new Error('Concurrent room change: ' + id);
  }
}
