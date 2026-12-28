import { paintCrownClusters, woodlandPalette } from './forest-writing-tree-crown.js';
import { paintCliffAvatar } from './forest-cliff-avatar.js';
import { FOREST_HUMANOID_PROFILES } from './forest-humanoid.js';
import { forestBenchParts, forestBuildingParts } from './forest-building-pieces.js';
import { cliffCartSeat, paintCliffCart, paintCliffMallow } from './forest-cliff-vehicle.js';
import { rockyCliffHeight } from './forest-rocky-cliff.js';
import { terrainPointSegmentDistance } from './owner-forest-terrain.js';
import { sampleOwnerForestEnvironment } from './owner-forest-environment.js';
import { rockyEdgeSeed } from './forest-rocky-edge.js';
import { FOREST_AMBIENT_WIND } from './forest-scene-math.js';
import { buildOwnerOrbitGroundTile, ownerGroundContext, OWNER_GROUND_TILE_SIZE } from './owner-forest-orbit-ground.js';
import { forestHomePalette } from './forest-homestead-paint.js';

const add = (a, b) => a.map((x, i) => x + b[i]);
const subtract = (a, b) => a.map((x, i) => x - b[i]);
const scale = (a, f) => a.map(x => x * f);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
export const CLIFF_FOLLOW_DISTANCE = 84;
const SUN = unit([-0.55, 0.82, -0.46]);
const GUST_WAVE = [0.0048, 0.0017];
const GUST_ENVELOPE = [0.008, -0.004];
// Rebase each phase in world coordinates so a gust is continuous across scene rebuilds.
const windPhase = ({ x, y }, seconds) => [
  (seconds / 7 - GUST_WAVE[0] * x - GUST_WAVE[1] * y) % 1,
  (seconds * 0.36 - GUST_ENVELOPE[0] * x - GUST_ENVELOPE[1] * y) % (2 * Math.PI),
  (seconds * 18) % (2 * Math.PI)
];

const vertexSource = `
attribute vec3 position;
attribute vec3 color;
attribute vec2 texCoord;
attribute vec3 windFlex;
uniform vec3 eye, forward, right, up;
uniform float aspect, framing, orthographicHeight, planFar;
uniform vec3 windPhase, avatarCenter;
uniform bool animateWind;
uniform vec2 windOffset;
varying vec3 pigment;
varying float treeVisibility, treeMaterial;
varying float distance;
varying vec3 landscape;
varying vec2 uv;
void main() {
  vec3 bent = position;
  bool writingTree = windFlex.x > 0.0 || windFlex.y > 0.0;
  // Grass uses a single negative flex weight, without tree sightline fading.
  if (animateWind && (writingTree || windFlex.x < 0.0)) {
    float cycle = fract(windPhase.x - dot(position.xz + windOffset, vec2(${GUST_WAVE.join(', ')})));
    float pulse = smoothstep(0.08, 0.23, cycle) * (1.0 - smoothstep(0.25, 0.66, cycle));
    float strength = 0.77 + 0.23 * sin(windPhase.y - dot(position.xz + windOffset, vec2(${GUST_ENVELOPE.join(', ')})));
    float pressure = pulse * strength;
    bent.xz += vec2(0.94, 0.34) * abs(windFlex.x) * (0.12 + 0.88 * pressure);
    if (windFlex.y > 0.0) {
      float phase = windPhase.z + windFlex.z;
      float flick = 0.74 * sin(phase) + 0.26 * sin(2.0 * phase + 0.7);
      bent += vec3(0.42, -0.18, -0.36) * windFlex.y * (0.26 + 0.74 * pressure) * flick;
    }
  }
  vec3 relative = bent - eye;
  float z = dot(relative, forward);
  gl_Position = vec4(dot(relative, right) * 1.5 / aspect, dot(relative, up) * 1.5 + framing * z,
    z * 1.009 - 10.04, z);
  if (orthographicHeight > 0.0) {
    gl_Position = vec4(dot(relative, right) * 2.0 / (aspect * orthographicHeight),
      dot(relative, up) * 2.0 / orthographicHeight + framing, (z - 6.0) * 2.0 / (planFar - 6.0) - 1.0, 1.0);
  }
  // Clear the sightline through foreground foliage around the player's silhouette.
  treeMaterial = min(0.0, windFlex.y);
  treeVisibility = 1.0;
  if (writingTree) {
    vec3 delta = bent - avatarCenter;
    float ahead = -dot(delta, forward);
    // In perspective the avatar may be off axis when the camera is tilted.
    if (orthographicHeight == 0.0) {
      vec3 sight = avatarCenter - eye;
      float avatarDepth = max(1.0, dot(sight, forward));
      delta = (delta * avatarDepth + sight * ahead) / max(1.0, z);
    }
    vec2 offset = vec2(dot(delta, right), dot(delta, up));
    float radius = length(offset / vec2(19.0, 34.0));
    treeVisibility -= 0.96 * smoothstep(0.0, 20.0, ahead) * (1.0 - smoothstep(0.6, 1.12, radius));
  }
  pigment = color;
  uv = texCoord;
  distance = orthographicHeight > 0.0 ? 0.0 : z;
  landscape = position;
}`;
const fragmentSource = `
precision mediump float;
uniform float modelOpacity, contactOpacity;
uniform vec4 pickColor;
uniform vec2 pickOffset;
uniform vec2 groundOrigin;
uniform vec2 groundFocus;
uniform float ownerHorizon;
uniform bool groundSurface;
varying vec3 pigment;
varying float treeVisibility, treeMaterial;
varying float distance;
varying vec3 landscape;
varying vec2 uv;
void main() {
  float visibility = 1.0;
  if (ownerHorizon > 0.0) {
    visibility = 1.0 - smoothstep(550.0, 900.0, length(landscape.xz - groundFocus));
    if (visibility <= 0.0) discard;
  }
  if (treeVisibility < 1.0) {
    float threshold = fract(dot(floor(gl_FragCoord.xy + pickOffset), vec2(0.75488, 0.56984)));
    if (threshold >= treeVisibility) discard;
  }
  if (pickColor.a > 0.0) {
    gl_FragColor = pickColor;
    return;
  }
  if (contactOpacity > 0.0) {
    vec2 offset = uv * 2.0 - 1.0;
    float mask = 1.0 - smoothstep(0.03, 1.0, dot(offset, offset));
    gl_FragColor = vec4(0.09, 0.12, 0.08, mask * contactOpacity);
    return;
  }
  float fog = smoothstep(240.0, 1120.0, distance);
  vec3 groundOffset = vec3(groundOrigin.x, 0.0, groundOrigin.y);
  vec3 flecks = ownerHorizon > 0.0 ? mod(floor(landscape * 0.625 + groundOffset), 256.0)
    : floor((landscape + groundOffset) * 0.62);
  float grain = fract(dot(flecks, vec3(0.31831, 0.38197, 0.41421)));
  // Thin out fragments near first person while preserving normal depth testing.
  if (modelOpacity < 1.0) {
    float threshold = fract(dot(floor(gl_FragCoord.xy), vec2(0.75488, 0.56984)));
    if (threshold >= modelOpacity) discard;
  }
  vec3 color = mix(pigment * (0.974 + 0.052 * grain), vec3(0.70, 0.78, 0.73), fog * 0.97);
  if (groundSurface) {
    vec2 cell = floor(flecks.xz / 3.0);
    vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 3.33);
    float dapple = fract((p.x + p.y) * p.z);
    float light = dapple < 0.16 ? -0.09 : dapple > 0.88 ? 0.095 : 0.0;
    color *= 1.0 + (light + (grain - 0.5) * 0.042) * (1.0 - fog);
  }
  if (treeMaterial < -0.5) {
    bool bark = treeMaterial > -1.5;
    vec3 tile = floor(flecks / (bark ? vec3(1.0, 5.0, 1.0) : vec3(2.0)));
    float value = fract(dot(mod(tile, 64.0), vec3(0.439, 0.213, 0.327)));
    if (bark) color *= value < 0.18 ? 0.79 : value > 0.8 ? 1.18 : 1.0;
    else color *= value < 0.18 ? 0.91 : value > 0.88 ? 1.09 : 1.0;
  }
  gl_FragColor = vec4(color * visibility, visibility);
}`;

