import { createContext, useContext, useState, type SyntheticEvent } from 'react';
import { useBlobUrl } from './blob-url';
import type { Size } from './media-viewport';

/** An image to open in full. */
export interface OpenImage {
  blob: Blob;
  size: Size;
  title: string;
  /** Its name, where it has one, which then heads it in full. */
  name?: string;
  /** The name it downloads under, where it is a file's; else one for the kind of image it is. */
  download?: string;
  trigger: HTMLElement;
}
export const ImageViewerContext = createContext<((image: OpenImage) => void) | undefined>(
  undefined,
);

/** What opens an image in full, from the conversation or the new conversation it is part of. */
export function useImageViewer() {
  const open = useContext(ImageViewerContext);
  if (!open) throw new Error('Image previews require ImageViewerProvider.');
  return open;
}

/**
 * What the browser made of each picture it drew, by its blob: its size, or that it draws nothing
 * of it. One drawn again, as a reply's is when its turn ends, then takes its room at once.
 */
const drawn = new WeakMap<Blob, Size | 'undrawn'>();

/**
 * The picture `blob` holds, as the browser draws it: its address, while one is held, what its
 * `<img>` takes, its size once it has drawn, which opening it in full needs, and whether it is of
 * a format the browser does not draw, as some that Meka converts are.
 */
export function usePicture(blob: Blob) {
  const url = useBlobUrl(blob);
  const [found, setFound] = useState<{ blob: Blob; as: Size | 'undrawn' }>();
  const as = found?.blob === blob ? found.as : drawn.get(blob);
  const find = (as: Size | 'undrawn') => {
    drawn.set(blob, as);
    setFound({ blob, as });
  };
  return {
    url,
    size: typeof as === 'object' ? as : undefined,
    undrawn: blob.type === 'application/octet-stream' || as === 'undrawn',
    picture: {
      src: url,
      onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
        const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
        find(width > 0 && height > 0 ? { width, height } : 'undrawn');
      },
      onError: () => find('undrawn'),
    },
  };
}
