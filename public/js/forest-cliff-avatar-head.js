import { FOREST_HUMANOID_EYE_WHITE, FOREST_HUMANOID_PROFILES, FOREST_HUMANOID_PUPIL } from './forest-humanoid.js';

const SIZE = 12;
const HALF_DEPTH = 5.65;
const HALF_WIDTH = 6.3;
const HEIGHT = 11.7;

// The sprite's straight brow, sideburns and shaded jaw wrap around the block.
// Side artwork runs from the back of the head to the front on both sides.
const haircut = {
  front: [
    'HHHHHHHHHHHH',
    'HH........HH',
    'H..........H',
    'H..........H',
    'H..........H',
    'H..........H',
    'H..........H',
    'H..........H',
    'H..........H',
    'H..........H',
    'HH........HH',
    'HHH......HHH'
  ],
  side: [
    'HHHHHHHHHHHH',
    'HHhhhhHHHHHH',
    'HHHHHHH.....',
    'HHHHHH......',
    'HHHHHH......',
    'HHHHHh......',
    'HHHHHh......',
    'HHHHHh......',
    'HHHHHH......',
    'HHHHHH......',
    'HHHHHHH....H',
    'HHHHHHHH...H'
  ],
  back: [
    'HHHHHHHHHHHH',
    'HHHHHHHhhHHH',
    'HHHhhhhHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH'
  ]
};

const features = {
  front: {
    1: '..ssssssss..',
    4: '.wwe....eww.',
    5: '.wwe....eww.',
    6: '......s.....',
    7: '......s.....',
    8: '.s........s.',
    9: '.ssssssssss.',
    10: '..ssssssss..',
    11: '...ssssss...'
  },
  side: {
    2: '.......sssss',
    5: '......s.....',
    6: '......s.....',
    7: '......s.....',
    8: '......s.....',
    9: '......ssssss',
    10: '.......ssss.',
    11: '........sss.'
  }
};

function headPanels() {
  // Build the colored rectangles once. Each rectangle replaces a piece of the
  // head surface, so there are no overlapping layers fighting for depth.
  return Object.fromEntries(Object.entries(haircut).map(([name, rows]) => {
    const panels = [];
    let previous = [];
    for (let row = 0; row < SIZE; row++) {
      const colors = Array.from({ length: SIZE }, (_, column) => {
        const hair = rows[row]?.[column];
        if (hair && hair !== '.') return hair;
        const mark = features[name]?.[row]?.[column];
        return mark && mark !== '.' ? mark : 'S';
      });
      const current = [];
      for (let left = 0; left < SIZE;) {
        const color = colors[left];
        let right = left + 1;
        while (colors[right] === color) right++;
        let panel = previous.find(p => p.left === left && p.right === right && p.color === color);
        if (panel) {
          panel.bottom = row + 1;
        } else {
          panel = { left, right, top: row, bottom: row + 1, color };
          panels.push(panel);
        }
        current.push(panel);
        left = right;
      }
      previous = current;
    }
    return [name, panels];
  }));
}

const panels = headPanels();
const rgb = hex => [1, 3, 5].map(i => Math.min(1, Number.parseInt(hex.slice(i, i + 2), 16) / 235));
const eyeColors = { w: rgb(FOREST_HUMANOID_EYE_WHITE), e: rgb(FOREST_HUMANOID_PUPIL) };

function headColors(profile) {
  return {
    H: rgb(profile.hair), h: rgb(profile.hairHighlight), S: rgb(profile.skin), s: rgb(profile.skinShadow),
    ...eyeColors,
    cap: profile.headwear && [profile.outline, profile.headwearShadow, profile.headwear, profile.headwearHighlight].map(rgb)
  };
}

const defaultColors = headColors(FOREST_HUMANOID_PROFILES.player);

export function paintCliffAvatarHead(mesh, forward, height, at, heading, profile) {
  const colors = profile ? headColors(profile) : defaultColors;
  const point = (depth, side, y) => at(forward + depth, side, height + y);
  const surface = (name, locate, reverse = false) => {
    for (const { left, right, top, bottom, color } of panels[name]) {
      const corners = [locate(right, bottom), locate(left, bottom), locate(left, top), locate(right, top)];
      mesh.quad(...(reverse ? corners.reverse() : corners), colors[color]);
    }
  };
  const y = row => HEIGHT * (1 - row / SIZE);
  const side = column => HALF_WIDTH * (2 * column / SIZE - 1);
  const depth = column => HALF_DEPTH * (2 * column / SIZE - 1);
  surface('front', (column, row) => point(HALF_DEPTH, side(column), y(row)));
  surface('back', (column, row) => point(-HALF_DEPTH, -side(column), y(row)));
  surface('side', (column, row) => point(depth(column), HALF_WIDTH, y(row)), true);
  surface('side', (column, row) => point(depth(column), -HALF_WIDTH, y(row)));

  const lid = y => [
    point(-HALF_DEPTH, -HALF_WIDTH, y), point(-HALF_DEPTH, HALF_WIDTH, y),
    point(HALF_DEPTH, HALF_WIDTH, y), point(HALF_DEPTH, -HALF_WIDTH, y)
  ];
  mesh.quad(...lid(HEIGHT), colors.H);
  mesh.quad(...lid(0).reverse(), colors.s);

  if (profile?.id === 'visitor') {
    const [outline, shade, cloth, highlight] = colors.cap;
    // The hood folds down around the gray hair and tapers toward the back.
    mesh.box(point(-5.1, 0, 1), 1.65, 10.8, 6.7, shade, heading);
    for (const side of [-6.05, 6.05]) {
      mesh.box(point(-1.8, side, 4.2), 4.9, 7.8, .8, shade, heading);
    }
    mesh.box(point(-.3, 0, 11), 6.45, 1.4, 7, outline, heading);
    mesh.box(point(-1, 0, 12.4), 5.95, 2.9, 6.6, cloth, heading);
    mesh.box(point(-2.35, 0, 15.3), 4.35, 1.6, 5.35, cloth, heading);
    mesh.box(point(-3.7, -1.7, 16.9), 2.2, .35, 2.6, highlight, heading);
  } else if (colors.cap) {
    const [outline, band, crown] = colors.cap;
    // The cap's dark rim and stepped orange crown follow the standing sprite.
    const rimDepth = 6.25, rimWidth = 7, rimY = 11.1;
    mesh.box(point(0, 0, rimY), rimDepth, 1.05, rimWidth, outline, heading);
    mesh.quad(point(-rimDepth, -rimWidth, rimY), point(rimDepth, -rimWidth, rimY),
      point(rimDepth, rimWidth, rimY), point(-rimDepth, rimWidth, rimY), outline);
    mesh.box(point(0, 0, 12.15), 6.2, 1.65, 6.9, band, heading);
    mesh.box(point(0, 0, 13.8), 5.55, 2.55, 6.1, crown, heading);
    mesh.box(point(0, 0, 16.35), 4.65, 1.15, 5, crown, heading);
  }
}
