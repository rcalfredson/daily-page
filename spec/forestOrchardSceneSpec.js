import { JSDOM } from 'jsdom';
import { createForestOrchardScene } from '../public/js/forest-orchard-scene.js';
import { orchardRoad, orchardStarterTreeId, orchardTreeForm, orchardTrees } from '../public/js/forest-orchard.js';
import { createForestNavigationState } from '../public/js/forest-navigation.js';
import { preservingHearth, QUINCE_FIRST_GROWTH_MS, quincePickingDay, walledOrchardSite } from '../public/js/forest-orchard-outing.js';
import { QUINCE_JAM, TANSY_OFFER, WOVEN_TRIM } from '../public/js/forest-village-goods.js';

const layout = { version: 1, home: { x: 400, y: 0 }, parking: { x: 400, y: 90 },
  approach: [{ x: 400, y: 0 }, { x: 400, y: 90 }],
  route: [{ x: 400, y: 90 }, { x: 1600, y: 90 }, { x: 1600, y: 990 }] };
const site = { forkDistance: 840, branchDistances: [490, 490],
  plots: [{ x: 525, y: -54 }, { x: 275, y: -54 }] };
const road = orchardRoad(layout, site), wall = walledOrchardSite(layout, site, 580);
const camera = { x: 100, y: -300, width: 600, height: 600 };

