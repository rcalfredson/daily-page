import Block from '../db/models/Block.js';
import { getPinnedHomeBlocks } from '../db/blockService.js';
import * as cache from './cache.js';
import {
  getHomeDiscoveryCandidates,
  homeDiscoveryDateKey,
  rankHomeFeedCandidates
} from './homeDiscovery.js';
import { markdownToPlainText } from '../utils/markdownHelper.js';
import { toBlockPreviewDTO } from '../utils/block.js';

export const HOME_ACTIVITY_WINDOW_DAYS = 7;
export const HOME_ACTIVITY_MINIMUM = 4;
export const HOME_EXACT_POST_LIMIT = 20;
export const HOME_FEED_PREVIEW_CHARS = 450;

export function toHomeFeedPreviewDTO(block, { userId = null } = {}) {
  return toBlockPreviewDTO(block, {
    userId,
    previewChars: HOME_FEED_PREVIEW_CHARS
  });
}

export async function getHomeFeedPosts({ preferredLang = 'en', fallbackLimit = 6, now = new Date() } = {}) {
  const dateKey = homeDiscoveryDateKey(now);
  return cache.get(
    `home-feed-${preferredLang}-${fallbackLimit}-${dateKey}`,
    async () => {
      const [pinned, candidates] = await Promise.all([
        getPinnedHomeBlocks({ preferredLang }),
        getHomeDiscoveryCandidates({ preferredLang })
      ]);
      const pinnedGroups = new Set(pinned.map(post => String(post.groupId || post._id)));
      const available = candidates.filter(post => !pinnedGroups.has(String(post.groupId || post._id)));

      // Reserve capacity for each language lane before ranking and loading previews.
      const isSourceFallback = post => post.selection?.isSourceFallback
        ?? ((post.lang || 'en') !== preferredLang);
      const exactPins = pinned.filter(post => !isSourceFallback(post));
      const fallbackPins = pinned.filter(isSourceFallback);
      const exact = rankHomeFeedCandidates(available.filter(post => !isSourceFallback(post)), {
        limit: HOME_EXACT_POST_LIMIT - exactPins.length,
        pinned: exactPins,
        now
      });
      const fallbacks = rankHomeFeedCandidates(available.filter(isSourceFallback), {
        limit: fallbackLimit - fallbackPins.length,
        pinned: fallbackPins,
        now
      });

      const ids = [...exact, ...fallbacks].map(post => post._id);
      const posts = ids.length
        ? await Block.find({ _id: { $in: ids }, visibility: 'public', status: 'locked' }).lean().exec()
        : [];
      const postsById = new Map(posts.map(post => [String(post._id), post]));
      const ordered = [...pinned, ...ids.map(id => postsById.get(String(id))).filter(Boolean)];

      return partitionHomePostsByLocale(ordered, { fallbackLimit, isSourceFallback });
    },
    [],
    { ttlMs: 60_000, jitterMs: 10_000, staleTtlMs: 30 * 60_000 }
  );
}

export function getHomeTrendingTagsOptions(preferredLang) {
  return { limit: 10, sortBy: 'totalBlocks', preferredLang };
}

export function getHomeActivitySince(now = new Date()) {
  return new Date(now.getTime() - (HOME_ACTIVITY_WINDOW_DAYS * 24 * 60 * 60 * 1000));
}

export function getHomeActivityVisibility({ comments = [], reactions = [] } = {}) {
  return {
    showRecentComments: comments.length >= HOME_ACTIVITY_MINIMUM,
    showRecentReactions: reactions.length >= HOME_ACTIVITY_MINIMUM
  };
}

export function partitionHomePostsByLocale(blocks, {
  exactLimit = HOME_EXACT_POST_LIMIT,
  fallbackLimit = 6,
  isSourceFallback = block => block.selection?.isSourceFallback
} = {}) {
  const exact = [];
  const sourceFallbacks = [];
  const seenGroups = new Set();

  for (const block of blocks || []) {
    const familyKey = String(block?.groupId || block?._id || '');
    if (!familyKey || seenGroups.has(familyKey)) continue;
    seenGroups.add(familyKey);
    if (isSourceFallback(block)) sourceFallbacks.push(block);
    else exact.push(block);
  }

  return {
    exact: exact.slice(0, exactLimit),
    sourceFallbacks: sourceFallbacks.slice(0, fallbackLimit)
  };
}

function compactDiscoveryDescription(value, limit = 220) {
  const text = markdownToPlainText(value).replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const shortened = text.slice(0, limit + 1);
  const wordBoundary = shortened.lastIndexOf(' ');
  return `${shortened.slice(0, wordBoundary > limit * 0.65 ? wordBoundary : limit).trim()}…`;
}

export function toHomeDiscoveryCards(posts, roomsById = {}) {
  return (posts || []).map(post => {
    const room = roomsById[String(post.roomId)] || {};
    const bannerImage = post.bannerImage?.url ? post.bannerImage : null;

    return {
      id: String(post._id),
      groupId: String(post.groupId || post._id),
      roomId: post.roomId,
      roomName: room.displayName || room.name || post.roomId,
      title: post.title,
      description: compactDiscoveryDescription(post.description),
      lang: post.lang || 'en',
      bannerImage
    };
  });
}