function mesh() {
  const vertices = [];
  function triangle(a, b, c, color, shade = true) {
    const normal = unit(cross(subtract(b, a), subtract(c, a)));
    const light = shade ? 0.66 + 0.38 * Math.max(0, dot(normal, SUN)) : 1;
    for (const point of [a, b, c]) {
      const base = typeof color === 'function' ? color(point) : color;
      vertices.push(...point, ...scale(base, light));
    }
  }
  function quad(a, b, c, d, color, shade) {
    triangle(a, b, c, color, shade);
    triangle(a, c, d, color, shade);
  }
  function box(origin, w, h, d, color, yaw = 0) {
    const local = (x, y, z) => add(origin, [x * Math.cos(yaw) - z * Math.sin(yaw), y,
      x * Math.sin(yaw) + z * Math.cos(yaw)]);
    const floor = [[-w, -d], [-w, d], [w, d], [w, -d]];
    const low = floor.map(([x, z]) => local(x, 0, z));
    const top = floor.map(([x, z]) => local(x, h, z));
    quad(...top, color);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      quad(low[i], low[next], top[next], top[i], color);
    }
  }
  function timber(a, b, radius, color, endRadius = radius) {
    const axis = unit(subtract(b, a));
    const side = scale(unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), radius);
    const up = cross(side, axis);
    const offsets = [add(side, up), subtract(up, side), scale(add(side, up), -1), subtract(side, up)];
    const start = offsets.map(offset => add(a, offset));
    const end = offsets.map(offset => add(b, scale(offset, endRadius / radius)));
    quad(...start, color);
    quad(...end, color);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      quad(start[i], start[next], end[next], end[i], color);
    }
  }
  function crown(origin, radius, height, color, count = 7) {
    for (let i = 0; i < count; i++) {
      const point = (index) => {
        const angle = index * Math.PI * 2 / count;
        return add(origin, [Math.cos(angle) * radius, 0, Math.sin(angle) * radius]);
      };
      triangle(point(i), add(origin, [0, height, 0]), point(i + 1), color);
    }
  }
  return { vertices, triangle, quad, box, crown, timber };
}

// Corners are the tip, raised midrib, right edge, stem, and left edge.
const LEAF_FACETS = [[0, 1, 2], [2, 1, 3], [3, 1, 4], [4, 1, 0]];
const LEAF_LEVER = [1, 0.42, 0.5, 0, 0.5];
const LEAF_VERTEX_LEVERS = LEAF_FACETS.flat().map(corner => LEAF_LEVER[corner]);

function paintSpatialWritingTree(model, base, tree, distant) {
  const { branches, foliage, rootFlare, bark, palette } = tree.spatial;
  const { form, stature = 1.5, spread: crownSpread = 1, warmth = 0 } = tree.spatial.crown ?? {};
  const conifer = form === 'conifer', willow = form === 'willow', poplar = form === 'poplar';
  const size = tree.scale * stature;
  const vertical = size * (conifer || poplar ? 1.17 : willow ? 0.91 : 1);
  const breadth = size * (poplar ? 0.54 : willow ? 1.16 : crownSpread);
  const sample = index => ((index + 1) * 0.61803398875) % 1;
  const top = branches.reduce((max, branch) => Math.max(max, branch[2]), 1);
  const wood = hexColor(bark), colors = palette.map(hexColor);
  const position = (x, y, z) => add(base, [x * breadth, y * vertical, z * breadth]);
  const natural = colors.map(([r, g, b]) => [r * (1 + warmth), g, b * (1 - warmth)]);
  const tints = woodlandPalette(natural);
  // Blend the lower branches into a fluted trunk.
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 0.4 + crownSpread;
    const reach = branches[0][4] * (1.1 + sample(i) * 0.65);
    model.timber(position(Math.cos(angle) * reach, 0, Math.sin(angle) * reach),
      position(0, 8 + sample(i) * 6, 0), size * 0.82, wood, size * 1.65);
  }
  const radius = value => value * size * Math.SQRT1_2;
  const [flareHeight, flareWidth] = rootFlare;
  const rootRadius = branches[0][4];
  model.timber(base, position(0, flareHeight, 0), radius(rootRadius + flareWidth * 0.62), wood, radius(rootRadius));

  for (const [parent, x, y, z, width] of branches) {
    if (parent < 0 || distant && width < 0.7) continue;
    const [, ax, ay, az, startWidth] = branches[parent];
    model.timber(position(ax, ay, az), position(x, y, z), radius(startWidth), wood, radius(width));
  }
  const barkEnd = model.vertices.length / 6;
  paintCrownClusters(model, position, foliage, tints, top, conifer);
  const leavesStart = model.vertices.length / 6;
  const leafMotion = [];
  const step = distant ? 3 : 4;
  const spread = (distant ? 1.32 : 1) * (conifer ? 2.45 : poplar ? 1.28 : 1.55);
  function spray(i, x, y, z, rx, ry, angle, shade) {
    // Tilt clusters in three dimensions so the canopy closes from above as well as in profile.
    const yaw = i * 2.399963 + angle;
    const side = Math.cos(yaw), depth = Math.sin(yaw);
    const tilt = Math.sin(i * 1.73) * 1.15;
    const rise = Math.cos(tilt), slope = Math.sin(tilt);
    const c = Math.cos(angle), s = Math.sin(angle);
    const leaf = (u, v, rib = 0) => {
      const across = (u * c - v * s) * spread;
      const along = (u * s + v * c) * spread;
      const forward = along * slope + rib * rise;
      return position(x + across * side - forward * depth, y + along * rise - rib * slope,
        z + across * depth + forward * side);
    };
    const points = [leaf(-rx * .6, ry), leaf(0, 0, rx * .42), leaf(rx, ry * .55), leaf(rx * .54, -ry), leaf(-rx, -ry * .53)];
    const light = y / top - (x + z) / 165 + Math.sin(x * 0.24 + z * 0.13) * 0.12;
    const tone = Math.max(0, Math.min(4, Math.round(shade * 0.48 + 3.1 - light * 3.35)));
    const lit = tints[tone], shaded = tints[Math.min(4, tone + 1)];
    for (const [facet, [a, b, c]] of LEAF_FACETS.entries()) {
      model.triangle(points[a], points[b], points[c], facet === 1 || facet === 2 ? shaded : lit, false);
    }
    leafMotion.push({ reach: Math.min(1.5, ry * size * 0.42), phase: (i * 2.399963 + yaw) % (2 * Math.PI) });
  }
  for (let i = 0; i < foliage.length; i += step) {
    const [x, y, z, rx, ry, angle, shade] = foliage[i];
    spray(i, x, y, z, rx * .68, ry * .68, angle, shade);
  }
  if (willow) {
    // Cascades hang from the outer sprays, sharing their flex and wind phase.
    for (let i = 0; i < foliage.length; i += distant ? 12 : 4) {
      const [x, y, z] = foliage[i];
      if (Math.hypot(x, z) < 24) continue;
      const length = Math.min(y - 15, 14 + sample(i) * 33);
      const phase = i * 2.399963;
      const strand = t => position(x + Math.sin(phase + t * 3) * t * 2, y - t * length, z + t * 3);
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.5) / 5;
        const center = strand(t);
        const offset = scale([Math.cos(phase), 0, Math.sin(phase)], size * (2.6 - t));
        const points = [strand(k / 5), add(center, [0, 0, size]), add(center, offset),
          strand((k + 1) / 5), subtract(center, offset)];
        for (const [a, b, c] of LEAF_FACETS) {
          model.triangle(points[a], points[b], points[c], tints[a < 2 ? 2 : 3], false);
        }
        leafMotion.push({ reach: t * 1.5, phase });
      }
    }
  }
  return { leavesStart, leafMotion, height: top * vertical, barkEnd };
}

