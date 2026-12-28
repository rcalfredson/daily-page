import { playGrid } from './forest-play-build.js';
import { createForestSpatialScene } from './forest-spatial-scene.js';
import { emptySpatialBuild, spatialBuildTimber, spatialFootprintClear } from './forest-spatial-construction.js';
import { GROUND_SUPPORT } from './forest-space.js';
import { structureTimber } from './forest-structure.js';
import { forestStructureSiteAllowed, homesteadPlacementAllowed } from './forest-home-reservations.js';
import { createHomesteadClient } from './forest-homestead-client.js';
import { createForestBuildingScene } from './forest-building-scene.js';
import { forestBuildingTimber, forestFencesClear } from './forest-building-pieces.js';

export function installSaveNotice(viewport) {
  const saveNotice = document.createElement('div'); saveNotice.className = 'owner-forest__status forest-homestead-save';
  saveNotice.innerHTML = '<span role="status" aria-live="polite" data-save-status></span><button type="button" data-save-retry hidden>Retry save</button>';
  viewport.querySelector('.owner-forest__status-stack').append(saveNotice);
}

export function materialDisplay(viewport) {
  const materials = viewport.querySelector('[data-homestead-materials]');
  return function updateMaterials(record) {
    if (!materials) return;
    for (const material of ['timber', 'cloth']) {
      materials.querySelector(`[data-available-${material}]`).textContent = record.holdings[material];
      materials.querySelector(`[data-cart-${material}]`).textContent = record.cartCommitment?.[material] ?? 0;
    }
    const pieceTimber = materials.querySelector('[data-piece-timber]');
    if (pieceTimber) {
      pieceTimber.textContent = forestBuildingTimber(record.pieces) + structureTimber(record.structures) + spatialBuildTimber(record.spatial);
      materials.querySelectorAll('[data-building-material]').forEach(cell => { cell.hidden = false; });
    }
    materials.hidden = false;
  };
}

