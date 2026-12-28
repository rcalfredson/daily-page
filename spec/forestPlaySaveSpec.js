import { createPlaySave } from '../public/js/forest-play-save.js';

describe('forest play autosave', () => {
  const initial = { ownerUserId: 'owner', forestId: 'forest', terrainToken: null };
  const layout = x => ({ version: 1, origin: [x, 0, 0.25], pieces: [['floor', 0, 0, 0, 0]], focus: 0 });
  const ok = command => ({ ok: true, json: async () => ({
    operationId: command.operationId, revision: command.expectedRevision + 1
  }) });
  let storage, values, notify, uuid;
  beforeEach(() => {
    values = new Map();
    storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key) };
    notify = jasmine.createSpy('notify');
    let id = 0;
    uuid = () => 'id-' + ++id;
  });

  it('coalesces rapid edits, waiting for the first acknowledgment before using its revision', async () => {
    let release;
    const sent = [];
    const request = async (url, options) => {
      const command = JSON.parse(options.body);
      sent.push(command);
      if (sent.length === 1) await new Promise(resolve => { release = resolve; });
      return ok(command);
    };
    const client = createPlaySave(initial, notify, { storage, uuid, request });
    const first = client.save(layout(1));
    client.save(layout(2));
    client.save(layout(3));
    expect(sent.length).toBe(1);
    release();
    await first;
    expect(sent.map(c => c.layout)).toEqual([layout(1), layout(3)]);
    expect(sent.map(c => c.expectedRevision)).toEqual([0, 1]);
    expect(values.size).toBe(0);
    expect(notify).toHaveBeenCalledWith('Saved');
  });

  it('restores a queued edit after the server committed the prior request but its reply was lost', async () => {
    const request = jasmine.createSpy('post').and.rejectWith(new Error('Response lost'));
    jasmine.clock().install();
    try {
      const client = createPlaySave(initial, notify, { storage, uuid, request });
      const first = client.save(layout(1));
      client.save(layout(2));
      await first;
      expect(notify).toHaveBeenCalledWith(jasmine.stringContaining('Retrying'), true);
    } finally {
      // Reload ends the old page's retry timer.
      jasmine.clock().uninstall();
    }
    const committed = JSON.parse(request.calls.first().args[1].body);
    expect(createPlaySave({ ...initial, ownerUserId: 'different' }, notify, { storage, uuid, request }).layout).toBeUndefined();
    const sent = [];
    const resumed = createPlaySave({ ...initial, playBuild: { revision: 1, operationId: committed.operationId,
      layout: committed.layout } }, notify, { storage, uuid, request: async (url, options) => {
      sent.push(JSON.parse(options.body));
      return ok(sent[0]);
    } });
    expect(resumed.layout).toEqual(layout(2));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sent.length).toBe(1);
    expect(sent[0].expectedRevision).toBe(1);
    expect(sent[0].layout).toEqual(layout(2));
    expect(values.size).toBe(0);
  });

  it('never overwrites a newer layout saved in another tab', async () => {
    const request = jasmine.createSpy('post').and.resolveTo({ status: 409 });
    const client = createPlaySave(initial, notify, { storage, uuid, request });
    await client.save(layout(1));
    expect(notify).toHaveBeenCalledWith(jasmine.stringContaining('not saved'), true);
    const other = { revision: 1, operationId: 'other', layout: layout(5) };
    const resumed = createPlaySave({ ...initial, playBuild: other }, notify, { storage, uuid, request });
    expect(resumed.layout).toEqual(other.layout);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