// Valley pines are generated scenery. Leave the terrain record intact so
// removing a panel restores its trees. Writing and garden trees are separate.
export function valleyTreeClearance(panels) {
  const covers = panels.filter(p => p.id.startsWith('play/')).map(panel => {
    const xs = panel.corners.map(p => p.x), ys = panel.corners.map(p => p.y);
    const zs = panel.corners.map(p => p.z);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys),
      low: Math.min(...zs), high: Math.max(...zs), plane: panel.plane, slope: panel.slope };
  });
  return tree => {
    const radius = tree.height * 0.25 + 3;
    const tip = tree.elevation + tree.height * 1.01 + 3;
    return covers.some(c => {
      if (tip < c.low || tree.elevation > c.high + 3) return false;
      const x = Math.max(c.left, Math.min(c.right, tree.x));
      const y = Math.max(c.top, Math.min(c.bottom, tree.y));
      if (Math.hypot(x - tree.x, y - tree.y) > radius) return false;
      return !c.plane || tip >= c.plane(x, y) - radius * c.slope;
    });
  };
}

const frameRadius = 3;

function scenery(edge, seed, trees, terrainRocks, worldSeed, pieces, structure, spatial) {
  const { cliff } = edge, model = mesh();
  const owner = spatial?.owner;
  const targets = [];
  const windRanges = [];
  const treeShadows = [];
  function target(kind, id, paint) {
    const first = model.vertices.length / 6;
    paint();
    targets.push({ kind, id, first, count: model.vertices.length / 6 - first });
  }
  const grass = [0.43, 0.52, 0.34], upland = [0.49, 0.49, 0.38];
  const samples = new Map();
  const environment = (x, z) => {
    if (!worldSeed) return null;
    const worldX = Math.round(cliff.origin.x + x), worldY = Math.round(cliff.origin.y + z);
    const key = `${worldX}:${worldY}`;
    if (!samples.has(key)) samples.set(key, sampleOwnerForestEnvironment({ worldSeed, worldX, worldY }));
    return samples.get(key);
  };
  const noise = (x, z, version = 0) => rockyEdgeSeed(`${seed}:${Math.round(x)}:${Math.round(z)}:${version}`) / 0xffffffff;
  const groundColor = (x, z) => {
    const broad = Math.sin(x / 105 + Math.cos(z / 74)) * Math.cos(z / 137 + x / 190);
    const mottling = Math.sin((x + z) / 38) * Math.cos(z / 31);
    const rockiness = Math.max(0, Math.min(1, ((environment(x, z)?.rockinessPermille ?? 450) - 350) / 370));
    const pigment = grass.map((green, i) => green + (upland[i] - green) * rockiness);
    return scale(pigment, 0.98 + broad * 0.11 + mottling * 0.036 + (noise(x, z) - 0.5) * 0.023);
  };
  const groundPigment = ([x, y, z]) => {
    if (spatial?.landscape) return spatial.landscape.pigment(cliff.origin.x + x, cliff.origin.y + z);
    const pigment = groundColor(x, z);
    if (!cliff.lowland || y > -45) return pigment;
    const { u, v } = cliff.local({ x: cliff.origin.x + x, y: cliff.origin.y + z });
    const creekDistance = Math.abs(u - cliff.lowland.creekAt(v));
    if (Math.abs(v) <= cliff.lowland.creekHalfLength && creekDistance < 18) {
      const bank = [0.47, 0.49, 0.40], water = scale([0.22, 0.48, 0.50], .93 + .12 * noise(u, v, 40));
      const fade = Math.max(0, Math.min(1, (creekDistance - 9) / 7));
      return water.map((channel, i) => channel + fade * (bank[i] - channel));
    }
    const shade = Math.min(1, (-y - 45) / 160);
    const cool = [0.31, 0.43, 0.34];
    return pigment.map((channel, i) => channel + shade * (cool[i] - channel));
  };
  const locate = (p, elevation) => [p.x - cliff.origin.x, elevation, p.y - cliff.origin.y];
  const ground = (u, v) => locate(cliff.world(u, v), cliff.sample(u, v));
  const { left, right, low, high } = cliff.limits;
  const flat = (u, v) => locate(cliff.world(u, v), 0);
  // Tile the ground around the relief so the old forest floor cannot cover the basin.
  const horizon = Math.max(1360, right + 320);
  if (!spatial?.landscape && !owner) for (const [uMin, uMax, vMin, vMax] of [
    [-horizon, left, -horizon, horizon], [right, horizon, -horizon, horizon],
    [left, right, -horizon, low], [left, right, high, horizon]
  ]) {
    for (let u = uMin; u < uMax; u += 40) {
      for (let v = vMin; v < vMax; v += 40) {
        const nextU = Math.min(u + 40, uMax), nextV = Math.min(v + 40, vMax);
        model.quad(flat(u, v), flat(u, nextV), flat(nextU, nextV), flat(nextU, v), groundPigment, false);
      }
    }
  }
  if (!owner) for (let u = left; u < right; u += cliff.step) {
    for (let v = low; v < high; v += cliff.step) {
      const a = ground(u, v), b = ground(u, v + cliff.step);
      const c = ground(u + cliff.step, v), d = ground(u + cliff.step, v + cliff.step);
      function face(p, q, r) {
        const h = (p[1] + q[1] + r[1]) / 3;
        const normal = unit(cross(subtract(q, p), subtract(r, p)));
        const layered = 0.94 + 0.09 * Math.sin(h / 14 + Math.sin(v / 22)) + 0.07 * noise(u, v, p[1]);
        const limestone = [0.57, 0.52, 0.44], slate = [0.42, 0.49, 0.49];
        const stone = seed % 2 ? limestone : slate;
        const atFace = cliff.lowland && u < cliff.lowland.rimAt(v) + 49;
        const grassy = cliff.lowland ? normal[1] > (atFace ? .69 : .46) || h > -4
          : h < 4 || normal[1] > 0.94 && h > 85;
        const color = spatial || grassy
          ? groundPigment : scale(stone, layered);
        model.triangle(p, q, r, color);
      }
      face(a, b, c);
      face(c, b, d);
    }
  }
  if (owner) {
    // Keep water above terrain (0) and below the lowest deck fill (0.25).
    const water = p => locate(p, 0.125);
    for (const stream of owner.terrain.streams.filter(Boolean)) {
      for (const { points, outline } of stream.channels) {
        for (let i = 1; i < points.length; i++) {
          const a = outline.length - i;
          model.quad(...[outline[i - 1], outline[i], outline[a - 1], outline[a]].map(water), [0.24, 0.46, 0.48], false);
        }
      }
      for (const basin of [stream.source, stream.outlet]) {
        const center = water(basin);
        for (const [i, p] of basin.outline.entries()) {
          model.triangle(center, water(p), water(basin.outline[(i + 1) % basin.outline.length]), [0.25, 0.47, 0.49], false);
        }
      }
    }
    for (const bridge of owner.terrain.bridges) {
      for (const { points, fill, role } of bridge.surfaces) {
        if (role === 'shadow') continue;
        const color = hexColor(fill);
        if (role === 'abutment') {
          // The shared bridge model places both landings flush with the bank.
          // Give the stones a shallow lip so their tops never compete with the
          // ground for depth. Keep the walkable profile and 2D model unchanged.
          const base = points.map(p => locate(p, p.z));
          const top = points.map(p => locate(p, p.z + 0.75));
          model.quad(...top, color, false);
          for (let i = 0; i < top.length; i++) {
            const next = (i + 1) % top.length;
            model.quad(base[i], base[next], top[next], top[i], scale(color, 0.7), false);
          }
          continue;
        }
        const [a, ...rest] = points.map(p => locate(p, p.z));
        for (let i = 1; i < rest.length; i++) model.triangle(a, rest[i - 1], rest[i], color);
      }
      for (const { from, to, width, colors } of bridge.members) {
        model.timber(locate(from, from.z), locate(to, to.z), width / 2, hexColor(colors[0]));
      }
    }
  }
  function trail(path, width, color, elevation) {
    const unitSide = (a, b) => {
      const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return [-(b.y - a.y) / distance, (b.x - a.x) / distance];
    };
    const sides = path.map((point, i) => {
      const previous = i > 0 ? unitSide(path[i - 1], point) : unitSide(point, path[1]);
      const next = i < path.length - 1 ? unitSide(point, path[i + 1]) : previous;
      const mean = unit(add(previous, next));
      return scale(mean, width / Math.max(0.65, dot(mean, next)));
    });
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3);
      const point = (n, side) => {
        const t = n / count;
        const [sx, sy] = add(scale(sides[i - 1], 1 - t), scale(sides[i], t));
        const x = a.x + (b.x - a.x) * t + sx * side, y = a.y + (b.y - a.y) * t + sy * side;
        return locate({ x, y }, rockyCliffHeight(cliff, { worldX: x, worldY: y }) + elevation);
      };
      for (let n = 0; n < count; n++) {
        model.quad(point(n, -1), point(n, 1), point(n + 1, 1), point(n + 1, -1), color, false);
      }
    }
  }
  const tracks = edge.natural ? [] : [edge.trunk, edge.road, [...edge.walk, ...cliff.path]];
  const turnoutAngle = edge.natural ? 0 : Math.atan2(edge.bay.y - edge.turn.y, edge.bay.x - edge.turn.x);
  if (!edge.natural) {
    trail(edge.trunk, 19, [0.56, 0.50, 0.36], .75);
    const turnoutRim = index => {
      const angle = index * Math.PI / 10;
      const along = Math.cos(angle) * 55, side = Math.sin(angle) * 41;
      return locate({ x: edge.bay.x + Math.cos(turnoutAngle) * along - Math.sin(turnoutAngle) * side,
        y: edge.bay.y + Math.sin(turnoutAngle) * along + Math.cos(turnoutAngle) * side }, 0.55);
    };
    for (let i = 0; i < 20; i++) {
      model.triangle(locate(edge.bay, 0.55), turnoutRim(i), turnoutRim(i + 1), [0.55, 0.50, 0.38], false);
    }
    trail(edge.road, 21, [0.60, 0.54, 0.41], .92);
    trail(tracks[2], 9, [0.64, 0.58, 0.45], 1.04);
    model.box(locate(edge.sign, 0), 2, 21, 2, [0.42, 0.31, 0.20], cliff.angle);
    model.box(locate(edge.sign, 17), 2, 10, 12, [0.51, 0.37, 0.23], turnoutAngle);
  }
  const rock = ({ x, y, radius, height = radius * 0.84, depthScale = 1 }, color) => {
    const p = locate({ x, y }, rockyCliffHeight(cliff, { worldX: x, worldY: y }));
    const facets = 7, spin = noise(x, y, 6) * Math.PI * 2;
    const ring = (level, size) => Array.from({ length: facets }, (_, i) => {
      const angle = spin + i * Math.PI * 2 / facets;
      const r = radius * size * (0.85 + 0.15 * noise(x, y, i + 12));
      return add(p, [Math.cos(angle) * r + level * radius * 0.18, height * level, Math.sin(angle) * r * depthScale]);
    });
    const base = ring(0, 0.84), belly = ring(0.40, 1), shoulder = ring(0.83, 0.71), crown = ring(1, 0.44);
    for (let i = 0; i < facets; i++) {
      const next = (i + 1) % facets;
      model.quad(base[i], belly[i], belly[next], base[next], color);
      model.quad(belly[i], shoulder[i], shoulder[next], belly[next], scale(color, 1.06));
      model.quad(shoulder[i], crown[i], crown[next], shoulder[next], scale(color, 1.14));
      model.triangle(crown[i], add(p, [0.2 * radius, height, 0]), crown[next], scale(color, 1.2));
    }
  };
  if (!edge.natural) {
    for (const p of edge.rocks) rock(p, [0.54, 0.51, 0.42]);
    rock({ ...edge.amberStone, radius: 25, height: 31, depthScale: .44 }, [0.51, 0.54, 0.44]);
    for (const [height, width, depth] of [[0, 12, 9], [8, 9, 6], [14, 5, 4]]) {
      model.box(locate(edge.cairn, height), width, 7, depth, [0.53, 0.51, 0.43], turnoutAngle - height * 0.08);
    }
  }
  for (const p of terrainRocks) {
    if (owner || Math.hypot(p.x - cliff.origin.x, p.y - cliff.origin.y) < 950) rock(p, [0.48, 0.50, 0.44]);
  }
  if (cliff.lowland) {
    const rockSpan = cliff.lowland.creekHalfLength - 8;
    for (let v = -rockSpan; v <= rockSpan; v += 17) {
      const offset = 32 + 78 * noise(28, v, 31);
      const p = cliff.world(cliff.lowland.rimAt(v) + offset, v);
      rock({ ...p, radius: 6 + 13 * noise(28, v, 7) }, [0.47, 0.46, 0.40]);
    }
  }
  function tree(p, height, hue) {
    model.box(p, height * 0.038, height * 0.56, height * 0.038, [0.33, 0.26, 0.17]);
    for (let i = 0; i < 3; i++) model.crown(add(p, [0, height * (0.30 + 0.18 * i), 0]),
      height * (0.25 - 0.045 * i), height * (0.43 - 0.04 * i), scale(hue, 0.88 + i * 0.10), 6);
  }
  const covered = valleyTreeClearance(spatial?.panels ?? []);
  for (const p of owner?.terrain.floorTrees ?? cliff.lowland?.floorTrees ?? []) {
    if (covered(p)) continue;
    const local = locate(p, p.elevation);
    if (!owner || Math.abs(local[0]) < horizon && Math.abs(local[2]) < horizon) {
      tree(local, p.height, scale([.27, .43, .32], .88 + noise(p.x, p.y) * .24));
    }
  }
  // Keep decorative silhouettes away from traversable roads and preserve
  // the sight line. The loaded writing trees use their real positions.
  const nearbyTracks = tracks.flatMap(path =>
    path.slice(1).map((b, i) => [path[i], b]));
  if (!spatial?.landscape && !owner) for (let x = -980; x < 980; x += 64) {
    for (let z = -980; z < 980; z += 64) {
      const density = environment(x, z)?.treeDensityPermille ?? 880;
      const px = x + noise(x, z, 1) * 47, pz = z + noise(x, z, 2) * 47;
      const world = { x: cliff.origin.x + px, y: cliff.origin.y + pz };
      const floor = rockyCliffHeight(cliff, { worldX: world.x, worldY: world.y });
      if (cliff.lowland && floor < -2 || Math.hypot(x, z) < 525 || noise(x, z, 3) > density * .76 / 1000) continue;
      if (nearbyTracks.some(([a, b]) => terrainPointSegmentDistance(world, a, b) < 82)) continue;
      const color = [0.27, 0.43, 0.32], height = 38 + noise(x, z, 9) * 58;
      tree([px, floor, pz], height, color);
    }
  }
  for (const p of trees) {
    const local = locate({ x: p.worldX, y: p.worldY }, rockyCliffHeight(cliff, p));
    const distance = Math.hypot(local[0], local[2]);
    if (!owner && distance >= (spatial?.landscape ? 1680 : 950)) continue;
    const paint = () => {
      if (p.spatial) {
        const start = model.vertices.length / 6;
        const crown = paintSpatialWritingTree(model, local, p, !owner && distance > 540);
        treeShadows.push(...contactVertices(local, cliff, Math.min(4, crown.height / 55)));
        windRanges.push({ start, ...crown, end: model.vertices.length / 6, base: local[1] });
      } else {
        const variation = spatial?.landscape || owner
          ? rockyEdgeSeed(`${worldSeed}:${p.id}`) / 0x100000000 : noise(local[0], local[2]);
        tree(local, (owner ? p.height : undefined) ?? 65 + 33 * variation, [0.32, 0.48, 0.28]);
      }
    };
    if (owner) target('tree', p.id, paint);
    else paint();
  }
  for (const marker of owner?.markers ?? []) {
    const post = locate({ x: marker.worldX, y: marker.worldY }, rockyCliffHeight(cliff, marker));
    target('marker', marker.objectId, () => {
      model.box(post, 2, 23, 2, [0.33, 0.27, 0.22]);
      model.box(add(post, [0, 20, 0]), 8, 8, 4, [0.78, 0.66, 0.32]);
      for (const side of [-1, 1]) {
        model.box(add(post, [0, 23, side * 4]), 5, 2, 0.25, [0.42, 0.32, 0.21]);
        if (marker.writingLink) for (const page of [-1, 1]) {
          model.box(add(post, [page * 2.3, 23, side * 4.3]), 1.8, 3, 0.25, [0.93, 0.87, 0.69]);
        }
      }
    });
  }
  for (const plant of owner?.plants ?? []) {
    const base = locate({ x: plant.worldX, y: plant.worldY }, rockyCliffHeight(cliff, plant));
    const height = plant.stage === 'flowering' ? 16 : 9;
    model.crown(base, height / 2, height, [0.34, 0.49, 0.24]);
    if (plant.stage === 'flowering') model.box(add(base, [0, height - 4, 0]), 2.5, 5, 2.5, [0.88, 0.61, 0.22]);
  }
  if (owner?.home) {
    const { minX, maxX, minY, maxY, design } = owner.home;
    const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    if (Math.abs(center.x - cliff.origin.x) < horizon && Math.abs(center.y - cliff.origin.y) < horizon) {
      const w = (maxX - minX) / 2, d = (maxY - minY) / 2;
      const palette = forestHomePalette(design);
      const rgb = hex => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
      const wood = rgb(palette.wood[0]), roof = rgb(palette.roof[0]);
      const elevation = rockyCliffHeight(cliff, { worldX: center.x, worldY: center.y });
      const point = (x, y, z) => locate({ x: center.x + x, y: center.y + y }, elevation + z);
      model.box(point(0, 0, 0), w, 68, d, wood);
      for (const side of [-1, 1]) {
        model.quad(point(-w - 5, 0, 102), point(w + 5, 0, 102),
          point(w + 5, side * (d + 5), 68), point(-w - 5, side * (d + 5), 68), roof);
        model.triangle(point(side * w, -d, 68), point(side * w, 0, 102),
          point(side * w, d, 68), wood);
      }
      model.box(point(0, d + 1, 0), 9, 35, 1, [0.30, 0.23, 0.16]);
    }
  }
  // Low vegetation and scree break up the open ground without adding invisible barriers.
  if (!spatial?.landscape && !owner) for (let x = -410; x < 410; x += 26) {
    for (let z = -410; z < 410; z += 26) {
      if (noise(x, z, 17) < 0.64) continue;
      const wx = x + noise(x, z, 19) * 22 + cliff.origin.x;
      const wz = z + noise(x, z, 21) * 22 + cliff.origin.y;
      const height = rockyCliffHeight(cliff, { worldX: wx, worldY: wz });
      if (height > 6 && height < 109) continue;
      if (cliff.lowland && height < -2) continue;
      const color = scale([0.47, 0.54, 0.31], 0.75 + noise(x, z, 22) * 0.55);
      const base = locate({ x: wx, y: wz }, height + 0.1);
      for (let i = -1; i <= 1; i++) {
        model.triangle(add(base, [i * 2, 0, i * 1.7]), add(base, [i * 4 + 1, 3 + 5 * noise(x, z, i + 25), -2]),
          add(base, [i * 2 + 2, 0, i * 1.7 + 2]), color, false);
      }
    }
  }
  if (spatial?.landscape) {
    const { x, y } = cliff.origin;
    for (const feature of spatial.landscape.features({ minX: x + left, maxX: x + right, minY: y + low, maxY: y + high })) {
      const base = locate(feature, feature.z);
      if (feature.kind === 'tree') tree(base, feature.height, feature.color);
      else if (feature.kind === 'stone') rock(feature, feature.color);
      else for (let blade = -1; blade <= 1; blade++) {
        model.triangle(add(base, [blade * 2, 0.1, blade + 2]),
          add(base, [blade * 4 + 1, feature.height - Math.abs(blade), blade]),
          add(base, [blade * 2 + 2, 0.1, blade + 4]), feature.color, false);
      }
    }
  }
  for (const piece of pieces) {
    const { x, y } = piece.point;
    if (Math.abs(x - cliff.origin.x) > horizon || Math.abs(y - cliff.origin.y) > horizon) continue;
    const floor = rockyCliffHeight(cliff, { worldX: x, worldY: y });
    for (const part of forestBuildingParts(piece, pieces)) {
      const color = hexColor(part.color);
      model.box(locate({ x: x + part.x, y: y + part.y }, floor + part.bottom), part.width / 2, part.height, part.depth / 2, color);
    }
  }
  for (const { point, height } of structure.posts) {
    model.box(locate(point, point.z), 5, height, 10, [0.44, 0.29, 0.17]);
  }
  for (const { corners, draft } of structure.coverings) {
    const [a, b, c] = corners.map(p => locate(p, p.z));
    const color = draft ? [0.70, 0.64, 0.38] : [0.53, 0.42, 0.25];
    model.triangle(a, b, c, color, false);
    const drop = p => add(p, [0, -2, 0]);
    model.triangle(drop(a), drop(c), drop(b), scale(color, 0.80), false);
  }
  const faded = mesh();
  if (spatial) {
    for (const { from, to } of spatial.members) {
      model.timber(locate(from, from.z), locate(to, to.z), frameRadius, [0.57, 0.41, 0.25]);
    }
    for (const { id, corners, faces, normal } of spatial.panels) {
      const face = spatial.fade.has(id) ? faded : model;
      const offset = scale([normal.x, normal.z, normal.y], normal.z < 0 ? 2 : -2);
      const top = p => locate(p, p.z);
      const bottom = p => add(top(p), offset);
      for (const triangle of faces) {
        face.triangle(...triangle.corners.map(top), [0.67, 0.50, 0.32], false);
        face.triangle(...triangle.corners.map(bottom), [0.46, 0.32, 0.20], false);
      }
      for (const [i, a] of corners.entries()) {
        const b = corners[(i + 1) % corners.length];
        face.quad(top(a), top(b), bottom(b), bottom(a), [0.54, 0.38, 0.24]);
      }
    }
    for (const bench of spatial.benches) for (const part of forestBenchParts(bench.rotation)) {
      const color = hexColor(part.color);
      model.box(locate({ x: bench.x + part.x, y: bench.y + part.y }, bench.z + part.bottom),
        part.width / 2, part.height, part.depth / 2, color);
    }
  }
  return { solid: model.vertices, faded: faded.vertices, targets, windRanges, treeShadows };
}