// The established-home extension supplies its additional obstacles and activity restrictions.
export function createConstructionTools(api, { viewport, bar, saves, integrated, spatialEnabled,
  structureEnabled, shelter, canWalk, canBuild, canUseBench, saveBlocked, say, read, scene, canEdit, siteAllowed }) {
  const { deckBankSample } = playGrid(read().playBuild?.layout);
  const emptySpace = emptySpatialBuild(0);
  let spatialRecord, spatialSource;
  function readSpatial() {
    const previousSaved = read();
    if (spatialSource !== previousSaved) {
      spatialSource = previousSaved;
      spatialRecord = { ...(previousSaved.spatial ?? emptySpace), timber: previousSaved.holdings.timber,
        revision: previousSaved.revision };
    }
    return spatialRecord;
  }
  const useSpatial = p => Boolean(spatial && (spatial.isOpen() || spatial.hasPlayBuild() || p.support && p.support !== GROUND_SUPPORT
    || read().spatial?.joints.some(joint => Math.hypot(p.worldX - joint.x, p.worldY - joint.y) <= 275)
    || read().spatial?.benches.some(bench => Math.hypot(p.worldX - bench.x, p.worldY - bench.y) <= 65)));
  const buildSample = p => {
    const { terrain } = scene();
    return spatialEnabled && terrain.sampleBuildGround ? terrain.sampleBuildGround(p) : terrain.sample(p);
  };
  const spatial = integrated && saves && (spatialEnabled || read().spatial)
    ? createForestSpatialScene(api, {
      read: readSpatial, playOwner: spatialEnabled ? read() : null,
      readProjection: spatialEnabled && api.orbitProjection,
      openButton: document.createElement('button'),
      canEdit: () => spatialEnabled && canEdit(), canPlay: () => spatialEnabled && canBuild(),
      recover: () => ({ x: 0, y: 0, z: 0, support: GROUND_SUPPORT }),
      ground(x, y, floors) {
        const p = { worldX: x, worldY: y, radius: 8 };
        const { terrain, placements } = scene();
        const land = buildSample(p);
        const sample = floors && land.surface === 'bank' && !land.walkable
          ? deckBankSample(land, { ...p, radius: api.state().player.radius ?? 12 }, floors) : land;
        const loaded = sample.surface !== 'unloaded' && api.regionLoaded(p);
        const placeable = sample.placeable && loaded && !api.occupied(p) && api.travelerClear(p)
          && siteAllowed(p)
          && placements.every(tree => Math.hypot(x - tree.worldX, y - tree.worldY) > tree.collisionRadius + 24);
        if (!sample.walkable) {
          const solid = sample.surface === 'escarpment';
          return { z: solid ? terrain.reliefHeight(p) : 0, solid, loaded, placeable: false, reserved: true, walkable: false };
        }
        return { z: terrain.elevation(p) || terrain.reliefHeight(p), valley: sample.valley, loaded, placeable, reserved: !placeable };
      },
      groundStep(from, to, floors) {
        if (!api.travelerClear(to)) return false;
        const destination = buildSample(to);
        if (destination.valley) return canWalk(from, to, buildSample);
        // canMove also tests the starting point as bare terrain. At the
        // shoreline the spatial walker already checked support on the deck.
        if (floors.length && destination.surface === 'bank') {
          return canWalk(from, to, p => deckBankSample(buildSample(p), p, floors));
        }
        return api.state().terrain.canMove(from, to) && canWalk(from, to);
      },
      async submit(command) {
        const state = saves.snapshot();
        if (state.status === 'reload') { window.location.reload(); return { saved: false }; }
        const { action, id, point, start, height, ends, attachments, corners, from, grounded, rotation, support } = command;
        const edit = Object.fromEntries(Object.entries({ action, id, point, start, height, ends, attachments, corners, from, grounded, rotation, support })
          .filter(([, value]) => value !== undefined));
        const saved = state.pending?.action === 'spatial-edit' ? await saves.retry() : state.status === 'stale'
          ? (await saves.refresh(), false) : await saves.save('spatial-edit', { edit });
        const now = saves.snapshot();
        if (now.pending?.action === 'spatial-edit') throw new Error('Spatial save unconfirmed');
        return { saved, message: now.message };
      }
    }) : null;
  const building = integrated && saves && viewport.querySelector('[data-build-open]')
    ? createForestBuildingScene({ api, dock: bar, read, blocked: saveBlocked, say,
      canPlace: () => canBuild() && !api.state().busy && !shelter?.isOpen() && !spatial?.isOpen()
        && (!api.state().player.support || api.state().player.support === GROUND_SUPPORT),
      openSpatial: spatialEnabled ? () => spatial.open() : null,
      canOpenSpatial: () => canBuild() && !api.state().busy && !shelter?.isOpen() && !spatial?.isOpen(),
      spatialBench: spatialEnabled ? {
        available: () => {
          const { support } = api.state().player;
          return support && support !== GROUND_SUPPORT && !support.startsWith('play/') && canBuild() && canEdit();
        },
        place: () => spatial.placeBench()
      } : null,
      openShelter: structureEnabled ? () => shelter.open() : null,
      canSit: () => canUseBench() && !api.state().busy && !spatial?.isOpen()
        && (!api.state().player.support || api.state().player.support === GROUND_SUPPORT), canRemainSeated: canUseBench,
      canReach: (from, to) => api.state().terrain.canMove(from, to) && api.travelerClear(to) && canWalk(from, to),
      canEditFence: saves.canQueueFenceEdit, moveFence: saves.queueFenceMove, packFence: saves.queueFencePack,
      save: (action, extra) => saves.save(action, extra) }) : null;
  return { spatial, building, useSpatial };
}

