import { CLIFF_AVATAR_FEET, CLIFF_AVATAR_SIZE, cliffAvatarFacing, paintCliffAvatar } from './forest-cliff-avatar.js';
import { cliffCartSeat, paintCliffCart, paintCliffMallow } from './forest-cliff-vehicle.js';
import { rockyCliffHeight } from './forest-rocky-cliff.js';
import { terrainPointSegmentDistance } from './owner-forest-terrain.js';
import { sampleOwnerForestEnvironment } from './owner-forest-environment.js';
import { rockyEdgeSeed } from './forest-rocky-edge.js';

const add = (a, b) => a.map((x, i) => x + b[i]);
const subtract = (a, b) => a.map((x, i) => x - b[i]);
const scale = (a, f) => a.map(x => x * f);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
export const CLIFF_FOLLOW_DISTANCE = 84;
const SUN = unit([-0.55, 0.82, -0.46]);

const vertexSource = `
attribute vec3 position;
attribute vec3 color;
attribute vec2 texCoord;
uniform vec3 eye, forward, right, up;
uniform float aspect, framing;
varying vec3 pigment;
varying float distance;
varying vec3 landscape;
varying vec2 uv;
void main() {
  vec3 relative = position - eye;
  float z = dot(relative, forward);
  gl_Position = vec4(dot(relative, right) * 1.5 / aspect, dot(relative, up) * 1.5 + framing * z,
    z * 1.009 - 10.04, z);
  pigment = color;
  uv = texCoord;
  distance = z;
  landscape = position;
}`;
const fragmentSource = `
precision mediump float;
uniform sampler2D avatar;
uniform float avatarOpacity, contactOpacity;
uniform vec3 avatarSun;
varying vec3 pigment;
varying float distance;
varying vec3 landscape;
varying vec2 uv;
void main() {
  if (contactOpacity > 0.0) {
    vec2 offset = uv * 2.0 - 1.0;
    float mask = 1.0 - smoothstep(0.03, 1.0, dot(offset, offset));
    gl_FragColor = vec4(0.09, 0.12, 0.08, mask * contactOpacity);
    return;
  }
  float fog = smoothstep(240.0, 1120.0, distance);
  vec3 flecks = floor(landscape * 0.62);
  float grain = fract(dot(flecks, vec3(0.31831, 0.38197, 0.41421)));
  vec3 color = pigment;
  float alpha = 1.0;
  if (avatarOpacity > 0.0) {
    vec4 pixel = texture2D(avatar, uv);
    if (pixel.a < 0.01) discard;
    // Light the sprite like a shallow rounded form while keeping its actual pixel silhouette.
    vec2 texel = (floor(uv * 64.0) + 0.5) / 64.0;
    float side = clamp((texel.x - 0.5) * 7.2, -0.98, 0.98);
    float rise = 0.36 + 0.28 * (1.0 - smoothstep(0.24, 0.61, texel.y));
    vec3 normal = normalize(vec3(side, rise, sqrt(1.0 - side * side)));
    float light = 0.81 + 0.25 * max(0.0, dot(normal, avatarSun));
    float ambient = 0.16 + 0.12 * (1.0 - uv.y);
    color = pixel.rgb * light + pixel.rgb * (1.0 - pixel.rgb) * ambient;
    alpha = pixel.a * avatarOpacity;
  }
  gl_FragColor = vec4(mix(color * (0.974 + 0.052 * grain),
    vec3(0.70, 0.78, 0.73), fog * 0.97), alpha);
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
  function crown(origin, radius, height, color, count = 7) {
    for (let i = 0; i < count; i++) {
      const point = (index) => {
        const angle = index * Math.PI * 2 / count;
        return add(origin, [Math.cos(angle) * radius, 0, Math.sin(angle) * radius]);
      };
      triangle(point(i), add(origin, [0, height, 0]), point(i + 1), color);
    }
  }
  return { vertices, triangle, quad, box, crown };
}

function scenery(edge, seed, trees, terrainRocks, worldSeed) {
  const { cliff } = edge, model = mesh();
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
  for (const [uMin, uMax, vMin, vMax] of [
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
  for (let u = left; u < right; u += cliff.step) {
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
        const color = grassy
          ? groundPigment : scale(stone, layered);
        model.triangle(p, q, r, color);
      }
      face(a, b, c);
      face(c, b, d);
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
    if (Math.hypot(p.x - cliff.origin.x, p.y - cliff.origin.y) < 950) rock(p, [0.48, 0.50, 0.44]);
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
  for (const p of cliff.lowland?.floorTrees ?? []) {
    tree(locate(p, p.elevation), p.height, scale([.27, .43, .32], .88 + noise(p.x, p.y) * .24));
  }
  // Keep decorative silhouettes away from traversable roads and preserve
  // the sight line. The loaded writing trees use their real positions.
  const nearbyTracks = tracks.flatMap(path =>
    path.slice(1).map((b, i) => [path[i], b]));
  for (let x = -980; x < 980; x += 64) {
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
    if (Math.hypot(local[0], local[2]) < 950) tree(local, 65 + 33 * noise(local[0], local[2]), [0.32, 0.48, 0.28]);
  }
  // Low vegetation and scree break up the open ground without adding invisible barriers.
  for (let x = -410; x < 410; x += 26) {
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
  return model.vertices;
}

export function forestCliffCamera(player, cliff, yaw, pitch, follow) {
  const forward = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
  const right = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const up = cross(right, forward);
  const floor = rockyCliffHeight(cliff, player) + (player.cameraHeight || 0);
  const x = player.worldX - Math.cos(yaw) * follow, y = player.worldY - Math.sin(yaw) * follow;
  const behind = rockyCliffHeight(cliff, { worldX: x, worldY: y });
  const rise = 43 * Math.min(1, follow / CLIFF_FOLLOW_DISTANCE);
  const eye = [x - cliff.origin.x, Math.max(floor + 26 + rise, behind + 26), y - cliff.origin.y];
  return { eye, forward, right, up };
}

// Small enough to read as contact under the boots. Sample a grid so it lies
// on the climb and ledge instead of floating at the avatar's origin height.
function contactVertices(base, cliff) {
  const steps = 6;
  const away = unit([-SUN[0], 0, -SUN[2]]);
  const crosswise = [-away[2], 0, away[0]];
  const point = (column, row) => {
    const u = column / steps, v = row / steps;
    const [x, , z] = add(base, add(scale(crosswise, (u - 0.5) * 25), scale(away, (v - 0.5) * 19 + 2.6)));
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
  gl.enableVertexAttribArray(positions);
  gl.enableVertexAttribArray(colors);
  const uniforms = Object.fromEntries(['eye', 'forward', 'right', 'up', 'aspect', 'framing', 'avatar', 'avatarOpacity', 'avatarSun', 'contactOpacity'].map(name =>
    [name, gl.getUniformLocation(program, name)]));
  gl.enable(gl.DEPTH_TEST);
  const worldBuffer = gl.createBuffer(), actorBuffer = gl.createBuffer(), spriteBuffer = gl.createBuffer();
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = CLIFF_AVATAR_SIZE;
  const spriteContext = sprite.getContext('2d', { willReadFrequently: true });
  if (!spriteContext) throw new Error('Avatar canvas unavailable');
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.uniform1i(uniforms.avatar, 0);
  let lastPose;
  function drawOverlay(vertices, mode) {
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(textureCoordinates, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(mode, 0, vertices.length / 5);
  }
  function drawAvatar(base, camera, pose, cliff, mounted = false) {
    const follow = Math.hypot(base[0] - camera.eye[0], base[2] - camera.eye[2]);
    const opacity = Math.max(0, Math.min(1, (follow - 25) / 19));
    if (opacity === 0) return;
    const yaw = Math.atan2(-camera.right[0], camera.right[2]);
    const facing = cliffAvatarFacing(pose, yaw);
    const frame = [facing, pose.motion.stepPhase, pose.motion.speed, pose.reducedMotion,
      pose.gesture?.type, pose.gesture?.phase, mounted];
    if (!lastPose || frame.some((value, i) => value !== lastPose[i])) {
      lastPose = frame;
      paintCliffAvatar(spriteContext, pose, facing, mounted);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sprite);
    }
    const half = CLIFF_AVATAR_SIZE / 2, below = CLIFF_AVATAR_FEET - CLIFF_AVATAR_SIZE;
    const points = [[-half, CLIFF_AVATAR_FEET, 0, 0], [-half, below, 0, 1],
      [half, CLIFF_AVATAR_FEET, 1, 0], [half, below, 1, 1]]
      .flatMap(([x, y, u, v]) => [...add(add(base, scale(camera.right, x)), [0, y, 0]), u, v]);
    gl.disableVertexAttribArray(colors);
    gl.enableVertexAttribArray(textureCoordinates);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (!mounted) {
      gl.uniform1f(uniforms.contactOpacity, 0.46 * opacity);
      drawOverlay(contactVertices(base, cliff), gl.TRIANGLES);
      gl.uniform1f(uniforms.contactOpacity, 0);
    }
    gl.uniform1f(uniforms.avatarOpacity, opacity);
    gl.uniform3fv(uniforms.avatarSun, [dot(camera.right, SUN), SUN[1], dot([-Math.cos(yaw), 0, -Math.sin(yaw)], SUN)]);
    drawOverlay(points, gl.TRIANGLE_STRIP);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(textureCoordinates);
    gl.enableVertexAttribArray(colors);
    gl.uniform1f(uniforms.avatarOpacity, 0);
  }
  const upload = (buffer, vertices, usage) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), usage);
    return vertices.length / 6;
  };
  const draw = (buffer, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(colors, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  };
  let surfaces = 0;
  return {
    build(edge, seed, trees, rocks, worldSeed) {
      surfaces = upload(worldBuffer, scenery(edge, seed, trees, rocks, worldSeed), gl.STATIC_DRAW);
    },
    render(edge, player, camera, pose, travel, dockHeight = 0) {
      if (gl.isContextLost()) return false;
      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniforms.aspect, width / height);
      gl.uniform1f(uniforms.framing, Math.min(0.52, dockHeight * 1.45 * ratio / height));
      for (const [key, value] of Object.entries(camera)) gl.uniform3fv(uniforms[key], value);
      draw(worldBuffer, surfaces);
      const actors = mesh();
      const { cliff } = edge;
      const { cart, mounted, companion, wheel, elevationAt } = travel;
      if (cart && Math.hypot(cart.worldX - player.worldX, cart.worldY - player.worldY) < 850) {
        paintCliffCart(actors, cliff.origin, cart, { wheel, elevation: elevationAt(cart), mounted });
      }
      if (mounted || companion && Math.hypot(companion.worldX - player.worldX, companion.worldY - player.worldY) < 850) {
        paintCliffMallow(actors, cliff.origin, travel);
      }
      draw(actorBuffer, upload(actorBuffer, actors.vertices, gl.DYNAMIC_DRAW));
      const position = mounted ? cliffCartSeat(cart) : player;
      const avatarHeight = mounted ? elevationAt(cart) + 16 : rockyCliffHeight(cliff, player);
      const avatarPose = mounted ? { ...pose, motion: { ...pose.motion, facingRadians: cart.heading, speed: 0 }, gesture: null } : pose;
      drawAvatar([position.worldX - cliff.origin.x, avatarHeight, position.worldY - cliff.origin.y], camera, avatarPose, cliff, mounted);
      return true;
    }
  };
}
