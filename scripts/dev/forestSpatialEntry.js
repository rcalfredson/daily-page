/* global document, window */
import { startOwnerForest } from '/js/owner-forest-runtime.js';
import { createSpatialStudyLandscape } from '/js/forest-spatial-study-ground.js';
import { createForestSpatialScene } from '/js/forest-spatial-scene.js';

const prepared = new URLSearchParams(window.location.search).get('site') === 'prepared';
const site = prepared ? 'prepared' : 'empty';
const route = `/__study/spatial/${site}`;
const response = await fetch(route);
if (!response.ok) throw new Error('The building clearing could not load.');
let record = await response.json();
const config = JSON.parse(document.querySelector('#home-cart-study').textContent).spatialLandscape;
document.querySelector('main.owner-forest').classList.add('structure-study-page');
document.querySelector('#owner-forest-title').textContent = prepared ? 'The ramp and deck' : 'The building clearing';
const lede = document.querySelector('.owner-forest__lede');
lede.textContent = prepared
  ? 'Walk east up the hillside, then north up the timber ramp. Place a bench on the deck and try sitting on it.'
  : 'Drag to turn the camera, or open View for camera controls. In 3D, scroll to zoom.';
const other = document.createElement('a');
other.className = 'button';
other.href = prepared ? '/en/forest' : '/en/forest?site=prepared';
other.textContent = prepared ? 'Build from bare ground' : 'Try the prepared ramp';
document.querySelector('.owner-forest__actions').prepend(other);

startOwnerForest({ positionNamespace: `spatial-${site}`, createExtension: api => {
  const landscape = createSpatialStudyLandscape(config?.seed ?? api.worldSeed,
    { legacyGrade: !config, writingTrees: config?.writingTrees });
  const obstacles = config ? landscape.obstacles() : [];
  const { ground } = landscape;
  const extension = createForestSpatialScene(api, {
    read: () => record,
    ground,
    landscape,
    obstacles: () => obstacles,
    orbit: true,
    recover: () => ({ x: -96, y: 30, z: ground(-96, 30).z, support: 'ground' }),
    async submit(command) {
      const result = await fetch(route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command)
      });
      if (result.status >= 500) throw new Error('Save unavailable.');
      const value = await result.json();
      if (Array.isArray(value.joints)) record = value;
      return { saved: result.ok, message: value.problem };
    }
  });
  const color = channels => `rgb(${channels.map(value => Math.round(value * 255)).join(' ')})`;
  const bounds = view => ({ minX: view.x - 96, minY: view.y - 96, maxX: view.x + view.width + 96, maxY: view.y + view.height + 96 });
  return {
    ...extension,
    paintGround(ctx, view) {
      const step = 48;
      for (let x = Math.floor(view.x / step) * step; x < view.x + view.width; x += step) {
        for (let y = Math.floor(view.y / step) * step; y < view.y + view.height; y += step) {
          ctx.fillStyle = color(landscape.pigment(x, y));
          ctx.fillRect(x - view.x, y - view.y, step, step);
        }
      }
    },
    depthItems(view) {
      return [...extension.depthItems(), ...landscape.features(bounds(view)).map(feature => ({
        id: feature.id, kind: 'extension', feature, worldY: feature.y + feature.z
      }))];
    },
    paintDepth(ctx, item, view) {
      if (!item.feature) { extension.paintDepth(ctx, item, view); return; }
      const { x, y, z, height, radius, kind, color: hue } = item.feature;
      const u = x - view.x, v = y - view.y - z;
      ctx.fillStyle = color(hue);
      ctx.beginPath();
      if (kind === 'stone') ctx.ellipse(u, v - height / 3, radius, height * .6, 0, 0, Math.PI * 2);
      else {
        if (kind === 'tree') {
          ctx.fillStyle = '#59432c';
          ctx.fillRect(u - radius / 2, v - height / 2, radius, height / 2);
          ctx.fillStyle = color(hue);
        }
        const width = kind === 'tree' ? height * .25 : height * .5;
        ctx.moveTo(u - width, v - (kind === 'tree' ? height * .23 : 0));
        ctx.lineTo(u + width, v - (kind === 'tree' ? height * .23 : 0));
        ctx.lineTo(u, v - height);
      }
      ctx.fill();
    }
  };
} });
