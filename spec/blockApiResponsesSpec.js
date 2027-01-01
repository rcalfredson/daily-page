import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import useBlockAPI from '../server/api/v1/blocks.js';
import Block from '../server/db/models/Block.js';
import Room from '../server/db/models/Room.js';
import ForestJob from '../server/db/models/ForestOwnerGroupReconciliationJob.js';
import Flag from '../server/db/models/Flag.js';
import Quest from '../server/db/models/Quest.js';
import QuestSubmission from '../server/db/models/QuestSubmission.js';
import User from '../server/db/models/User.js';
import { inject } from './support/inject.js';

const creator = { id: 'member-1', username: 'alice' };
const other = { id: 'member-2', username: 'bob' };
const roomPath = '/api/v1/rooms/general/blocks';
const blockId = '0123456789abcdef01234567';
const blockPath = `/api/v1/blocks/${blockId}`;
const token = 'synthetic-management-token';
const tokenCookie = `edit_tokens=${encodeURIComponent(JSON.stringify([token]))}`;
const updatedAt = '2026-12-01T00:00:00.000Z';

function fixture(overrides = {}) {
  return {
    _id: blockId, roomId: 'general', groupId: 'family', lang: 'en',
    title: 'A post', description: 'Summary', content: '**Markdown**', tags: ['test'],
    creator: creator.username, userId: creator.id, authorshipState: 'live',
    status: 'in-progress', visibility: 'public', updatedAt: new Date(updatedAt),
    bannerImage: { kind: 'image', url: 'https://example.org/banner.jpg', internal: 'private' },
    voteCount: 1, votes: [{ userId: other.id, type: 'upvote' }],
    editToken: token, collaborators: ['anonymous_123'], __v: 42,
    editorial: { clusterKey: 'internal' }, futurePrivateField: 'private',
    ...overrides
  };
}

function expectPublicBlock(block, overrides = {}) {
  expect(block).toEqual({
    _id: blockId, roomId: 'general', groupId: 'family', lang: 'en',
    title: 'A post', description: 'Summary', content: '**Markdown**', tags: ['test'],
    creator: creator.username, authorshipState: 'live', voteCount: 1,
    status: 'in-progress', visibility: 'public', updatedAt,
    bannerImage: { kind: 'image', url: 'https://example.org/banner.jpg' },
    ...overrides
  });
}

