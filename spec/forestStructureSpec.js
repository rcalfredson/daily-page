import { coveringCorners, coveringEdges, editStructure, insideCovering } from '../public/js/forest-structure.js';

describe('unsettled forest structure geometry', () => {
  const clear = () => true;
  const occupied = ({ x, y, radius }) => Math.hypot(x - 30, y - 30) > 10 + radius;
  const add = (state, id, x, y, height = 48, land = clear) =>
    editStructure(state, { action: 'post', id, x, y, height }, land);
  const roof = (state, id, ids, land = clear) =>
    editStructure(state, { action: 'covering', id, attachments: ids.map(pieceId => ({ pieceId, point: 'top' })) }, land);
  let state;

  beforeEach(() => {
    state = { pieces: [], timber: 120, revision: 0 };
    state = add(state, 'a', 0, 0);
    state = add(state, 'b', 70, 10, 84);
    state = add(state, 'c', 8, 65, 66);
  });

  it('derives a sloped, off-axis surface from the saved references', () => {
    const result = roof(state, 'roof', ['a', 'b', 'c']);
    const corners = coveringCorners(result.pieces, result.pieces.at(-1));
    expect(corners).toEqual([{ x: 0, y: 0, z: 48 }, { x: 70, y: 10, z: 84 }, { x: 8, y: 65, z: 66 }]);
    expect(insideCovering({ x: 30, y: 30 }, corners)).toBeTrue();
    expect(insideCovering({ x: 30, y: 30 }, [...corners].reverse())).toBeTrue();
  });

  it('allows an adjoining covering, rejects overlap, and clears the whole footprint', () => {
    expect(roof(state, 'blocked', ['a', 'b', 'c'], occupied).problem).toContain('clear trees');
    state = add(state, 'd', 74, 80);
    state = roof(state, 'first', ['a', 'b', 'c']);
    const result = roof(state, 'second', ['d', 'b', 'c']);
    expect(result.pieces.length).toBe(6);
    expect(roof(result, 'overlap', ['b', 'a', 'c']).problem).toContain('overlap');
  });

  it('refuses a near-zero-width span or an interior post', () => {
    const aligned = add(state, 'line', 110, 17);
    expect(roof(aligned, 'sliver', ['a', 'b', 'line']).problem).toContain('Spread');
    const withPost = add(state, 'interior', 30, 30);
    expect(roof(withPost, 'interrupted', ['a', 'b', 'c']).problem).toContain('another post');
  });

  it('identifies the overlong edge between the first and third corners', () => {
    let wide = { pieces: [], timber: 120, revision: 0 };
    wide = add(wide, 'a', 223, 68, 66);
    wide = add(wide, 'b', 295, 36, 84);
    wide = add(wide, 'c', 384, 69, 66);
    const covering = { attachments: ['a', 'b', 'c'].map(pieceId => ({ pieceId, point: 'top' })) };
    const corners = coveringCorners(wide.pieces, covering);
    expect(coveringEdges(corners.slice(0, 2)).length).toBe(1);
    expect(coveringEdges(corners).map(edge => edge.limit)).toEqual([null, null, 'long']);
    expect(roof(wide, 'roof', ['a', 'b', 'c']).problem).toContain('Corners 1 and 3 are too far apart');
    expect(coveringEdges(corners, 200).every(edge => edge.limit === null)).toBeTrue();
    expect(editStructure(wide, { action: 'covering', id: 'roomier', ...covering }, clear, 200).pieces.at(-1).kind)
      .toBe('covering');
  });

  it('moves a shared post and both attached coverings in a single revision', () => {
    state = add(state, 'd', 74, 80);
    const built = roof(roof(state, 'first', ['a', 'b', 'c']), 'second', ['d', 'b', 'c']);
    const move = { action: 'move', id: 'b', x: 89, y: 5, height: 66 };
    const moved = editStructure(built, move, clear);
    expect(moved.timber).toBe(built.timber);
    expect(moved.revision).toBe(built.revision + 1);
    expect(moved.pieces[1]).toEqual({ id: 'b', kind: 'post', footing: { x: 89, y: 5, z: 0 }, height: 66, cost: 2 });
    for (const covering of built.pieces.slice(-2)) {
      expect(moved.pieces.find(piece => piece.id === covering.id)).toEqual(covering);
      expect(coveringCorners(moved.pieces, covering)).toContain({ x: 89, y: 5, z: 66 });
    }
    expect(editStructure(moved, { action: 'pack', id: 'b' }, clear).problem).toContain('attached coverings');
  });

  it('rejects a move when the changed covering exceeds its span, overlaps, or hits an obstruction', () => {
    state = add(state, 'd', 74, 80);
    const built = roof(roof(state, 'first', ['a', 'b', 'c']), 'second', ['d', 'b', 'c']);
    const before = globalThis.structuredClone(built);
    const move = (id, x, y, land = clear) => editStructure(built, { action: 'move', id, x, y, height: 66 }, land);
    expect(move('a', -150, -20).problem).toContain('too far apart');
    expect(move('a', 90, 58).problem).toContain('overlap');
    expect(move('a', -20, -15, occupied).problem).toContain('clear trees');
    expect(built).toEqual(before);
  });
});
