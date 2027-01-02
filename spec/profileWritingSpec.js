import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { contributionMatch } from '../server/db/blockService.js';
import { profileWriting, writingOptions } from '../server/db/profileWriting.js';
import { memberIdentity, writingCredits } from '../server/services/memberIdentity.js';
import { resolveSeo } from '../server/services/seoPolicy.js';
import { clear } from '../server/services/cache.js';
import Block from '../server/db/models/Block.js';
import User from '../server/db/models/User.js';
import Room from '../server/db/models/Room.js';

const member = { id: '1234567890abcdef12345678', username: 'Kit Reyes' };
const id = i => i.toString(16).padStart(24, '0');
const t = key => key;
const selected = items => ({ select: () => ({ lean: async () => items }) });
const edition = (n, extra) => ({
  _id: id(n), userId: member.id, creator: member.username, title: 'Story ' + n,
  createdAt: new Date(1000 * n), roomId: 'poetry', groupId: 'family', lang: 'en',
  content: 'A **small** bird', editToken: 'private-token', ...extra
});

describe('public member identity', () => {
  it('keeps exact encoded names and graphemes, with no outbound fetch for untrusted pictures', () => {
    const result = memberIdentity({ username: '👩🏽‍🎨 & نور', profilePic: 'https://example.org/tracker' });
    expect(result.initial).toBe('👩🏽‍🎨');
    expect(result.profilePath).toBe('/users/' + encodeURIComponent('👩🏽‍🎨 & نور'));
    expect(result.avatarUrl).toBeNull();
    expect(memberIdentity({ ...member, profilePic: '/assets/img/default-pic.png' }).avatarUrl).toBeNull();
  });

  it('recognizes the configured avatar upload origin and rejects unrelated keys and hosts', () => {
    const env = process.env;
    try {
      process.env = { ...env, S3_BUCKET_NAME: 'pictures', AWS_REGION: 'eu-west-1' };
      const origin = 'https://pictures.s3.eu-west-1.amazonaws.com';
      const url = origin + '/profile-pics/Kit-123.jpg';
      const picture = profilePic => memberIdentity({ ...member, profilePic }).avatarUrl;
      expect(picture(url)).toBe(url);
      expect(picture(origin + '/private/Kit-123.jpg')).toBeNull();
      expect(picture(url.replace('.com/', '.com.example.org/'))).toBeNull();
    } finally {
      process.env = env;
    }
  });

  it('removes an unavailable image without removing its accessible adjacent name', () => {
    const win = new JSDOM('<a><span class="member-avatar" aria-hidden="true">K<img src="/missing"></span>Kit</a>',
      { runScripts: 'outside-only' }).window;
    win.eval(readFileSync('public/js/member.js', 'utf8'));
    win.document.querySelector('img')?.dispatchEvent(new win.Event('error'));
    expect(win.document.querySelector('img')).toBeNull();
    expect(win.document.querySelector('a').textContent).toBe('KKit');
    win.close();
  });

  it('resolves one batch by ID and by exact legacy name without reattaching missing or deleted authors', async () => {
    spyOn(User, 'find').and.returnValue(selected([{ _id: member.id, username: member.username, email: 'private' }]));
    const posts = [
      edition(1, { creator: 'Previous' }),
      edition(2, { userId: '' }),
      edition(3, { userId: id(10) }),
      edition(4, { authorshipState: 'deleted-author' }),
      edition(5, { authorshipState: 'anonymous' })
    ];
    const results = await writingCredits(posts, t);
    expect(User.find).toHaveBeenCalledTimes(1);
    expect(results[0].author).toEqual(results[1].author);
    expect(results[0].author.profilePath).toBe('/users/Kit%20Reyes');
    expect(results[2].author.profilePath).toBeUndefined();
    expect(results[3].author).toEqual({ displayName: 'layout.deletedAuthor' });
    expect(results[4].author).toEqual({ displayName: 'layout.anonymousAuthor', profilePath: '/users/anonymous' });
    expect(JSON.stringify(results)).not.toContain('private');
  });

  it('checks source visibility, lock and family membership instead of trusting copied originalAuthor', async () => {
    const source = edition(7, { authorshipState: 'deleted-author', creator: 'private-source' });
    spyOn(Block, 'aggregate').and.returnValue({ exec: async () => [source] });
    spyOn(User, 'find').and.returnValue(selected([]));
    const rows = await writingCredits([
      edition(8, { originalBlock: id(7), originalAuthor: 'private-stale' }),
      edition(9, { originalBlock: id(7), groupId: 'wrong' }),
      edition(10, { originalBlock: id(6) })
    ], t);
    const stages = Block.aggregate.calls.first().args[0];
    expect(stages.some(s => s.$lookup?.localField === 'roomId')).toBeTrue();
    const filter = stages[0].$match.$and;
    expect(filter[0].status).toBe('locked');
    expect(filter[1].$or).toContain({ visibility: 'public' });
    expect(rows[0].original.author.displayName).toBe('layout.deletedAuthor');
    expect(rows[0].original.href).toBe('/rooms/poetry/blocks/' + id(7));
    expect(rows[1].original).toBeNull();
    expect(rows[2].original).toBeNull();
    expect(JSON.stringify(rows)).not.toContain('private');
  });
});

