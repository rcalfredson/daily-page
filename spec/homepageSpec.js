import Block from '../server/db/models/Block.js';
import * as cache from '../server/services/cache.js';
import {
  getHomeActivitySince,
  getHomeActivityVisibility,
  getHomeFeedPosts,
  getHomeTrendingTagsOptions,
  HOME_FEED_PREVIEW_CHARS,
  HOME_ACTIVITY_MINIMUM,
  HOME_ACTIVITY_WINDOW_DAYS,
  toHomeDiscoveryCards,
  toHomeFeedPreviewDTO
} from '../server/services/homepage.js';
import { toBlockPreviewDTO } from '../server/utils/block.js';

describe('homepage activity visibility', () => {
  it('uses a seven-day activity window', () => {
    const now = new Date('2026-07-10T12:00:00.000Z');
    expect(HOME_ACTIVITY_WINDOW_DAYS).toBe(7);
    expect(getHomeActivitySince(now).toISOString()).toBe('2026-07-03T12:00:00.000Z');
  });

  it('qualifies comments and reactions independently at four records', () => {
    const comments = Array.from({ length: HOME_ACTIVITY_MINIMUM }, () => ({}));
    const reactions = Array.from({ length: HOME_ACTIVITY_MINIMUM - 1 }, () => ({}));
    expect(getHomeActivityVisibility({ comments, reactions })).toEqual({
      showRecentComments: true,
      showRecentReactions: false
    });
  });

  it('hides both feeds below the threshold', () => {
    expect(getHomeActivityVisibility()).toEqual({
      showRecentComments: false,
      showRecentReactions: false
    });
  });

  it('builds the shared locale-aware trending tags cache request options', () => {
    expect(getHomeTrendingTagsOptions('ru')).toEqual({
      limit: 10,
      sortBy: 'totalBlocks',
      preferredLang: 'ru'
    });
  });

  it('builds shorter homepage-only feed previews', () => {
    const paragraph = 'A detailed sentence about a worthwhile subject. '.repeat(4).trim();
    const block = {
      _id: 'post-1',
      title: 'A substantial post',
      content: [paragraph, paragraph, paragraph, paragraph].join('\n\n'),
      creator: 'writer',
      createdAt: new Date('2026-09-01T12:00:00.000Z'),
      roomId: 'general',
      lang: 'en',
      status: 'locked',
      votes: []
    };

    const preview = toHomeFeedPreviewDTO(block, { userId: 'reader-1' });

    expect(HOME_FEED_PREVIEW_CHARS).toBe(450);
    expect(preview.truncated).toBeTrue();
    expect(preview.contentHTML).toContain('A detailed sentence');
    expect(preview.contentHTML.match(/<p>/g)).toHaveSize(3);
    expect(toBlockPreviewDTO(block).truncated).toBeFalse();
  });

  it('builds compact localized discovery cards with their banner media', () => {
    const description = '**A discovery description** with   irregular spacing. '.repeat(8);
    const cards = toHomeDiscoveryCards([
      {
        _id: 'post-1',
        groupId: 'group-1',
        roomId: 'physics',
        lang: 'es',
        title: 'Conos de luz',
        description,
        bannerImage: { kind: 'streetview', url: 'https://example.com/embed' }
      },
      {
        _id: 'post-2',
        roomId: 'computing',
        title: 'A computing post',
        bannerImage: { kind: 'image', url: 'https://example.com/banner.jpg' }
      }
    ], {
      physics: { displayName: 'Física' }
    });

    expect(cards[0].roomName).toBe('Física');
    expect(cards[0].description.length).toBeLessThanOrEqual(221);
    expect(cards[0].description.endsWith('…')).toBeTrue();
    expect(cards[0].description).not.toContain('  ');
    expect(cards[0].description).not.toContain('**');
    expect(cards[0].bannerImage).toEqual({
      kind: 'streetview',
      url: 'https://example.com/embed'
    });
    expect(cards[1].roomName).toBe('computing');
    expect(cards[1].lang).toBe('en');
    expect(cards[1].bannerImage.url).toBe('https://example.com/banner.jpg');
  });
});


describe('homepage editorial feed', () => {
  const now = new Date('2026-12-12T12:00:00Z');

  function post(id, overrides = {}) {
    return {
      _id: id,
      groupId: id,
      roomId: id,
      title: id,
      lang: 'en',
      description: 'A substantial introduction describing what the reader can expect.',
      contentLength: 1500,
      createdAt: new Date('2025-12-12T12:00:00Z'),
      ...overrides
    };
  }

  function mockFeed({ candidates, pinned = [], missing = [] }) {
    spyOn(Block, 'aggregate').and.callFake(pipeline => ({
      exec: async () => pipeline[0].$match.visibility === 'public' ? candidates : pinned
    }));
    return spyOn(Block, 'find').and.callFake(query => ({
      lean() {
        return this;
      },
      exec: async () => candidates.filter(candidate => (
        query._id.$in.includes(candidate._id) && !missing.includes(candidate._id)
      )).reverse()
    }));
  }

  beforeEach(() => cache.clear());
  afterEach(() => cache.clear());

  it('favors editorial quality over votes and recency while spreading repeated topics', async () => {
    const bannerImage = { url: 'https://example.com/banner.jpg' };
    const series = {
      bannerImage,
      roomId: 'fiction',
      tags: ['Shira, Sumi, and Freya'],
      editorial: { clusterKey: 'shira-sumi-freya', role: 'pillar' }
    };
    const find = mockFeed({
      candidates: [
        post('popular', { voteCount: 200, createdAt: now }),
        post('series-1', series),
        post('series-2', series),
        post('series-3', { ...series, roomId: 'travel' }),
        post('physics', { bannerImage }),
        post('botany', { bannerImage }),
        post('thin', { description: '', contentLength: 12, bannerImage })
      ]
    });

    const result = await getHomeFeedPosts({ now });
    const ids = result.exact.map(item => item._id);

    expect(ids[0]).toMatch(/^series-/);
    expect(ids.slice(1, 3)).toEqual(jasmine.arrayWithExactContents(['physics', 'botany']));
    expect(ids).toContain('popular');
    expect(ids).not.toContain('thin');
    expect(find).toHaveBeenCalledOnceWith({
      _id: { $in: ids },
      visibility: 'public',
      status: 'locked'
    });
  });

  it('keeps pins first, deduplicates their translations, and reserves room for each language', async () => {
    const pin = post('pinned', { groupId: 'pinned-family', pinnedAt: now });
    const exact = Array.from({ length: 21 }, (_, index) => post(`en-${index}`));
    const fallback = Array.from({ length: 4 }, (_, index) => post(`es-${index}`, { lang: 'es' }));
    mockFeed({
      pinned: [pin],
      candidates: [
        ...fallback,
        ...exact,
        post('duplicate-pin', { groupId: 'pinned-family', lang: 'es' })
      ]
    });

    const result = await getHomeFeedPosts({ now, fallbackLimit: 2 });

    expect(result.exact[0]).toEqual(pin);
    expect(result.exact).toHaveSize(20);
    expect(result.sourceFallbacks).toHaveSize(2);
    expect(result.sourceFallbacks.every(item => item.lang === 'es')).toBeTrue();
    expect(result.sourceFallbacks.map(item => item._id)).not.toContain('duplicate-pin');
  });

  it('skips posts that became unavailable after the candidate pool was cached', async () => {
    mockFeed({ candidates: [post('hidden'), post('visible')], missing: ['hidden'] });

    const result = await getHomeFeedPosts({ now });

    expect(result.exact.map(item => item._id)).toEqual(['visible']);
  });
});
