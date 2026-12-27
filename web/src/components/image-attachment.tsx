import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { imageBlob, retryUnsavedImage } from './image-fetch';
import { Image as ImageIcon } from 'lucide-react';
import { useConnection, useSettings } from '../connections/context';
import type { ImageAttachment } from '../session/controller';
import { ErrorNotice } from './common';
import { useBlobUrl } from './blob-url';
import { MediaDialog } from './media-viewer';
import type { Size } from './media-viewport';
import { imageFilename, inputImageBlob } from './image-input';
import { Button } from './ui/button';

interface OpenImage {
  blob: Blob;
  size: Size;
  title: string;
  /** Its name, where it has one, which then heads it in full. */
  name?: string;
  trigger: HTMLElement;
}
const ImageViewerContext = createContext<((image: OpenImage) => void) | undefined>(undefined);

/** Own the open image above message rows so snapshot reconciliation does not close it. */
export function ImageViewerProvider({
  children,
  onReturnFocus,
}: {
  children: ReactNode;
  onReturnFocus: () => void;
}) {
  const [selected, setSelected] = useState<OpenImage>();
  const trigger = useRef<HTMLElement>(null);
  const open = useCallback((image: OpenImage) => {
    trigger.current = image.trigger;
    setSelected(image);
  }, []);
  // The viewer retains its own URL while an optimistic thumbnail is replaced by saved history.
  const url = useBlobUrl(selected?.blob);
  return (
    <ImageViewerContext.Provider value={open}>
      {children}
      <MediaDialog
        kind="image"
        open={Boolean(selected)}
        onOpenChange={(value) => {
          if (!value) setSelected(undefined);
        }}
        image={selected && url ? { url, size: selected.size, title: selected.title } : undefined}
        name={selected?.name}
        download={selected ? imageFilename(selected.blob.type) : undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
          else onReturnFocus();
          trigger.current = null;
        }}
      />
    </ImageViewerContext.Provider>
  );
}

function ImagePreview({
  blob,
  title = 'Conversation attachment',
  label = 'View image',
}: {
  blob: Blob;
  title?: string;
  label?: string;
}) {
  const open = useImageViewer();
  const { url, size, undrawn, picture } = usePicture(blob);
  if (!url) return <p className="muted small">Loading image…</p>;
  if (undrawn)
    return (
      <div className="attachment-unavailable">
        <p className="muted">Image preview unavailable for this format.</p>
        <Button asChild variant="ghost" size="sm">
          <a href={url} download={imageFilename(blob.type)}>
            Download image
          </a>
        </Button>
      </div>
    );
  return (
    <button
      type="button"
      className="attachment"
      aria-label={label}
      disabled={!size}
      onClick={(event) => {
        if (size) open({ blob, size, title, trigger: event.currentTarget });
      }}
    >
      <img {...picture} alt={title} loading="lazy" />
    </button>
  );
}

/** What opens an image in full, from the conversation or the new conversation it is part of. */
function useImageViewer() {
  const open = useContext(ImageViewerContext);
  if (!open) throw new Error('Image previews require ImageViewerProvider.');
  return open;
}

/**
 * The picture `blob` holds, as the browser draws it: its address, while one is held, what its
 * `<img>` takes, its size once it has drawn, which opening it in full needs, and whether it is of
 * a format the browser does not draw, as some that Meka converts are.
 */
function usePicture(blob: Blob) {
  const url = useBlobUrl(blob);
  const [loaded, setLoaded] = useState<{ url: string; size: Size }>();
  const [failed, setFailed] = useState<string>();
  return {
    url,
    size: url && loaded?.url === url ? loaded.size : undefined,
    undrawn: blob.type === 'application/octet-stream' || (url !== undefined && failed === url),
    picture: {
      src: url,
      onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
        const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
        if (url && width > 0 && height > 0) setLoaded({ url, size: { width, height } });
        else setFailed(url);
      },
      onError: () => setFailed(url),
    },
  };
}

/** The bytes of an image attached here, as a picture; told by what they are, not what they say. */
function useInputImage(media_type: string, data: string) {
  // Decoded once per image, not per render: a new blob is a new URL, which reloads the picture,
  // and a sent message renders again with every token of the reply.
  return useMemo(() => {
    try {
      return { blob: inputImageBlob({ media_type, data }) };
    } catch {
      return { error: new Error('This image could not be decoded for preview.') };
    }
  }, [media_type, data]);
}