export function createConstructionExtension(api, initial) {
  const viewport = document.querySelector('[data-owner-forest-viewport]');
  const dock = viewport.querySelector('[data-owner-forest-dock]');
  const bar = document.createElement('section');
  bar.className = 'home-study-bar';
  dock.prepend(bar);
  viewport.dataset.forestCompactDock = 'true';
  const spatialEnabled = Boolean(viewport.querySelector('[data-spatial-enabled="true"]'));
  installSaveNotice(viewport);
  const status = viewport.querySelector('[data-save-status]');
  const retry = viewport.querySelector('[data-save-retry]');
  const updateMaterials = materialDisplay(viewport);
  let record = initial, moving = [], building, noticeTimer;
  const saves = createHomesteadClient({ initial, onChange });
  function onChange(state) {
    if (state.record.established || !state.record.holdings) { window.location.reload(); return; }
    clearTimeout(noticeTimer);
    record = state.record;
    moving = state.movingFences.map(({ point, rotation }) => ({ kind: 'fence', point, rotation }));
    updateMaterials(record);
    status.textContent = state.status === 'saved' ? '' : state.message;
    retry.hidden = !state.pending && !state.queuedFenceCount && !['stale', 'reload'].includes(state.status);
    retry.disabled = state.busy;
    retry.textContent = state.status === 'reload' ? 'Reload forest' : state.status === 'stale' ? 'Retry loading' : 'Retry save';
    building?.saved(state);
    api.requestRender();
  }
  retry.onclick = () => saves.snapshot().status === 'reload' ? window.location.reload() : saves.retry();
  const saveBlocked = () => {
    const state = saves.snapshot();
    return state.busy || Boolean(state.pending || state.queuedFenceCount) || ['stale', 'reload'].includes(state.status);
  };
  const fencesClear = (p, from) => forestFencesClear(record.pieces, p, from) && forestFencesClear(moving, p, from);
  function canWalk(from, to, sample = api.state().terrain.sample) {
    const { placements } = api.state();
    const dx = to.worldX - from.worldX, dy = to.worldY - from.worldY;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
    let prior = from;
    for (let i = 1; i <= steps; i++) {
      const p = { ...to, worldX: from.worldX + dx * i / steps, worldY: from.worldY + dy * i / steps };
      if (!api.regionLoaded(p) || !sample(p).walkable || api.occupied(p) || !fencesClear(p, prior)
        || placements.some(t => Math.hypot(p.worldX - t.worldX, p.worldY - t.worldY) <= p.radius + t.collisionRadius)) return false;
      prior = p;
    }
    return true;
  }
  const tools = createConstructionTools(api, {
    viewport, bar, saves, integrated: true, spatialEnabled, canWalk, read: () => record, scene: api.state,
    canBuild: () => spatialEnabled, canUseBench: () => true, canEdit: () => spatialEnabled, saveBlocked,
    say(message) {
      clearTimeout(noticeTimer);
      status.textContent = message;
      noticeTimer = setTimeout(() => { status.textContent = ''; }, 4500);
    },
    siteAllowed: p => forestStructureSiteAllowed(record, p) && forestFencesClear(moving, p)
  });
  const { spatial, useSpatial } = tools;
  building = tools.building;
  if (!spatialEnabled) viewport.querySelector('[data-build-from-satchel]').hidden = true;
  onChange(saves.snapshot());
  const placing = () => building.active() || spatial.isOpen();
  return {
    saves, reserveDock: true,
    restorePosition: p => useSpatial(p) ? spatial.restorePosition(p) : canWalk(p, p),
    playerDepth: spatial.playerDepth,
    travelerSiteAllowed: p => homesteadPlacementAllowed(record, p),
    travelerInteractionAllowed: () => !placing(),
    plantingActive: placing,
    plantingClick: event => spatial?.plantingClick(event) || building?.aim(event),
    sceneRightClick: event => spatial?.sceneRightClick(event),
    plantingKey: event => spatial?.plantingKey(event) || building?.key(event),
    placementControlsContain: target => spatial?.placementControlsContain(target) || building?.placementControlsContain(target),
    placementWalkControl: target => spatial?.placementWalkControl(target) || building?.placementWalkControl(target),
    placementTouchTap: event => spatial?.placementTouchTap(event),
    placementTouchAim: (event, dragging) => spatial?.placementTouchAim(event) || building?.placementTouchAim(event, dragging),
    walked: () => building?.walked(),
    returnClear: p => spatialFootprintClear(record.spatial, p) && fencesClear(p),
    placementAllowed: p => homesteadPlacementAllowed(record, { ...p, radius: 26 }) && fencesClear({ ...p, radius: 26 }),
    orbitContent: () => ({ record, spatialView: spatial.readView }),
    orbitBuilding: spatial.isOpen,
    orbitSeated: spatial.hidePlayer,
    hidePlayer: () => building.seated() || spatial.hidePlayer(),
    reset() {
      building.stop(); building.stand(); spatial.close(); spatial.stand();
      return false;
    },
    canWalk,
    move(player, direction, elapsed) {
      if (document.hidden || api.state().walkingBlocked) return player;
      building.stand();
      if (useSpatial(player)) return spatial.move(player, direction, elapsed);
      if (player.support) { delete player.support; delete player.worldZ; }
      return null;
    },
    update(time) {
      building.update(api.state());
      spatial.update(time);
    },
    placementPaintBounds: building.placementPaintBounds,
    depthItems: camera => [...building.depthItems(camera), ...spatial.depthItems(camera)],
    paintDepth(ctx, item, camera) {
      if (item.type === 'spatial-build') spatial.paintDepth(ctx, item, camera);
      else building.paint(ctx, item, camera);
    }
  };
}
