// Group the specimen's sprays in local coordinates. The studies use the
// same branch tips and palette, even when the camera moves or the wind pauses.
export function woodlandPalette(colors) {
  const accents = [[1, .91, .52], [1, .78, .34], [.91, .54, .18], [.08, .27, .29], [.07, .14, .23]];
  const weights = [.34, .18, .08, .17, .32];
  return colors.map((color, i) => color.map((value, channel) =>
    value * (1 - weights[i]) + accents[i][channel] * weights[i]));
}

export function paintCrownClusters(model, position, sprays, palette, top, style, conifer) {
  const pixel = style === 'pixel';
  const grove = style === 'grove';
  const cell = pixel ? 7 : 11;
  const clusters = new Map();
  function include(x, y, z) {
    const center = [x, y, z].map(value => Math.round(value / cell) * cell);
    const key = center.join(',');
    let cluster = clusters.get(key);
    if (!cluster) {
      cluster = { center, x: 0, y: 0, z: 0, count: 0 };
      clusters.set(key, cluster);
    }
    cluster.x += x;
    cluster.y += y;
    cluster.z += z;
    cluster.count++;
  }

  for (const [i, [x, y, z]] of sprays.entries()) {
    include(x, y, z);
    if ((pixel || grove) && i % 4 === 0) include(x * .55, y + (conifer ? -4 : 4), z * .55);
  }

  if (grove) {
    paintPixelGrove(model, position, clusters, palette, top, conifer);
    return;
  }

  for (const cluster of clusters.values()) {
    const { count, center } = cluster;
    const [x, y, z] = pixel ? center : [cluster.x * .91 / count, cluster.y / count, cluster.z * .91 / count];
    const light = y / top - (x + z) / 180 + Math.sin(x * .19 + z * .24) * .09;
    const tone = Math.min(3, Math.max(1, Math.round(4.2 - light * 3.1)));
    const highlight = palette[tone - 1], mid = palette[tone], shadow = palette[tone + 1];
    if (pixel) {
      // Offset the smaller tiers to break up the grid at the crown's edge.
      const radius = count > 2 ? 4.5 : 3.25;
      const offset = x + z > 0 ? 1.4 : -1.4;
      const block = (h, r, shift) => [
        position(x - r + shift, y + h, z - r), position(x + r + shift, y + h, z - r),
        position(x + r + shift, y + h, z + r), position(x - r + shift, y + h, z + r)
      ];
      const bottom = block(-3.5, radius, 0), rim = block(2, radius, 0);
      model.quad(...bottom, shadow, false);
      model.quad(...rim, mid, false);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        model.quad(bottom[i], bottom[j], rim[j], rim[i], i < 2 ? mid : shadow, false);
      }
      if (count > 1) {
        const cap = block(4.5, 3, offset), foot = block(2, 3, offset);
        model.quad(...cap, highlight, false);
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          model.quad(foot[i], foot[j], cap[j], cap[i], mid, false);
        }
      }
      continue;
    }
    const radius = Math.min(10, 3.5 + Math.sqrt(count) * 1.65);
    const height = radius * (conifer ? .55 : .84);
    const peak = position(x - radius * .2, y + height, z);
    const base = position(x, y - height, z);
    const ring = (r, h) => Array.from({ length: 7 }, (_, i) => {
      const angle = i * Math.PI * 2 / 7 + y;
      return position(x + r * Math.cos(angle), y + h + Math.sin(angle * 3) * r * .16, z + r * Math.sin(angle));
    });
    const shoulder = ring(radius * .72, height * .58);
    const skirt = ring(radius, -height * .2);
    for (let i = 0; i < 7; i++) {
      const j = (i + 1) % 7;
      model.triangle(peak, shoulder[i], shoulder[j], highlight, false);
      model.quad(shoulder[i], shoulder[j], skirt[j], skirt[i], mid, false);
      model.triangle(base, skirt[i], skirt[j], shadow, false);
    }
  }
}

// Pixel Grove grows overlapping, rounded lobes around the branch tips. A shared
// lattice gives the whole crown one stepped surface without interior faces.
function paintPixelGrove(model, position, clusters, palette, top, conifer) {
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const width = 4, height = 3;
  for (const cluster of clusters.values()) {
    const { count } = cluster;
    // Recess the solid core so the moving leaf tips break up its outline.
    const cx = cluster.x * .9 / count, cy = cluster.y / count, cz = cluster.z * .9 / count;
    const radius = Math.min(10, 3 + Math.sqrt(count) * 1.6);
    const rx = radius * (1 + .18 * Math.sin(cz));
    const rz = radius * (1 + .18 * Math.cos(cx));
    const ry = radius * (conifer ? .52 : .8);
    for (let x = Math.ceil((cx - rx) / width); x * width <= cx + rx; x++) {
      for (let z = Math.ceil((cz - rz) / width); z * width <= cz + rz; z++) {
        const distance = ((x * width - cx) / rx) ** 2 + ((z * width - cz) / rz) ** 2;
        if (distance > 1) continue;
        const extent = ry * Math.sqrt(1 - distance);
        for (let y = Math.ceil((cy - extent) / height); y * height <= cy + extent; y++) {
          cells.set(key(x, y, z), [x, y, z]);
        }
      }
    }
  }

  // Each face has a fixed light band. Broad patches of local shade tie the
  // small steps together, with golden tops and cool undersides.
  const faces = [
    [0, 1, 0, 0], [0, -1, 0, 2],
    [-1, 0, 0, 1], [1, 0, 0, 2],
    [0, 0, -1, 1], [0, 0, 1, 1]
  ];
  for (const [x, y, z] of cells.values()) {
    const light = y * height / top - (x + z) * width / 180 + .11 * Math.sin(x * .8 + z * .65);
    const tone = Math.max(0, Math.min(2, Math.round(3.35 - light * 3.35)));
    for (const [dx, dy, dz, band] of faces) {
      if (cells.has(key(x + dx, y + dy, z + dz))) continue;
      const corner = (u, v) => {
        if (dy) return position((x + u) * width, (y + dy * .5) * height, (z + v) * width);
        if (dx) return position((x + dx * .5) * width, (y + v) * height, (z + u) * width);
        return position((x + u) * width, (y + v) * height, (z + dz * .5) * width);
      };
      model.quad(corner(-.5, -.5), corner(.5, -.5), corner(.5, .5), corner(-.5, .5), palette[tone + band], false);
    }
  }
}