function treeWindFlex(solid, ranges) {
  const vertexCount = solid.length / 6;
  const flex = new Float32Array(vertexCount * 3);
  for (const { start, leavesStart, leafMotion, end, base, height, barkEnd } of ranges) {
    for (let i = start; i < end; i++) {
      const heightFraction = Math.max(0, Math.min(1, (solid[i * 6 + 1] - base) / height));
      // Negative flutter amplitudes mark textured wood and crown faces.
      if (i < leavesStart) {
        flex[i * 3 + 1] = i < barkEnd ? -1 : -2;
      }
      flex[i * 3] = heightFraction ** 2.6 * FOREST_AMBIENT_WIND.maximumDisplacement * 0.68;
    }
    for (const [leaf, { reach, phase }] of leafMotion.entries()) {
      const leafStart = leavesStart + leaf * LEAF_VERTEX_LEVERS.length;
      for (const [vertex, lever] of LEAF_VERTEX_LEVERS.entries()) {
        const offset = (leafStart + vertex) * 3;
        flex[offset + 1] = reach * lever;
        flex[offset + 2] = phase;
      }
    }
  }
  return flex;
}

const hexColor = value => [1, 3, 5].map(index => Number.parseInt(value.slice(index, index + 2), 16) / 255);

export function forestCliffCamera(player, cliff, yaw, pitch, follow) {
  const forward = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
  const right = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const up = cross(right, forward);
  const heightOffset = player.cameraHeight || 0;
  const floor = rockyCliffHeight(cliff, player) + heightOffset;
  const x = player.worldX - Math.cos(yaw) * follow, y = player.worldY - Math.sin(yaw) * follow;
  const behind = rockyCliffHeight(cliff, { worldX: x, worldY: y });
  const rise = 43 * Math.min(1, follow / CLIFF_FOLLOW_DISTANCE);
  const eye = [x - cliff.origin.x, Math.max(floor + 26 + rise, behind + 26 + Math.min(0, heightOffset)), y - cliff.origin.y];
  return { eye, forward, right, up };
}

