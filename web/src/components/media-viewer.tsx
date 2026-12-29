import {
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from 'react';
import { Download, Minus, Plus, Scan } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import {
  evenMargins,
  fitMedia,
  MAX_MEDIA_ZOOM,
  MEDIA_GUTTER,
  MEDIA_ZOOM_STEP,
  pointerGesture,
  updateMediaView,
  wheelZoom,
  type MediaView,
  type Point,
  type Size,
} from './media-viewport';

/** How far a pointer may move, in pixels, and still have pressed rather than dragged. */
const PRESS_SLACK = 4;

export interface MediaImage {
  url: string;
  title: string;
  size: Size;
  /** Whether it is drawn from shapes, and so fits the window by growing too: see `Viewed`. */
  scalable?: boolean | undefined;
}

/**
 * An image or a diagram in full: over the whole window, dimmed and out of focus behind it, with
 * its name, if it has one, and its controls floating at the window's edges. The image has the
 * window to itself, and pressing beside it closes it.
 */
export function MediaDialog({
  image,
  kind,
  name,
  status,
  download,
  ...props
}: {
  image?: MediaImage | undefined;
  kind: 'diagram' | 'image';
  /** What it is called, shown over it: the name of an image that has one. */
  name?: string | undefined;
  status?: string;
  download?: string | undefined;
} & Pick<ComponentProps<typeof Dialog>, 'open' | 'onOpenChange' | 'onCloseAutoFocus'>) {
  const close = () => props.onOpenChange(false);
  return (
    <Dialog
      {...props}
      title={name ?? (kind === 'diagram' ? 'Diagram' : 'Image')}
      titleHidden={!name}
      className="media-dialog"
      onOpenAutoFocus={(event) => {
        const canvas =
          event.target instanceof HTMLElement
            ? event.target.querySelector<HTMLElement>('.media-canvas')
            : null;
        if (canvas) {
          event.preventDefault();
          canvas.focus({ preventScroll: true });
        }
      }}
      headerActions={
        image && download ? (
          <Button asChild variant="ghost" size="icon">
            <a
              href={image.url}
              download={download}
              aria-label="Download image"
              title="Download image"
            >
              <Download size={18} />
            </a>
          </Button>
        ) : undefined
      }
    >
      {image ? (
        <MediaViewer key={image.url} {...image} kind={kind} onClose={close} />
      ) : (
        <div
          className="media-viewer"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <p className="media-viewer-status" role="status">
            {status ?? 'Loading image…'}
          </p>
        </div>
      )}
    </Dialog>
  );
}

function MediaViewer({
  url,
  title,
  size,
  scalable,
  kind,
  onClose,
}: MediaImage & { kind: 'diagram' | 'image'; onClose: () => void }) {
  const viewed = useMemo(() => ({ ...size, scalable }), [size, scalable]);
  const canvas = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  /** Where the one pointer down went down, beside the image or on it, until it moves. */
  const press = useRef<{ at: Point; beside: boolean }>(undefined);
  const instructions = useId();
  const [dragging, setDragging] = useState(false);
  const [view, dispatch] = useReducer(
    (state: MediaView, action: Parameters<typeof updateMediaView>[1]) =>
      updateMediaView(state, action, viewed),
    {
      viewport: { width: 0, height: 0 },
      margins: evenMargins(),
      scale: 1,
      offset: { x: 0, y: 0 },
      fitting: true,
    },
  );
  const fit = fitMedia(viewed, view.viewport, view.margins);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const active = pointers.current;
    const clear = () => {
      const captured = [...active.keys()];
      active.clear();
      for (const id of captured)
        if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
      setDragging(false);
    };
    // The image keeps clear of what floats over the window's edges: its name and buttons at the
    // top, as the dialog heads it, and the zoom controls at the bottom.
    const heading = element.closest('.media-dialog')?.querySelector('.dialog-heading');
    const observer = new ResizeObserver(() => {
      clear();
      const frame = element.getBoundingClientRect();
      const above = heading?.getBoundingClientRect();
      const below = toolbar.current?.getBoundingClientRect();
      dispatch({
        type: 'resize',
        viewport: { width: element.clientWidth, height: element.clientHeight },
        margins: {
          ...evenMargins(),
          top: MEDIA_GUTTER + (above ? Math.max(0, above.bottom - frame.top) : 0),
          bottom: MEDIA_GUTTER + (below ? Math.max(0, frame.bottom - below.top) : 0),
        },
      });
    });
    observer.observe(element);
    if (heading) observer.observe(heading);
    if (toolbar.current) observer.observe(toolbar.current);
    const wheel = (event: WheelEvent) => {
      if (!event.cancelable) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        dispatch({
          type: 'zoom',
          factor: wheelZoom(event.deltaY * unit),
          point: {
            x: event.clientX - rect.left - element.clientLeft,
            y: event.clientY - rect.top - element.clientTop,
          },
        });
      } else {
        dispatch({
          type: 'pan',
          delta: {
            x: -(event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * unit,
            y: event.shiftKey && !event.deltaX ? 0 : -event.deltaY * unit,
          },
        });
      }
    };
    // React's delegated wheel listener is passive; cancel only gestures on this canvas.
    element.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('blur', clear);
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
      window.removeEventListener('blur', clear);
      active.clear();
    };
  }, []);

  function point(event: PointerEvent<HTMLDivElement>): Point {
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    return {
      x: event.clientX - rect.left - element.clientLeft,
      y: event.clientY - rect.top - element.clientTop,
    };
  }
  function endPointer(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(pointers.current.size > 0);
    press.current = undefined;
  }

  return (
    <div className="media-viewer">
      <div
        ref={toolbar}
        className="media-toolbar"
        role="group"
        aria-label={`${kind === 'diagram' ? 'Diagram' : 'Image'} zoom controls`}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom out"
          title="Zoom out (−)"
          disabled={view.scale <= Math.min(1, fit) + 0.000001}
          onClick={() => dispatch({ type: 'zoom', factor: 1 / MEDIA_ZOOM_STEP })}
        >
          <Minus size={18} />
        </Button>
        <span className="media-zoom-level">{Math.round(view.scale * 100)}%</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom in"
          title="Zoom in (+)"
          disabled={view.scale >= MAX_MEDIA_ZOOM}
          onClick={() => dispatch({ type: 'zoom', factor: MEDIA_ZOOM_STEP })}
        >
          <Plus size={18} />
        </Button>
        <Button
          variant="ghost"
          aria-label={`Fit ${kind}`}
          title={`Fit ${kind} (0)`}
          aria-pressed={view.fitting}
          onClick={() => dispatch({ type: 'fit' })}
        >
          <Scan size={16} /> Fit
        </Button>
        <Button
          variant="ghost"
          aria-label="Actual size"
          title="Actual size (1)"
          onClick={() => dispatch({ type: 'actual' })}
        >
          100%
        </Button>
      </div>
      <p className="sr-only" id={instructions}>
        Drag or scroll to pan. Pinch or Ctrl+scroll to zoom. Use plus and minus to zoom, arrow keys
        to pan, 0 to fit, and 1 for actual size. Press beside the {kind} to close it.
      </p>
      <div
        ref={canvas}
        className="media-canvas"
        role="group"
        aria-label={`Expanded ${kind}`}
        aria-describedby={instructions}
        tabIndex={0}
        data-dragging={dragging}
        data-pannable={view.scale > fit + 0.000001}
        onPointerDown={(event) => {
          if (event.button !== 0 || pointers.current.size >= 2) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          const at = point(event);
          // Captured, the pointer's later events are the canvas's own, wherever it went down.
          press.current = pointers.current.size
            ? undefined
            : { at, beside: event.target === event.currentTarget };
          pointers.current.set(event.pointerId, at);
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (!pointers.current.has(event.pointerId)) return;
          const before = pointerGesture(pointers.current.values())!;
          const to = point(event);
          if (
            press.current &&
            Math.hypot(to.x - press.current.at.x, to.y - press.current.at.y) > PRESS_SLACK
          )
            press.current = undefined;
          pointers.current.set(event.pointerId, to);
          const after = pointerGesture(pointers.current.values())!;
          dispatch({
            type: 'gesture',
            from: before.center,
            to: after.center,
            factor: before.distance > 0 ? after.distance / before.distance : 1,
          });
        }}
        onPointerUp={(event) => {
          const pressed = press.current;
          endPointer(event);
          // A press beside the image, not a drag from there, puts it away.
          if (pressed?.beside) onClose();
        }}
        onPointerCancel={endPointer}
        onLostPointerCapture={endPointer}
        onKeyDown={(event) => {
          if (
            event.target !== event.currentTarget ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          )
            return;
          const step = event.shiftKey ? 240 : 60;
          switch (event.key) {
            case '+':
            case '=':
              dispatch({ type: 'zoom', factor: MEDIA_ZOOM_STEP });
              break;
            case '-':
            case '_':
              dispatch({ type: 'zoom', factor: 1 / MEDIA_ZOOM_STEP });
              break;
            case '0':
            case 'Home':
              dispatch({ type: 'fit' });
              break;
            case '1':
              dispatch({ type: 'actual' });
              break;
            case 'ArrowLeft':
              dispatch({ type: 'pan', delta: { x: step, y: 0 } });
              break;
            case 'ArrowRight':
              dispatch({ type: 'pan', delta: { x: -step, y: 0 } });
              break;
            case 'ArrowUp':
              dispatch({ type: 'pan', delta: { x: 0, y: step } });
              break;
            case 'ArrowDown':
              dispatch({ type: 'pan', delta: { x: 0, y: -step } });
              break;
            default:
              return;
          }
          event.preventDefault();
        }}
      >
        <img
          src={url}
          alt={title}
          draggable={false}
          data-kind={kind}
          style={{
            width: size.width * view.scale,
            height: size.height * view.scale,
            transform: `translate(${view.offset.x}px, ${view.offset.y}px)`,
            visibility: view.viewport.width && view.viewport.height ? 'visible' : 'hidden',
          }}
        />
      </div>
    </div>
  );
}
