import { contributionMatch, existingRoomStages, familyKey } from './blockService.js';
import Block from './models/Block.js';
import { isLoggedInBlockCreator } from '../utils/block.js';
import { publiclyVisibleBlockMatch } from '../services/blockVisibility.js';
import { SUPPORTED_UI_LANGS } from '../services/localeContext.js';
import { resolvePostTranslation } from '../services/postTranslationResolver.js';
import { canonicalBlockPath } from '../utils/canonical.js';
import { roomExcerpt } from '../utils/markdownHelper.js';
import { isBlockTitleOnly } from '../utils/unfinished.js';
import { getRoomMetadataByIds } from './roomService.js';
import { roomContext } from '../services/roomPresentation.js';
import { writingCredits } from '../services/memberIdentity.js';

const SIZE = 10;
const queryOptions = { maxTimeMS: 5000 };

// Use a public concrete record as the tie-breaker. Never put group identifiers
// or an unbounded offset in the URL.
function boundary(raw) {
  const match = typeof raw === 'string' && /^(next|prev)-(\d{1,15})-([a-f0-9]{24})$/.exec(raw);
  return match ? { reverse: match[1] === 'prev', date: new Date(Number(match[2])), id: match[3] } : null;
}

export function writingOptions(query) {
  return {
    role: ['authored', 'collaborated'].includes(query.role) ? query.role : 'all',
    oldest: query.order === 'oldest',
    cursor: boundary(query.cursor)
  };
}

function pageStages(predicate, oldest, cursor) {
  const direction = (oldest ? 1 : -1) * (cursor?.reverse ? -1 : 1);
  const op = direction === 1 ? '$gt' : '$lt';
  return [
    { $match: { status: 'locked', ...predicate } },
    { $group: {
      _id: familyKey,
      newest: { $max: { date: '$createdAt', id: { $toString: '$_id' } } },
      ids: { $push: '$_id' }
    } },
    ...(cursor ? [{ $match: { $or: [
      { 'newest.date': { [op]: cursor.date } },
      { 'newest.date': cursor.date, 'newest.id': { [op]: cursor.id } }
    ] } }] : []),
    { $sort: { 'newest.date': direction, 'newest.id': direction } },
    { $limit: SIZE + 1 }
  ];
}

export async function profileWriting(subject, options, uiLang, t) {
  const { role, oldest, cursor } = options;
  const match = contributionMatch(subject);
  const eligible = publiclyVisibleBlockMatch({
    ...match.all, lang: { $in: SUPPORTED_UI_LANGS }, createdAt: { $type: 'date' },
    status: { $in: ['locked', 'in-progress'] }
  });
  // The initial match already requires participation. Partition that set
  // without retaining collaborator lists in the aggregation.
  const roles = { all: {}, authored: match.authored, collaborated: { $nor: [match.authored] } };
  const present = predicate => [{ $match: predicate }, { $limit: 1 }, { $project: { _id: 1 } }];
  const [result] = await Block.aggregate([
    { $match: eligible },
    { $project: {
      roomId: 1, groupId: 1, createdAt: 1, status: 1,
      userId: 1, creator: 1, authorshipState: 1
    } },
    ...existingRoomStages(),
    { $facet: {
      authored: present({ status: 'locked', ...match.authored }),
      collaborated: present({ status: 'locked', ...roles.collaborated }),
      working: present({ status: 'in-progress' }),
      page: pageStages(roles[role], oldest, cursor)
    } }
  ], queryOptions).exec();
  const { page } = result;
  const more = page.length > SIZE;
  const groups = page.slice(0, SIZE);
  if (cursor?.reverse) groups.reverse();
  const key = ({ newest }) => newest.date.getTime() + '-' + newest.id;
  const hasPrev = cursor?.reverse ? more : Boolean(cursor);
  const hasNext = cursor?.reverse || more;
  const info = {
    hasWorking: result.working.length > 0,
    roles: ['authored', 'collaborated'].filter(key => result[key].length),
    prev: groups.length && hasPrev ? 'prev-' + key(groups[0]) : null,
    next: groups.length && hasNext ? 'next-' + key(groups.at(-1)) : null
  };
  if (!groups.length) return { ...info, entries: [] };

  // Only fetch snippets for this page. Reapply visibility and role in case
  // participation or publication changed between reads.
  const editions = await Block.aggregate([
    { $match: { $and: [eligible, match[role], { status: 'locked', _id: { $in: groups.flatMap(g => g.ids) } }] } },
    { $project: {
      roomId: 1, groupId: 1, creator: 1, userId: 1, authorshipState: 1, title: 1,
      createdAt: 1, lang: 1, originalBlock: 1, sourceLanguage: 1,
      content: { $substrCP: ['$content', 0, 4096] },
      description: { $substrCP: ['$description', 0, 4096] }
    } }
  ], queryOptions).exec();
  const byId = new Map(editions.map(b => [String(b._id), b]));
  const families = groups.map(group => {
    const versions = group.ids.map(id => byId.get(String(id))).filter(Boolean);
    return { versions, block: resolvePostTranslation(versions, uiLang)?.record };
  }).filter(item => item.block);
  const selected = families.map(item => item.block);
  const [rooms, credits] = await Promise.all([
    getRoomMetadataByIds(selected.map(b => b.roomId), uiLang),
    writingCredits(selected, t)
  ]);
  const languages = new Intl.DisplayNames([uiLang], { type: 'language' });
  const entries = families.flatMap(({ block, versions }, i) => {
    const room = rooms[block.roomId];
    if (!room) return [];
    const { topicKey, illustrated } = roomContext(room, []);
    const text = block.description?.trim() || block.content;
    return [{
      title: block.title, href: canonicalBlockPath(block), createdAt: block.createdAt,
      lang: block.lang, language: languages.of(block.lang),
      room: { id: block.roomId, name: room.displayName || room.name || block.roomId, topicKey, illustrated },
      excerpt: isBlockTitleOnly(block) ? '' : roomExcerpt(text, 180).excerptParts.map(p => p.text).join(''),
      collaborator: isLoggedInBlockCreator(subject, block) ? null : credits[i].author,
      original: credits[i].original,
      editions: versions.filter(b => b.lang !== block.lang).map(b => ({
        lang: b.lang, language: languages.of(b.lang), href: canonicalBlockPath(b)
      }))
    }];
  });
  return { ...info, entries };
}
