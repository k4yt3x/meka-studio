import { describe, expect, it } from 'vitest';
import {
  evenMargins,
  fitMedia,
  MEDIA_ZOOM_STEP,
  pointerGesture,
  updateMediaView,
  wheelZoom,
  type Margins,
  type MediaView,
  type Size,
} from './media-viewport';

const large: Size = { width: 3000, height: 2000 };
const start = (
  image = large,
  viewport = { width: 1000, height: 700 },
  margins = evenMargins(),
): MediaView =>
  updateMediaView(
    { viewport, margins, scale: 1, offset: { x: 0, y: 0 }, fitting: true },
    { type: 'fit' },
    image,
  );
/** Room kept for a row of controls over the top edge and one over the bottom. */
const under: Margins = { top: 72, right: 16, bottom: 84, left: 16 };

describe('media viewport', () => {
  it('fits both dimensions, centers the result, and leaves a small viewing gutter', () => {
    const view = start();
    expect(view.scale).toBeCloseTo(968 / 3000);
    expect(view.offset.x).toBeCloseTo(16);
    expect(view.offset.y).toBeCloseTo((700 - 2000 * view.scale) / 2);
    expect(view.offset.y + 2000 * view.scale).toBeLessThan(700);
  });

  it('fits tall and wide diagrams and keeps a small diagram at its natural size', () => {
    expect(fitMedia({ width: 200, height: 200 }, { width: 1000, height: 700 })).toBe(1);
    expect(fitMedia({ width: 8000, height: 100 }, { width: 400, height: 700 })).toBeCloseTo(
      368 / 8000,
    );
    expect(fitMedia({ width: 100, height: 8000 }, { width: 400, height: 700 })).toBeCloseTo(
      668 / 8000,
    );
  });

  it('zooms around the requested point rather than jumping to the diagram corner', () => {
    const before = start();
    const point = { x: 350, y: 250 };
    const after = updateMediaView(before, { type: 'zoom', factor: 2, point }, large);
    expect((point.x - after.offset.x) / after.scale).toBeCloseTo(
      (point.x - before.offset.x) / before.scale,
    );
    expect((point.y - after.offset.y) / after.scale).toBeCloseTo(
      (point.y - before.offset.y) / before.scale,
    );
  });

  it('combines pinch scaling and midpoint movement without losing the anchor', () => {
    const before = start();
    const from = { x: 500, y: 350 },
      to = { x: 540, y: 380 };
    const after = updateMediaView(before, { type: 'gesture', from, to, factor: 2 }, large);
    expect((to.x - after.offset.x) / after.scale).toBeCloseTo(
      (from.x - before.offset.x) / before.scale,
    );
    expect((to.y - after.offset.y) / after.scale).toBeCloseTo(
      (from.y - before.offset.y) / before.scale,
    );
  });

  it('bounds panning so every edge remains reachable and the diagram cannot be lost', () => {
    const zoomed = updateMediaView(start(), { type: 'actual' }, large);
    const topLeft = updateMediaView(
      zoomed,
      { type: 'pan', delta: { x: 100000, y: 100000 } },
      large,
    );
    expect(topLeft.offset).toEqual({ x: 16, y: 16 });
    const bottomRight = updateMediaView(
      zoomed,
      { type: 'pan', delta: { x: -100000, y: -100000 } },
      large,
    );
    expect(bottomRight.offset).toEqual({ x: 1000 - 3000 - 16, y: 700 - 2000 - 16 });
  });

  it('keeps fit mode responsive and preserves the viewed center when resizing a zoomed view', () => {
    const viewport = { width: 500, height: 500 };
    const margins = evenMargins();
    const fitted = updateMediaView(start(), { type: 'resize', viewport, margins }, large);
    expect(fitted.scale).toBeCloseTo(468 / 3000);
    expect(fitted.fitting).toBe(true);
    const zoomed = updateMediaView(start(), { type: 'actual' }, large);
    const resized = updateMediaView(zoomed, { type: 'resize', viewport, margins }, large);
    expect(resized.scale).toBe(1);
    expect((250 - resized.offset.x) / resized.scale).toBeCloseTo(
      (500 - zoomed.offset.x) / zoomed.scale,
    );
    expect((250 - resized.offset.y) / resized.scale).toBeCloseTo(
      (350 - zoomed.offset.y) / zoomed.scale,
    );
  });

  it('limits zoom between fitting the whole diagram and 400%, and resets after panning', () => {
    const before = start();
    expect(updateMediaView(before, { type: 'zoom', factor: 0.0001 }, large).scale).toBe(
      before.scale,
    );
    const zoomed = updateMediaView(before, { type: 'zoom', factor: 10000 }, large);
    expect(zoomed.scale).toBe(4);
    expect(updateMediaView(zoomed, { type: 'fit' }, large)).toEqual(before);
  });

  it('zooms a mouse wheel notch by one step and a pinch smoothly', () => {
    for (const notch of [48, 100, 120])
      expect([wheelZoom(-notch), wheelZoom(notch)]).toEqual([MEDIA_ZOOM_STEP, 1 / MEDIA_ZOOM_STEP]);
    expect(wheelZoom(-5)).toBeCloseTo(Math.exp(0.05));
    expect(wheelZoom(5) * wheelZoom(-5)).toBeCloseTo(1);
  });

  it('fits between the controls over the edges, in the middle of the room they leave', () => {
    const view = start(large, { width: 1000, height: 700 }, under);
    // The height left, 700 - 72 - 84, is what bounds it, not the width.
    expect(view.scale).toBeCloseTo(544 / 2000);
    expect(view.offset.y).toBeCloseTo(72);
    expect(view.offset.y + 2000 * view.scale).toBeCloseTo(700 - 84);
    expect(view.offset.x).toBeCloseTo((1000 - 3000 * view.scale) / 2);
    // One smaller than the room keeps its size, in the room's middle, not the viewport's.
    const small = { width: 200, height: 100 };
    const fitted = start(small, { width: 1000, height: 700 }, under);
    expect(fitted.scale).toBe(1);
    expect(fitted.offset).toEqual({ x: 400, y: 72 + (544 - 100) / 2 });
    // The zoom buttons, which name no point, zoom about that middle, and leave it there.
    const zoomed = updateMediaView(fitted, { type: 'zoom', factor: 2 }, small);
    expect(zoomed.offset).toEqual({ x: 300, y: 72 + (544 - 200) / 2 });
    const closer = updateMediaView(view, { type: 'zoom', factor: 2 }, large);
    const middle = 72 + 544 / 2;
    expect((middle - closer.offset.y) / closer.scale).toBeCloseTo(
      (middle - view.offset.y) / view.scale,
    );
  });

  it('lets an image larger than the room go under the controls, and every edge come clear', () => {
    const zoomed = updateMediaView(
      start(large, { width: 1000, height: 700 }, under),
      { type: 'actual' },
      large,
    );
    const first = updateMediaView(zoomed, { type: 'pan', delta: { x: 1e6, y: 1e6 } }, large);
    expect(first.offset).toEqual({ x: 16, y: 72 });
    const end = updateMediaView(zoomed, { type: 'pan', delta: { x: -1e6, y: -1e6 } }, large);
    expect(end.offset).toEqual({ x: 1000 - 3000 - 16, y: 700 - 2000 - 84 });
    // Between the two it is wherever it was moved, the controls over it.
    const moved = updateMediaView(first, { type: 'pan', delta: { x: -500, y: -300 } }, large);
    expect(moved.offset).toEqual({ x: -484, y: -228 });
  });

  it('fits anew as the controls over it take more room or less', () => {
    const before = start(large, { width: 1000, height: 700 }, under);
    const viewport = { width: 1000, height: 700 };
    expect(
      updateMediaView(before, { type: 'resize', viewport, margins: { ...under } }, large),
    ).toBe(before);
    const taller = { ...under, top: 120 };
    const after = updateMediaView(before, { type: 'resize', viewport, margins: taller }, large);
    expect(after.scale).toBeCloseTo(496 / 2000);
    expect(after.offset.y).toBeCloseTo(120);
    expect(after.fitting).toBe(true);
  });

  it('fits what is drawn from shapes by enlarging it too, and lets it back to its own size', () => {
    const diagram = { width: 400, height: 100, scalable: true };
    const viewport = { width: 1000, height: 700 };
    const view = start(diagram, viewport, under);
    // The width left, 1000 - 32, bounds it: 242%, where a picture of that size stays at 100%.
    expect(view.scale).toBeCloseTo(968 / 400);
    expect(view.offset.x).toBeCloseTo(16);
    expect(fitMedia({ width: 400, height: 100 }, viewport, under)).toBe(1);
    // Never past the most anything is enlarged.
    expect(fitMedia({ width: 40, height: 10, scalable: true }, viewport, under)).toBe(4);
    const actual = updateMediaView(view, { type: 'actual' }, diagram);
    expect(actual.scale).toBe(1);
    expect(actual.fitting).toBe(false);
    // Its own size is the least, not the fit, which is larger.
    expect(updateMediaView(actual, { type: 'zoom', factor: 0.5 }, diagram)).toBe(actual);
    expect(updateMediaView(actual, { type: 'fit' }, diagram)).toEqual(view);
  });

  it('keeps automatic fitting when a gesture cannot move or shrink the fitted image', () => {
    const before = start();
    expect(updateMediaView(before, { type: 'zoom', factor: 0.8 }, large)).toBe(before);
    expect(
      updateMediaView(
        before,
        { type: 'gesture', from: { x: 200, y: 200 }, to: { x: 220, y: 220 }, factor: 1 },
        large,
      ),
    ).toBe(before);
  });
});

it('handles single pointers, pinch midpoints, and overlapping fingers without division by zero', () => {
  expect(pointerGesture([])).toBeUndefined();
  expect(pointerGesture([{ x: 10, y: 20 }])).toEqual({ center: { x: 10, y: 20 }, distance: 0 });
  expect(
    pointerGesture([
      { x: 0, y: 0 },
      { x: 6, y: 8 },
    ]),
  ).toEqual({ center: { x: 3, y: 4 }, distance: 10 });
  expect(
    pointerGesture([
      { x: 10, y: 20 },
      { x: 10, y: 20 },
    ])?.distance,
  ).toBe(0);
});
