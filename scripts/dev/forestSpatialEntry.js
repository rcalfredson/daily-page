/* global document, window */
import { startOwnerForest } from '/js/owner-forest-runtime.js';
import { spatialStudyGround } from '/js/forest-spatial-study-ground.js';
import { createForestSpatialScene } from '/js/forest-spatial-scene.js';

const prepared = new URLSearchParams(window.location.search).get('site') === 'prepared';
const site = prepared ? 'prepared' : 'empty';
const route = `/__study/spatial/${site}`;
const response = await fetch(route);
if (!response.ok) throw new Error('The building clearing could not load.');
let record = await response.json();
document.querySelector('main.owner-forest').classList.add('structure-study-page');
document.querySelector('#owner-forest-title').textContent = prepared ? 'The ramp and deck' : 'The building clearing';
const lede = document.querySelector('.owner-forest__lede');
lede.textContent = prepared
  ? 'Walk east up the hillside, then north up the timber ramp. Place a bench on the deck and try sitting on it.'
  : 'Raise posts, join their joints, and span panels. A shallow panel can carry you to the next place you want to build.';
const other = document.createElement('a');
other.className = 'button';
other.href = prepared ? '/en/forest' : '/en/forest?site=prepared';
other.textContent = prepared ? 'Build from bare ground' : 'Try the prepared ramp';
document.querySelector('.owner-forest__actions').prepend(other);

startOwnerForest({ positionNamespace: `spatial-${site}`, createExtension: api => {
  const extension = createForestSpatialScene(api, {
    read: () => record,
    ground: spatialStudyGround,
    recover: () => ({ x: -96, y: 30, z: spatialStudyGround(-96, 30).z, support: 'ground' }),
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
  return {
    ...extension,
    paintGround(ctx, view) {
      ctx.save();
      ctx.fillStyle = '#98af7240';
      ctx.fillRect(-120 - view.x, 0, 120, view.height);
      ctx.strokeStyle = '#a6ba7f55';
      ctx.lineWidth = 2;
      for (const x of [-120, -90, -60, -30, 0]) {
        ctx.beginPath(); ctx.moveTo(x - view.x, 0); ctx.lineTo(x - view.x, view.height); ctx.stroke();
      }
      ctx.restore();
    }
  };
} });
