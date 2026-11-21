import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containerHeight, placeTiles, tileCss } from '../src/lib/masonry.ts';

test('places each tile in the shortest column', () => {
  // Square tiles in 2 columns alternate left/right.
  const { items } = placeTiles([1, 1, 1, 1], 2, 12, 76);
  assert.deepEqual(
    items.map((p) => p.col),
    [0, 1, 0, 1],
  );
  assert.deepEqual(
    items.map((p) => p.count),
    [0, 0, 1, 1],
  );
});

test('a tall tile pushes the next ones to the other column', () => {
  const { items } = placeTiles([0.5, 1, 1], 2, 12, 76);
  // col0 holds a 2-column-width-tall tile; both squares fit in col1 first.
  assert.deepEqual(
    items.map((p) => p.col),
    [0, 1, 1],
  );
});

test('appending never moves existing tiles', () => {
  const ratios = [0.75, 0.8, 0.667, 1, 0.75, 0.833, 0.75, 1];
  const before = placeTiles(ratios, 4, 16, 76).items;
  const after = placeTiles([...ratios, 0.8, 0.667, 1], 4, 16, 76).items;
  assert.deepEqual(after.slice(0, ratios.length), before);
});

test('emits cqw-based calc positions and a max() container height', () => {
  const layout = placeTiles([1, 1, 1], 2, 12, 76);
  const css = tileCss(layout.items[2]!, 2, 12, 76);
  assert.match(css.left, /^calc\(0 \* /);
  assert.match(css.top, /\* 1 \+ 88px\)$/);
  assert.match(containerHeight(layout, 76), /^max\(calc\(.+\), calc\(.+\)\)$/);
});