function cliffFraming(canvas, dockHeight) {
  const ratio = Math.min(1.5, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  return { width, height, aspect: width / height, framing: Math.min(0.52, dockHeight * 1.45 * ratio / height) };
}

export function projectCliffPoint(canvas, camera, dockHeight, point) {
  const { aspect, framing } = cliffFraming(canvas, dockHeight);
  const relative = subtract(point, camera.eye);
  const depth = dot(relative, camera.forward);
  if (depth < 6 || depth > (camera.orthographicHeight ? camera.planFar ?? 1800 : 1100)) return null;
  if (camera.orthographicHeight) {
    return { x: 0.5 + dot(relative, camera.right) / (aspect * camera.orthographicHeight),
      y: 0.5 - dot(relative, camera.up) / camera.orthographicHeight - framing / 2, depth };
  }
  const x = 0.5 + dot(relative, camera.right) * 0.75 / (aspect * depth);
  const y = 0.5 - (dot(relative, camera.up) * 0.75 / depth + framing / 2);
  return { x, y, depth };
}

export function rayFromCliffPoint(canvas, camera, dockHeight, x, y) {
  const { aspect, framing } = cliffFraming(canvas, dockHeight);
  return add(camera.forward, add(scale(camera.right, (x - 0.5) * aspect / 0.75),
    scale(camera.up, (0.5 - y - framing / 2) / 0.75)));
}

export function orthographicRay(canvas, camera, dockHeight, x, y) {
  const { aspect, framing } = cliffFraming(canvas, dockHeight);
  const height = camera.orthographicHeight;
  return { origin: add(camera.eye, add(scale(camera.right, (x - 0.5) * aspect * height),
    scale(camera.up, (0.5 - y - framing / 2) * height))), direction: camera.forward };
}

const away = unit([-SUN[0], 0, -SUN[2]]);
const crosswise = [-away[2], 0, away[0]];
const contactWidth = 25, contactLength = 19, contactOffset = 2.6;

// Play panels have a timber along each edge. Ease each boot up before
// its sole reaches the beam, without introducing steps in the walking mesh.
const bootReach = frameRadius + 3.8; // half-diagonal of the sole plus timber
const fadeDistance = 4;

export function panelBootLift(panel, x, y, elevation, maxStep = Infinity) {
  let lift = 0;
  for (const [i, a] of panel.corners.entries()) {
    const b = panel.corners[(i + 1) % panel.corners.length];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const length2 = dx * dx + dy * dy;
    if (!length2) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length2));
    const distance = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
    if (distance >= bootReach + fadeDistance || a.z + t * dz > elevation + maxStep) continue;
    const weight = Math.min(1, (bootReach + fadeDistance - distance) / fadeDistance);
    const top = a.z + t * dz + frameRadius * Math.sqrt(1 + dz * dz / length2);
    lift = Math.max(lift, (top - elevation) * weight * weight * (3 - 2 * weight));
  }
  return lift;
}

