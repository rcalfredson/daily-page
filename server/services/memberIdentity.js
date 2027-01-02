import { Types } from 'mongoose';
import { existingRoomStages } from '../db/blockService.js';
import User from '../db/models/User.js';
import Block from '../db/models/Block.js';
import { publiclyVisibleBlockMatch } from './blockVisibility.js';
import { canonicalBlockPath } from '../utils/canonical.js';

const validId = value => /^[0-9a-f]{24}$/i.test(String(value));
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function avatarUrl(value) {
  if (typeof value !== 'string' || value === '/assets/img/default-pic.png') return null;
  if (/^\/assets\/img\/[\w-]+\.(png|jpe?g|webp)$/i.test(value)) return value;
  const { S3_BUCKET_NAME: bucket, AWS_REGION: region } = process.env;
  if (!bucket || !region) return null;
  try {
    const url = new URL(value);
    if (url.origin === `https://${bucket}.s3.${region}.amazonaws.com` &&
        !url.username && !url.password && url.pathname.startsWith('/profile-pics/')) return url.href;
  } catch { /* Legacy or malformed URL. Use the initial. */ }
  return null;
}

export function memberIdentity({ username, profilePic }) {
  const first = graphemes.segment(username.trim())[Symbol.iterator]().next().value?.segment;
  return {
    displayName: username,
    initial: first?.toUpperCase() || '•',
    avatarUrl: avatarUrl(profilePic),
    profilePath: '/users/' + encodeURIComponent(username)
  };
}

function kind(block) {
  if (block.authorshipState === 'deleted-author') return 'deleted';
  if (block.authorshipState === 'anonymous' || block.creator === 'anonymous') return 'anonymous';
  if (block.authorshipState && block.authorshipState !== 'live') return 'deleted';
  return 'live';
}

// Resolve only the displayed rows. An old creator string must never attach a
// missing ID to a later account using the same handle.
export async function writingCredits(blocks, t) {
  const sourceIds = [...new Set(blocks.map(b => b.originalBlock).filter(validId))];
  const sources = sourceIds.length
    ? await Block.aggregate([
      { $match: publiclyVisibleBlockMatch({
        _id: { $in: sourceIds.map(id => new Types.ObjectId(id)) }, status: 'locked'
      }) },
      { $project: { roomId: 1, groupId: 1, creator: 1, userId: 1, authorshipState: 1 } },
      ...existingRoomStages()
    ], { maxTimeMS: 5000 }).exec()
    : [];
  const originals = new Map(sources.map(b => [String(b._id), b]));
  const live = [...blocks, ...sources].filter(b => kind(b) === 'live');
  const ids = [...new Set(live.map(b => b.userId).filter(validId))];
  const names = [...new Set(live.filter(b => !b.userId && b.creator).map(b => b.creator))];
  const users = ids.length || names.length
    ? await User.find({ $or: [{ _id: { $in: ids } }, { username: { $in: names } }] })
      .select('_id username profilePic').lean()
    : [];
  const byId = new Map(users.map(u => [String(u._id), u]));
  const byName = new Map(users.map(u => [u.username, u]));

  function identity(block) {
    if (kind(block) === 'deleted') return { displayName: t('layout.deletedAuthor') };
    if (kind(block) === 'anonymous') {
      return { displayName: t('layout.anonymousAuthor'), profilePath: '/users/anonymous' };
    }
    const user = block.userId ? byId.get(String(block.userId)) : byName.get(block.creator);
    if (user) return memberIdentity(user);
    return { displayName: t('layout.anonymousAuthor') };
  }

  return blocks.map(block => {
    const source = originals.get(String(block.originalBlock));
    const original = source?.roomId && source.groupId && source.groupId === block.groupId
      ? { author: identity(source), href: canonicalBlockPath(source) } : null;
    return { author: identity(block), original };
  });
}
