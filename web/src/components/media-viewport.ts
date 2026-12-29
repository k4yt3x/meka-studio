export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
/** What is viewed, by its own size. */
export interface Viewed extends Size {
  /**
   * Whether it is drawn from shapes, as a diagram is, and so is as sharp enlarged: it fits the
   * room it has by growing too, where a picture made of pixels keeps to its own size.
   */
  scalable?: boolean | undefined;
}
/** The room kept clear at each edge of the viewport. */
export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface MediaView {
  viewport: Size;
  /**
   * What the image keeps clear of while it fits: a gutter, and the controls that float over the
   * viewport's edges. Larger than what is left, it may be moved under them, and out again.
   */
  margins: Margins;
  scale: number;
  offset: Point;
  fitting: boolean;
}
export type MediaAction =
  | { type: 'resize'; viewport: Size; margins: Margins }
  | { type: 'fit' }
  | { type: 'actual' }
  | { type: 'zoom'; factor: number; point?: Point }
  | { type: 'pan'; delta: Point }
  | { type: 'gesture'; from: Point; to: Point; factor: number };

export const MAX_MEDIA_ZOOM = 4;
/** The zoom buttons' and keys' step. */
export const MEDIA_ZOOM_STEP = 1.25;
/** The gutter between the image and the viewport's edges, or the controls over them. */
export const MEDIA_GUTTER = 16;
/** The gutter alone, at every edge. */
export const evenMargins = (): Margins => ({
  top: MEDIA_GUTTER,
  right: MEDIA_GUTTER,
  bottom: MEDIA_GUTTER,
  left: MEDIA_GUTTER,
});
/** The middle of the room the margins leave, where an image that fits sits. */
const middle = ({ viewport, margins }: Pick<MediaView, 'viewport' | 'margins'>): Point => ({
  x: (margins.left + viewport.width - margins.right) / 2,
  y: (margins.top + viewport.height - margins.bottom) / 2,
});

export function fitMedia(image: Viewed, viewport: Size, margins: Margins = evenMargins()) {
  if (!viewport.width || !viewport.height) return 1;
  return Math.min(
    image.scalable ? MAX_MEDIA_ZOOM : 1,
    Math.max(1, viewport.width - margins.left - margins.right) / image.width,
    Math.max(1, viewport.height - margins.top - margins.bottom) / image.height,
  );
}

/**
 * Scale for a Ctrl+wheel or trackpad pinch delta, in pixels. A pinch sends many small deltas and
 * zooms smoothly; a mouse wheel sends one large delta per notch, which takes one zoom step.
 */
export function wheelZoom(delta: number) {
  const step = Math.log(MEDIA_ZOOM_STEP);
  return Math.exp(Math.max(-step, Math.min(step, -delta * 0.01)));
}

function constrain(view: MediaView, image: Viewed): MediaView {
  const { viewport, margins } = view;
  const axis = (
    offset: number,
    content: number,
    available: number,
    before: number,
    after: number,
  ) =>
    content + before + after <= available
      ? before + (available - before - after - content) / 2
      : Math.max(available - content - after, Math.min(before, offset));
  return {
    ...view,
    offset: {
      x: axis(view.offset.x, image.width * view.scale, viewport.width, margins.left, margins.right),
      y: axis(
        view.offset.y,
        image.height * view.scale,
        viewport.height,
        margins.top,
        margins.bottom,
      ),
    },
  };
}

function transform(
  view: MediaView,
  image: Viewed,
  requestedScale: number,
  from: Point,
  to = from,
): MediaView {
  // No smaller than fits, nor than its own size where fitting enlarges it.
  const scale = Math.max(
    Math.min(1, fitMedia(image, view.viewport, view.margins)),
    Math.min(MAX_MEDIA_ZOOM, requestedScale),
  );
  const ratio = scale / view.scale;
  return constrain(
    {
      ...view,
      scale,
      fitting: false,
      // Keep the same diagram point under the cursor or moving pinch midpoint.
      offset: {
        x: to.x - (from.x - view.offset.x) * ratio,
        y: to.y - (from.y - view.offset.y) * ratio,
      },
    },
    image,
  );
}

export function updateMediaView(view: MediaView, action: MediaAction, image: Viewed): MediaView {
  switch (action.type) {
    case 'fit':
      return constrain(
        { ...view, scale: fitMedia(image, view.viewport, view.margins), fitting: true },
        image,
      );
    case 'actual':
      return transform(view, image, 1, middle(view));
    case 'zoom':
    case 'gesture': {
      const from = action.type === 'zoom' ? (action.point ?? middle(view)) : action.from;
      const next = transform(
        view,
        image,
        view.scale * action.factor,
        from,
        action.type === 'gesture' ? action.to : from,
      );
      // A gesture blocked by the fit bounds should not silently leave fit mode.
      return next.scale === view.scale &&
        next.offset.x === view.offset.x &&
        next.offset.y === view.offset.y
        ? view
        : next;
    }
    case 'pan':
      return constrain(
        {
          ...view,
          offset: {
            x: view.offset.x + action.delta.x,
            y: view.offset.y + action.delta.y,
          },
        },
        image,
      );
    case 'resize': {
      const same = (Object.keys(action.margins) as (keyof Margins)[]).every(
        (edge) => action.margins[edge] === view.margins[edge],
      );
      if (
        same &&
        action.viewport.width === view.viewport.width &&
        action.viewport.height === view.viewport.height
      )
        return view;
      const resized = { ...view, viewport: action.viewport, margins: action.margins };
      return view.fitting
        ? updateMediaView(resized, { type: 'fit' }, image)
        : transform(resized, image, view.scale, middle(view), middle(resized));
    }
  }
}

export function pointerGesture(points: Iterable<Point>) {
  const [first, second] = points;
  if (!first) return;
  return second
    ? {
        center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
        distance: Math.hypot(second.x - first.x, second.y - first.y),
      }
    : { center: first, distance: 0 };
}
