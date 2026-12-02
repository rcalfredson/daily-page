import { paintAmberTrail } from './forest-homestead-paint.js';
import { paintForestBoulder } from './forest-terrain-paint.js';
import { rockyEdgeBlocks, rockyEdgeGeometry, rockyEdgeOnBranch, rockyEdgeWaypoint } from './forest-rocky-edge.js';
import { terrainPointSegmentDistance } from './owner-forest-terrain.js';
import { CLIFF_LIMITS } from './forest-rocky-cliff.js';
import { worldPoint } from './forest-orchard-outing.js';

const range = (point, player) => Math.hypot(point.x - player.worldX, point.y - player.worldY);
const asPoint = p => ({ x: p.worldX, y: p.worldY });

export function createRockyEdgeScene({ dock, layout, read, canAct, say }) {
  let saved, edge;
  function geometry() {
    const record = read();
    if (saved !== record.rockyEdge) {
      saved = record.rockyEdge;
      edge = saved && rockyEdgeGeometry(layout, record.orchard.site, saved);
    }
    return edge;
  }
  const action = document.createElement('button');
  action.type = 'button';
  action.hidden = true;
  action.dataset.rockyEdgeAction = '';
  dock.append(action);
  action.textContent = 'Look back through the rocks';
  action.addEventListener('click', () => {
    if (canAct()) say('From this side, the high stones frame the narrow path back to the cart road.');
  });
  return {
    geometry,
    blocks: (p, from) => geometry() && rockyEdgeBlocks(edge, p, from),
    update(player, mounted) {
      const site = geometry();
      const arrival = site && !site.cliff && !mounted && range(site.clearing, player) < 52;
      action.hidden = !(arrival && canAct());
      if (!site || !mounted || range(site.bay, player) >= 55) return '';
      return site.cliff ? 'Rocky Edge · Park here to explore the cliff on foot.'
        : 'Rocky Edge · Park here and walk through the gap.';
    },
    destination(mounted, approach) {
      const site = geometry();
      if (!site) return null;
      const arrival = mounted ? site.bay : site.cliff?.lookout ?? site.clearing;
      const path = mounted ? site.road : [...site.walk, ...(site.cliff?.path || [])];
      return { id: 'rocky-edge', label: mounted ? 'Rocky Edge turnout' : 'Rocky Edge', ...worldPoint(arrival),
        nearbyRadius: mounted ? 34 : 32,
        waypoint: player => {
          const p = asPoint(player);
          const alongRoad = terrainPointSegmentDistance(p, site.drive[0], site.turn);
          const offshoot = terrainPointSegmentDistance(p, site.turn, site.bay);
          if (alongRoad < 52 && alongRoad < offshoot && range(site.turn, player) > 28) {
            return { ...worldPoint(site.turn), label: 'Turn for Rocky Edge' };
          }
          return rockyEdgeOnBranch(site, player) || range(site.turn, player) < 28
            ? rockyEdgeWaypoint(path, player)
            : approach(player) || { ...worldPoint(site.turn), label: 'Turn for Rocky Edge' };
        } };
    },
    wayOut(player, target, mounted) {
      const site = geometry();
      if (!site || !rockyEdgeOnBranch(site, player)) return null;
      const path = mounted ? [...site.road].reverse() : [...site.walk, ...(site.cliff?.path || [])].reverse();
      if (!mounted && target && range(site.bay, target) < 85) {
        if (range(asPoint(target), player) < 75 && range(site.trailhead, player) < 92) return null;
        return rockyEdgeWaypoint(path.slice(0, path.indexOf(site.trailhead) + 1).concat(asPoint(target)), player);
      }
      // The turn is a waypoint when continuing to a target outside this branch.
      return rockyEdgeWaypoint(path, player) || { ...worldPoint(site.turn), label: 'Cart road' };
    },
    paintGround(ctx, camera) {
      const site = geometry();
      if (!site) return;
      if (site.cliff) paintCliffMap(ctx, camera, site.cliff);
      ctx.save();
      ctx.fillStyle = 'rgba(182,160,113,.24)';
      ctx.beginPath();
      ctx.ellipse(site.bay.x - camera.x, site.bay.y - camera.y, 56, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      paintAmberTrail(ctx, site.road, camera);
      ctx.save();
      ctx.beginPath();
      [...site.walk, ...(site.cliff?.path || [])].forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x - camera.x, p.y - camera.y));
      ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(199,182,139,.52)'; ctx.stroke();
      ctx.restore();
    },
    depthItems(camera) {
      const site = geometry();
      if (!site) return [];
      return [...site.rocks, site.sign].flatMap((p, i) =>
        p.x >= camera.x - 90 && p.y >= camera.y - 20 && p.x <= camera.x + camera.width + 90
          && p.y <= camera.y + camera.height + 90
          ? [{ point: p, sign: p === site.sign, kind: 'extension', type: 'rocky-edge',
            id: `rocky-edge-${i}`, worldY: p.y }] : []);
    },
    paint(ctx, item, camera) {
      const p = item.point;
      if (!item.sign) {
        paintForestBoulder(ctx, { ...worldPoint(p), width: p.radius * 2, height: p.height, variantId: p.variantId, rockPaletteId: p.rockPaletteId }, camera);
        return;
      }
      const x = p.x - camera.x, y = p.y - camera.y;
      ctx.save();
      ctx.fillStyle = '#5c4c38'; ctx.fillRect(x - 2, y - 29, 4, 30);
      ctx.fillStyle = '#776346'; ctx.fillRect(x - 29, y - 34, 58, 17);
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff0ce';
      ctx.fillText('Rocky Edge', x, y - 22);
      ctx.restore();
    }
  };
}

function paintCliffMap(ctx, camera, cliff) {
  const { left, right, low, high } = CLIFF_LIMITS;
  const cell = cliff.step * 2;
  if (cliff.origin.x < camera.x - 330 || cliff.origin.y < camera.y - 330
    || cliff.origin.x > camera.x + camera.width + 330 || cliff.origin.y > camera.y + camera.height + 330) return;
  ctx.save();
  for (let u = left; u < right; u += cell) {
    for (let v = low; v < high; v += cell) {
      const h = cliff.sample(u + cell / 2, v + cell / 2);
      if (h < 2) continue;
      const light = Math.round(40 + Math.min(16, h / 8) - Math.min(14, Math.abs(cliff.sample(u, v) - h) / 3));
      ctx.fillStyle = `hsl(36 13% ${light}%)`;
      const points = [[u, v], [u + cell, v], [u + cell, v + cell], [u, v + cell]].map(([a, b]) => cliff.world(a, b));
      ctx.beginPath();
      points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x - camera.x, p.y - camera.y));
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}
