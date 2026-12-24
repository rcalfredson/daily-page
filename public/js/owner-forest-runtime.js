import { installForestPresentation } from './owner-forest-presentation.js';
import { createOrbitTouch } from './owner-forest-touch.js';
import { createForestNavigation } from './forest-navigation.js';
import { createOwnerForestGarden } from './owner-forest-garden.js';
import { createOwnerForestTerrainScene } from './owner-forest-terrain-scene.js';
import { forestWritingPostPath, forestMarkerWritingPostPath } from './forest-writing-navigation.js';
import {
  focusedForestPlacement,
  forestTouchGestureIntent,
  FOREST_AMBIENT_WIND,
  forestFoliageMotionGroupDisplacement,
  forestPlacementWindParameters,
  normalizedMovement,
  placementVisualRect,
  touchMovement,
  visibleForestPlacements
} from './forest-scene-math.js';
import {
  advanceForestHumanoidMotion,
  createForestHumanoidMotion,
  FOREST_HUMANOID_PROFILES,
  paintForestHumanoid
} from './forest-humanoid.js';
import {
  forestAuthoredFailureResolution,
  forestAuthoredClientHasSupportedFormat,
  projectForestAuthoredPendingMarker,
  projectForestAuthoredPendingMarkers,
  runForestAuthoredMutationWithRetry
} from './owner-forest-authored-sync.js';
import {
  FOREST_OWNER_GROUND_PRESENTATION_CONFIG,
  sampleOwnerForestGroundPresentation
} from './owner-forest-environment.js';
import {
  decodeOwnerForestRaster,
  createOwnerForestUuid,
  moveOwnerForestPlayer,
  OWNER_FOREST_COORDINATE_LIMIT,
  ownerForestAssetBatches,
  ownerForestCamera,
  ownerForestCellId,
  ownerForestCellsAround,
  ownerForestFocusedMarker,
  ownerForestJoystickOffset,
  OWNER_FOREST_MARKER_RADIUS,
  ownerForestMarkerAtPoint,
  ownerForestMarkerPreview,
  ownerForestMovementDirection,
  ownerForestPlacementAtPoint,
  ownerForestPositionCollides,
  ownerForestReturnSpawn,
  ownerForestSceneryOccludesPlacement,
  replaceOwnerForestAuthoredRegion
} from './owner-forest-scene.js';