describe('profile writing and paging', () => {
  beforeEach(() => {
    clear();
    spyOn(User, 'find').and.returnValue(selected([{ _id: member.id, username: member.username }]));
    spyOn(Room, 'find').and.returnValue({ lean: async () => [
      { _id: 'poetry', name: 'Poetry', topic: 'Language & Writing', archived: true }
    ] });
  });
  afterEach(() => clear());

  function mockPage(groups, editions) {
    spyOn(Block, 'aggregate').and.returnValues(
      { exec: async () => [{ page: groups, authored: [{}], collaborated: [{}], working: [{}] }] },
      { exec: async () => editions }
    );
  }
  const group = n => ({ ids: [id(n)], newest: { id: id(n), date: new Date(n * 1000) } });

  it('refuses cookie-shaped collaboration handles and keeps explicit ownership', () => {
    const match = contributionMatch({ ...member, username: 'anonymous_12345678-1234-1234-1234-123456789012' });
    expect(match.all).toBe(match.authored);
    expect(match.authored.$or[0]).toEqual({ userId: member.id });
  });

  it('pages by newest eligible edition with a stable tie-breaker and bounded detail reads', async () => {
    const numbers = Array.from({ length: 11 }, (_, i) => 11 - i);
    mockPage(numbers.map(group), numbers.map(i => edition(i)));
    const first = await profileWriting(member, writingOptions({}), 'en', t);
    expect(first.next).toBe('next-2000-' + id(2));
    expect(first.prev).toBeNull();
    expect(first.entries.length).toBe(10);
    expect(first.entries[0].excerpt).toBe('A small bird');
    expect(first.entries[0].room.illustrated).toBeFalse();
    expect(JSON.stringify(first)).not.toMatch(/private-token|userId|groupId|collaborators/);
    const [family, detail] = Block.aggregate.calls.allArgs().map(([pipeline]) => pipeline);
    expect(family.at(-1).$facet.page[0].$match.status).toBe('locked');
    expect(family.at(-1).$facet.page.at(-1)).toEqual({ $limit: 11 });
    expect(detail[0].$match.$and[0]).toEqual(family[0].$match);
    expect(detail[0].$match.$and[2]._id.$in.length).toBe(10);
    expect(Room.find).toHaveBeenCalledTimes(1);
    expect(User.find).toHaveBeenCalledTimes(1);
  });

  it('reverses previous pages and reapplies the selected role before grouping and on reread', async () => {
    mockPage([group(3), group(2)], [edition(2), edition(3)]);
    const opts = writingOptions({ role: 'authored', order: 'oldest', cursor: 'prev-4000-' + id(4) });
    const result = await profileWriting(member, opts, 'en', t);
    expect(result.entries.map(e => e.title)).toEqual(['Story 2', 'Story 3']);
    expect(result.next).toBe('next-3000-' + id(3));
    const [family, detail] = Block.aggregate.calls.allArgs().map(([pipeline]) => pipeline);
    const page = family.at(-1).$facet.page;
    expect(page[0].$match.$or).toEqual(contributionMatch(member).authored.$or);
    expect(page.at(-2).$sort).toEqual({ 'newest.date': -1, 'newest.id': -1 });
    expect(detail[0].$match.$and[1]).toEqual(contributionMatch(member).authored);
  });

  it('uses eligible editions only, keeps collaborators distinct and omits title-only excerpts', async () => {
    mockPage([{ ...group(2), ids: [id(2), id(1)] }], [
      edition(1, { lang: 'es', content: '' }),
      edition(2, { userId: id(9), creator: 'Jun', content: '' })
    ]);
    const result = await profileWriting(member, writingOptions({}), 'en', t);
    expect(result.entries.length).toBe(1);
    const [row] = result.entries;
    expect(row.title).toBe('Story 2');
    expect(row.collaborator.profilePath).toBeUndefined();
    expect(row.editions[0].href).toBe('/rooms/poetry/blocks/' + id(1));
    expect(row.excerpt).toBe('');
    expect(result.hasWorking).toBeTrue();
  });

  it('drops invalid query inputs and keeps private previews and filtered pages out of the index', () => {
    expect(writingOptions({ cursor: 'next-huge', order: ['oldest'], role: { $gt: '' } }))
      .toEqual({ role: 'all', cursor: null, oldest: false });
    expect(resolveSeo({ path: '/dashboard/profile/preview' }).indexable).toBeFalse();
    expect(resolveSeo({ path: '/users/Kit', query: { role: 'authored' } }).indexable).toBeFalse();
    expect(resolveSeo({ path: '/users/Kit' }).canonicalUrl).toBe('/en/users/Kit');
  });
});
