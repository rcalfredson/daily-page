import { GROUND_SUPPORT, SPACE_BODY_HEIGHT, spaceDistance } from './forest-space.js';

// Layout versions 1 and 2 use the original grid. Version 3 is an opt-in
// half-width world. Keep each grid immutable, including during server validation.
function createGrid(BAY, version) {
  // Play builds share only the renderer and walker with saved builds.
  // The first tap fixes a local grid. History contains whole gestures.
  const STOREY = 48, RISE = STOREY / 8;
  const LIP = 0.25;
  const REACH_HINT = 'Move closer to continue building.';
  const reach = 120;
  const eye = player => ({ x: player.x, y: player.y, z: player.z + SPACE_BODY_HEIGHT - 4 });
  const withinBuildReach = (player, point) => spaceDistance(eye(player), point) <= reach;

  // Each play piece is a rectangle, including inclined ramps. Project onto
  // its two perpendicular sides, clamping to the actual edges of the piece.
  function reachesFace(player, [origin, across, , along]) {
    const from = eye(player);
    const nearest = { ...origin };
    for (const end of [across, along]) {
      const x = end.x - origin.x, y = end.y - origin.y, z = end.z - origin.z;
      const dot = (from.x - origin.x) * x + (from.y - origin.y) * y + (from.z - origin.z) * z;
      const t = Math.max(0, Math.min(1, dot / (x * x + y * y + z * z)));
      nearest.x += t * x;
      nearest.y += t * y;
      nearest.z += t * z;
    }
    return spaceDistance(from, nearest) <= reach;
  }

  function targetInReach(player, step) {
    if (step.up) return reachesFace(player, square(step.pos));
    const { x, y, z } = step.pos;
    // The handle marks the midpoint. Either end of the shared edge counts.
    const source = step.ramps ? step.ramps[0].parts[0].source : step.next;
    const clamp = (v, middle) => Math.max(middle - half, Math.min(middle + half, v));
    return withinBuildReach(player, { x: source.x === x ? clamp(player.x, x) : x,
      y: source.y === y ? clamp(player.y, y) : y, z });
  }

  const half = BAY / 2;

  // A dry bank can fail the water clearance test while the back of the
  // walker's footprint is still on the deck. Never extend support into water.
  function deckBankSample(sample, p, floors) {
    if (sample.walkable || sample.surface !== 'bank') return sample;
    const supported = floors.some(f => Math.abs(f.z) <= LIP && Math.hypot(
      Math.max(0, Math.abs(f.x - p.worldX) - half),
      Math.max(0, Math.abs(f.y - p.worldY) - half)
    ) <= p.radius);
    return supported ? { ...sample, walkable: true } : sample;
  }
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const key = p => [p.x, p.y, p.z].join(',');
  const shift = (p, x, y, z = 0) => ({ x: p.x + x, y: p.y + y, z: p.z + z });
  const square = p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => shift(p, x * half, y * half));
  const side = (p, x, y) => [-1, 1].map(s => shift(p, half * (x - s * y), half * (y + s * x)));
  const overlaps = (a, b) => a.x === b.x && a.y === b.y && Math.abs(a.z - b.z) < STOREY;
  // A bay's reserved heights lose the correlation between elevation and
  // position. For aligned ramps the signed gap varies linearly, so checking
  // both ends proves clearance across the entire shared footprint.
  function stacked(a, b) {
    if (!a?.slope || !b?.slope) return false;
    // A short segment may run above just part of an older long ramp.
    if (a.direction % 2 !== b.direction % 2) return false;
    if (version !== 3 && a.bays !== b.bays) return false;
    const axis = a.direction % 2 ? 'y' : 'x';
    const ends = ramp => [ramp.slope[0], ramp.slope[2]].sort((p, q) => p[axis] - q[axis]);
    const [lo, hi] = ends(a), [start, end] = ends(b);
    if (version !== 3 && lo[axis] !== start[axis]) return false;
    const height = (p, q, at) => p.z + (q.z - p.z) * (at - p[axis]) / (q[axis] - p[axis]);
    const gap = at => height(lo, hi, at) - height(start, end, at);
    return separated(gap(Math.max(lo[axis], start[axis])), gap(Math.min(hi[axis], end[axis])));
  }
  function separated(start, end) {
    return Math.min(start, end) >= STOREY || Math.max(start, end) <= -STOREY;
  }
  const inRamp = (board, at, candidate) => board.parts.some(part =>
    part.cells?.some(cell => overlaps(cell, at)) && !stacked(candidate, part));
  const edgeKey = (a, b) => [key(a), key(b)].sort().join('|');

  function wallPart(source, direction) {
    const [x, y] = directions[direction];
    const [a, b] = side(source, x, y);
    return { source, direction, edge: edgeKey(source, shift(source, x * BAY, y * BAY)),
      walls: [[a, b, shift(b, 0, 0, STOREY), shift(a, 0, 0, STOREY)]] };
  }

  const standardRun = 160 / BAY;
  // Keep longer joins inside the walking limit even on the smaller grid.
  const maxRise = bays => bays * (bays <= standardRun ? STOREY / standardRun : BAY * 0.4);

  function rampPart(source, direction, rise, bays = 2) {
    const [x, y] = directions[direction];
    const dz = rise * STOREY;
    const near = shift(source, x * BAY, y * BAY);
    const far = shift(source, x * BAY * bays, y * BAY * bays, dz);
    const landing = shift(far, x * BAY, y * BAY);
    const [a, b] = side(source, x, y), [c, d] = side(landing, -x, -y);
    const cells = [near, shift(near, 0, 0, dz)];
    if (bays === 2) cells.push(far, shift(far, 0, 0, -dz));
    if (bays > 2) {
      // Reserve each bay's vertical interval, rounding out to the save grid.
      cells.length = 0;
      for (let i = 0; i < bays; i++) {
        const a = dz * i / bays, b = dz * (i + 1) / bays;
        for (const level of [Math.floor(Math.min(a, b) / RISE), Math.ceil(Math.max(a, b) / RISE)]) {
          cells.push(shift(near, x * BAY * i, y * BAY * i, level * RISE));
        }
      }
    }
    return { source, direction, bays, edge: edgeKey(source, near), exit: edgeKey(landing, far), slope: [a, b, c, d], cells, landing };
  }

  // A level landing on a cross-slope can meet land at just one corner.
  // Fit a short, narrower walk-off at the middle of its exposed edge.
  const approachRun = 32;
  function approachCorners(ramp) {
    const [dx, dy] = directions[ramp.direction];
    return [[0, -16], [0, 16], [approachRun, 16], [approachRun, -16]].map(([run, side]) =>
      shift(ramp.landing, dx * (half + run) - dy * side, dy * (half + run) + dx * side, run ? -ramp.approach : 0));
  }

  function fitApproach(ramp, ground) {
    const [dx, dy] = directions[ramp.direction];
    const { x, y, z } = ramp.landing;
    let drop = approachRun / 2, toe;
    for (const run of [0, 8, 16, 24, approachRun]) {
      for (const side of [-16, 0, 16]) {
        const p = ground(x + dx * (half + run) - dy * side, y + dy * (half + run) + dx * side);
        if (!Number.isFinite(p?.z) || p.loaded === false || p.walkable === false) return;
        const gap = z - p.z;
        if (gap <= 0 || (!run && !side && gap <= RISE + LIP)) return;
        if (run) drop = Math.min(drop, gap * approachRun / run);
        if (run === approachRun && !side) toe = gap;
      }
    }
    // On rising ground one corner can be flush within the same tolerance as a floor.
    drop = Math.max(LIP, Math.floor(drop / LIP) * LIP);
    if (toe - drop <= RISE) ramp.approach = drop;
  }

  // Save the possible entrances once. An extension can occupy the first
  // choice later, so keep the alternatives for the other exposed edges.
  function fitEntries(floor, ground) {
    const entries = directions.map((_, direction) => {
      const entry = { landing: floor, direction };
      fitApproach(entry, ground);
      return (entry.approach ?? 0) / LIP;
    });
    return entries.some(Boolean) ? entries : undefined;
  }

  // Explain a near miss before the player runs out of space.
  function rampGapHint({ focus, floors }) {
    if (!focus) return null;
    for (const floor of floors) {
      const dx = Math.abs(floor.x - focus.x), dy = Math.abs(floor.y - focus.y);
      const height = Math.abs(floor.z - focus.z);
      if ((dx && dy) || !height || height > maxRise(4)) continue;
      const gap = (dx + dy) / BAY - 1;
      const needed = [1, 2, 3, 4].find(n => height <= maxRise(n));
      if (gap >= 0 && gap < needed && (gap > 0 || height < STOREY)) return needed === 1
        ? 'Leave 1 empty tile to join these floors'
        : 'Leave ' + needed + ' empty tiles to join these floors';
    }
    return null;
  }

  function rampFloorTargets(board, ramp) {
    const [dx, dy] = directions[ramp.direction];
    return [ramp.source, ramp.landing].flatMap((next, i) => {
      if (board.floors.some(f => overlaps(f, next)) || inRamp(board, next)) return [];
      const offset = i ? -half : half;
      return [{ pos: shift(next, dx * offset, dy * offset), next, parts: [{ floor: next }], repair: ramp }];
    });
  }

  // Opposite sides of a shared seam may both carry ramps. A wall or a
  // second span on the same side still occupies the edge.
  function canShareEdge(a, b, edge) {
    if (version !== 3 || !a.slope || !b.slope || a.bays !== 1 && b.bays !== 1) return false;
    const inward = part => (part.direction + (part.exit === edge ? 2 : 0)) % 4;
    return (inward(a) + 2) % 4 === inward(b);
  }

  function segmentTarget(board, source, direction) {
    const [x, y] = directions[direction];
    const pos = shift(source, x * half, y * half);
    const ramps = [];
    // A facing floor across one empty bay can be half a segment higher or lower.
    const across = shift(source, x * 2 * BAY, y * 2 * BAY);
    const landing = board.floors.find(f => f.x === across.x && f.y === across.y
      && Math.abs(f.z - source.z) <= maxRise(1));
    const delta = landing ? landing.z - source.z : 0;
    for (const sign of [1, -1]) {
      const rise = sign * delta > 0 ? delta / STOREY : sign / standardRun;
      const part = rampPart(source, direction, rise, 1);
      if (part.cells.some(cell => board.floors.some(f => overlaps(f, cell)) || inRamp(board, cell, part))) continue;
      if ([part.edge, part.exit].some(edge => board.parts.some(other =>
        (other.edge === edge || other.exit === edge) && !canShareEdge(part, other, edge)))) continue;
      ramps.push({ next: part.landing, parts: [part], segment: true });
    }
    return ramps.length ? [{ pos, ramps }] : [];
  }

  function segmentEnds(board, ramp) {
    const [dx, dy] = directions[ramp.direction];
    return [ramp.source, ramp.landing].flatMap((end, i) => {
      if (board.floors.some(f => sameTile(f, end))) return [];
      const sign = i ? 1 : -1;
      const source = shift(end, -sign * dx * BAY, -sign * dy * BAY);
      return segmentTarget(board, source, i ? ramp.direction : (ramp.direction + 2) % 4);
    });
  }

  function playTargets(board, tool) {
    if (tool === 'tile' && board.selectedWall) {
      const { source, direction } = board.selectedWall;
      const [x, y] = directions[direction];
      const top = shift(source, 0, 0, STOREY);
      const pos = shift(top, x * half, y * half);
      return [top, shift(top, x * BAY, y * BAY)]
        .filter(next => !board.floors.some(f => overlaps(f, next)) && !inRamp(board, next))
        .map(next => ({ pos, next, wallTop: true, parts: [{ floor: next }] }));
    }
    if (board.selectedRamp) {
      if (tool === 'tile') return rampFloorTargets(board, board.selectedRamp);
      if (version === 3) return tool === 'slope' ? segmentEnds(board, board.selectedRamp) : [];
    }
    const p = board.focus;
    if (!p) return [];
    const targets = [];
    const full = at => board.floors.some(f => overlaps(f, at));
    const occupied = edge => board.parts.some(part => part.edge === edge || part.exit === edge);
    for (const [direction, [x, y]] of directions.entries()) {
      const neighbor = shift(p, x * BAY, y * BAY);
      const pos = shift(p, x * half, y * half);
      if (occupied(edgeKey(p, neighbor))) continue;
      if (tool === 'wall') {
        targets.push({ pos, next: p, parts: [wallPart(p, direction)] });
      } else if (!full(neighbor) && (tool === 'slope' || !inRamp(board, neighbor))) {
        if (tool === 'slope') {
          if (version === 3) {
            targets.push(...segmentTarget(board, p, direction));
            continue;
          }
          // A floor one empty bay away leaves no room for a normal ramp.
          // Otherwise keep the usual run and snap each direction independently.
          const close = shift(p, x * 2 * BAY, y * 2 * BAY);
          const bays = full(close) ? 1 : standardRun;
          const option = (rise, run = bays) => {
            const ramp = rampPart(p, direction, rise, run);
            if (ramp.cells.some(cell => full(cell) || inRamp(board, cell, ramp)) || inRamp(board, ramp.landing) || occupied(ramp.exit)) return null;
            const next = ramp.landing;
            const existing = full(next);
            if (existing && !board.floors.some(f => sameTile(f, next))) return null;
            return { next, parts: existing ? [ramp] : [ramp, { floor: next }] };
          };
          const ramps = [1, -1].map(sign => {
            for (let run = Math.min(bays, 2); run <= (bays === 1 ? 1 : 4); run++) {
              const end = shift(p, x * (run + 1) * BAY, y * (run + 1) * BAY);
              const floor = board.floors.find(f => f.x === end.x && f.y === end.y
                && sign * (f.z - p.z) > (run > standardRun ? STOREY : 0) && Math.abs(f.z - p.z) <= maxRise(run));
              if (floor) {
                const join = option((floor.z - p.z) / STOREY, run);
                if (join || run === bays) return join;
              }
            }
            return bays === standardRun ? option(sign) : null;
          }).filter(Boolean);
          if (ramps.length) targets.push({ pos, ramps, option });
        } else {
          targets.push({ pos, next: neighbor, parts: [{ floor: neighbor }] });
        }
      }
    }
    if (tool === 'room') {
      const top = shift(p, 0, 0, STOREY);
      if (!full(top) && !inRamp(board, top)) targets.push({ pos: p, next: top, up: true, parts: [{ floor: top, posts: square(p) }] });
    }
    return targets;
  }

  const sameTile = (a, b) => Boolean(a && b && key(a) === key(b));
  const entryId = (floor, direction) => 'entry/' + key(floor) + '/' + direction;
  const rampId = part => version === 3 && part.bays === 1 ? part.edge + '/' + part.direction : part.edge;
  const playPanelId = part => 'play/' + (part.floor ? key(part.floor) : rampId(part));
  const playPanelCorners = part => part.floor ? square(part.floor) : part.slope ?? part.walls[0];

  function removalInReach(player, part) {
    return reachesFace(player, playPanelCorners(part));
  }

  // Store grid coordinates, never caller-supplied meshes, IDs or collision data.
  const PLAY_LIMIT = 1500;
  const LEVEL_LIMIT = PLAY_LIMIT * (STOREY / RISE);
  const rampKinds = [null, 'short-ramp', 'ramp', 'ramp-3', 'ramp-4'];
  function playLayout(board) {
    if (!board.parts.length) return { version, origin: null, pieces: [], focus: -1 };
    const base = board.base;
    const pieces = board.parts.map(part => {
      const p = part.floor ?? part.source;
      const kind = part.posts ? 'tower' : part.floor ? 'floor' : part.slope ? rampKinds[part.bays] : 'wall';
      const row = [kind, (p.x - base.x) / BAY, (p.y - base.y) / BAY, Math.round((p.z - base.z) / RISE), part.direction ?? 0];
      if (part.footings) row.push(part.footings);
      if (part.slope) row.push((part.landing.z - p.z) / STOREY);
      if (part.entries) row.push(part.entries);
      if (part.approach) row.push(part.approach / LIP);
      return row;
    });
    return { version, origin: [base.x, base.y, base.z], pieces, focus: board.floors.indexOf(board.focus) };
  }

  function decode(layout) {
    if (!layout || !(layout.version === version || version === 2 && layout.version === 1) || Object.keys(layout).length !== 4 || !Array.isArray(layout.pieces)
      || layout.pieces.length > PLAY_LIMIT || !Number.isSafeInteger(layout.focus)) return null;
    const { origin, pieces, focus } = layout;
    const legacy = layout.version === 1;
    if (!pieces.length) return origin === null && focus === -1 ? { parts: [], base: null, floors: [], focus: null } : null;
    if (!Array.isArray(origin) || origin.length !== 3 || !origin.every(Number.isFinite)
      || !origin.slice(0, 2).every(Number.isSafeInteger) || Math.abs(origin[2]) > 10000) return null;
    const base = { x: origin[0], y: origin[1], z: origin[2] };
    const parts = [], floors = [], edges = new Map(), cells = new Map();
    function reserve(points, ramp) {
      // A shallow ramp occupies two nearby heights in the same bay. Check
      // the entire piece against earlier pieces before reserving either height.
      for (const p of points) {
        for (let offset = -STOREY + RISE; offset < STOREY; offset += RISE) {
          const prior = cells.get(key(shift(p, 0, 0, offset)));
          if (prior?.some(other => !stacked(ramp, other))) return false;
        }
      }
      for (const p of points) {
        const id = key(p);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(ramp);
      }
      return true;
    }
    for (const item of pieces) {
      if (!Array.isArray(item) || ![5, 6, 7].includes(item.length) || !item.slice(1, 5).every(Number.isSafeInteger)) return null;
      const [kind, x, y, level, dir, extra, approach] = item;
      if (item.length === 7 && kind !== 'floor' && (kind !== rampKinds[standardRun] || !Number.isSafeInteger(approach) ||
        approach < 1 || approach * LIP > approachRun / 2 || extra >= 0)) return null;
      if (Math.max(Math.abs(x), Math.abs(y)) > 25000000 || !directions[dir]) return null;
      if (legacy ? item.length !== 5 || level < 0 || level > PLAY_LIMIT : Math.abs(level) > LEVEL_LIMIT) return null;
      const p = shift(base, x * BAY, y * BAY, level * (legacy ? STOREY : RISE));
      if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 1000000000) return null;
      if (kind === 'floor' || kind === 'tower') {
        if (dir || !reserve([p])) return null;
        floors.push(p);
        if (kind === 'tower') {
          if (item.length !== 5 || (legacy && !level)) return null;
          parts.push({ floor: p, posts: square(shift(p, 0, 0, -STOREY)) });
        } else {
          const footings = legacy && !level ? [0, 0, 0, 0] : extra;
          if (footings !== undefined && (!Array.isArray(footings) || footings.length !== 4 ||
            !footings.every(n => Number.isSafeInteger(n) && n >= 0 && n <= STOREY / LIP))) return null;
          if (item.length === 7 && (!footings || !Array.isArray(approach) || approach.length !== 4 ||
            !approach.every(n => Number.isSafeInteger(n) && n >= 0 && n * LIP <= approachRun / 2))) return null;
          parts.push(footings ? { floor: p, footings, entries: approach } : { floor: p });
        }
      } else {
        const bays = rampKinds.indexOf(kind);
        if (kind !== 'wall' && (bays < 1 || bays !== standardRun && (legacy || item.length !== 6))) return null;
        const rise = legacy ? (level ? -1 : 1) : extra;
        if (kind === 'wall' ? item.length !== 5 : !Number.isFinite(rise) || !rise ||
          Math.abs(rise) * STOREY > maxRise(bays) || !Number.isInteger(rise * STOREY / RISE)) return null;
        const part = kind === 'wall' ? wallPart(p, dir) : rampPart(p, dir, rise, bays);
        if (approach) part.approach = approach * LIP;
        for (const edge of [part.edge, part.exit].filter(Boolean)) {
          if (edges.has(edge) && !canShareEdge(part, edges.get(edge), edge)) return null;
          edges.set(edge, part);
        }
        if (part.cells && !reserve(part.cells, part)) return null;
        parts.push(part);
      }
    }
    if (floors.length ? !floors[focus] : focus !== -1) return null;
    return { parts, floors, base, focus: floors[focus] ?? null };
  }

  const validPlayLayout = layout => Boolean(decode(layout));

  // Sample only on placement. A reload or undo must never refit an existing deck.
  function footprintAt(p, ground) {
    const corners = [];
    let high = -Infinity, canStart = false;
    for (let y = -half; y <= half; y += half / 2) {
      for (let x = -half; x <= half; x += half / 2) {
        const sample = ground(p.x + x, p.y + y);
        if (!Number.isFinite(sample?.z) || sample.loaded === false) return null;
        if (!x && !y) canStart = sample.walkable !== false;
        const z = sample.walkable === false && !sample.solid ? null : sample.z;
        if (z !== null) high = Math.max(high, z);
        if (Math.abs(x) === half && Math.abs(y) === half) corners.push(z);
      }
    }
    // The last row runs left to right, while square() returns corners in winding order.
    return { high, canStart, corners: [corners[0], corners[1], corners[3], corners[2]] };
  }

  // Quarter-unit drops in square() order. Leave water and deep spans open.
  function footingDrops(z, site) {
    return site.corners.map(h => h === null || z - h <= 1 || z - h > STOREY ? 0 : Math.round((z - h) / LIP));
  }

  // Resolve terrain only on tap. A snapped join can extend farther than
  // the alternative, so share samples only for identical footprints.
  function rampChoices(target, ground, player) {
    if (player && !targetInReach(player, target)) return { message: REACH_HINT };
    const { ramps, option } = target;
    if (ramps.length === 2 && ramps[0].parts[0].bays !== ramps[1].parts[0].bays) {
      const results = ramps.map(step => checkRun([step], step === ramps[1] && option, ground));
      const choices = results.flatMap(result => result.choices ?? []);
      return choices.length ? { choices } : results[0];
    }
    return checkRun(ramps, option, ground);
  }

  function checkRun(ramps, option, ground) {
    const { source, direction, landing, bays } = ramps[0].parts[0];
    const [dx, dy] = directions[direction];
    const segment = ramps[0].segment;
    const site = segment ? null : footprintAt(landing, ground);
    const waiting = 'Ramp area not loaded. Move closer and retry.';
    if (!segment && !site) return { message: waiting };
    // Use the deepest whole increment that clears the entire run and landing.
    let lowest = segment ? -Infinity : site.high - LIP;
    for (let along = 0; along <= bays * BAY; along += half / 2) {
      for (let across = -half; across <= half; across += half / 2) {
        const sample = ground(source.x + dx * (half + along) - dy * across,
          source.y + dy * (half + along) + dx * across);
        if (!Number.isFinite(sample?.z) || sample.loaded === false) return { message: waiting };
        const fraction = along / (bays * BAY);
        const delta = sample.z - LIP - source.z;
        if (fraction) lowest = Math.max(lowest, source.z + delta / fraction);
        else if (delta > 0) lowest = Infinity;
      }
    }
    const choices = ramps.filter(({ next }) => next.z >= lowest);
    const drop = Math.floor((source.z - lowest) / RISE) * RISE;
    if (option && bays === standardRun && drop > 0 && drop < STOREY && site.canStart && !choices.some(step => step.next.z < source.z)) {
      const shorter = option(-drop / STOREY);
      if (shorter) choices.push(shorter);
    }
    for (const step of choices) {
      if (step.next.z < source.z && step.parts.length === 2 && step.next.z - site.high <= STOREY) {
        fitApproach(step.parts[0], ground);
      }
    }
    return choices.length ? { choices } : { message: 'The ground is too high here. Try another edge.' };
  }

  function createPlayBuild(layout, ground) {
    const history = [], future = [];
    const board = { parts: [], floors: [], focus: null, base: null, revision: 0 };
    if (layout) {
      const restored = decode(layout);
      if (!restored) throw new Error('Invalid forest play layout');
      Object.assign(board, restored);
    }
    function sync(focus, base) {
      board.floors = board.parts.flatMap(part => part.floor ? [part.floor] : []);
      board.focus = board.floors.find(f => sameTile(f, focus)) ?? null;
      // Stay close to a removed floor, even when the last edit was far away.
      if (!board.focus && focus) {
        board.focus = board.floors.reduce((best, f) =>
          !best || spaceDistance(f, focus) < spaceDistance(best, focus) ? f : best, null);
      }
      board.base = board.parts.length ? base ?? board.floors[0] : null;
      board.revision++;
    }
    function apply(step) {
      history.push(step);
      if (step.removed) board.parts.splice(step.index, 1);
      else board.parts.push(...step.parts);
      sync(step.next, step.base);
      board.selectedWall = null;
      board.selectedRamp = step.segment && !sameTile(board.focus, step.next) ? step.parts[0] : null;
    }
    function add(step) {
      const source = !step.repair && board.parts.find(part => sameTile(part.floor, board.focus));
      const ramp = step.parts?.find(part => part.slope);
      for (const part of step.parts ?? []) {
        if (!part.floor || part.posts || part.footings) continue;
        const site = ground && footprintAt(part.floor, ground);
        if (ground && !site) return 'Land not loaded. Move closer and retry.';
        if (site && site.high > part.floor.z + LIP) return 'The hillside rises here. Try a higher floor.';
        // Wall tops already support the panel, even over uneven terrain.
        if (step.wallTop) continue;
        const nearLand = site ? part.floor.z - site.high <= RISE + LIP : part.floor.z === board.base.z;
        if (ramp && ramp.landing.z >= ramp.source.z) continue;
        // A floor extended from an elevated span can itself reach land.
        if (site && !ramp?.approach && !(step.repair?.approach && part.floor === step.repair.landing) && part.floor.z - site.high <= STOREY) {
          part.entries = fitEntries(part.floor, ground);
        }
        if (nearLand || ramp?.approach || part.entries || (!ramp && source?.footings)) {
          part.footings = site ? footingDrops(part.floor.z, site) : [0, 0, 0, 0];
        }
      }
      future.length = 0;
      apply({ ...step, previousRamp: board.selectedRamp, previousWall: board.selectedWall, previous: board.focus, base: board.base });
    }
    function seed(p, tool, player) {
      const base = board.base;
      const floor = base ? shift(base, Math.round((p.x - base.x) / BAY) * BAY, Math.round((p.y - base.y) / BAY) * BAY)
        : { x: Math.round(p.x), y: Math.round(p.y), z: 0 };
      const site = ground ? footprintAt(floor, ground) : { high: p.z, canStart: true, corners: Array(4).fill(p.z) };
      if (!site) return 'Land not loaded. Move closer and retry.';
      if (!site.canStart) return 'Start on land, then extend over water.';
      const height = Math.round(site.high * 256) / 256 + LIP;
      floor.z = base ? base.z + Math.ceil((height - base.z) / RISE) * RISE : height;
      if (player && !reachesFace(player, square(floor))) return REACH_HINT;
      const existing = board.floors.find(f => overlaps(f, floor));
      if (existing) { board.focus = existing; return; }
      const ramp = board.parts.find(part => part.cells?.some(cell => overlaps(cell, floor)));
      if (ramp) {
        board.focus = board.floors.find(f => sameTile(f, ramp.landing)) ?? board.focus;
        return;
      }
      const footings = footingDrops(floor.z, site);
      const parts = [{ floor, footings }];
      if (ground && footings.some(Boolean)) parts[0].entries = fitEntries(floor, ground);
      const top = shift(floor, 0, 0, STOREY);
      if (tool === 'room' && !inRamp(board, top) && !board.floors.some(f => overlaps(f, top))) {
        parts.push({ floor: top, posts: square(floor) });
      }
      return add({ parts, next: parts.at(-1).floor });
    }
    return {
      board, add, seed,
      remove(part, player) {
        if (player && !removalInReach(player, part)) return 'Move closer to remove this piece.';
        const index = board.parts.indexOf(part);
        if (index < 0) return;
        add({ removed: part, index, next: board.focus });
      },
      canUndo: () => history.length > 0, canRedo: () => future.length > 0,
      undo() {
        const step = history.pop();
        if (!step) return;
        future.push(step);
        if (step.removed) board.parts.splice(step.index, 0, step.removed);
        else board.parts.splice(-step.parts.length);
        sync(step.previous, step.base);
        board.selectedRamp = step.previousRamp;
        board.selectedWall = step.previousWall;
      },
      redo() { if (future.length) apply(future.pop()); }
    };
  }

  // If a floor vanishes underfoot, try the highest clear landing below it.
  function landingBelow(from, space, surfaces, groundAllowed) {
    const supports = [GROUND_SUPPORT, ...surfaces.map(s => s.id)];
    const candidates = supports.map(support => ({
      ...from, support, z: space.elevation(support, from.x, from.y)
    })).filter(p => p.z !== null && p.z <= from.z + 1).sort((a, b) => b.z - a.z);
    return candidates.find(p => space.bodyClear({ ...p, height: SPACE_BODY_HEIGHT })
      && (p.support !== GROUND_SUPPORT || groundAllowed(p)));
  }

  // An edit can put a wall or post through the player. Find the shortest
  // nudge reachable before the edit and clear afterwards, on the same level.
  function clearPlayOverlap(from, before, after, groundStep) {
    const clear = p => after.bodyClear({ ...p, height: SPACE_BODY_HEIGHT });
    if (clear(from)) return from;
    for (let distance = 1; distance <= half; distance++) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const x = from.x + distance * Math.cos(angle), y = from.y + distance * Math.sin(angle);
        const z = after.elevation(from.support, x, y);
        if (z === null || Math.abs(z - from.z) > 2) continue;
        const next = { ...from, x, y, z };
        if (!clear(next) || !before.traverse(from, x, y)) continue;
        if (from.support === GROUND_SUPPORT && !groundStep(next)) continue;
        return next;
      }
    }
    return null;
  }

  // Translate tiles to transient geometry only at the view boundary.
  function playRecord(saved, board) {
    if (!board.parts.length) return saved;
    const joints = new Map(), lines = new Map(), surfaces = [];
    function joint(p) {
      const id = 'play/' + key(p);
      joints.set(id, { ...p, id });
      return id;
    }
    function line(a, b, trim = false) {
      const id = 'play/' + edgeKey(a, b);
      if (!trim || !lines.has(id)) lines.set(id, { id, ends: [joint(a), joint(b)], trim });
    }
    function cover(corners, id, part, step = Boolean(part.footings)) {
      surfaces.push({ id: 'play/' + id, corners: corners.map(joint), stepHeight: step ? RISE + LIP : 0 });
      corners.forEach((p, i) => {
        const next = corners[(i + 1) % corners.length];
        // The walkable panel handles contact. Treating its border as a separate
        // beam catches the walker at the outside corners of an uphill landing.
        line(p, next, Boolean(part.floor || part.slope));
      });
    }
    function exposed(landing, direction) {
      const [dx, dy] = directions[direction];
      const beyond = shift(landing, dx * BAY, dy * BAY);
      const edge = edgeKey(landing, beyond);
      return !board.floors.some(f => overlaps(f, beyond)) && !inRamp(board, beyond)
        && !board.parts.some(other => other.edge === edge || other.exit === edge);
    }
    for (const part of board.parts) {
      if (part.floor) {
        if (part.entries) {
          const direction = [...directions.keys()].filter(i => part.entries[i])
            .sort((a, b) => part.entries[a] - part.entries[b]).find(i => exposed(part.floor, i));
          if (direction !== undefined) {
            const entry = { landing: part.floor, direction, approach: part.entries[direction] * LIP };
            cover(approachCorners(entry), entryId(part.floor, direction), part, true);
          }
        }
        const corners = square(part.floor);
        cover(corners, key(part.floor), part);
        part.footings?.forEach((drop, i) => {
          if (drop) line(corners[i], shift(corners[i], 0, 0, -drop * LIP), drop * LIP <= RISE + LIP);
        });
      }
      if (part.posts) for (const p of part.posts) line(p, shift(p, 0, 0, STOREY));
      if (part.slope) cover(part.slope, rampId(part), part);
      if (part.approach && board.floors.some(f => sameTile(f, part.landing))) {
        if (exposed(part.landing, part.direction)) {
          cover(approachCorners(part), 'approach/' + part.edge, part, true);
        }
      }
      if (part.walls) for (const wall of part.walls) cover(wall, part.edge, part);
    }
    return { ...saved, revision: saved.revision + '/play/' + board.revision,
      joints: [...saved.joints, ...joints.values()], members: [...saved.members, ...lines.values()], surfaces: [...saved.surfaces, ...surfaces] };
  }

  return Object.freeze({ BAY, STOREY, RISE, REACH_HINT, withinBuildReach, targetInReach, deckBankSample, square, approachCorners, rampGapHint, rampFloorTargets, playTargets, sameTile, entryId, playPanelId, playPanelCorners, removalInReach, PLAY_LIMIT, playLayout, validPlayLayout, rampChoices, createPlayBuild, landingBelow, clearPlayOverlap, playRecord });
}

const original = createGrid(80, 2);
const compact = createGrid(40, 3);
export const playGrid = layout => layout?.version === 3 ? compact : original;
export const validPlayLayout = layout => playGrid(layout).validPlayLayout(layout);
export const { BAY, STOREY, RISE, REACH_HINT, withinBuildReach, targetInReach, deckBankSample, square, approachCorners, rampGapHint, rampFloorTargets, playTargets, sameTile, entryId, playPanelId, playPanelCorners, removalInReach, PLAY_LIMIT, playLayout, rampChoices, createPlayBuild, landingBelow, clearPlayOverlap, playRecord } = original;
