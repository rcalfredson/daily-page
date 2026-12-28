import { startOwnerForest } from './owner-forest-runtime.js';
import { ROCKY_CLIFF_VERSION } from './forest-rocky-edge.js';
import { createHomesteadClient } from './forest-homestead-client.js';
import { hasRegionalRelief } from './owner-forest-relief.js';

const start = document.querySelector('[data-homestead-start]');
const createOrbit = document.querySelector('[data-owner-forest-orbit="true"]')
  ? (await import('./owner-forest-orbit.js').catch(() => ({}))).createOwnerForestOrbit : undefined;
if (!start) startOwnerForest({ createOrbit });
else {
  const copy = start.querySelector('[data-homestead-start-copy]');
  const action = start.querySelector('[data-homestead-start-action]');
  const later = start.querySelector('[data-homestead-start-later]');
  function install(api, record, createExtension, justEstablished = false) {
    const { layout } = record;
    const plan = { ...layout, destination: layout.route.at(-1), spawn: layout.parking };
    start.hidden = true;
    return createExtension(api, { saved: record, plan, extent: 999_980_000 }, { integrated: true, justEstablished });
  }
  function offerClearing(record, createExtension, createTraveler, createConstruction) {
    let site = null, api, finding = false, dismissed = Boolean(createConstruction);
    let notice = '';
    let client;
    const compact = window.matchMedia('(max-width: 600px)');
    const statusStack = start.parentElement;
    const more = document.querySelector('[data-owner-forest-more]');
    const morePanel = document.querySelector('[data-owner-forest-more-panel]');
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.textContent = 'Home clearing';
    resume.hidden = true;
    const homeMenu = morePanel.querySelector('[data-forest-home-menu]');
    homeMenu.hidden = false;
    if (!createConstruction) homeMenu.dataset.unsettled = 'true';
    homeMenu.append(resume);
    const nearby = () => {
      if (!site) return false;
      const { player } = api.state();
      return Math.hypot(player.worldX - site.x, player.worldY - site.y) <= 85;
    };
    function update() {
      const state = client.snapshot();
      const { busy } = api.state();
      const needsRecovery = Boolean(state.pending) || ['reload', 'stale'].includes(state.status);
      start.hidden = busy || !compact.matches && dismissed;
      resume.hidden = compact.matches;
      later.hidden = compact.matches || needsRecovery;
      later.disabled = state.busy || finding;
      const atSite = nearby();
      const label = state.status === 'reload' ? 'Reload forest' : state.pending ? 'Retry save'
        : state.status === 'stale' ? 'Retry loading' : atSite ? 'Make my clearing'
          : site ? 'Guide me to the clearing' : 'Find a home clearing';
      const message = needsRecovery ? state.message
        : finding ? 'Looking for a clearing…' : notice || (atSite ? 'Make this spot your home clearing?'
          : site ? 'Walk to the suggested clearing to take a look.' : 'You can make a home clearing whenever you’re ready.');
      if (action.textContent !== label) action.textContent = label;
      if (resume.textContent !== label) resume.textContent = label;
      if (copy.textContent !== message) copy.textContent = message;
      copy.hidden = compact.matches && !needsRecovery && !finding && !notice && !site;
      resume.disabled = action.disabled = state.busy || finding || busy;
    }
    function layoutClearingOffer() {
      const hadFocus = start.contains(document.activeElement) || document.activeElement === resume;
      const host = compact.matches ? homeMenu : statusStack;
      if (start.parentElement !== host) {
        if (compact.matches) host.append(start);
        else host.prepend(start);
      }
      update();
      if (hadFocus && compact.matches && !morePanel.hidden) homeMenu.open = true;
      if (hadFocus) {
        if (!start.hidden && (!compact.matches || !morePanel.hidden)) action.focus({ preventScroll: true });
        else more.focus({ preventScroll: true });
      }
    }
    const forest = startOwnerForest({ positionNamespace: record.playBuild?.layout.version === 3 ? 'grid40' : undefined, unifiedNavigation: true, createTraveler, createOrbit, createExtension(extensionApi) {
      api = extensionApi;
      api.navigation.register('suggested-clearing', () => site
        ? [{ id: 'home', label: 'Suggested clearing', worldX: site.x, worldY: site.y, nearbyRadius: 85 }]
        : []);
      const construction = createConstruction?.(api, record);
      client = construction?.saves ?? createHomesteadClient({ initial: record });
      return {
        ...construction,
        update(time) { construction?.update(time); update(); },
        orbitContent: () => ({ ...construction?.orbitContent(), paint(ctx, screen) {
          if (!site || !api.regionLoaded({ worldX: site.x, worldY: site.y })) return;
          const { terrain } = api.state();
          ctx.save();
          ctx.strokeStyle = '#f4daa0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          let connected = false;
          for (let i = 0; i <= 48; i++) {
            const angle = Math.PI * i / 24;
            const x = site.x + 36 * Math.cos(angle), y = site.y + 36 * Math.sin(angle);
            const point = screen.project({ x, y, z: terrain.reliefHeight({ worldX: x, worldY: y }) });
            if (point && connected) ctx.lineTo(point.x, point.y);
            else if (point) ctx.moveTo(point.x, point.y);
            connected = Boolean(point);
          }
          ctx.stroke();
          ctx.restore();
        } }),
        paintGround(ctx, camera) {
          if (!site || !api.regionLoaded({ worldX: site.x, worldY: site.y })) return;
          ctx.save();
          ctx.strokeStyle = '#f4daa0';
          ctx.lineWidth = 3;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          ctx.ellipse(site.x - camera.x, site.y - camera.y, 36, 18, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      };
    } });
    action.hidden = false;
    layoutClearingOffer();
    compact.addEventListener('change', layoutClearingOffer);
    later.onclick = () => { dismissed = true; update(); api.focus(); };
    resume.onclick = () => {
      dismissed = false;
      api.closeMore();
      update();
      action.focus({ preventScroll: true });
      action.click();
    };
    function guideToClearing() {
      api.navigation.navigate('home');
      if (!api.state().busy) {
        api.closeMore();
        api.focus();
      }
    }
    action.onclick = async () => {
      const state = client.snapshot();
      if (state.status === 'reload') { window.location.reload(); return; }
      if (state.pending || state.status === 'stale' || nearby()) {
        const done = state.pending ? client.retry() : state.status === 'stale'
          ? client.refresh() : client.save('establish', { site });
        update();
        await done;
        const current = client.snapshot();
        if (current.status === 'reload') { update(); return; }
        if (current.record.established) {
          if (createConstruction) return; // The save listener reloads the established scene.
          site = null;
          resume.remove();
          compact.removeEventListener('change', layoutClearingOffer);
          api.closeMore();
          forest.installExtension(extensionApi => install(extensionApi, current.record, createExtension, true));
          api.focus();
          return;
        }
        if (!current.pending) {
          site = null;
          notice = 'Find the suggested clearing again.';
          api.requestRender();
        }
      } else if (site) {
        guideToClearing();
      } else {
        finding = true; notice = ''; update();
        try {
          const response = await fetch('/api/v1/forest/homestead?site=1', { credentials: 'same-origin', cache: 'no-store' });
          const result = await response.json();
          if (result.code === 'HOME_ALREADY_ESTABLISHED' || result.code === 'HOME_TERRAIN_CHANGED'
            || response.ok && (result.forestId !== record.forestId || result.terrainToken !== record.terrainToken)) {
            window.location.reload(); return;
          }
          if (!response.ok) {
            notice = result.code === 'HOME_SITE_UNAVAILABLE' ? 'No suitable clearing is available right now.' : 'Could not look for a clearing. Try again.';
          } else {
            site = result.site; guideToClearing(); api.requestRender();
          }
        } catch { notice = 'Could not look for a clearing. Try again.'; }
        finally { finding = false; }
      }
      update();
    };
  }
  async function prepareCliff(record) {
    const bootstrap = document.getElementById('owner-forest-bootstrap');
    if (bootstrap && hasRegionalRelief(JSON.parse(bootstrap.textContent).terrain?.generationVersion)) return record;
    if (!document.querySelector('[data-forest-traveler-dialog]') || !record.terrainToken || !record.orchard?.outing
      || record.rockyEdge?.version === ROCKY_CLIFF_VERSION) return record;
    const client = createHomesteadClient({ initial: record });
    if (client.snapshot().pending) return record;
    copy.textContent = 'Preparing the rocky terrain…';
    await client.save('rocky-cliff');
    return { ...client.snapshot().record, playBuild: record.playBuild };
  }
  async function open() {
    action.disabled = true;
    try {
      const response = await fetch('/api/v1/forest/homestead', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('Home unavailable');
      const record = await prepareCliff(await response.json());
      const [{ createHomesteadExtension }, { createForestTraveler }] = await Promise.all([
        import('./forest-homestead-extension.js'),
        document.querySelector('[data-forest-traveler-dialog]') ? import('./forest-traveler.js') : {}
      ]);
      if (record.established) {
        startOwnerForest({ positionNamespace: record.playBuild?.layout.version === 3 ? 'grid40' : undefined, unifiedNavigation: true, createTraveler: createForestTraveler, createOrbit,
          createExtension: api => install(api, record, createHomesteadExtension) });
      } else if (record.holdings) {
        const { createConstructionExtension } = await import('./forest-construction-extension.js');
        offerClearing(record, createHomesteadExtension, createForestTraveler, createConstructionExtension);
      } else offerClearing(record, createHomesteadExtension, createForestTraveler);
    } catch {
      // Do not let an unread saved house/cart disappear while walking through its footprint.
      copy.textContent = 'Your forest could not be loaded. Try again to enter the forest.';
      action.hidden = false; action.disabled = false; action.textContent = 'Try again'; action.onclick = open;
    }
  }
  open();
}