// A foot can cross the rim before the walker changes support. Cache the
// broad bounds with the scenery so grass travel skips distant panel edges.
export function createBootLift(panels) {
  const padding = bootReach + fadeDistance;
  const frames = panels.filter(p => p.plane && p.id.startsWith('play/')).map(panel => {
    const xs = panel.corners.map(p => p.x), ys = panel.corners.map(p => p.y);
    return { panel, left: Math.min(...xs) - padding, right: Math.max(...xs) + padding,
      top: Math.min(...ys) - padding, bottom: Math.max(...ys) + padding };
  });
  return (x, y, elevation, support) => {
    let lift = 0;
    for (const { panel, left, right, top, bottom } of frames) {
      if (x < left || x > right || y < top || y > bottom) continue;
      if (support === panel.id) return panelBootLift(panel, x, y, elevation);
      if (!support || support === 'ground') {
        lift = Math.max(lift, panelBootLift(panel, x, y, elevation, panel.stepHeight ?? 0.4));
      }
    }
    return lift;
  };
}

// Project the soft contact mask onto the actual walking triangles. Sharing
// joints carries it across landings while the mesh clips it at open edges.
export function panelContactVertices(base, origin, panels, support) {
  const floor = panels.find(panel => panel.id === support && panel.plane);
  if (!floor) return null;
  const vertices = [];
  for (const panel of panels) {
    if (!panel.plane || !panel.corners.some(p => floor.corners.includes(p))) continue;
    for (const face of panel.faces) for (const p of face.corners) {
      const x = p.x - origin.x, z = p.y - origin.y;
      const delta = [x - base[0], 0, z - base[2]];
      const u = 0.5 + dot(delta, crosswise) / contactWidth;
      const v = 0.5 + (dot(delta, away) - contactOffset) / contactLength;
      vertices.push(x, p.z + 0.25, z, u, v);
    }
  }
  return vertices;
}