describe('Block API response contracts', () => {
  const app = express();
  let viewer, input;

  beforeAll(() => {
    app.use(cookieParser());
    // Supply the resolved principal and parsed body without a listener or a database.
    app.use((req, res, next) => {
      req.user = viewer;
      req.body = input;
      next();
    });
    useBlockAPI(app);
  });

  async function request(path, { user, cookie = '', method = 'GET', body = {} } = {}) {
    viewer = user;
    input = body;
    const response = await inject(app, path, { method, headers: { cookie, 'accept-language': 'en' } });
    return { ...response, json: JSON.parse(response.body) };
  }

  for (const [actor, user, cookie, fields] of [
    ['guest', null, '', {}],
    ['creator', creator, tokenCookie, { status: 'locked' }],
    ['unrelated member', other, '', { visibility: 'unlisted' }],
    ['anonymous author', null, tokenCookie, { creator: 'anonymous', userId: null }]
  ]) {
    it(`returns only public fields on direct reads (${actor})`, async () => {
      const block = Block.hydrate(fixture(fields));
      spyOn(Block, 'findById').and.resolveTo(block);
      const translation = { _id: 'translation', lang: 'es', roomId: 'general', title: 'Un texto' };
      spyOn(Block, 'find').and.returnValue({
        select() { return this; },
        sort: async () => [{ ...translation, editToken: token, userId: other.id }]
      });

      const { status, json } = await request(blockPath, { user, cookie });
      expect(status).toBe(200);
      expect(Object.keys(json).sort()).toEqual(['block', 'translations']);
      expectPublicBlock(json.block, {
        creator: block.creator, visibility: block.visibility, status: block.status
      });
      expect(json.translations).toEqual([translation]);
      expect(block.editToken).toBe(token);
    });
  }

  for (const path of [roomPath, '/api/v1/blocks/by-date/2026-12-01']) {
    it(`allowlists plain aggregation results for ${path}`, async () => {
      const fields = { status: 'locked', visibility: 'unlisted' };
      const rows = [fixture(), fixture(fields)];
      spyOn(Block, 'aggregate').and.returnValue({ exec: async () => rows });
      const { status, json } = await request(path);
      expect(status).toBe(200);
      expect(json.length).toBe(2);
      expectPublicBlock(json[0]);
      expectPublicBlock(json[1], fields);
      expect(rows[0].editToken).toBe(token);
    });
  }

  it('keeps a missing Block response minimal', async () => {
    spyOn(Block, 'findById').and.resolveTo(null);
    const response = await request(blockPath);
    expect(response.status).toBe(404);
    expect(response.json).toEqual({ error: 'Block not found.' });
  });

  describe('moderation reports', () => {
    const path = `${blockPath}/flags`;

    for (const [actor, user, cookie] of [
      ['guest', null, ''],
      ['signed-in member', other, ''],
      ['Block creator', creator, ''],
      ['edit-token holder', null, tokenCookie],
      ['quest administrator', { id: 'admin-1', username: 'reviewer' }, '']
    ]) {
      it(`denies flag listing before any report lookup (${actor})`, async () => {
        spyOn(Flag, 'find').and.returnValue({
          sort() { return this; },
          lean: async () => [{ reporter: 'reporter', description: 'confidential' }]
        });
        spyOn(Block, 'findById').and.resolveTo(fixture());
        spyOn(Quest, 'findById').and.resolveTo({ administratorUserId: 'admin-1' });

        const response = await request(path, { user, cookie });
        expect(response.status).toBe(403);
        expect(response.json).toEqual({ error: 'Forbidden' });
        expect(response.headers['cache-control']).toContain('no-store');
        expect(Flag.find).not.toHaveBeenCalled();
        expect(Block.findById).not.toHaveBeenCalled();
        expect(Quest.findById).not.toHaveBeenCalled();
      });
    }

    for (const user of [null, other]) {
      it(`accepts a report from a ${user ? 'member' : 'guest'} with server-derived attribution`, async () => {
        spyOn(Flag.prototype, 'save').and.callFake(async function () {
          await this.validate();
          return this;
        });
        const response = await request(path, {
          user, method: 'POST',
          body: { reason: 'spam', description: 'Repeated links', reporter: 'ignored' }
        });
        expect(response.status).toBe(201);
        expect(Flag.prototype.save).toHaveBeenCalledTimes(1);
        expect(response.json).toEqual(jasmine.objectContaining({
          blockId, reason: 'spam', description: 'Repeated links',
          reporter: user?.username || null, status: 'open'
        }));
      });
    }

    it('still rejects submissions without a reason before saving', async () => {
      spyOn(Flag.prototype, 'save');
      const response = await request(path, { method: 'POST' });
      expect(response.status).toBe(400);
      expect(response.json).toEqual({ error: 'Reason is required.' });
      expect(Flag.prototype.save).not.toHaveBeenCalled();
    });
  });

  describe('creation and management', () => {
    let stored;

    beforeEach(() => {
      spyOn(Room, 'exists').and.resolveTo({ _id: 'general' });
      stored = Block.hydrate(fixture());
      spyOn(Block.prototype, 'save').and.callFake(async function () {
        stored = this;
        return this;
      });
      spyOn(Block, 'findById').and.callFake(async () => stored);
      spyOn(Block, 'findByIdAndUpdate').and.callFake(async (_, updates) => {
        stored.set(updates);
        return stored;
      });
      spyOn(Block, 'findOneAndDelete').and.callFake(async () => stored);
      spyOn(QuestSubmission, 'find').and.resolveTo([]);
      spyOn(mongoose, 'startSession').and.resolveTo({
        withTransaction: work => work(),
        endSession: async () => {}
      });
    });

    for (const user of [null, creator]) {
      it(`checks the actual destination before saving a ${user ? 'member' : 'guest'} post`, async () => {
        Room.exists.and.resolveTo(null);
        const response = await request('/api/v1/rooms/gone/blocks', {
          method: 'POST', user, body: { title: 'New post', roomId: 'general', content: 'Text' }
        });
        expect(Room.exists).toHaveBeenCalledOnceWith({ _id: 'gone', archived: { $ne: true } });
        expect(response.status).toBe(404);
        expect(response.json.code).toBe('ROOM_UNAVAILABLE');
        expect(Block.prototype.save).not.toHaveBeenCalled();
        expect(response.headers['set-cookie']).toBeUndefined();
      });
    }

    it('fails closed if the room lookup fails', async () => {
      spyOn(console, 'error');
      Room.exists.and.rejectWith(new Error('offline'));
      const response = await request(roomPath, { method: 'POST', body: { title: 'New post' } });
      expect(response.status).toBe(500);
      expect(Block.prototype.save).not.toHaveBeenCalled();
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it('does not turn an expired member submission into a public anonymous post', async () => {
      const response = await request(roomPath, {
        method: 'POST', body: { title: 'New post', visibility: 'unlisted', requiresAuth: true }
      });
      expect(response.status).toBe(401);
      expect(response.json.code).toBe('SESSION_REQUIRED');
      expect(Block.prototype.save).not.toHaveBeenCalled();
    });

    it('issues only the new credential on creation and accepts the anonymous author cookie', async () => {
      const response = await request(roomPath, {
        method: 'POST', cookie: tokenCookie,
        body: { title: 'New post', content: 'First draft', visibility: 'unlisted' }
      });
      expect(response.status).toBe(201);
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.json).toEqual({
        _id: String(stored._id), roomId: 'general', groupId: stored.groupId,
        lang: 'en', sourceLanguage: 'en', title: 'New post', content: 'First draft',
        tags: [], description: '', creator: 'anonymous', userId: null,
        status: 'in-progress', visibility: 'public', authorshipState: 'live',
        voteCount: 0, audienceScope: 'global', translationPriority: 'normal',
        editToken: stored.editToken
      });
      expect(stored.editToken).toBeTruthy();
      expect(response.body).not.toContain(token);
      const setCookie = response.headers['set-cookie'];
      expect(setCookie).toContain('HttpOnly');
      const cookie = setCookie.split(';')[0];
      expect(decodeURIComponent(cookie)).toBe('edit_tokens=' + JSON.stringify([token, stored.editToken]));
      const path = `/api/v1/blocks/${stored._id}`;
      const update = await request(`${path}/metadata`, {
        method: 'POST', cookie, body: { title: 'Renamed' }
      });
      expect(update.status).toBe(200);
      expect(update.body).not.toContain(stored.editToken);
      expect(stored.title).toBe('Renamed');
      expect((await request(path, { method: 'DELETE', cookie })).status).toBe(200);
      expect(Block.findOneAndDelete).toHaveBeenCalled();
    });

    it('preserves a signed-in translation family and reconciles that family for its author', async () => {
      const user = { id: '0123456789abcdef01234567', username: 'river' };
      const groupId = 'abcdef0123456789abcdef01';
      const source = fixture({ groupId, roomId: 'source-room' });
      Block.findById.and.resolveTo(source);
      spyOn(Block, 'find').and.returnValue({
        select() { return this; },
        lean: async () => [source]
      });
      spyOn(User, 'updateOne').and.resolveTo({ matchedCount: 1 });
      spyOn(ForestJob, 'findOneAndUpdate').and.returnValue({ lean: async () => ({ requestedRevision: 1 }) });
      const response = await request(roomPath, {
        method: 'POST', user,
        body: { title: 'Un texto', requiresAuth: 'true', lang: 'es', groupId, originalBlock: blockId }
      });
      expect(response.status).toBe(201);
      expect(response.json).toEqual(jasmine.objectContaining({
        roomId: 'general', originalBlock: blockId, originalAuthor: creator.username, groupId, lang: 'es'
      }));
      expect(ForestJob.findOneAndUpdate).toHaveBeenCalledTimes(1);
      expect(ForestJob.findOneAndUpdate.calls.first().args[0]).toEqual({
        ownerUserId: user.id, translationGroupId: groupId
      });
    });

    it('keeps the signed-in creation response and attached quest submission ID', async () => {
      spyOn(Quest, 'findById').and.resolveTo({
        _id: 'quest', status: 'active', type: 'count', allowedRoomIds: ['general']
      });
      spyOn(User, 'findById').and.resolveTo({ _id: creator.id });
      spyOn(QuestSubmission, 'findOne').and.resolveTo(null);
      spyOn(QuestSubmission, 'create').and.resolveTo([{ _id: 'submission' }]);
      const response = await request(roomPath, {
        method: 'POST', user: creator,
        body: { title: 'Quest draft', visibility: 'unlisted', questId: 'quest' }
      });
      expect(response.status).toBe(201);
      expect(response.json).toEqual(jasmine.objectContaining({
        _id: String(stored._id), roomId: 'general', creator: creator.username,
        userId: creator.id, editToken: stored.editToken, visibility: 'unlisted',
        questSubmissionId: 'submission'
      }));
    });

    it('allows collaborative content updates but denies non-managers metadata and deletion', async () => {
      for (const user of [null, other]) {
        const edit = await request(`${blockPath}/content`, {
          user, method: 'POST', body: { content: 'Shared writing' }
        });
        expect(edit.status).toBe(200);
        expect(edit.body).not.toContain(token);
        const lock = await request(`${blockPath}/metadata`, {
          user, method: 'POST', body: { status: 'locked' }
        });
        const remove = await request(blockPath, { user, method: 'DELETE' });
        for (const denied of [lock, remove]) {
          expect(denied.status).toBe(403);
          expect(denied.body).not.toContain(token);
        }
      }
      expect(stored.content).toBe('Shared writing');
      expect(stored.status).toBe('in-progress');
      expect(Block.findOneAndDelete).not.toHaveBeenCalled();
    });

    it('retains existing token authority while open and requires the creator after locking', async () => {
      const lock = await request(`${blockPath}/metadata`, {
        method: 'POST', cookie: tokenCookie, body: { status: 'locked' }
      });
      expect(lock.status).toBe(200);
      expect(stored.status).toBe('locked');
      expect(lock.body).not.toContain(token);
      for (const user of [null, other, creator]) {
        const options = { user, cookie: user === creator ? '' : tokenCookie, method: 'POST' };
        const expected = user === creator ? 200 : 403;
        const content = await request(`${blockPath}/content`, { ...options, body: { content: 'Revision' } });
        const remove = await request(blockPath, { ...options, method: 'DELETE' });
        expect(content.status).toBe(expected);
        expect(remove.status).toBe(expected);
        expect(remove.body).not.toContain(token);
      }
      expect(Block.findOneAndDelete).toHaveBeenCalledTimes(1);
    });
  });
});