export function startOwnerForest({ createExtension = () => null, createTraveler, createOrbit, unifiedNavigation = false, positionNamespace } = {}) {
  const payload = document.getElementById('owner-forest-bootstrap');
  const copyPayload = document.getElementById('owner-forest-copy');
  const viewport = document.querySelector('[data-owner-forest-viewport]');
  const canvas = document.querySelector('[data-owner-forest-canvas]');
  if (!payload || !copyPayload || !viewport || !canvas) return;
  const bootstrap = JSON.parse(payload.textContent);
  const copy = JSON.parse(copyPayload.textContent);
  const forestSeed = bootstrap.environment?.seed;
  const positionKey = forestSeed && `forest-position:${forestSeed}${positionNamespace ? `:${positionNamespace}` : ''}`;
  const terrainToken = bootstrap.terrain?.token ?? null;
  const savedPosition = bootstrap.returnDestination ? null : readSavedPosition();
  const context = canvas.getContext('2d');
  const terrain = createOwnerForestTerrainScene({ descriptor: bootstrap.terrain });
  let terrainRetryAfter = 0;
  const placementsById = new Map();
  const markersById = new Map();
  const pendingMarkerMutations = new Map();
  const assetsByKey = new Map();
  const spritesByKey = new Map();
  const loadedCells = new Set();
  const loadedAuthoredCells = new Set();
  const groundSamples = new Map();
  const keys = { left: false, right: false, up: false, down: false };
  const pointer = {
    id: null,
    type: null,
    aiming: false,
    orbiting: false,
    walkControl: false,
    originX: 0,
    originY: 0,
    x: 0,
    y: 0,
    maximumDistance: 0
  };
  const camera = { x: 0, y: 0, width: 0, height: 0 };
  let player = { ...(bootstrap.returnDestination?.spawn || bootstrap.spawn), ...savedPosition };
  let returnedMarkerId = bootstrap.returnDestination?.markerId || null;
  let markerInspectionRequest = 0;
  let returnedTreeId = bootstrap.returnDestination?.treeId || null;
  let returnArrivalPending = Boolean(returnedTreeId);
  let restoringPosition = Boolean(savedPosition), gardenLoaded = false;
  const arrivalPending = () => returnArrivalPending || restoringPosition;
  let positionToSave = null, nextPositionWrite = 0;
  let playerMotion = createForestHumanoidMotion('down');
  let focusedTree = null;
  let focusedMarker = null;
  let frame = null;
  let orbitPainted = false;
  let lastTime = null;
  let lastPaintTime = -Infinity;
  let loading = false;
  let loadFailure = false;
  let loadedInitialGrove = false;
  let retryNearbyAfter = 0;
  let authoredLoading = false;
  let authoredState = 'loading';
  let inspectedTreeId = null;
  let inspectedMarkerId = null;
  let inspectionRequest = 0;
  let inspectedTreeRevision = null;
  let translationCursor = null;
  let translationsLoading = false;
  const translationPaths = new Set();
  let inspectedWritingPath = null;
  const placement = {
    active: false,
    mode: null,
    movingObjectId: null,
    writingContext: null,
    preview: null,
    request: null,
    saving: false
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const status = document.querySelector('[data-owner-forest-status]');
  const joystick = document.querySelector('[data-owner-forest-joystick]');
  const joystickStick = document.querySelector('[data-owner-forest-joystick-stick]');
  const nearby = document.querySelector('[data-owner-forest-nearby]');
  const inspectButton = document.querySelector('[data-owner-forest-inspect]');
  const reset = document.querySelector('[data-owner-forest-reset]');
  const placeMarker = document.querySelector('[data-owner-forest-place-marker]');
  const markWriting = document.querySelector('[data-owner-forest-mark-writing]');
  const placementWriting = document.querySelector('[data-owner-forest-placement-writing]');
  const placementWritingTitle = document.querySelector('[data-owner-forest-placement-writing-title]');
  const placementWritingHelp = document.querySelector('[data-owner-forest-placement-writing-help]');
  const authoredStatus = document.querySelector('[data-owner-forest-authored-status]');
  const authoredStatusCopy = document.querySelector('[data-owner-forest-authored-status-copy]');
  const authoredRetry = document.querySelector('[data-owner-forest-authored-retry]');
  const syncStatus = document.querySelector('[data-owner-forest-sync-status]');
  const syncStatusCopy = document.querySelector('[data-owner-forest-sync-status-copy]');
  const syncActions = document.querySelector('[data-owner-forest-sync-actions]');
  const syncRetry = document.querySelector('[data-owner-forest-sync-retry]');
  const syncRevert = document.querySelector('[data-owner-forest-sync-revert]');
  const placementPanel = document.querySelector('[data-owner-forest-placement]');
  const placementStatus = document.querySelector('[data-owner-forest-placement-status]');
  const placementSave = document.querySelector('[data-owner-forest-placement-save]');
  const placementCancel = document.querySelector('[data-owner-forest-placement-cancel]');
  const inspection = document.querySelector('[data-owner-forest-inspection]');
  const inspectionBackdrop = document.querySelector('[data-owner-forest-inspection-backdrop]');
  const inspectionClose = document.querySelector('[data-owner-forest-inspection-close]');
  const inspectionStatus = document.querySelector('[data-owner-forest-inspection-status]');
  const inspectionContent = document.querySelector('[data-owner-forest-inspection-content]');
  const inspectionTitle = document.querySelector('[data-owner-forest-inspection-title]');
  const inspectionSpecies = document.querySelector('[data-owner-forest-inspection-species]');
  const inspectionDate = document.querySelector('[data-owner-forest-inspection-date]');
  const inspectionLanguage = document.querySelector('[data-owner-forest-inspection-language]');
  const inspectionLink = document.querySelector('[data-owner-forest-inspection-link]');
  const hideTree = document.querySelector('[data-owner-forest-hide-tree]');
  const translationsWrap = document.querySelector('[data-owner-forest-translations-wrap]');
  const translationsList = document.querySelector('[data-owner-forest-translations]');
  const translationsMore = document.querySelector('[data-owner-forest-translations-more]');
  const nearbyCopy = document.querySelector('[data-owner-forest-nearby-copy]');
  const markerInspection = document.querySelector('[data-owner-forest-marker-inspection]');
  const markerClose = document.querySelector('[data-owner-forest-marker-close]');
  const markerStatus = document.querySelector('[data-owner-forest-marker-status]');
  const markerWriting = document.querySelector('[data-owner-forest-marker-writing]');
  const markerDescription = document.querySelector('[data-owner-forest-marker-description]');
  const markerList = document.querySelector('[data-owner-forest-marker-list]');
  const markerWritingTitle = document.querySelector('[data-owner-forest-marker-writing-title]');
  const markerWritingLink = document.querySelector('[data-owner-forest-marker-writing-link]');
  const markerWritingStatus = document.querySelector('[data-owner-forest-marker-writing-status]');
  const markerActions = document.querySelector('[data-owner-forest-marker-actions]');
  const markerMove = document.querySelector('[data-owner-forest-marker-move]');
  const markerRemove = document.querySelector('[data-owner-forest-marker-remove]');
  const markerConfirm = document.querySelector('[data-owner-forest-marker-confirm]');
  const markerRemoveConfirm = document.querySelector('[data-owner-forest-marker-remove-confirm]');
  const markerRemoveCancel = document.querySelector('[data-owner-forest-marker-remove-cancel]');
  const more = document.querySelector('[data-owner-forest-more]');
  const morePanel = document.querySelector('[data-owner-forest-more-panel]');
  function closeMore() {
    if (!morePanel) return;
    morePanel.hidden = true;
    morePanel.querySelector('details[name="forest-more-actions"][open]')?.removeAttribute('open');
    more.setAttribute('aria-expanded', 'false');
    viewport.dataset.moreOpen = 'false';
  }
  more?.addEventListener('click', () => {
    const opening = morePanel.hidden;
    closeMore();
    morePanel.hidden = !opening;
    more.setAttribute('aria-expanded', String(opening));
    viewport.dataset.moreOpen = String(opening);
  });
  viewport.addEventListener('pointerdown', event => {
    if (morePanel && !morePanel.hidden && !morePanel.contains(event.target) && event.target !== more) closeMore();
  });
  document.querySelector('[data-owner-forest-dock]')?.addEventListener('click', event => {
    if (event.target.closest('button') && !event.target.closest('[data-owner-forest-more], [data-homestead-start]')) closeMore();
  });
  viewport.addEventListener('keydown', event => {
    if (event.key === 'Escape' && morePanel && !morePanel.hidden) {
      closeMore(); more.focus({ preventScroll: true });
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);

  let extension = null, traveler = null, orbit = null;
  const navigation = unifiedNavigation ? createForestNavigation({
    dock: document.querySelector('[data-owner-forest-dock]'), more: morePanel,
    focus: () => viewport.focus({ preventScroll: true }),
    state: () => ({ player, rotation: orbit?.active() ? orbit.rotation() : extension?.navigationRotation?.(),
      available: !arrivalPending() && !placement.active && !inspectedTreeId && !inspectedMarkerId
      && document.querySelector('[data-forest-garden]').hidden && document.querySelector('[data-garden-toolbar]').hidden })
  }) : null;
  const garden = createOwnerForestGarden({
    navigation,
    terrainToken: bootstrap.terrain?.token || null,
    terrain, requestRender, focusViewport: () => viewport.focus({ preventScroll: true }),
    state: () => ({ player, placements: [...placementsById.values()],
      markers: [...markersById.values()], placementAllowed: p => extension?.placementAllowed?.(p, 'garden') !== false, facingRadians: playerMotion.targetFacingRadians,
      available: !extension?.hidePlayer?.() && !extension?.plantingActive?.() && !arrivalPending() && !placement.active && !inspectedTreeId && !inspectedMarkerId
        && currentAuthoredCellsReady() && ['ready', 'notice'].includes(authoredState) })
  });

  const extensionApi = {
    navigation,
    orbitProjection: createOrbit && (() => orbit?.active() ? orbit.projection() : null),
    worldSeed: bootstrap.environment?.seed,
    closeMore,
    writingTreeAppearance(tree) {
      const asset = assetsByKey.get(tree.assetKey);
      if (!asset) return tree;
      return {
        ...tree,
        spatial: asset.spatial?.version === 1 ? asset.spatial : undefined,
        height: asset.dimensions.height * tree.scale
      };
    },
    state() {
      const walkingBlocked = Boolean(inspectedTreeId || inspectedMarkerId || arrivalPending() || traveler?.open())
        || !document.querySelector('[data-forest-garden]').hidden
        || !document.querySelector('[data-garden-toolbar]').hidden;
      return {
        player: { ...player }, camera, terrain, facingRadians: playerMotion.targetFacingRadians, playerMotion,
        reducedMotion: reducedMotion.matches, placements: [...placementsById.values()],
        walkingBlocked, busy: walkingBlocked || placement.active
      };
    },
    occupied: p => garden.intersects(p) || [...markersById.values()].some(m =>
      Math.hypot(m.worldX - p.worldX, m.worldY - p.worldY) <= 9 + p.radius),
    travelerClear: p => !traveler?.blocksMovement(p),
    ownsTansyFrame: () => bootstrap.traveler?.frameOwned === true,
    amberClearingEnabled: Boolean(bootstrap.traveler),
    knowsAmberClearing: () => bootstrap.traveler?.amberClearingClue === true,
    regionLoaded: p => {
      const radius = p.radius || 0;
      return [-radius, radius].every(dx => [-radius, radius].every(dy => {
        const id = ownerForestCellId({ cellX: Math.floor((p.worldX + dx) / bootstrap.spatialIndex.cellSize),
          cellY: Math.floor((p.worldY + dy) / bootstrap.spatialIndex.cellSize) });
        return loadedCells.has(id) && loadedAuthoredCells.has(id);
      }));
    },
    async ensurePlacementGround(footprint) {
      const missing = footprint.find(p => terrain.sample(p).surface === 'unloaded');
      if (missing) await terrain.ensure(missing);
      retryNearbyAfter = 0;
      await Promise.all([loadNearbyCells(), loadNearbyAuthoredCells()]);
    },
    setPlayer: position => {
      const before = player;
      player = { ...player, ...position };
      if (player.worldX !== before.worldX || player.worldY !== before.worldY) rememberPosition(window.performance.now());
      clearPointer(); Object.keys(keys).forEach(key => { keys[key] = false; });
      frameCamera();
      loadNearbyCells(); loadNearbyAuthoredCells(); updateFocus(); requestRender();
    },
    requestRender,
    reframe() { frameCamera(); requestRender(); },
    reloadRegions: () => {
      loadedCells.clear(); loadedAuthoredCells.clear(); retryNearbyAfter = 0;
      loadNearbyCells(); loadNearbyAuthoredCells();
    },
    focus: () => viewport.focus({ preventScroll: true })
  };
  extension = createExtension(extensionApi);
  traveler = bootstrap.traveler && createTraveler?.({
    ...extensionApi, spawn: bootstrap.spawn, memory: bootstrap.traveler,
    canRest: p => extension?.travelerSiteAllowed?.(p) !== false,
    canTalk: () => extension?.travelerInteractionAllowed?.() !== false,
    fittedCart: () => extension?.travelerFittedCart?.(),
    provisioner: () => extension?.provisioner?.(),
    orchardProgress: () => extension?.orchardProgress?.(),
    orchardStatus: walled => extension?.orchardSurveyStatus?.(walled),
    surveyOrchard: walled => extension?.surveyOrchard?.(walled)
  });
  // The spatial development gate still controls whether this renderer exists.
  const classicView = new URLSearchParams(window.location.search).get('forestView') === 'classic';
  orbit = createOrbit?.(extensionApi, canvas, {
    plan: () => !classicView || Boolean(extension?.orbitBuilding?.()),
    available: () => loadedInitialGrove && !arrivalPending() && !placement.active
      && viewport.dataset.hudGardenPlacing !== 'true'
      && (!extension?.plantingActive?.() || extension?.orbitBuilding?.())
      && (!extension?.hidePlayer?.() || extension?.orbitSeated?.())
      && !extension?.perspectiveActive?.(),
    readTraveler: () => traveler?.orbitActors(),
    readContent: () => extension?.orbitContent?.(),
    readEntities: (bounds, trees) => ({
      trees: trees.map(extensionApi.writingTreeAppearance),
      markers: [...markersById.values()],
      plants: garden.depthItems(bounds).flatMap(item => item.plant && !item.plant.preview ? [item.plant] : [])
    })
  });

  function cellQuery(cells) {
    return cells.map(ownerForestCellId).join(',');
  }

  function readSavedPosition() {
    if (!positionKey) return null;
    try {
      const saved = JSON.parse(window.localStorage.getItem(positionKey));
      if (saved?.terrainToken === terrainToken && [saved.worldX, saved.worldY].every(
        value => Number.isFinite(value) && Math.abs(value) <= OWNER_FOREST_COORDINATE_LIMIT
      )) return {
        worldX: saved.worldX, worldY: saved.worldY,
        ...(typeof saved.support === 'string' && Number.isFinite(saved.worldZ)
          ? { support: saved.support, worldZ: saved.worldZ } : {})
      };
    } catch { /* The forest can be entered without access to browser storage. */ }
    return null;
  }

  function flushPosition(time = window.performance.now()) {
    if (!positionToSave) return;
    try { window.localStorage.setItem(positionKey, JSON.stringify(positionToSave)); }
    catch { /* The forest can be visited without access to browser storage. */ }
    positionToSave = null;
    nextPositionWrite = time + 1000;
  }

  function rememberPosition(time) {
    if (!positionKey || player.support?.startsWith('play/') || arrivalPending() || extension?.hidePlayer?.()) return;
    positionToSave = { worldX: player.worldX, worldY: player.worldY, terrainToken,
      ...(player.support ? { support: player.support, worldZ: player.worldZ } : {}) };
    if (time >= nextPositionWrite) flushPosition(time);
  }

  function setStatus(message, { failed = false, quiet = false, state = 'notice' } = {}) {
    status.textContent = message;
    status.dataset.state = state;
    status.dataset.failed = failed ? 'true' : 'false';
    status.hidden = quiet;
    const info = document.querySelector('[data-owner-forest-info]');
    if (info) info.textContent = message;
  }

  function currentAuthoredCellsReady() {
    return ownerForestCellsAround(player, bootstrap.spatialIndex.cellSize)
      .every(cell => loadedAuthoredCells.has(ownerForestCellId(cell)));
  }

  function setAuthoredStatus(message, {
    state = 'notice', failed = false, retry = false
  } = {}) {
    authoredState = state;
    authoredStatusCopy.textContent = message;
    authoredStatus.dataset.state = state;
    authoredStatus.dataset.failed = failed ? 'true' : 'false';
    authoredRetry.hidden = !retry;
    placeMarker.disabled = arrivalPending() || placement.active || !currentAuthoredCellsReady()
      || !['ready', 'notice'].includes(authoredState);
  }

  function failedPendingMutations() {
    return [...pendingMarkerMutations.values()].filter(pending => pending.phase === 'failed');
  }

  function refreshSyncStatus() {
    const failed = failedPendingMutations();
    const count = pendingMarkerMutations.size;
    syncStatus.hidden = count === 0;
    syncStatus.dataset.failed = failed.length ? 'true' : 'false';
    syncActions.hidden = failed.length === 0;
    syncRetry.disabled = failed.length === 0;
    syncRevert.disabled = failed.length === 0;
    if (failed.length) {
      syncStatusCopy.textContent = failed.length === 1
        ? copy.markers.unsyncedPending : copy.markers.unsyncedPendingMany;
    } else if (count) {
      syncStatusCopy.textContent = count === 1
        ? copy.markers.syncingPending : copy.markers.syncingPendingMany;
    } else syncStatusCopy.textContent = '';
  }

  function markerFromApi(object) {
    if (!forestAuthoredClientHasSupportedFormat(object)) return null;
    const worldX = object.worldX ?? object.placement?.worldX;
    const worldY = object.worldY ?? object.placement?.worldY;
    if (!Number.isSafeInteger(worldX) || !Number.isSafeInteger(worldY)
      || typeof object.objectId !== 'string'
      || !Number.isSafeInteger(object.recordRevision)) return null;
    return {
      objectId: object.objectId,
      kind: object.kind,
      schemaVersion: object.schemaVersion || 1,
      writingLink: object.writingLink || null,
      worldX,
      worldY,
      appearance: object.appearance,
      recordRevision: object.recordRevision,
      changedAt: object.changedAt,
      regionId: object.regionId || ownerForestCellId({
        cellX: Math.floor(worldX / bootstrap.spatialIndex.cellSize),
        cellY: Math.floor(worldY / bootstrap.spatialIndex.cellSize)
      })
    };
  }

  const touchOrbitAllowed = () => (orbit?.touchOrbit() || orbit?.active() && extension?.orbitBuilding?.())
    && !traveler?.open() && !inspectedTreeId && !inspectedMarkerId;
  const orbitTouch = createOrbitTouch({
    drag: (dx, dy, event) => orbit.drag(dx, dy, event),
    zoom: ratio => orbit.pinch(ratio),
    stick(finger) {
      joystick.hidden = !finger;
      if (!finger) return;
      const bounds = viewport.getBoundingClientRect();
      joystick.style.left = `${finger.startX - bounds.left}px`;
      joystick.style.top = `${finger.startY - bounds.top}px`;
      const offset = ownerForestJoystickOffset(finger.x - finger.startX, finger.y - finger.startY);
      joystickStick.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    }
  });

  function clearPointer() {
    orbitTouch.clear();
    pointer.id = null;
    pointer.type = null;
    pointer.aiming = false;
    pointer.orbiting = false;
    pointer.walkControl = false;
    pointer.x = 0;
    pointer.y = 0;
    pointer.maximumDistance = 0;
    joystick.hidden = true;
    joystickStick.style.transform = '';
  }

  function updatePointer(event) {
    const previousX = pointer.x, previousY = pointer.y;
    const wasDrag = forestTouchGestureIntent(pointer.maximumDistance) === 'drag';
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const deltaX = pointer.x - pointer.originX;
    const deltaY = pointer.y - pointer.originY;
    pointer.maximumDistance = Math.max(
      pointer.maximumDistance,
      Math.hypot(deltaX, deltaY)
    );
    const isDrag = forestTouchGestureIntent(pointer.maximumDistance) === 'drag';
    if (pointer.orbiting) {
      const drag = orbit?.active() ? orbit.drag : extension?.perspectiveMouseDrag;
      if (isDrag) drag?.(
        pointer.x - (wasDrag ? previousX : pointer.originX),
        pointer.y - (wasDrag ? previousY : pointer.originY),
        event
      );
    } else if (pointer.aiming) extension?.placementTouchAim?.(event, isDrag);
    else if (pointer.type !== 'mouse') {
      const offset = ownerForestJoystickOffset(deltaX, deltaY);
      joystickStick.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    }
  }

  function localizedPath(path) {
    const base = String(document.body.dataset.uiBase || '').replace(/\/$/, '');
    return `${base}${path}` || path;
  }

  function languageName(lang) {
    try {
      return new Intl.DisplayNames([document.documentElement.lang || 'en'], {
        type: 'language'
      }).of(lang) || lang;
    } catch {
      return lang;
    }
  }

  function setInspectionStatus(message) {
    inspectionStatus.textContent = message;
    inspectionStatus.hidden = !message;
  }

  function closeInspection({ restoreFocus = true } = {}) {
    inspectedTreeId = null;
    inspectedTreeRevision = null;
    inspectionRequest += 1;
    translationCursor = null;
    translationsLoading = false;
    translationPaths.clear();
    inspection.hidden = true;
    inspectionBackdrop.hidden = !inspectedMarkerId;
    viewport.dataset.inspecting = 'false';
    updateFocus();
    resize();
    requestRender();
    if (restoreFocus) viewport.focus({ preventScroll: true });
  }

  function closeMarkerInspection({ restoreFocus = true, force = false } = {}) {
    if (markerRemoveConfirm.disabled && !force) return;
    inspectedMarkerId = null;
    markerInspectionRequest += 1;
    markerInspection.hidden = true;
    markerConfirm.hidden = true;
    markerActions.hidden = false;
    markerStatus.textContent = '';
    markerMove.disabled = false;
    markerRemove.disabled = false;
    markerRemoveConfirm.disabled = false;
    markerRemoveCancel.disabled = false;
    markerRemoveConfirm.textContent = copy.markers.confirmRemove;
    inspectionBackdrop.hidden = !inspectedTreeId;
    viewport.dataset.inspecting = inspectedTreeId ? 'true' : 'false';
    updateFocus();
    resize();
    requestRender();
    if (restoreFocus) viewport.focus({ preventScroll: true });
  }

  function openMarkerInspection(marker) {
    if (!marker || placement.active) return;
    const pending = pendingMarkerMutations.get(marker.objectId);
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    clearPointer();
    inspectedMarkerId = marker.objectId;
    const requestId = ++markerInspectionRequest;
    const linked = Boolean(marker.writingLink);
    markerWritingTitle.textContent = linked ? copy.markers.writingHeading : copy.markers.heading;
    markerWritingTitle.removeAttribute('lang');
    markerWritingTitle.dir = 'auto';
    markerDescription.textContent = linked ? copy.markers.writingDescription : copy.markers.description;
    markerList.hidden = !linked;
    markerWriting.hidden = true;
    markerWritingLink.removeAttribute('href');
    markerWritingStatus.textContent = '';
    markerStatus.textContent = pending
      ? pending.phase === 'failed'
        ? copy.markers.pendingMarkerFailed : copy.markers.pendingMarker
      : '';
    markerActions.hidden = false;
    markerConfirm.hidden = true;
    markerMove.disabled = Boolean(pending);
    markerRemove.disabled = Boolean(pending);
    markerInspection.hidden = false;
    inspectionBackdrop.hidden = false;
    viewport.dataset.inspecting = 'true';
    nearby.hidden = true;
    resize();
    requestRender();
    markerClose.focus({ preventScroll: true });
    if (!pending && marker.schemaVersion === 2) loadMarkerWriting(marker, requestId);
  }

  async function loadMarkerWriting(marker, requestId) {
    markerWritingStatus.textContent = copy.inspectionLoading;
    try {
      const response = await window.fetch(`${bootstrap.delivery.authoredObjectPath}/${encodeURIComponent(marker.objectId)}/inspection`,
        { credentials: 'same-origin' });
      const result = await response.json();
      if (requestId !== markerInspectionRequest || inspectedMarkerId !== marker.objectId) return;
      if (!response.ok || result.status !== 'ready'
        || result.object?.recordRevision !== marker.recordRevision) throw new Error('inspection unavailable');
      if (result.writingState === 'ready') {
        markerWritingTitle.textContent = result.writing.title;
        markerWritingTitle.lang = result.writing.lang;
        markerWritingTitle.dir = 'auto';
        markerWritingLink.href = localizedPath(forestMarkerWritingPostPath(result.writing.path, marker.objectId));
        markerWriting.hidden = false;
        markerWritingStatus.textContent = '';
      } else markerWritingStatus.textContent = copy.markers.writingUnavailable;
    } catch {
      if (requestId === markerInspectionRequest && inspectedMarkerId === marker.objectId) {
        markerWritingStatus.textContent = copy.markers.inspectionUnavailable;
      }
    }
  }

  function resetTranslations() {
    inspectedWritingPath = null;
    translationPaths.clear();
    translationsList.replaceChildren();
    translationsWrap.hidden = true;
    translationsMore.hidden = true;
    refreshPlacementAvailability();
  }

  function appendTranslations(translations) {
    for (const item of translations) {
      if (item.path === inspectedWritingPath || translationPaths.has(item.path)) continue;
      translationPaths.add(item.path);
      const entry = document.createElement('li');
      const link = document.createElement('a');
      link.href = localizedPath(forestWritingPostPath(item.path, inspectedTreeId));
      link.textContent = `${languageName(item.lang)} — ${item.title}`;
      entry.append(link);
      translationsList.append(entry);
    }
  }

  async function requestInspection(placement, { append = false } = {}) {
    const treeId = placement.id;
    if (!append) {
      inspectedTreeId = treeId;
      inspectionRequest += 1;
      translationCursor = null;
      Object.keys(keys).forEach((key) => { keys[key] = false; });
      clearPointer();
      resetTranslations();
      inspection.hidden = false;
      inspectionBackdrop.hidden = false;
      viewport.dataset.inspecting = 'true';
      nearby.hidden = true;
      inspectionContent.hidden = true;
      setInspectionStatus(copy.inspectionLoading);
      resize();
      inspectionClose.focus({ preventScroll: true });
    } else if (translationsLoading || treeId !== inspectedTreeId || !translationCursor) {
      return;
    }
    const requestId = inspectionRequest;
    translationsLoading = true;
    translationsMore.disabled = true;
    try {
      const query = new URLSearchParams();
      if (append) query.set('cursor', translationCursor);
      const suffix = query.size ? `?${query}` : '';
      const path = `${bootstrap.delivery.inspectionPath}/${encodeURIComponent(treeId)}/inspection`;
      const response = await window.fetch(`${path}${suffix}`);
      if (!response.ok) throw new Error('inspection request failed');
      const result = await response.json();
      if (requestId !== inspectionRequest || treeId !== inspectedTreeId) return;
      if (result.status === 'reconciling') {
        inspectionContent.hidden = true;
        setInspectionStatus(copy.inspectionReconciling);
        return;
      }
      if (result.status !== 'ready' || result.tree?.id !== treeId || !result.writing) {
        throw new Error('inspection unavailable');
      }
      if (!append) {
        inspectedWritingPath = result.writing.path;
        inspectionTitle.textContent = result.writing.title;
        const treeType = copy.treeTypes[result.tree.phenotypeId] || copy.unknownTreeType;
        const season = copy.seasons[result.tree.creationSeason] || copy.seasons.unknown;
        inspectionSpecies.textContent = `${treeType}, ${season}`;
        inspectionDate.dateTime = result.writing.createdAt;
        inspectionDate.textContent = new Intl.DateTimeFormat(
          document.documentElement.lang || 'en', { dateStyle: 'medium' }
        ).format(new Date(result.writing.createdAt));
        inspectionLanguage.textContent = languageName(result.writing.lang);
        inspectionLink.href = localizedPath(forestWritingPostPath(result.writing.path, treeId));
        inspectedTreeRevision = result.tree.recordRevision;
        hideTree.disabled = false;
        inspectionContent.hidden = false;
        setInspectionStatus('');
      }
      appendTranslations(result.translations || []);
      translationCursor = result.page?.nextCursor || null;
      translationsWrap.hidden = translationPaths.size === 0 && !translationCursor;
      translationsMore.hidden = !translationCursor;
    } catch {
      if (requestId === inspectionRequest && treeId === inspectedTreeId) {
        if (!append) inspectionContent.hidden = true;
        setInspectionStatus(copy.inspectionUnavailable);
      }
    } finally {
      if (requestId === inspectionRequest) {
        translationsLoading = false;
        translationsMore.disabled = false;
        refreshPlacementAvailability();
      }
    }
  }

  function rasterSource(layer) {
    const binary = window.atob(layer.data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: layer.mediaType });
  }

  async function prepareLayer(layer, dimensions) {
    if (layer.runs) {
      const sprite = document.createElement('canvas');
      sprite.width = dimensions.width;
      sprite.height = dimensions.height;
      const spriteContext = sprite.getContext('2d');
      for (const run of layer.runs) {
        spriteContext.fillStyle = run.color;
        spriteContext.fillRect(run.x, run.y, run.width, 1);
      }
      return sprite;
    }
    const source = rasterSource(layer);
    return decodeOwnerForestRaster(source);
  }

  async function prepareAsset(asset) {
    if (spritesByKey.has(asset.cacheKey)) return;
    const layers = [];
    for (const layer of asset.layers) {
      if (layer.motionGroups) {
        const groups = [];
        for (const group of layer.motionGroups) {
          groups.push({ ...group, sprite: await prepareLayer(group, asset.dimensions) });
        }
        layers.push({ id: layer.id, motionGroups: groups });
      } else {
        layers.push({ id: layer.id, sprite: await prepareLayer(layer, asset.dimensions) });
      }
    }
    assetsByKey.set(asset.cacheKey, asset);
    spritesByKey.set(asset.cacheKey, layers);
  }

  async function requestAssets(cells, cursor, assetKeys) {
    const missing = assetKeys.filter(key => !spritesByKey.has(key));
    for (const batch of ownerForestAssetBatches(missing, bootstrap.delivery.assetBatchSize)) {
      const query = new URLSearchParams({
        cells: cellQuery(cells),
        assetKeys: batch.join(','),
        transport: bootstrap.delivery.transport
      });
      if (cursor) query.set('cursor', cursor);
      const response = await window.fetch(`${bootstrap.delivery.assetPath}?${query}`);
      if (!response.ok) throw new Error('asset request failed');
      const delivery = await response.json();
      if (delivery.status !== 'ready') throw new Error('asset delivery not ready');
      for (const asset of delivery.assets) {
        await prepareAsset(asset);
        await new Promise(resolve => window.setTimeout(resolve, 0));
      }
    }
  }

  async function requestCells(cells) {
    let cursor = null;
    do {
      const pageCursor = cursor;
      const query = new URLSearchParams({
        cells: cellQuery(cells),
        limit: String(bootstrap.delivery.placementPageSize)
      });
      if (pageCursor) query.set('cursor', pageCursor);
      const response = await window.fetch(`${bootstrap.delivery.regionPath}?${query}`);
      if (!response.ok) throw new Error('region request failed');
      const manifest = await response.json();
      if (manifest.status !== 'ready') throw new Error('region not ready');
      manifest.placements.forEach(placement => placementsById.set(placement.id, placement));
      await requestAssets(cells, pageCursor, manifest.placements.map(item => item.assetKey));
      cursor = manifest.page.nextCursor;
    } while (cursor);
  }

  function authoredReadError(code) {
    return Object.assign(new Error('authored region request failed'), { code });
  }

  async function requestAuthoredCells(cells) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const objects = new Map();
      let cursor = null;
      try {
        do {
          const query = new URLSearchParams({
            cells: cellQuery(cells),
            version: String(bootstrap.delivery.authoredRegionManifestVersion || 1),
            limit: String(bootstrap.delivery.authoredPageSize)
          });
          if (cursor) query.set('cursor', cursor);
          const response = await window.fetch(
            `${bootstrap.delivery.authoredRegionPath}?${query}`,
            { credentials: 'same-origin' }
          );
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw authoredReadError(body.code || 'UNAVAILABLE');
          if (body.status !== 'ready') {
            throw authoredReadError(body.status === 'resetting'
              ? 'FOREST_AUTHORED_RESETTING' : 'UNAVAILABLE');
          }
          for (const object of body.objects) {
            const marker = markerFromApi(object);
            if (!marker) throw authoredReadError('FOREST_AUTHORED_MIGRATION_REQUIRED');
            objects.set(marker.objectId, marker);
          }
          cursor = body.page?.nextCursor || null;
        } while (cursor);
        return objects;
      } catch (error) {
        if (error.code === 'FOREST_AUTHORED_REGION_CHANGED' && attempt < 2) continue;
        throw error;
      }
    }
    throw authoredReadError('FOREST_AUTHORED_REGION_CHANGED');
  }

  async function loadNearbyAuthoredCells({ force = false } = {}) {
    if (authoredLoading) return;
    const cells = ownerForestCellsAround(player, bootstrap.spatialIndex.cellSize);
    const requested = force ? cells : cells.filter(
      cell => !loadedAuthoredCells.has(ownerForestCellId(cell))
    );
    if (!requested.length) {
      setAuthoredStatus(copy.markers.ready, { state: 'ready' });
      refreshPlacementAvailability();
      return;
    }
    authoredLoading = true;
    setAuthoredStatus(copy.markers.loading, { state: 'loading' });
    refreshPlacementAvailability();
    try {
      const objects = await requestAuthoredCells(requested);
      const requestedIds = new Set(requested.map(ownerForestCellId));
      replaceOwnerForestAuthoredRegion(markersById, requestedIds, objects.values());
      projectForestAuthoredPendingMarkers(markersById, pendingMarkerMutations);
      requestedIds.forEach(cellId => loadedAuthoredCells.add(cellId));
      setAuthoredStatus(copy.markers.ready, { state: 'ready' });
      updateFocus();
      requestRender();
    } catch (error) {
      const migration = error.code === 'FOREST_AUTHORED_MIGRATION_REQUIRED';
      const resetting = error.code === 'FOREST_AUTHORED_RESETTING';
      const hasKnownMarkers = markersById.size > 0;
      setAuthoredStatus(
        migration ? copy.markers.migrationRequired
          : resetting ? copy.markers.resetting
            : hasKnownMarkers ? copy.markers.stale : copy.markers.unavailable,
        {
          state: migration ? 'unsupported' : resetting ? 'resetting' : 'unavailable',
          failed: !resetting,
          retry: !migration
        }
      );
      console.error('Owner forest authored-region load failed:', error?.code || 'Error');
    } finally {
      authoredLoading = false;
      finishPositionRestore(authoredState !== 'ready');
      refreshPlacementAvailability();
      if (!currentAuthoredCellsReady() && authoredState === 'ready') {
        loadNearbyAuthoredCells();
      }
    }
  }

  async function loadNearbyCells() {
    if (loading || window.performance.now() < retryNearbyAfter) return;
    const cells = ownerForestCellsAround(player, bootstrap.spatialIndex.cellSize);
    const missing = cells.filter(cell => !loadedCells.has(ownerForestCellId(cell)));
    if (!missing.length) return;
    loading = true;
    let returnFellBack = false;
    if (!loadedInitialGrove) setStatus(copy.loading, { state: 'loading' });
    try {
      if (bootstrap.terrain) await terrain.ensure(player);
      await requestCells(missing);
      missing.forEach(cell => loadedCells.add(ownerForestCellId(cell)));
      if (returnArrivalPending) {
        const arrival = ownerForestReturnSpawn(
          bootstrap.spawn, placementsById.get(returnedTreeId), [...placementsById.values()],
          candidate => terrain.sample(candidate).walkable && extension?.returnClear?.(candidate) !== false
        );
        player = { ...(arrival || bootstrap.spawn) };
        returnArrivalPending = false;
        if (!arrival) { returnedTreeId = null; returnFellBack = true; }
        frameCamera();
      }
      loadFailure = false;
      loadedInitialGrove = true;
      setStatus(`${placementsById.size} writing trees discovered nearby.`, { quiet: true });
      updateFocus();
      requestRender();
    } catch (error) {
      if (returnArrivalPending) {
        returnArrivalPending = false;
        returnedTreeId = null;
        player = { ...bootstrap.spawn };
        frameCamera();
        returnFellBack = true;
      }
      loadFailure = true;
      retryNearbyAfter = returnFellBack ? 0 : window.performance.now() + 2000;
      console.error('Owner forest nearby load failed:', error?.name || 'Error');
      setStatus(bootstrap.terrain ? copy.terrainUnavailable
        : 'The nearby grove could not be loaded. Move or reload to try again.', { failed: true });
    } finally {
      loading = false;
      finishPositionRestore(loadFailure);
      if (returnFellBack || (!loadFailure && ownerForestCellsAround(player, bootstrap.spatialIndex.cellSize)
        .some(cell => !loadedCells.has(ownerForestCellId(cell))))) {
        loadNearbyCells();
        loadNearbyAuthoredCells();
        requestRender();
      }
    }
  }

  function finishPositionRestore(loadFailed = false) {
    if (!restoringPosition) return;
    if (!loadFailed && (!gardenLoaded || !currentAuthoredCellsReady()
      || !ownerForestCellsAround(player, bootstrap.spatialIndex.cellSize)
        .every(cell => loadedCells.has(ownerForestCellId(cell))))) return;
    restoringPosition = false;
    const clear = !loadFailed && (extension?.restorePosition
      ? extension.restorePosition(player)
      : terrain.sample(player).walkable && !ownerForestPositionCollides(player, [...placementsById.values()])
        && !traveler?.blocksMovement(player) && extension?.canWalk?.(player, player) !== false);
    if (!clear) {
      if (!loadFailed) {
        try { window.localStorage.removeItem(positionKey); } catch { /* Storage may be unavailable. */ }
      }
      player = { ...bootstrap.spawn };
      retryNearbyAfter = 0;
      frameCamera();
      loadNearbyCells();
      loadNearbyAuthoredCells();
    }
    updateFocus();
    refreshPlacementAvailability();
    requestRender();
  }

  function groundSample(column, row) {
    const id = `${column}:${row}`;
    if (!groundSamples.has(id)) {
      const cell = FOREST_OWNER_GROUND_PRESENTATION_CONFIG.tileSize;
      groundSamples.set(id, sampleOwnerForestGroundPresentation({
        worldSeed: bootstrap.environment.seed,
        worldX: Math.max(-OWNER_FOREST_COORDINATE_LIMIT, Math.min(
          OWNER_FOREST_COORDINATE_LIMIT, (column * cell) + (cell / 2)
        )),
        worldY: Math.max(-OWNER_FOREST_COORDINATE_LIMIT, Math.min(
          OWNER_FOREST_COORDINATE_LIMIT, (row * cell) + (cell / 2)
        ))
      }));
    }
    return groundSamples.get(id);
  }

  function paintGroundDetail(detail, x, y, cell) {
    if (!detail) return;
    const scale = detail.scalePermille / 1_000;
    const centerX = x + (cell / 2) + ((detail.offsetXPermille / 1_000) * cell);
    const centerY = y + (cell / 2) + ((detail.offsetYPermille / 1_000) * cell);
    if (detail.kind === 'grass') {
      context.strokeStyle = 'rgba(40, 78, 45, 0.42)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(centerX, centerY + (3 * scale));
      context.lineTo(centerX - (2 * scale), centerY - (3 * scale));
      context.moveTo(centerX, centerY + (3 * scale));
      context.lineTo(centerX + (1.5 * scale), centerY - (4 * scale));
      context.moveTo(centerX + (1.5 * scale), centerY + (3 * scale));
      context.lineTo(centerX + (4 * scale), centerY - (2 * scale));
      context.stroke();
      return;
    }
    if (detail.kind === 'moss') {
      context.fillStyle = 'rgba(151, 151, 75, 0.3)';
      context.fillRect(centerX - (3 * scale), centerY, 3 * scale, 1.5 * scale);
      context.fillRect(centerX + scale, centerY - (2 * scale), 2 * scale, 1.5 * scale);
      return;
    }
    if (detail.kind === 'pebbles') {
      context.fillStyle = 'rgba(102, 102, 83, 0.42)';
      context.beginPath();
      context.ellipse(centerX - (2 * scale), centerY, 2.5 * scale, 1.4 * scale,
        -0.15, 0, Math.PI * 2);
      context.ellipse(centerX + (2.5 * scale), centerY + scale, 1.8 * scale,
        1.1 * scale, 0.2, 0, Math.PI * 2);
      context.fill();
      return;
    }
    context.fillStyle = 'rgba(91, 92, 79, 0.5)';
    context.strokeStyle = 'rgba(59, 69, 58, 0.36)';
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(centerX, centerY, 5 * scale, 2.8 * scale, -0.12, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }

  function paintGround(camera) {
    const cell = FOREST_OWNER_GROUND_PRESENTATION_CONFIG.tileSize;
    const firstX = Math.floor(camera.x / cell);
    const lastX = Math.ceil((camera.x + camera.width) / cell);
    const firstY = Math.floor(camera.y / cell);
    const lastY = Math.ceil((camera.y + camera.height) / cell);
    for (let row = firstY; row <= lastY; row += 1) {
      for (let column = firstX; column <= lastX; column += 1) {
        const sample = groundSample(column, row);
        const x = (column * cell) - camera.x;
        const y = (row * cell) - camera.y;
        const { red, green, blue } = sample.color;
        context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        context.fillRect(x, y, cell + 1, cell + 1);
        paintGroundDetail(sample.detail, x, y, cell);
      }
    }
  }

  function paintTree(ctx, placement, elapsed, camera) {
    const asset = assetsByKey.get(placement.assetKey);
    const sprites = spritesByKey.get(placement.assetKey);
    if (!asset || !sprites) return;
    const x = Math.round(placement.worldX - camera.x - (asset.anchor.x * placement.scale));
    const y = Math.round(placement.worldY - camera.y - (asset.anchor.y * placement.scale));
    if (focusedTree?.id === placement.id || returnedTreeId === placement.id) {
      ctx.fillStyle = 'rgba(255, 239, 164, 0.38)';
      ctx.beginPath();
      ctx.ellipse(placement.worldX - camera.x, placement.worldY - camera.y,
        placement.collisionRadius + 10, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const wind = forestPlacementWindParameters(placement);
    for (const layer of sprites) {
      if (layer.motionGroups) {
        for (const group of layer.motionGroups) {
          const offset = forestFoliageMotionGroupDisplacement(
            wind, group, elapsed, !reducedMotion.matches
          );
          ctx.drawImage(group.sprite, x + offset, y,
            asset.dimensions.width * placement.scale, asset.dimensions.height * placement.scale);
        }
      } else {
        ctx.drawImage(layer.sprite, x, y,
          asset.dimensions.width * placement.scale, asset.dimensions.height * placement.scale);
      }
    }
  }

  let sceneryLayer;
  function paintFadedScenery(bounds, camera, draw) {
    sceneryLayer ??= document.createElement('canvas');
    const ratio = context.getTransform().a;
    // Align the temporary layer to the scene's pixel grid, including at fractional camera positions.
    const x = Math.floor(bounds.minX - camera.x), y = Math.floor(bounds.minY - camera.y);
    const width = Math.ceil(bounds.maxX - camera.x) - x, height = Math.ceil(bounds.maxY - camera.y) - y;
    const layerWidth = Math.ceil(width * ratio), layerHeight = Math.ceil(height * ratio);
    if (sceneryLayer.width !== layerWidth) sceneryLayer.width = layerWidth;
    if (sceneryLayer.height !== layerHeight) sceneryLayer.height = layerHeight;
    const layer = sceneryLayer.getContext('2d');
    layer.setTransform(ratio, 0, 0, ratio, 0, 0);
    layer.clearRect(0, 0, width + 1, height + 1);
    layer.imageSmoothingEnabled = false;
    draw(layer, { ...camera, x: camera.x + x, y: camera.y + y });
    context.save();
    context.globalAlpha = .28;
    context.drawImage(sceneryLayer, x, y, layerWidth / ratio, layerHeight / ratio);
    context.restore();
  }

  function paintMarker(marker, camera, { preview = false, invalid = false, time = 0 } = {}) {
    const x = Math.round(marker.worldX - camera.x);
    const y = Math.round(marker.worldY - camera.y);
    const previousAlpha = context.globalAlpha;
    context.globalAlpha = preview
      ? (placement.saving && !reducedMotion.matches ? 0.48 + (Math.sin(time * 5) * 0.1) : 0.58)
      : 1;
    if (preview || focusedMarker?.objectId === marker.objectId || returnedMarkerId === marker.objectId) {
      context.beginPath();
      context.ellipse(x, y, 18, 8, 0, 0, Math.PI * 2);
      context.fillStyle = invalid ? 'rgba(173, 78, 62, 0.32)' : 'rgba(255, 239, 164, 0.34)';
      context.fill();
      context.strokeStyle = invalid ? '#b95547' : '#fff0ae';
      context.lineWidth = 2;
      context.setLineDash(preview ? [4, 3] : []);
      context.stroke();
      context.setLineDash([]);
      if (invalid) {
        context.beginPath();
        context.moveTo(x - 6, y - 5);
        context.lineTo(x + 6, y + 5);
        context.moveTo(x + 6, y - 5);
        context.lineTo(x - 6, y + 5);
        context.stroke();
      }
    }
    context.fillStyle = 'rgba(22, 35, 31, 0.25)';
    context.fillRect(x - 9, y - 3, 18, 5);
    context.fillStyle = '#554638';
    context.fillRect(x - 2, y - 23, 4, 22);
    context.fillStyle = '#c8a852';
    context.fillRect(x - 8, y - 28, 16, 9);
    context.fillStyle = '#6f4d32';
    if (marker.writingLink || (preview && placement.writingContext)) {
      // One marker family: a small open-book detail identifies remembered writing.
      context.fillRect(x - 5, y - 26, 10, 5);
      context.fillStyle = '#f5e7ba';
      context.fillRect(x - 4, y - 26, 3, 4);
      context.fillRect(x + 1, y - 26, 3, 4);
    } else context.fillRect(x - 5, y - 25, 10, 2);
    if (!preview && marker.syncState) {
      context.beginPath();
      context.arc(x, y + 2, 4, 0, Math.PI * 2);
      context.fillStyle = marker.syncState === 'failed' ? '#e7a294' : '#fff0ae';
      context.globalAlpha = marker.syncState === 'failed' || reducedMotion.matches
        ? 0.9 : 0.65 + (Math.sin(time * 5) * 0.2);
      context.fill();
    }
    context.globalAlpha = previousAlpha;
  }

  function updateFocus() {
    if (arrivalPending()) { nearby.hidden = true; return; }
    const availableTrees = [...placementsById.values()].filter(
      placement => assetsByKey.has(placement.assetKey)
    );
    const tree = availableTrees.find(placement => placement.id === returnedTreeId)
      || focusedForestPlacement(player, availableTrees, bootstrap.spawn.interactionRadius);
    const marker = markersById.get(returnedMarkerId) || ownerForestFocusedMarker(
      player, [...markersById.values()], bootstrap.spawn.interactionRadius
    );
    const treeDistance = tree ? Math.hypot(player.worldX - tree.worldX, player.worldY - tree.worldY)
      : Infinity;
    const markerDistance = marker
      ? Math.hypot(player.worldX - marker.worldX, player.worldY - marker.worldY) : Infinity;
    focusedMarker = returnedTreeId === tree?.id ? null
      : marker?.objectId === returnedMarkerId || markerDistance < treeDistance ? marker : null;
    focusedTree = focusedMarker ? null : tree;
    const unavailable = !focusedTree && !focusedMarker;
    nearby.hidden = unavailable || Boolean(inspectedTreeId) || Boolean(inspectedMarkerId)
      || placement.active;
    if (focusedMarker) {
      nearbyCopy.textContent = focusedMarker.writingLink ? copy.markers.writingNearby : copy.markers.markerNearby;
      inspectButton.textContent = copy.markers.inspectMarker;
    } else {
      nearbyCopy.textContent = copy.markers.treeNearby;
      inspectButton.textContent = copy.markers.inspectTree;
    }
  }

  function render(time = window.performance.now()) {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    if (document.hidden) return;
    lastPaintTime = time;
    context.imageSmoothingEnabled = false;
    orbitPainted = orbit?.paint() ?? false;
    if (orbitPainted) return;
    if (extension?.paintPerspective?.()) return;
    const view = traveler?.frameConversation(camera, player) || camera;
    paintGround(view);
    terrain.paintGround(context, view, time, reducedMotion.matches);
    extension?.paintGround?.(context, view);
    const placements = [...placementsById.values()];
    const visible = visibleForestPlacements(placements, assetsByKey, view, 32);
    const visibleMarkers = [...markersById.values()].filter(marker => (
      marker.worldX >= view.x - 32 && marker.worldX <= view.x + view.width + 32
      && marker.worldY >= view.y - 40 && marker.worldY <= view.y + view.height + 32
    ));
    const depth = [
      ...terrain.depthItems(view),
      ...garden.depthItems(view),
      ...(extension?.depthItems?.(view) || []),
      ...(traveler?.depthItems(view) || []),
      ...visible.map(tree => ({ kind: 'tree', id: tree.id, placement: tree, worldY: tree.worldY })),
      ...visibleMarkers.map(marker => ({
        kind: 'marker', id: marker.objectId, marker, worldY: marker.worldY
      })),
      ...(placement.active && placement.preview ? [{
        kind: 'preview', id: '~preview', marker: placement.preview,
        worldY: placement.preview.worldY
      }] : []),
      ...(!arrivalPending() && !extension?.hidePlayer?.()
        ? [{ kind: 'player', id: '~player', player: true, worldY: extension?.playerDepth?.(player) ?? player.worldY + terrain.elevation(player) }] : [])
    ].sort((a, b) => a.worldY - b.worldY || a.kind.localeCompare(b.kind)
      || a.id.localeCompare(b.id));
    const placementBounds = extension?.placementPaintBounds?.();
    for (const item of depth) {
      if (placementBounds?.length && (item.kind === 'tree' || item.kind === 'extension')) {
        let bounds;
        if (item.kind === 'tree') {
          const rect = placementVisualRect(item.placement, assetsByKey.get(item.placement.assetKey));
          const pad = FOREST_AMBIENT_WIND.maximumDisplacement + 1;
          bounds = { minX: rect.x - pad, maxX: rect.x + rect.width + pad,
            minY: rect.y - 1, maxY: rect.y + rect.height + 1 };
        } else bounds = extension.sceneryPaintBounds?.(item);
        if (bounds && ownerForestSceneryOccludesPlacement(bounds, item.worldY, placementBounds)) {
          paintFadedScenery(bounds, view, (ctx, camera) => {
            if (item.kind === 'tree') paintTree(ctx, item.placement, time / 1000, camera);
            else extension.paintDepth(ctx, item, camera, reducedMotion.matches, time);
          });
          continue;
        }
      }
      if (item.kind === 'traveler') {
        traveler.paint(context, item, view, reducedMotion.matches);
      } else if (item.kind === 'extension') {
        extension.paintDepth(context, item, view, reducedMotion.matches, time);
      } else if (item.kind === 'garden') {
        garden.paint(context, item, view);
      } else if (item.kind.startsWith('terrain-')) {
        terrain.paintDepth(context, item, view);
      } else if (item.player) {
        paintForestHumanoid(context, Math.round(player.worldX - view.x),
          Math.round(player.worldY - view.y - (player.worldZ ?? terrain.elevation(player))), {
            profile: FOREST_HUMANOID_PROFILES.player,
            motion: playerMotion,
            gesture: extension?.playerGesture?.() || null,
            reducedMotion: reducedMotion.matches
          });
      } else if (item.marker) {
        paintMarker(item.marker, view, {
          preview: item.kind === 'preview',
          invalid: item.kind === 'preview' && !placement.preview.valid,
          time: time / 1000
        });
      } else paintTree(context, item.placement, time / 1000, view);
    }
  }

  function requestRender() {
    if (!frame) frame = window.requestAnimationFrame(render);
  }

  function frameCamera() {
    const focus = player.worldZ == null ? player : { ...player, worldY: player.worldY - player.worldZ };
    Object.assign(camera, ownerForestCamera(focus, camera, { reserveDock: extension?.reserveDock }));
    extension?.frameCamera?.(camera);
  }

  function resize() {
    const bounds = viewport.getBoundingClientRect();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    camera.width = Math.round(bounds.width);
    camera.height = Math.round(bounds.height);
    frameCamera();
    requestRender();
  }

  function previewMessage(reason) {
    return {
      'writing-distance': copy.markers.previewWritingDistance,
      'tree-collision': copy.markers.previewTreeCollision,
      'terrain-collision': copy.markers.previewTerrainCollision,
      'marker-collision': copy.markers.previewMarkerCollision,
      'world-bounds': copy.markers.previewBounds,
      density: copy.markers.previewDensity
    }[reason] || copy.markers.previewClear;
  }

  function refreshPlacementAvailability() {
    const regionReady = currentAuthoredCellsReady()
      && ['ready', 'notice'].includes(authoredState);
    placeMarker.disabled = arrivalPending() || placement.active || !regionReady;
    markWriting.disabled = !bootstrap.delivery.writingLinkCreationEnabled || !inspectedWritingPath
      || !inspectedTreeId || placement.active || !regionReady;
    if (!placement.active) return;
    placementSave.disabled = placement.saving || !regionReady || !placement.preview?.valid;
    placementCancel.disabled = placement.saving;
  }

  function updatePlacementPreview() {
    if (!placement.active || placement.saving) return;
    placement.preview = ownerForestMarkerPreview({
      player,
      facingRadians: playerMotion.targetFacingRadians,
      placements: [...placementsById.values()],
      markers: [...markersById.values()],
      cellSize: bootstrap.spatialIndex.cellSize,
      movingObjectId: placement.movingObjectId,
      writingOrigin: placement.mode === 'create' ? placement.writingContext?.origin : null
    });
    if (placement.preview.valid && !terrain.sample({ ...placement.preview, radius: 17 }).placeable) {
      placement.preview = { ...placement.preview, valid: false, reason: 'terrain-collision' };
    }
    if (placement.preview.valid && extension?.placementAllowed?.(placement.preview, 'marker') === false) {
      placement.preview = { ...placement.preview, valid: false, reason: 'marker-collision' };
    }
    if (placement.preview.valid && garden.intersects(placement.preview)) {
      placement.preview = { ...placement.preview, valid: false, reason: 'marker-collision' };
    }
    placementStatus.textContent = previewMessage(placement.preview.reason);
    if (placement.request
      && (placement.request.worldX !== placement.preview.worldX
        || placement.request.worldY !== placement.preview.worldY)) {
      placement.request = null;
      placementSave.textContent = placement.mode === 'move'
        ? copy.markers.move : copy.markers.save;
    }
    refreshPlacementAvailability();
    requestRender();
  }

  function stopPlacement({ restoreFocus = true, force = false } = {}) {
    if (placement.saving && !force) return;
    placement.active = false;
    placement.mode = null;
    placement.movingObjectId = null;
    placement.writingContext = null;
    placementWriting.hidden = true;
    placement.preview = null;
    placement.request = null;
    placement.saving = false;
    placementPanel.hidden = true;
    viewport.dataset.placing = 'false';
    updateFocus();
    refreshPlacementAvailability();
    requestRender();
    if (restoreFocus) viewport.focus({ preventScroll: true });
  }

  function beginPlacement(mode, marker = null, writingContext = null) {
    if (mode === 'create' && writingContext && !bootstrap.delivery.writingLinkCreationEnabled) return;
    if (arrivalPending() || !currentAuthoredCellsReady() || !['ready', 'notice'].includes(authoredState)) return;
    if (inspectedMarkerId) closeMarkerInspection({ restoreFocus: false });
    if (inspectedTreeId) closeInspection({ restoreFocus: false });
    clearPointer();
    Object.keys(keys).forEach(key => { keys[key] = false; });
    placement.active = true;
    placement.mode = mode;
    placement.movingObjectId = marker?.objectId || null;
    placement.writingContext = writingContext;
    const linked = Boolean(writingContext || marker?.writingLink);
    placementWriting.hidden = !linked;
    placementWritingTitle.textContent = writingContext?.title || copy.markers.linkedWriting;
    placementWritingHelp.textContent = mode === 'move' ? copy.markers.linkedMove : copy.markers.linkedPlacement;
    placement.preview = null;
    placement.request = null;
    placement.saving = false;
    placementPanel.hidden = false;
    viewport.dataset.placing = 'true';
    placementSave.textContent = mode === 'move' ? copy.markers.move : copy.markers.save;
    updatePlacementPreview();
    updateFocus();
    viewport.focus({ preventScroll: true });
  }

  async function authoredMutation(path, method, body) {
    const response = await window.fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error('authored mutation failed'), {
      code: result.code || 'FOREST_AUTHORED_MUTATION_UNAVAILABLE',
      object: result.object || null
    });
    return result;
  }

  function reconcileMutationObject(object) {
    const marker = markerFromApi(object);
    if (object?.state === 'removed' || !marker) {
      if (object?.objectId) markersById.delete(object.objectId);
      return null;
    }
    markersById.set(marker.objectId, marker);
    return marker;
  }

  function mutationFailureMessage(code) {
    if (code === 'FOREST_AUTHORED_WRITING_LINKS_DISABLED') return copy.markers.linksDisabled;
    if (code === 'FOREST_AUTHORED_WRITING_UNAVAILABLE') return copy.markers.writingUnavailable;
    if (code === 'FOREST_AUTHORED_WRITING_DISTANCE') return copy.markers.previewWritingDistance;
    if (code === 'FOREST_AUTHORED_PLACEMENT_COLLISION') return copy.markers.collision;
    if (code === 'FOREST_AUTHORED_PLACEMENT_DENSITY') return copy.markers.density;
    if (code === 'FOREST_AUTHORED_MUTATION_RATE_LIMITED') return copy.markers.rateLimited;
    return copy.markers.unavailableMutation;
  }

  function predictedMarker({ objectId, worldX, worldY, confirmedMarker = null }) {
    return {
      ...(confirmedMarker || {}),
      objectId,
      kind: confirmedMarker?.kind || 'personal-marker',
      worldX,
      worldY,
      regionId: ownerForestCellId({
        cellX: Math.floor(worldX / bootstrap.spatialIndex.cellSize),
        cellY: Math.floor(worldY / bootstrap.spatialIndex.cellSize)
      })
    };
  }

  function restorePendingSnapshot(pending, object = null) {
    if (object?.state === 'removed') { markersById.delete(pending.objectId); return; }
    const canonical = markerFromApi(object);
    if (canonical) markersById.set(pending.objectId, canonical);
    else if (object?.state === 'removed' || !pending.confirmedMarker) {
      markersById.delete(pending.objectId);
    } else markersById.set(pending.objectId, pending.confirmedMarker);
  }

  function finishPendingMutation(pending, object) {
    const canonical = reconcileMutationObject(object);
    const removedElsewhere = pending.operation !== 'remove' && object?.state === 'removed';
    if (pending.operation !== 'remove' && !canonical && !removedElsewhere) {
      throw Object.assign(new Error('accepted mutation returned no active marker'), {
        code: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE',
        syncOutcomeUncertain: true
      });
    }
    if (pending.operation === 'remove' && object?.state !== 'removed') {
      throw Object.assign(new Error('accepted removal returned no tombstone'), {
        code: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE',
        syncOutcomeUncertain: true
      });
    }
    pendingMarkerMutations.delete(pending.objectId);
    refreshSyncStatus();
    const message = removedElsewhere ? copy.markers.removedElsewhere
      : pending.operation === 'create' ? copy.markers.saved
      : pending.operation === 'move' ? copy.markers.moved : copy.markers.removed;
    setAuthoredStatus(message, { state: 'notice' });
    if (inspectedMarkerId === pending.objectId) closeMarkerInspection({ force: true });
    updateFocus();
    requestRender();
  }

  function restoreRejectedPlacement(pending, code) {
    if (!['create', 'move'].includes(pending.operation)
      || placement.active || inspectedTreeId || inspectedMarkerId
      || ['FOREST_AUTHORED_OBJECT_CONFLICT', 'FOREST_AUTHORED_OBJECT_UNAVAILABLE',
        'FOREST_AUTHORED_MIGRATION_REQUIRED', 'FOREST_AUTHORED_RESETTING'].includes(code)) return;
    const marker = pending.operation === 'move' ? markersById.get(pending.objectId) : null;
    if (pending.operation === 'move' && !marker) return;
    beginPlacement(pending.operation, marker, pending.writingContext || null);
    placement.preview = {
      worldX: pending.request.worldX,
      worldY: pending.request.worldY,
      valid: !['FOREST_AUTHORED_PLACEMENT_COLLISION',
        'FOREST_AUTHORED_PLACEMENT_DENSITY'].includes(code),
      reason: code === 'FOREST_AUTHORED_PLACEMENT_DENSITY' ? 'density'
        : code === 'FOREST_AUTHORED_PLACEMENT_COLLISION' ? 'marker-collision' : null
    };
    placement.request = placement.preview.valid ? { ...pending.request } : null;
    placementStatus.textContent = mutationFailureMessage(code);
    placementSave.textContent = pending.operation === 'move'
      ? copy.markers.retryMove : copy.markers.retrySave;
    refreshPlacementAvailability();
    requestRender();
  }

  function settlePendingFailure(pending, error) {
    if (pendingMarkerMutations.get(pending.objectId) !== pending) return;
    const resolution = forestAuthoredFailureResolution({
      operation: pending.operation,
      error,
      predictedMarker: pending.predictedMarker
    });
    if (resolution === 'confirmed') {
      finishPendingMutation(pending, error.object);
      return;
    }
    if (resolution === 'reconciled') {
      pendingMarkerMutations.delete(pending.objectId);
      restorePendingSnapshot(pending, error.object);
      refreshSyncStatus();
      setAuthoredStatus(copy.markers.conflict, { state: 'notice', failed: true });
      if (inspectedMarkerId === pending.objectId) closeMarkerInspection({ force: true });
      updateFocus();
      requestRender();
      return;
    }
    if (resolution === 'pending') {
      pending.phase = 'failed';
      pending.failureCode = error.code || 'FOREST_AUTHORED_MUTATION_UNAVAILABLE';
      projectForestAuthoredPendingMarker(markersById, pending);
      refreshSyncStatus();
      if (inspectedMarkerId === pending.objectId) {
        markerStatus.textContent = copy.markers.pendingMarkerFailed;
      }
      requestRender();
      return;
    }
    pendingMarkerMutations.delete(pending.objectId);
    if (error.code === 'FOREST_AUTHORED_OBJECT_UNAVAILABLE') {
      markersById.delete(pending.objectId);
    } else restorePendingSnapshot(pending);
    refreshSyncStatus();
    if (error.code === 'FOREST_AUTHORED_UPGRADE_REQUIRED') {
      stopPlacement({ force: true, restoreFocus: false });
      setAuthoredStatus(copy.terrainReload, { state: 'unsupported', failed: true });
    } else if (error.code === 'FOREST_AUTHORED_MIGRATION_REQUIRED') {
      setAuthoredStatus(copy.markers.migrationRequired, {
        state: 'unsupported', failed: true
      });
    } else if (error.code === 'FOREST_AUTHORED_RESETTING') {
      setAuthoredStatus(copy.markers.resetting, { state: 'resetting', retry: true });
    } else {
      const message = error.code === 'FOREST_AUTHORED_OBJECT_CONFLICT'
        ? copy.markers.conflict
        : error.code === 'FOREST_AUTHORED_OBJECT_UNAVAILABLE'
          ? copy.markers.removedElsewhere : mutationFailureMessage(error.code);
      setAuthoredStatus(message, { state: 'notice', failed: true });
      restoreRejectedPlacement(pending, error.code);
    }
    if (inspectedMarkerId === pending.objectId) closeMarkerInspection({ force: true });
    updateFocus();
    requestRender();
  }

  async function synchronizePendingMutation(pending) {
    if (pendingMarkerMutations.get(pending.objectId) !== pending
      || pending.phase === 'syncing') return;
    pending.phase = 'syncing';
    pending.failureCode = null;
    projectForestAuthoredPendingMarker(markersById, pending);
    refreshSyncStatus();
    requestRender();
    try {
      const { result } = await runForestAuthoredMutationWithRetry(() => authoredMutation(
        pending.path, pending.method, pending.body
      ));
      if (pendingMarkerMutations.get(pending.objectId) !== pending) return;
      finishPendingMutation(pending, result.object);
    } catch (error) {
      settlePendingFailure(pending, error);
    }
  }

  function queuePendingMutation(pending) {
    pendingMarkerMutations.set(pending.objectId, pending);
    projectForestAuthoredPendingMarker(markersById, pending);
    refreshSyncStatus();
    synchronizePendingMutation(pending);
  }

  function savePlacement() {
    if (!placement.active || placement.saving || !placement.preview?.valid
      || !currentAuthoredCellsReady()) return;
    const { worldX, worldY } = placement.preview;
    if (!placement.request) {
      placement.request = placement.mode === 'create'
        ? { objectId: createOwnerForestUuid(), worldX, worldY,
            ...(placement.writingContext ? { writingLink: { ...placement.writingContext.link } } : {}) }
        : {
            objectId: placement.movingObjectId,
            expectedRevision: markersById.get(placement.movingObjectId)?.recordRevision,
            worldX,
            worldY
          };
    }
    const request = placement.request;
    if (!request.objectId || (placement.mode === 'move'
      && !Number.isSafeInteger(request.expectedRevision))) return;
    const operation = placement.mode;
    const confirmedMarker = operation === 'move' ? markersById.get(request.objectId) : null;
    const path = `${bootstrap.delivery.authoredObjectPath}/${encodeURIComponent(
      request.objectId
    )}${operation === 'move' ? '/placement' : ''}`;
    const body = operation === 'move' ? {
      protocolVersion: confirmedMarker?.schemaVersion === 2
        ? bootstrap.delivery.authoredLinkedMutationProtocolVersion : bootstrap.delivery.authoredMutationProtocolVersion,
      expectedRevision: request.expectedRevision,
      worldX: request.worldX,
      worldY: request.worldY
    } : {
      protocolVersion: request.writingLink ? bootstrap.delivery.authoredLinkedMutationProtocolVersion
        : bootstrap.delivery.authoredMutationProtocolVersion,
      ...(request.writingLink ? { writingLink: { ...request.writingLink } } : {}),
      kind: 'personal-marker',
      worldX: request.worldX,
      worldY: request.worldY
    };
    if (bootstrap.terrain) {
      body.protocolVersion = 3;
      body.terrainToken = bootstrap.terrain.token;
    }
    const pending = {
      objectId: request.objectId,
      operation,
      writingContext: placement.writingContext,
      confirmedMarker: confirmedMarker ? { ...confirmedMarker, syncState: undefined } : null,
      predictedMarker: predictedMarker({
        objectId: request.objectId,
        worldX: request.worldX,
        worldY: request.worldY,
        confirmedMarker: request.writingLink ? { schemaVersion: 2, writingLink: { ...request.writingLink } } : confirmedMarker
      }),
      request: { ...request },
      path,
      method: operation === 'move' ? 'PATCH' : 'PUT',
      body,
      phase: 'queued',
      failureCode: null
    };
    stopPlacement({ restoreFocus: false, force: true });
    queuePendingMutation(pending);
    updateFocus();
    viewport.focus({ preventScroll: true });
  }

  function removeInspectedMarker() {
    const marker = markersById.get(inspectedMarkerId);
    if (!marker || markerRemoveConfirm.disabled || pendingMarkerMutations.has(marker.objectId)) return;
    const pending = {
      objectId: marker.objectId,
      operation: 'remove',
      confirmedMarker: { ...marker, syncState: undefined },
      predictedMarker: null,
      request: { objectId: marker.objectId, expectedRevision: marker.recordRevision },
      path: `${bootstrap.delivery.authoredObjectPath}/${encodeURIComponent(
        marker.objectId
      )}/removal`,
      method: 'POST',
      body: {
        protocolVersion: marker.schemaVersion === 2
          ? bootstrap.delivery.authoredLinkedMutationProtocolVersion : bootstrap.delivery.authoredMutationProtocolVersion,
        expectedRevision: marker.recordRevision
      },
      phase: 'queued',
      failureCode: null
    };
    closeMarkerInspection({ restoreFocus: false, force: true });
    queuePendingMutation(pending);
    updateFocus();
    viewport.focus({ preventScroll: true });
  }

  function firstFailedPendingMutation() {
    return failedPendingMutations()[0] || null;
  }

  function retryFailedPendingMutation() {
    const pending = firstFailedPendingMutation();
    if (pending) synchronizePendingMutation(pending);
  }

  function revertFailedPendingMutation() {
    const pending = firstFailedPendingMutation();
    if (!pending) return;
    pendingMarkerMutations.delete(pending.objectId);
    restorePendingSnapshot(pending);
    refreshSyncStatus();
    setAuthoredStatus(copy.markers.revertedPending, { state: 'notice' });
    if (inspectedMarkerId === pending.objectId) closeMarkerInspection({ force: true });
    updateFocus();
    requestRender();
    loadNearbyAuthoredCells({ force: true });
  }

  function tick(time) {
    if (document.hidden) {
      lastTime = null;
      window.requestAnimationFrame(tick);
      return;
    }
    const elapsed = lastTime === null ? 0 : Math.min(0.05, (time - lastTime) / 1000);
    lastTime = time;
    garden.update(time);
    extension?.update?.(time);
    traveler?.update(time, elapsed);
    const cameraMoved = extension?.advancePerspective?.(elapsed, reducedMotion.matches);
    const keyboardDirection = normalizedMovement(keys);
    if (orbitTouch.active() && !touchOrbitAllowed()) orbitTouch.clear();
    const pointerDirection = pointer.id === null || pointer.aiming || pointer.orbiting
      ? orbitTouch.direction()
      : touchMovement(pointer.x - pointer.originX, pointer.y - pointer.originY);
    const inputDirection = ownerForestMovementDirection({
      inspectionOpen: arrivalPending() || Boolean(inspectedTreeId || inspectedMarkerId || traveler?.open()),
      keyboardDirection,
      pointerDirection
    });
    const orbitActive = orbit?.active() ?? false;
    const direction = orbitActive ? orbit.direction(inputDirection)
      : extension?.movementDirection?.(inputDirection) || inputDirection;
    if (direction.x || direction.y) {
      returnedTreeId = null;
      returnedMarkerId = null;
      const before = player;
      if (!terrain.ready(player) && time >= terrainRetryAfter) {
        terrainRetryAfter = time + 2000;
        terrain.ensure(player).then(() => { updatePlacementPreview(); requestRender(); }).catch(() => {
          setStatus(copy.terrainUnavailable, { failed: true });
        });
      }
      const extendedPlayer = extension?.move?.(player, direction, elapsed);
      player = extendedPlayer || moveOwnerForestPlayer(player, direction, elapsed, [...placementsById.values()],
        (from, to) => terrain.canMove(from, to) && !traveler?.blocksMovement(to, from)
          && (extension?.canWalk?.(from, to) ?? true), extension?.footSpeedMultiplier?.());
      if (player.worldX !== before.worldX || player.worldY !== before.worldY) rememberPosition(time);
      playerMotion = advanceForestHumanoidMotion(playerMotion, {
        from: before, to: player, direction, elapsedSeconds: elapsed,
        reducedMotion: reducedMotion.matches
      });
      frameCamera();
      updateFocus();
      loadNearbyCells();
      loadNearbyAuthoredCells();
      updatePlacementPreview();
      extension?.walked?.();
    } else {
      playerMotion = advanceForestHumanoidMotion(playerMotion, {
        from: player, to: player, elapsedSeconds: elapsed,
        reducedMotion: reducedMotion.matches
      });
    }
    if (time >= nextPositionWrite) flushPosition(time);
    navigation?.update(time);
    // Keep movement responsive, but ambient foliage/water need only 30 paints per second.
    if (orbitActive !== orbitPainted || cameraMoved || direction.x || direction.y
      || (!reducedMotion.matches && time - lastPaintTime >= 1000 / 30 - 1)) render(time);
    window.requestAnimationFrame(tick);
  }

  const keyFor = key => ({ ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right',
    d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down',
    s: 'down', S: 'down' })[key];
  viewport.addEventListener('keydown', (event) => {
    const key = keyFor(event.key);
    if (event.target !== viewport) {
      if (!key || event.altKey || event.ctrlKey || event.metaKey
        || !(orbit?.contains(event.target) || extension?.placementControlsContain?.(event.target))) return;
      viewport.focus({ preventScroll: true });
      keys[key] = true;
      event.preventDefault();
      return;
    }
    if (traveler?.open()) {
      if (event.key === 'Escape') traveler.close();
      return;
    }
    if (orbit?.key(event) || extension?.perspectiveKey?.(event)) { event.preventDefault(); return; }
    if (extension?.plantingKey?.(event)) { event.preventDefault(); return; }
    if (event.key === 'Escape' && placement.active) {
      stopPlacement();
      event.preventDefault();
      return;
    }
    if (['Enter', ' '].includes(event.key) && placement.active) {
      savePlacement();
      event.preventDefault();
      return;
    }
    if ((event.key === 't' || event.key === 'T') && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey
      && traveler?.startConversation()) {
      closeMore();
      event.preventDefault();
      return;
    }
    if (['Enter', ' ', 'e', 'E'].includes(event.key) && (focusedTree || focusedMarker)) {
      if (focusedMarker) openMarkerInspection(focusedMarker);
      else requestInspection(focusedTree);
      event.preventDefault();
      return;
    }
    if (key) { keys[key] = true; event.preventDefault(); }
  });
  viewport.addEventListener('keyup', (event) => {
    const key = keyFor(event.key);
    if (key) { keys[key] = false; event.preventDefault(); }
  });
  viewport.addEventListener('blur', () => {
    Object.keys(keys).forEach(key => { keys[key] = false; });
    clearPointer();
  });
  viewport.addEventListener('pointerdown', (event) => {
    const isTouch = event.pointerType !== 'mouse';
    const walkControl = isTouch && extension?.placementWalkControl?.(event.target);
    if (pointer.id !== null
      || traveler?.open()
      || inspectedTreeId
      || inspectedMarkerId
      || (!walkControl && event.target !== canvas && event.target !== viewport)) return;
    viewport.focus({ preventScroll: true });
    if (event.pointerType === 'touch' && touchOrbitAllowed()) {
      if (orbitTouch.start(event, viewport.getBoundingClientRect(), extension?.orbitBuilding?.())) {
        viewport.setPointerCapture(event.pointerId);
        event.preventDefault();
      }
      return;
    }
    if (orbitTouch.active()) return;
    pointer.id = event.pointerId;
    pointer.type = event.pointerType;
    const canOrbit = orbit?.active() || extension?.perspectiveMouseDrag
      && (extension.cameraDragActive?.() ?? extension.perspectiveActive?.());
    pointer.orbiting = Boolean(!isTouch && canOrbit && (event.button === 0 || event.button === 2));
    pointer.walkControl = Boolean(walkControl);
    pointer.aiming = Boolean(isTouch && !walkControl && extension?.placementTouchAim?.(event));
    pointer.originX = event.clientX;
    pointer.originY = event.clientY;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.maximumDistance = 0;
    if (isTouch && !pointer.aiming) {
      const bounds = viewport.getBoundingClientRect();
      joystick.style.left = `${event.clientX - bounds.left}px`;
      joystick.style.top = `${event.clientY - bounds.top}px`;
      joystick.hidden = false;
    }
    viewport.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', (event) => {
    if (orbitTouch.has(event.pointerId)) {
      if (touchOrbitAllowed()) orbitTouch.move(event);
      else orbitTouch.clear();
      event.preventDefault();
      return;
    }
    if (pointer.id !== event.pointerId) return;
    updatePointer(event);
    event.preventDefault();
  });
  const stopPointer = (event) => {
    if (orbitTouch.has(event.pointerId)) {
      event.preventDefault();
      if (!touchOrbitAllowed()) return orbitTouch.clear();
      orbitTouch.move(event);
      if (orbitTouch.end(event.pointerId)) sceneTap(event);
      return;
    }
    if (pointer.id !== event.pointerId) return;
    updatePointer(event);
    const wasTap = forestTouchGestureIntent(pointer.maximumDistance) === 'tap';
    const aimed = pointer.aiming;
    const orbiting = pointer.orbiting;
    const walkedWithControl = pointer.walkControl;
    clearPointer();
    event.preventDefault();
    if (aimed) {
      if (wasTap) extension?.placementTouchTap?.(event);
      return;
    }
    if (wasTap && event.button === 2 && event.pointerType === 'mouse' && extension?.sceneRightClick?.(event)) return;
    if (walkedWithControl || orbiting && event.button !== 0) return;
    if (wasTap) sceneTap(event);
  };
  function sceneTap(event) {
    if (extension?.plantingClick?.(event)) return;
    if (!placement.active && !extension?.plantingActive?.() && !extension?.perspectiveActive?.()) {
      const interactionRadius = bootstrap.spawn.interactionRadius;
      let selectedMarker, selected;
      if (orbit?.active()) {
        const hit = orbit.pick(event);
        const inReach = (entity, radius) => entity && Math.hypot(
          player.worldX - entity.worldX, player.worldY - entity.worldY) <= interactionRadius + radius;
        if (hit?.kind === 'marker') {
          const marker = markersById.get(hit.id);
          if (inReach(marker, OWNER_FOREST_MARKER_RADIUS)) selectedMarker = marker;
        } else if (hit?.kind === 'tree') {
          const tree = placementsById.get(hit.id);
          if (inReach(tree, tree?.collisionRadius)) selected = tree;
        }
      } else {
        const bounds = viewport.getBoundingClientRect();
        const point = extension?.scenePoint?.(event) ?? {
          worldX: event.clientX - bounds.left + camera.x,
          worldY: event.clientY - bounds.top + camera.y
        };
        selectedMarker = ownerForestMarkerAtPoint({ point, player, markers: [...markersById.values()], interactionRadius });
        selected = ownerForestPlacementAtPoint({ point, player, placements: [...placementsById.values()], assetsByKey, interactionRadius });
      }
      if (selectedMarker) {
        focusedMarker = selectedMarker;
        focusedTree = null;
        nearby.hidden = false;
        openMarkerInspection(selectedMarker);
        requestRender();
      } else if (selected) {
        focusedTree = selected;
        focusedMarker = null;
        nearby.hidden = false;
        requestInspection(selected);
        requestRender();
      }
    }
  }
  viewport.addEventListener('pointerup', stopPointer);
  viewport.addEventListener('lostpointercapture', event => {
    orbitTouch.end(event.pointerId);
    if (pointer.id === event.pointerId) clearPointer();
  });
  viewport.addEventListener('pointercancel', (event) => {
    orbitTouch.end(event.pointerId);
    if (pointer.id !== event.pointerId) return;
    clearPointer();
    event.preventDefault();
  });
  inspectButton.addEventListener('click', () => {
    if (focusedMarker) openMarkerInspection(focusedMarker);
    else if (focusedTree) requestInspection(focusedTree);
  });
  inspectionClose.addEventListener('click', () => closeInspection());
  // A touch can synthesize a click on the backdrop that its own pointerup just opened.
  inspectionBackdrop.addEventListener('pointerup', event => {
    if (event.button !== 0) return;
    if (inspectedMarkerId) closeMarkerInspection();
    else closeInspection();
  });
  inspection.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeInspection();
    event.preventDefault();
  });
  markerInspection.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMarkerInspection();
    event.preventDefault();
  });
  translationsMore.addEventListener('click', () => {
    const placement = placementsById.get(inspectedTreeId);
    if (placement) requestInspection(placement, { append: true });
  });
  hideTree.addEventListener('click', async () => {
    const treeId = inspectedTreeId;
    const revision = inspectedTreeRevision;
    if (!treeId || !Number.isSafeInteger(revision) || hideTree.disabled) return;
    hideTree.disabled = true;
    setInspectionStatus(copy.inclusionSaving);
    try {
      const response = await window.fetch(
        `/api/v1/forest/trees/${encodeURIComponent(treeId)}/inclusion`,
        {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hidden: true, expectedRevision: revision })
        }
      );
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw Object.assign(new Error('inclusion failed'), { code: error.code });
      }
      placementsById.delete(treeId);
      closeInspection();
      setStatus(copy.treeHidden);
    } catch (error) {
      setInspectionStatus(error.code === 'FOREST_TREE_INCLUSION_CONFLICT'
        ? copy.inclusionConflict : copy.inclusionUnavailable);
      hideTree.disabled = false;
    }
  });
  placeMarker.addEventListener('click', () => beginPlacement('create'));
  markWriting.addEventListener('click', () => {
    const tree = placementsById.get(inspectedTreeId);
    if (!tree || markWriting.disabled || !inspectedWritingPath) return;
    beginPlacement('create', null, {
      link: { version: 1, writingTreeId: tree.id }, title: inspectionTitle.textContent,
      origin: { worldX: tree.worldX, worldY: tree.worldY }
    });
  });
  authoredRetry.addEventListener('click', () => loadNearbyAuthoredCells({ force: true }));
  syncRetry.addEventListener('click', retryFailedPendingMutation);
  syncRevert.addEventListener('click', revertFailedPendingMutation);
  placementSave.addEventListener('click', savePlacement);
  placementCancel.addEventListener('click', () => stopPlacement());
  markerClose.addEventListener('click', () => closeMarkerInspection());
  markerMove.addEventListener('click', () => {
    const marker = markersById.get(inspectedMarkerId);
    if (marker && !pendingMarkerMutations.has(marker.objectId)) beginPlacement('move', marker);
  });
  markerRemove.addEventListener('click', () => {
    if (pendingMarkerMutations.has(inspectedMarkerId)) return;
    markerActions.hidden = true;
    markerConfirm.hidden = false;
    markerStatus.textContent = '';
    markerRemoveConfirm.textContent = copy.markers.confirmRemove;
    markerRemoveConfirm.disabled = false;
    markerRemoveCancel.disabled = false;
    markerRemoveConfirm.focus({ preventScroll: true });
  });
  markerRemoveCancel.addEventListener('click', () => {
    markerConfirm.hidden = true;
    markerActions.hidden = false;
    markerStatus.textContent = '';
    markerRemove.focus({ preventScroll: true });
  });
  markerRemoveConfirm.addEventListener('click', removeInspectedMarker);
  reset.addEventListener('click', () => {
    traveler?.close();
    clearPointer();
    returnedTreeId = null;
    returnedMarkerId = null;
    if (extension?.reset?.() === true) return;
    returnArrivalPending = restoringPosition = false;
    player = { ...bootstrap.spawn };
    rememberPosition(window.performance.now());
    flushPosition();
    playerMotion = createForestHumanoidMotion('down');
    frameCamera();
    updateFocus();
    loadNearbyCells();
    loadNearbyAuthoredCells();
    updatePlacementPreview();
    viewport.focus();
  });
  installForestPresentation(viewport, reset, clearPointer, resize);
  window.addEventListener('resize', resize);
  window.addEventListener('blur', clearPointer);
  window.addEventListener('pagehide', () => flushPosition());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearPointer(); flushPosition(); }
    else requestRender();
  });
  reducedMotion.addEventListener?.('change', requestRender);

  resize();
  // Focus once on entry, before asynchronous loads, so arriving players can use movement keys.
  // Do not steal focus back from controls they select while those loads are in progress.
  viewport.focus({ preventScroll: true });
  loadNearbyCells();
  loadNearbyAuthoredCells();
  Promise.resolve(garden.initialRead).then(() => {
    gardenLoaded = true;
    finishPositionRestore();
  });
  window.requestAnimationFrame(tick);
  if (loadFailure) setStatus('The forest could not be loaded.', { failed: true });
  return {
    installExtension(factory) {
      extension = factory(extensionApi);
      frameCamera();
      requestRender();
    }
  };
}