describe('Orchard tree interactions', () => {
  let dom, previous, player, record, scene, save, say, action, satchelPanel, onFoot, terrain;

  beforeEach(() => {
    dom = new JSDOM('<div data-owner-forest-viewport><canvas data-owner-forest-canvas></canvas><div id="dock"></div></div><section data-forest-garden hidden><button data-garden-close></button><div data-orchard-satchel></div></section>');
    previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
    globalThis.document = dom.window.document;
    satchelPanel = document.querySelector('[data-forest-garden]');
    satchelPanel.querySelector('[data-garden-close]').onclick = () => { satchelPanel.hidden = true; };
    onFoot = true;
    record = { forestId: '11111111-1111-4111-8111-111111111111', layout, orchard: { site,
      stages: ['undiscovered', 'undiscovered'], outing: { provisionerSide: -1, spurLength: 580 } },
    parking: { worldX: layout.parking.x, worldY: layout.parking.y } };
    say = jasmine.createSpy('say');
    save = jasmine.createSpy('save').and.callFake(async (command, { branch, plot }) => {
      const stages = [...record.orchard.stages];
      stages[branch] = command === 'orchard-plant' ? 'planted' : 'seed';
      const trees = [...orchardTrees(record.orchard)];
      if (plot) trees.push({ id: orchardStarterTreeId(branch), branch, point: plot, stage: 'planted', pickedDay: null });
      record = { ...record, orchard: { ...record.orchard, stages, trees } };
      return true;
    });
    terrain = { ready: () => true, sample: () => ({ placeable: true }) };
    scene = createForestOrchardScene({ api: { amberClearingEnabled: true, regionLoaded: () => true,
      state: () => ({ player, camera, terrain, placements: [], facingRadians: 0 }), focus() {}, requestRender() {},
      occupied: () => false, travelerClear: () => true }, dock: document.getElementById('dock'), layout, read: () => record,
    canAct: () => onFoot && satchelPanel.hidden, canActOnFoot: () => onFoot, canEat: () => true, blocked: () => false, save, say });
    action = document.querySelector('[data-orchard-action]');
  });

  afterEach(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document;
    dom.window.close();
  });

  function approach(point) {
    player = { worldX: point.x + 28, worldY: point.y };
    scene.update(player);
  }

  it('makes the old quince a clue and keeps the walled tree interactive after seed collection', async () => {
    approach(road.branches[1].tree);
    expect(action.textContent).toMatch(/^Collect the .*damson seed$/);
    approach(road.branches[0].tree);
    expect(action.textContent).toBe('Look at the old quince');
    action.click();
    expect(say).toHaveBeenCalledWith(jasmine.stringContaining('track beyond the cairn'));
    expect(save).not.toHaveBeenCalled();

    approach(wall.tree);
    expect(action.textContent).toMatch(/^Collect the .*quince seed$/);
    action.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('orchard-collect', { branch: 0 });
    scene.update(player);
    expect(action.textContent).toBe('Look at the walled quince');
    action.click();
    expect(say).toHaveBeenCalledWith(jasmine.stringContaining('seed is in your Satchel'));
    expect(save.calls.count()).toBe(1);
  });

  it('lets players check their own tree after harvest and points them toward the workshop', () => {
    record.orchard.stages = ['harvested', 'undiscovered'];
    approach(site.plots[0]);
    expect(action.textContent).toMatch(/^Check your .*quince tree$/);
    action.click();
    expect(say).toHaveBeenCalledWith(jasmine.stringContaining('cloth cover at the workshop'));
    expect(save).not.toHaveBeenCalled();
    expect(scene.progress()).toEqual(jasmine.objectContaining({ stage: 'harvested', destination: 'home' }));
  });

  it('offers the first quince as soon as a new starter tree matures', () => {
    const plantedAt = Date.parse('2026-12-03T23:45:00Z');
    const ripensAt = plantedAt + QUINCE_FIRST_GROWTH_MS;
    const clock = spyOn(Date, 'now').and.returnValue(ripensAt - 1);
    const tree = { id: orchardStarterTreeId(0), branch: 0, point: site.plots[0], stage: 'planted', pickedDay: null, ripensAt };
    record.orchard = { ...record.orchard, stages: ['planted', 'undiscovered'], trees: [tree] };
    approach(tree.point);
    expect(action.textContent).toMatch(/^Check your .*quince tree$/);
    action.click();
    expect(say).toHaveBeenCalledWith(jasmine.stringContaining('24 hours after planting'));
    expect(scene.depthItems(camera).find(item => item.id === tree.id).bare).toBeTrue();
    clock.and.returnValue(ripensAt);
    scene.update(player);
    expect(action.textContent).toMatch(/^Pick first .*quince$/);
    expect(scene.depthItems(camera).find(item => item.id === tree.id).bare).toBeFalse();
  });

  it('keeps both seeds collectible on the original route and guides to each planting spot', async () => {
    delete record.orchard.outing;
    approach(road.branches[0].tree);
    expect(action.textContent).toMatch(/^Collect the .*quince seed$/);
    action.click();
    await Promise.resolve();
    approach(road.branches[1].tree);
    expect(action.textContent).toMatch(/^Collect the .*damson seed$/);
    action.click();
    await Promise.resolve();
    scene.update(player);
    expect(action.textContent).toMatch(/^Look at the wild .*damson$/);
    const plots = scene.destinations(false).filter(destination => destination.id.startsWith('orchard-plot-'));
    expect(plots.map(({ id, label }) => [id, label])).toEqual([
      ['orchard-plot-0', jasmine.stringMatching(/^Suggested spot for .*quince$/)],
      ['orchard-plot-1', jasmine.stringMatching(/^Suggested spot for .*damson$/)]
    ]);
    expect(scene.progress()).toEqual(jasmine.objectContaining({ stage: 'seed', destination: 'orchard-plot-0' }));
  });

  it('lists carried seeds in the Satchel and starts planting the chosen seed on foot at home', async () => {
    record.orchard.stages = ['seed', 'seed'];
    satchelPanel.hidden = false;
    approach(wall.tree);
    const [quince, damson] = satchelPanel.querySelectorAll('[data-orchard-choose]');
    expect(quince.getAttribute('aria-label')).toMatch(/^Choose spot for .*quince seed$/);
    expect(damson.getAttribute('aria-label')).toMatch(/^Choose spot for .*damson seed$/);
    expect(quince.disabled).toBeFalse();

    onFoot = false;
    approach(site.plots[1]);
    expect(damson.disabled).toBeTrue();
    onFoot = true;
    scene.update(player);
    expect(damson.disabled).toBeFalse();
    damson.click();
    expect(satchelPanel.hidden).toBeTrue();
    expect(scene.plantingActive()).toBeTrue();
    document.querySelector('[data-orchard-cancel]').click();
    expect(save).not.toHaveBeenCalled();

    satchelPanel.hidden = false;
    scene.update(player);
    damson.click();
    document.querySelector('[data-orchard-confirm]').click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('orchard-plant', { branch: 1, plot: site.plots[1] });
    scene.update(player);
    expect(damson.closest('li').hidden).toBeTrue();
    expect(quince.closest('li').hidden).toBeFalse();
  });

  it('aims a stable tree with mouse hover, plants away from home, and guides to the saved spot', async () => {
    const canvas = document.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 20, top: 30, width: 300, height: 300 });
    const aim = (x, y, pointerType = 'mouse', buttons = 0) => {
      const event = new dom.window.MouseEvent('pointermove', { bubbles: true, buttons,
        clientX: 20 + (x - camera.x) / 2, clientY: 30 + (y - camera.y) / 2 });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      canvas.dispatchEvent(event);
    };
    const ghostItem = () => scene.depthItems(camera).find(item => item.ghost);
    const ghost = () => ghostItem().point;
    record.orchard.stages = ['seed', 'undiscovered'];
    satchelPanel.hidden = false;
    player = { worldX: 224, worldY: -230 };
    scene.update(player);
    document.querySelector('[data-orchard-choose="0"]').click();
    expect(ghost()).toEqual({ x: 264, y: -230 });
    const form = ghostItem().form;
    for (const [x, y] of [[180, -230], [224, -287], [275, -230], [224, -175], [176, -285]]) {
      aim(x, y);
      expect(ghost()).toEqual({ x, y });
      expect(ghostItem().form).toBe(form);
    }
    const confirm = document.querySelector('[data-orchard-confirm]');
    expect(confirm.disabled).toBeFalse();
    aim(165, -230, 'touch');
    aim(165, -230, 'mouse', 1);
    expect(ghost()).toEqual({ x: 176, y: -285 });
    player = { worldX: 224, worldY: -240 };
    scene.update(player);
    const plot = { x: 176, y: -285 };
    expect(ghost()).toEqual(plot);
    const pointer = { clientX: 20 + (plot.x - camera.x) / 2, clientY: 30 + (plot.y - camera.y) / 2 };
    expect(scene.plantingClick({ ...pointer, pointerType: 'touch', button: 0 })).toBeFalse();
    expect(scene.plantingClick({ ...pointer, pointerType: 'mouse', button: 2 })).toBeFalse();
    expect(save).not.toHaveBeenCalled();
    spyOn(terrain, 'sample').and.returnValue({ placeable: false });
    expect(scene.plantingClick({ ...pointer, pointerType: 'mouse', button: 0 })).toBeTrue();
    expect(save).not.toHaveBeenCalled();
    expect(confirm.disabled).toBeTrue();
    terrain.sample.and.returnValue({ placeable: true });
    expect(scene.plantingClick({ ...pointer, pointerType: 'mouse', button: 0 })).toBeTrue();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('orchard-plant', { branch: 0, plot });
    const planted = scene.depthItems(camera).find(item => item.garden);
    expect(planted.point).toEqual(plot);
    expect(planted.form).toEqual(form);
    const navigation = createForestNavigationState();
    navigation.register('orchard', () => scene.destinations(false));
    expect(navigation.select('orchard-plot-0')).toBeTrue();
    expect(navigation.snapshot(player).target).toEqual(jasmine.objectContaining({ worldX: plot.x, worldY: plot.y }));
    record.orchard.stages[0] = 'harvested';
    expect(navigation.snapshot(player).target).toEqual(jasmine.objectContaining({ worldX: plot.x, worldY: plot.y }));
    expect(scene.destinations(true).find(target => target.id === 'orchard-plot-0').waypoint(player)).toBeNull();
  });

  it('varies the forks and canopy layout independently of the fruit variety and planting position', () => {
    const forms = Array.from({ length: 24 }, (_, i) => orchardTreeForm(`forest-${i}`, 0, 'yard'));
    expect(new Set(forms.map(form => form.forks.length)).size).toBe(3);
    expect(orchardTreeForm('forest-0', 0, 'yard')).toEqual(forms[0]);
    expect(orchardTreeForm('forest-0', 0, 'wild')).not.toEqual(forms[0]);
  });

  it('keeps the confirmed preview pinned while saving and then draws the planted tree at that spot', async () => {
    record.orchard.stages = ['seed', 'undiscovered'];
    satchelPanel.hidden = false;
    approach(site.plots[0]);
    document.querySelector('[data-orchard-choose="0"]').click();
    const confirm = document.querySelector('[data-orchard-confirm]');
    const cancel = document.querySelector('[data-orchard-cancel]');
    const getTree = () => scene.depthItems(camera).find(item => item.garden);
    const plot = getTree().point;
    let completeSave;
    save.and.callFake(() => new Promise(resolve => { completeSave = resolve; }));
    confirm.click();

    player = { worldX: 620, worldY: -80 };
    scene.update(player);
    confirm.click();
    expect(getTree().point).toEqual(plot);
    expect(cancel.disabled).toBeTrue();
    expect(save).toHaveBeenCalledOnceWith('orchard-plant', { branch: 0, plot });

    record = { ...record, orchard: { ...record.orchard, stages: ['planted', 'undiscovered'], plantings: [plot, null] } };
    completeSave(true);
    await Promise.resolve();
    expect(scene.plantingActive()).toBeFalse();
    expect(getTree().ghost).toBeUndefined();
    expect(getTree().point).toEqual(plot);
  });

  it('shows the hearth before the orchard is mapped, and offers a choice when a quince is carried', async () => {
    const orchard = record.orchard, hearth = preservingHearth(layout, -1);
    const button = document.querySelector('[data-village-action]');
    const keep = document.querySelector('[data-keep-quince]');
    const satchel = document.querySelector('[data-orchard-satchel]');
    const bench = { x: hearth.walk.at(-1).x - 28, y: hearth.walk.at(-1).y };
    record = { forestId: record.forestId, provisionerSide: -1, preservingHearthAvailable: true };
    save.and.callFake(async () => true);
    approach(bench);
    expect(button.hidden).toBeFalse();
    expect(button.textContent).toBe('Set out a clean jar');
    button.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('village-set-jar', { provisionerSide: -1 });
    expect(say).toHaveBeenCalledWith(jasmine.stringContaining('ready by the pot'));
    record = { ...record, orchard, village: { cleanJar: true } };
    approach(wall.tree);
    expect(button.textContent).toBe('Pick a quince');
    expect(action.textContent).toMatch(/^Collect the .*quince seed$/);
    button.click();
    await Promise.resolve();
    expect(save.calls.mostRecent().args).toEqual(['village-pick-quince', { provisionerSide: -1 }]);
    record = { ...record, village: { cleanJar: true, carryingQuince: true, pickedDay: quincePickingDay() } };
    approach(bench);
    expect(satchel.textContent).toContain('1 quince');
    expect(button.textContent).toBe('Make quince jam');
    expect(keep.hidden).toBeFalse();
    keep.click();
    expect(button.hidden).toBeTrue();
    expect(save.calls.count()).toBe(2);
    approach(wall.tree);
    expect(button.hidden).toBeTrue();
    approach(bench);
    button.click();
    await Promise.resolve();
    expect(save.calls.mostRecent().args).toEqual(['village-make-preserves', { provisionerSide: -1 }]);
    record = { ...record, village: { cleanJar: false, carryingQuince: false, batches: 1, pickedDay: quincePickingDay() } };
    approach(wall.tree);
    expect(button.hidden).toBeTrue();
    expect(satchel.querySelector('[data-orchard-fruit]').hidden).toBeTrue();
  });

  it('offers jam fruit from a previously harvested planted quince and hides it after picking', async () => {
    const button = document.querySelector('[data-village-action]');
    record = { ...record, preservingHearthAvailable: true, provisionerSide: -1,
      orchard: { site, stages: ['harvested', 'undiscovered'] } };
    save.and.callFake(async () => {
      record = { ...record, orchard: { ...record.orchard, grownQuincePickedDay: quincePickingDay() },
        village: { carryingQuince: true, pickedDay: null } };
      return true;
    });
    approach(site.plots[0]);
    expect(button.hidden).toBeFalse();
    expect(button.textContent).toBe('Pick a quince');
    expect(scene.depthItems(camera).find(item => item.garden).bare).toBeFalse();
    button.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('village-pick-grown-quince', { provisionerSide: -1, treeId: orchardStarterTreeId(0) });
    scene.update(player);
    expect(button.hidden).toBeTrue();
    expect(scene.depthItems(camera).find(item => item.garden).bare).toBeTrue();
    expect(document.querySelector('[data-orchard-satchel]').textContent).toContain('Fruit: 1 quince');
    approach(preservingHearth(layout, -1).walk.at(-1));
    expect(button.textContent).toBe('Make quince jam');
  });

  it('guides to and picks from the selected tree when two trees share a variety', async () => {
    const starter = { id: orchardStarterTreeId(0), branch: 0, point: site.plots[0], stage: 'harvested', pickedDay: quincePickingDay() };
    const second = { ...starter, id: 'cfefe33f-2ebc-462d-ba7f-402a4301da77', point: { x: 312, y: -116 }, pickedDay: null };
    record = { ...record, preservingHearthAvailable: true, provisionerSide: -1,
      orchard: { site, stages: ['harvested', 'undiscovered'], trees: [starter, second] } };
    const button = document.querySelector('[data-village-action]');
    save.and.resolveTo(true);
    approach(starter.point);
    expect(button.hidden).toBeTrue();
    approach(second.point);
    const destinations = scene.destinations(false);
    expect(destinations.find(target => target.id === second.id)).toEqual(jasmine.objectContaining({
      label: jasmine.stringMatching(/tree 2$/), worldX: second.point.x, worldY: second.point.y
    }));
    const trees = scene.depthItems(camera).filter(item => item.garden);
    expect(trees.map(tree => tree.id)).toEqual([starter.id, second.id]);
    expect(trees[1].form).not.toEqual(trees[0].form);
    button.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('village-pick-grown-quince', { provisionerSide: -1, treeId: second.id });
  });

  it('turns the carried fruit into a seed and plants it through the existing preview', async () => {
    const starter = { id: orchardStarterTreeId(0), branch: 0, point: site.plots[0], stage: 'harvested', pickedDay: quincePickingDay() };
    record = { ...record, preservingHearthAvailable: true,
      orchard: { ...record.orchard, stages: ['harvested', 'undiscovered'], trees: [starter] },
      village: { carryingQuince: true, provisionerSide: -1 } };
    save.and.callFake(async (command, args) => {
      if (command === 'village-save-quince-seed') {
        record = { ...record, village: { ...record.village, carryingQuince: false },
          orchard: { ...record.orchard, savedQuinceSeed: true } };
      } else {
        record = { ...record, orchard: { site, stages: record.orchard.stages, trees: [starter,
          { id: args.treeId, branch: 0, point: args.plot, stage: 'planted', pickedDay: null,
            ripensAt: Date.now() + QUINCE_FIRST_GROWTH_MS }] } };
      }
      return true;
    });
    satchelPanel.hidden = false;
    player = { worldX: 224, worldY: -230 };
    scene.update(player);
    const fruit = document.querySelector('[data-orchard-fruit]');
    const saveSeed = document.querySelector('[data-orchard-save-seed]');
    const choose = document.querySelector('[data-orchard-choose="saved-quince"]');
    expect(fruit.hidden).toBeFalse();
    expect(choose.closest('li').hidden).toBeTrue();
    saveSeed.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('village-save-quince-seed', { provisionerSide: -1 });
    expect(fruit.hidden).toBeTrue();
    expect(choose.closest('li').hidden).toBeFalse();
    expect(document.activeElement).toBe(choose);
    choose.click();
    document.querySelector('[data-orchard-cancel]').click();
    expect(save.calls.count()).toBe(1);

    satchelPanel.hidden = false;
    scene.update(player);
    choose.click();
    const ghost = scene.depthItems(camera).find(item => item.ghost);
    const confirm = document.querySelector('[data-orchard-confirm]');
    expect(confirm.disabled).withContext(document.querySelector('[data-orchard-preview]').textContent).toBeFalse();
    expect(satchelPanel.hidden).toBeTrue();
    confirm.click();
    await Promise.resolve();
    const { treeId } = save.calls.mostRecent().args[1];
    expect(save.calls.mostRecent().args).toEqual(['orchard-plant-saved-quince', { treeId, plot: ghost.point }]);
    expect(treeId).not.toBe(starter.id);
    expect(scene.depthItems(camera).find(item => item.id === treeId)).toEqual(jasmine.objectContaining({
      point: ghost.point, form: ghost.form, bare: true
    }));
    expect(scene.destinations(false).find(target => target.id === treeId).worldX).toBe(ghost.point.x);
  });

  it('shows where the remaining jar is after Tansy’s one trade and lets the player display it', async () => {
    const approachPoint = preservingHearth(layout, -1).walk.at(-1);
    record = { ...record, preservingHearthAvailable: true, village: { standArrangement: 'barter-mat',
      acceptedOffers: [TANSY_OFFER.id], goods: { satchel: { [QUINCE_JAM]: 1 }, 'cart-trim': { [WOVEN_TRIM]: 1 } } } };
    const put = document.querySelector('[data-display-jar]'), take = document.querySelector('[data-pack-item]');
    const trade = document.querySelector('[data-barter-jar]'), display = document.querySelector('[data-display-item]');
    save.and.callFake(async (_action, { item, from, to }) => {
      const goods = { ...record.village.goods, [to]: { [item]: 1 } };
      delete goods[from];
      record = { ...record, village: { ...record.village, goods } };
      return true;
    });
    approach({ x: approachPoint.x - 28, y: approachPoint.y });
    document.querySelector('[aria-controls="forest-village-stand"]').click();
    expect(display.textContent).toBe('The barter mat is empty. 1 jar in your Satchel.');
    expect(document.querySelector('[data-customer]').textContent).toContain('Anything you display here stays yours.');
    expect(trade.hidden).toBeTrue();
    expect(put.textContent).toBe('Display quince jam');
    put.click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnceWith('village-move-item', { provisionerSide: -1, item: QUINCE_JAM, from: 'satchel', to: 'stand' });
    expect(display.textContent).toBe('Quince jam on the barter mat. 0 jars in your Satchel.');
    expect(trade.hidden).toBeTrue();
    take.click();
    await Promise.resolve();
    expect(display.textContent).toBe('The barter mat is empty. 1 jar in your Satchel.');
  });
});