export function InlineAttachment({
  image,
  index,
}: {
  image: { media_type: string; data: string };
  index: number;
}) {
  const decoded = useInputImage(image.media_type, image.data);
  return decoded.blob ? (
    <ImagePreview
      blob={decoded.blob}
      title={`Submitted image ${index + 1}`}
      label={`View image ${index + 1}`}
    />
  ) : (
    <ErrorNotice error={decoded.error} />
  );
}

export function Attachment({
  sessionId,
  hash,
  live = false,
}: {
  sessionId: string;
  hash?: string | null | undefined;
  /** Whether a running turn returned it, whose results may not be saved yet. */
  live?: boolean;
}) {
  const { dataSaver } = useSettings();
  // A device saving data loads a conversation's pictures when they are tapped.
  const [asked, setAsked] = useState(false);
  const image = useSavedImage(sessionId, hash, { read: !dataSaver || asked, live });
  if (!image.data && image.error) return <ErrorNotice error={image.error} />;
  if (!image.data && hash && dataSaver && !asked)
    return (
      <Button variant="secondary" size="sm" onClick={() => setAsked(true)}>
        <ImageIcon size={14} aria-hidden="true" />
        Show image
      </Button>
    );
  if (!image.data)
    return (
      <p className="muted small">{hash ? 'Loading image…' : 'Image bytes are unavailable.'}</p>
    );
  return <ImagePreview blob={image.data} />;
}

/** The image the session `sessionId` holds under `hash`, read once `read` says to. */
function useSavedImage(
  sessionId: string | undefined,
  hash: string | null | undefined,
  { read, live = false }: { read: boolean; live?: boolean },
) {
  const { api, connection } = useConnection();
  return useQuery({
    queryKey: [connection?.id, connection?.authority, 'attachment', sessionId, hash],
    queryFn: ({ signal }) => {
      if (!api || !sessionId || !hash) throw new Error('This image is unavailable.');
      return imageBlob(api, sessionId, hash, signal);
    },
    enabled: Boolean(api && sessionId && hash) && read,
    // Failed reads recover with the connection; immutable images need no refetch.
    staleTime: (query) => (query.state.data ? 'static' : Infinity),
    gcTime: 0,
    retry: live && retryUnsavedImage,
    retryDelay: (failures) => 250 * 2 ** failures,
  });
}

/**
 * An image attached to the message being written, small: pressed, it opens in full. Its name
 * stands in where there is no picture to show: a format the browser does not draw, or one of the
 * session's that could not be read, or that a device saving data leaves unread.
 */
export function AttachmentThumbnail({
  image,
  sessionId,
}: {
  image: ImageAttachment;
  /** The session whose history holds an image named by its hash. */
  sessionId: string | undefined;
}) {
  return 'hash' in image ? (
    <SavedThumbnail name={image.name} sessionId={sessionId} hash={image.hash} />
  ) : (
    <InputThumbnail name={image.name} media_type={image.media_type} data={image.data} />
  );
}

function InputThumbnail({
  name,
  media_type,
  data,
}: {
  name: string;
  media_type: string;
  data: string;
}) {
  const { blob } = useInputImage(media_type, data);
  return blob ? <Thumbnail name={name} blob={blob} /> : <ThumbnailName name={name} />;
}

function SavedThumbnail({
  name,
  sessionId,
  hash,
}: {
  name: string;
  sessionId: string | undefined;
  hash: string;
}) {
  const { dataSaver } = useSettings();
  const image = useSavedImage(sessionId, hash, { read: !dataSaver });
  if (image.data) return <Thumbnail name={name} blob={image.data} />;
  return image.isFetching ? (
    <span className="attachment-thumbnail" role="img" aria-label={name} />
  ) : (
    <ThumbnailName name={name} />
  );
}

function Thumbnail({ name, blob }: { name: string; blob: Blob }) {
  const open = useImageViewer();
  const { size, undrawn, picture } = usePicture(blob);
  if (undrawn) return <ThumbnailName name={name} />;
  return (
    <button
      type="button"
      className="attachment-thumbnail"
      aria-label={`View ${name}`}
      title={name}
      disabled={!size}
      onClick={(event) => {
        if (size) open({ blob, size, title: name, name, trigger: event.currentTarget });
      }}
    >
      {picture.src && <img {...picture} alt="" />}
    </button>
  );
}

function ThumbnailName({ name }: { name: string }) {
  return (
    <span className="attachment-thumbnail-name" title={name}>
      {name}
    </span>
  );
}