// Small enough to read as contact under the boots. Sample a grid so it lies
// on the climb and ledge instead of floating at the avatar's origin height.
function contactVertices(base, cliff, radius = 1) {
  const steps = 6;
  const point = (column, row) => {
    const u = column / steps, v = row / steps;
    const [x, , z] = add(base, add(scale(crosswise, (u - 0.5) * contactWidth * radius),
      scale(away, ((v - 0.5) * contactLength + contactOffset) * radius)));
    const y = rockyCliffHeight(cliff, { worldX: cliff.origin.x + x, worldY: cliff.origin.y + z }) + 1.38;
    return [x, y, z, u, v];
  };
  const vertices = [];
  for (let column = 0; column < steps; column++) for (let row = 0; row < steps; row++) {
    const a = point(column, row), b = point(column + 1, row);
    const c = point(column, row + 1), d = point(column + 1, row + 1);
    vertices.push(...a, ...b, ...c, ...c, ...b, ...d);
  }
  return vertices;
}

export function createCliffRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) throw new Error('WebGL unavailable');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const positions = gl.getAttribLocation(program, 'position'), colors = gl.getAttribLocation(program, 'color');
  const textureCoordinates = gl.getAttribLocation(program, 'texCoord');
  const flexAttribute = gl.getAttribLocation(program, 'windFlex');
  gl.enableVertexAttribArray(positions);
  gl.enableVertexAttribArray(colors);
  const uniforms = Object.fromEntries(['eye', 'forward', 'right', 'up', 'aspect', 'framing', 'orthographicHeight', 'planFar', 'modelOpacity', 'contactOpacity',
    'groundSurface', 'groundOrigin', 'groundFocus', 'ownerHorizon', 'windOffset', 'pickColor', 'pickOffset', 'windPhase', 'avatarCenter', 'animateWind'].map(name =>
    [name, gl.getUniformLocation(program, name)]));
  gl.enable(gl.DEPTH_TEST);
  gl.uniform1f(uniforms.modelOpacity, 1);
  const worldBuffer = gl.createBuffer(), fadedBuffer = gl.createBuffer(), actorBuffer = gl.createBuffer(), shadowBuffer = gl.createBuffer();
  const groundBuffers = new Map();
  let groundTiles = [], sceneOrigin, sceneEye, sceneFocus, grainOrigin;
  let windBuffer, hasWind = false;

  const treeShadowBuffer = gl.createBuffer();
  let treeShadowCount = 0;
  let walkingPanels = [], bootLift = createBootLift([]);
  function drawContact(base, cliff, opacity, support) {
    const projected = support && support !== 'ground' && panelContactVertices(base, cliff.origin, walkingPanels, support);
    const vertices = projected || contactVertices(base, cliff);
    gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    drawShadow(vertices.length / 5, opacity);
  }
  function drawShadow(count, opacity) {
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(textureCoordinates, 2, gl.FLOAT, false, 20, 12);
    gl.disableVertexAttribArray(colors);
    gl.enableVertexAttribArray(textureCoordinates);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(uniforms.contactOpacity, 0.46 * opacity);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.uniform1f(uniforms.contactOpacity, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(textureCoordinates);
    gl.enableVertexAttribArray(colors);
  }
  const upload = (buffer, vertices, usage) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices instanceof Float32Array ? vertices : new Float32Array(vertices), usage);
    return vertices.length / 6;
  };
  const draw = (buffer, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(colors, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  };
  function drawGround(withPlants = false) {
    if (!groundTiles.length) return;
    // Subtract the tile origin before rounding to GPU floats. Both the camera
    // and the pixel pattern then stay fixed across scene origin changes.
    for (const { x, y, buffer, count, plantCount } of groundTiles) {
      const dx = x - sceneOrigin.x, dy = y - sceneOrigin.y;
      const fx = sceneFocus[0] - dx, fy = sceneFocus[1] - dy;
      // Skip entire tiles outside the fragment shader's horizon.
      if (Math.hypot(Math.max(0, -fx, fx - OWNER_GROUND_TILE_SIZE),
        Math.max(0, -fy, fy - OWNER_GROUND_TILE_SIZE)) > 906) continue;
      gl.uniform3f(uniforms.eye, sceneEye[0] - dx, sceneEye[1], sceneEye[2] - dy);
      gl.uniform2f(uniforms.groundFocus, fx, fy);
      gl.uniform2f(uniforms.groundOrigin, x * 0.625 % 256, y * 0.625 % 256);
      gl.uniform1i(uniforms.groundSurface, 1);
      draw(buffer, count);
      gl.uniform1i(uniforms.groundSurface, 0);
      // The pick pass only needs solid ground. Plants share the tile upload.
      if (withPlants && plantCount) {
        const offset = count * 24;
        gl.uniform2f(uniforms.windOffset, dx, dy);
        gl.enableVertexAttribArray(flexAttribute);
        gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 28, offset);
        gl.vertexAttribPointer(colors, 3, gl.FLOAT, false, 28, offset + 12);
        gl.vertexAttribPointer(flexAttribute, 1, gl.FLOAT, false, 28, offset + 24);
        gl.drawArrays(gl.TRIANGLES, 0, plantCount);
        gl.disableVertexAttribArray(flexAttribute);
      }
    }
    gl.uniform3fv(uniforms.eye, sceneEye);
    gl.uniform2fv(uniforms.groundFocus, sceneFocus);
    gl.uniform2fv(uniforms.groundOrigin, grainOrigin);
    gl.uniform2f(uniforms.windOffset, 0, 0);
  }
  function enableWind() {
    if (!hasWind) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, windBuffer);
    gl.vertexAttribPointer(flexAttribute, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(flexAttribute);
  }
  function disableWind() {
    if (hasWind) gl.disableVertexAttribArray(flexAttribute);
  }
  function drawPanelPreview({ faces, color }, origin) {
    const vertices = [];
    const [r, g, b, alpha] = color;
    for (const face of faces) for (const point of face.corners) {
      vertices.push(point.x - origin.x, point.z, point.y - origin.y, r, g, b);
    }
    // Keep the avatar and beams in front. Bias coplanar previews slightly
    // toward the camera so a floor can be seen against the terrain.
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, alpha);
    gl.blendFuncSeparate(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA, gl.ONE, gl.ZERO);
    gl.depthMask(false);
    draw(actorBuffer, upload(actorBuffer, vertices, gl.DYNAMIC_DRAW));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  let surfaces = 0, fadedSurfaces = 0, targets = [];
  let pickBuffer;
  function createPickBuffer() {
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    const color = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1, 1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    return framebuffer;
  }
  return {
    build(edge, seed, trees, rocks, worldSeed, pieces = [], structure = { posts: [], coverings: [] }, spatial) {
      const scene = scenery(edge, seed, trees, rocks, worldSeed, pieces, structure, spatial);
      walkingPanels = spatial?.panels ?? [];
      bootLift = createBootLift(walkingPanels);
      const origin = (spatial?.landscape || spatial?.owner) && edge.cliff.origin;
      grainOrigin = spatial?.owner
        ? [(origin.x * 0.625) % 256, (origin.y * 0.625) % 256] : [origin?.x ?? 0, origin?.y ?? 0];
      gl.uniform2f(uniforms.groundOrigin, ...grainOrigin);
      sceneOrigin = edge.cliff.origin;
      const activeTiles = new Set();
      groundTiles = (spatial?.groundTiles ?? []).map(tile => {
        const context = ownerGroundContext(tile, spatial.owner, walkingPanels);
        const key = `${worldSeed}:${tile.x}:${tile.y}:${context.key}`;
        activeTiles.add(key);
        if (!groundBuffers.has(key)) {
          const buffer = gl.createBuffer();
          const { vertices, count, plantCount } = buildOwnerOrbitGroundTile(tile, worldSeed, spatial.reliefHeight, context);
          upload(buffer, vertices, gl.STATIC_DRAW);
          groundBuffers.set(key, { ...tile, buffer, count, plantCount });
        }
        return groundBuffers.get(key);
      });
      for (const [key, { buffer }] of groundBuffers) {
        if (activeTiles.has(key)) continue;
        gl.deleteBuffer(buffer);
        groundBuffers.delete(key);
      }
      surfaces = upload(worldBuffer, scene.solid, gl.STATIC_DRAW);
      fadedSurfaces = upload(fadedBuffer, scene.faded, gl.STATIC_DRAW);
      targets = scene.targets;
      treeShadowCount = scene.treeShadows.length / 5;
      gl.bindBuffer(gl.ARRAY_BUFFER, treeShadowBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(scene.treeShadows), gl.STATIC_DRAW);
      hasWind = scene.windRanges.length > 0;
      if (hasWind) {
        windBuffer ??= gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, windBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, treeWindFlex(scene.solid, scene.windRanges), gl.STATIC_DRAW);
      }
    },
    pick(x, y) {
      if (!targets.length || gl.isContextLost() || x < 0 || x >= 1 || y < 0 || y >= 1) return null;
      const { width, height } = canvas;
      pickBuffer ??= createPickBuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, pickBuffer);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return null;
      }
      // Render only the tapped pixel, using the same projection and opaque geometry.
      const pixelX = Math.floor(x * width), pixelY = height - 1 - Math.floor(y * height);
      gl.viewport(-pixelX, -pixelY, width, height);
      gl.uniform2f(uniforms.pickOffset, pixelX, pixelY);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DITHER);
      gl.uniform4f(uniforms.pickColor, 0, 0, 0, 1);
      drawGround();
      // Use the visible frame's wind phase and vertex weights for picking too.
      enableWind();
      draw(worldBuffer, surfaces);
      gl.depthFunc(gl.LEQUAL);
      for (const [i, { first, count }] of targets.entries()) {
        const index = i + 1;
        gl.uniform4f(uniforms.pickColor, (index & 255) / 255, ((index >> 8) & 255) / 255, (index >> 16) / 255, 1);
        gl.drawArrays(gl.TRIANGLES, first, count);
      }
      const pixel = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      disableWind();
      gl.depthFunc(gl.LESS);
      gl.enable(gl.DITHER);
      gl.uniform4f(uniforms.pickColor, 0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.uniform2f(uniforms.pickOffset, 0, 0);
      gl.viewport(0, 0, width, height);
      const target = targets[pixel[0] + (pixel[1] << 8) + (pixel[2] << 16) - 1];
      return target ? { kind: target.kind, id: target.id } : null;
    },
    render(edge, player, camera, pose, travel, dockHeight = 0) {
      if (gl.isContextLost()) return false;
      const { width, height, aspect, framing } = cliffFraming(canvas, dockHeight);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniforms.aspect, aspect);
      gl.uniform1f(uniforms.framing, framing);
      gl.uniform1f(uniforms.planFar, camera.planFar ?? 1800);
      gl.uniform1f(uniforms.orthographicHeight, camera.orthographicHeight ?? 0);
      for (const key of ['eye', 'forward', 'right', 'up']) gl.uniform3fv(uniforms[key], camera[key]);
      gl.uniform1f(uniforms.ownerHorizon, groundTiles.length ? 1 : 0);
      sceneEye = camera.eye;
      sceneFocus = [player.worldX - edge.cliff.origin.x, player.worldY - edge.cliff.origin.y];
      if (hasWind || groundTiles.length) {
        gl.uniform1i(uniforms.animateWind, !pose.reducedMotion);
        if (!pose.reducedMotion) gl.uniform3fv(uniforms.windPhase, windPhase(edge.cliff.origin, window.performance.now() / 1000));
      }
      drawGround(true);
      if (treeShadowCount) {
        gl.bindBuffer(gl.ARRAY_BUFFER, treeShadowBuffer);
        drawShadow(treeShadowCount, 0.85);
      }
      if (hasWind) {
        gl.uniform3f(uniforms.avatarCenter, player.worldX - edge.cliff.origin.x,
          (travel.avatarElevation ?? rockyCliffHeight(edge.cliff, player)) + 26, player.worldY - edge.cliff.origin.y);
        enableWind();
      }
      draw(worldBuffer, surfaces);
      disableWind();
      if (fadedSurfaces) {
        gl.uniform1f(uniforms.modelOpacity, 0.28);
        draw(fadedBuffer, fadedSurfaces);
        gl.uniform1f(uniforms.modelOpacity, 1);
      }
      const actors = mesh();
      const { cliff } = edge;
      const { cart, mounted, companion, wheel, elevationAt, avatarElevation, traveler } = travel;
      if (cart && Math.hypot(cart.worldX - player.worldX, cart.worldY - player.worldY) < 850) {
        paintCliffCart(actors, cliff.origin, cart, { wheel, elevation: elevationAt(cart) });
      }
      if (mounted || companion && Math.hypot(companion.worldX - player.worldX, companion.worldY - player.worldY) < 850) {
        paintCliffMallow(actors, cliff.origin, travel);
      }
      if (traveler && Math.hypot(traveler.tansy.worldX - player.worldX, traveler.tansy.worldY - player.worldY) < 850) {
        const { tansy, cart: campCart, motion } = traveler;
        const groundAt = p => elevationAt(p) || rockyCliffHeight(cliff, p);
        const base = [tansy.worldX - cliff.origin.x, groundAt(tansy), tansy.worldY - cliff.origin.y];
        drawContact(base, cliff, 1);
        paintCliffAvatar(actors, base, { motion, reducedMotion: pose.reducedMotion, profile: FOREST_HUMANOID_PROFILES.visitor });
        paintCliffCart(actors, cliff.origin, campCart, { elevation: groundAt(campCart) });
      }
      draw(actorBuffer, upload(actorBuffer, actors.vertices, gl.DYNAMIC_DRAW));
      const position = mounted ? cliffCartSeat(cart) : player;
      const follow = Math.hypot(position.worldX - cliff.origin.x - camera.eye[0], position.worldY - cliff.origin.y - camera.eye[2]);
      const opacity = Math.max(0, Math.min(1, (follow - 25) / 19));
      if (opacity > 0) {
        const base = [position.worldX - cliff.origin.x, mounted ? elevationAt(cart) : avatarElevation ?? rockyCliffHeight(cliff, player),
          position.worldY - cliff.origin.y];
        if (!mounted && !pose.sitting) drawContact(base, cliff, opacity, player.support);
        const avatar = mesh();
        const avatarPose = mounted ? { ...pose, motion: { ...pose.motion, facingRadians: cart.heading },
          gesture: null, sitting: false, mounted: true } : pose;
        paintCliffAvatar(avatar, base, avatarPose, !mounted && !pose.sitting && ((x, y) =>
          bootLift(x + cliff.origin.x, y + cliff.origin.y, base[1], player.support)));
        gl.uniform1f(uniforms.modelOpacity, opacity);
        draw(actorBuffer, upload(actorBuffer, avatar.vertices, gl.DYNAMIC_DRAW));
        gl.uniform1f(uniforms.modelOpacity, 1);
      }
      for (const layer of travel.panelPreview ?? []) drawPanelPreview(layer, cliff.origin);
      return true;
    }
  };
}
