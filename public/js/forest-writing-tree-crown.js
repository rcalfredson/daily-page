export function woodlandPalette(colors) {
  const accents = [[1, .91, .52], [1, .78, .34], [.91, .54, .18], [.08, .27, .29], [.07, .14, .23]];
  const weights = [.34, .18, .08, .17, .32];
  return colors.map((color, i) => color.map((value, channel) =>
    value * (1 - weights[i]) + accents[i][channel] * weights[i]));
}

export function paintCrownClusters(model, position, sprays, palette, top, conifer) {
  // Snap the branch tips to a specimen-local grid so the tiers move with the tree.
  const cell = 7;
  const clusters = new Map();
  function include(x, y, z) {
    const center = [x, y, z].map(value => Math.round(value / cell) * cell);
    const key = center.join(',');
    const cluster = clusters.get(key);
    if (cluster) cluster.count++;
    else clusters.set(key, { center, count: 1 });
  }

  for (const [i, [x, y, z]] of sprays.entries()) {
    include(x, y, z);
    if (i % 4 === 0) include(x * .55, y + (conifer ? -4 : 4), z * .55);
  }

  for (const { count, center: [x, y, z] } of clusters.values()) {
    const light = y / top - (x + z) / 180 + Math.sin(x * .19 + z * .24) * .09;
    const tone = Math.min(3, Math.max(1, Math.round(4.2 - light * 3.1)));
    const highlight = palette[tone - 1], mid = palette[tone], shadow = palette[tone + 1];
    // Adjacent cells must share exact corners and wind weights. Overlapping
    // faces otherwise compete for depth as the crown bends in the shader.
    const half = cell / 2;
    const occupied = (dx, dy, dz) => clusters.has([x + dx * cell, y + dy * cell, z + dz * cell].join(','));
    const block = (h, r, shift) => [
      position(x - r + shift, y + h, z - r), position(x + r + shift, y + h, z - r),
      position(x + r + shift, y + h, z + r), position(x - r + shift, y + h, z + r)
    ];
    const bottom = block(-half, half, 0), rim = block(half, half, 0);
    if (!occupied(0, -1, 0)) model.quad(...bottom, shadow, false);
    const neighbors = [occupied(0, 0, -1), occupied(1, 0, 0), occupied(0, 0, 1), occupied(-1, 0, 0)];
    for (let i = 0; i < 4; i++) {
      if (neighbors[i]) continue;
      const j = (i + 1) % 4;
      model.quad(bottom[i], bottom[j], rim[j], rim[i], i < 2 ? mid : shadow, false);
    }
    if (occupied(0, 1, 0)) continue;
    model.quad(...rim, mid, false);
    if (count > 1) {
      // Keep the stepped highlight inside the exposed top of its own cell.
      const offset = x + z > 0 ? .75 : -.75;
      const cap = block(5, 2.5, offset), foot = block(half, 2.5, offset);
      model.quad(...cap, highlight, false);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        model.quad(foot[i], foot[j], cap[j], cap[i], mid, false);
      }
    }
  }
}
