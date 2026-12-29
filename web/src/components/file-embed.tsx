import { useState, type CSSProperties, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Image as ImageIcon } from 'lucide-react';
import { gatewayKey, useConnection, useRuntime, useSettings } from '../connections/context';
import { basename, parent, previewKind, rawUrl } from '../files/paths';
import { fileNow, MAX_PICTURE_BYTES, RAW, readPicture } from '../files/picture';
import { useFolderWatch } from '../files/watch';
import { useImageViewer, usePicture } from './image-viewer';
import type { Size } from './media-viewport';
import { Button } from './ui/button';

interface Embedded {
  /** The file, by its absolute path. */
  path: string;
  /** What the text says of it, shown under it; empty for nothing. */
  caption: string;
  /** The link to the file, which stands in where the file cannot be shown in place. */
  link: ReactNode;
}

/**
 * A file where Markdown shows one, `![caption](path)`: a picture, sound or video in place, as
 * Files would show it, with its caption under it; any other file as the link to it. Nothing is
 * asked about a file that is none of the three, by its name.
 */
export function FileEmbed(props: Embedded) {
  const kind = previewKind(basename(props.path));
  if (kind === 'image') return <Picture {...props} />;
  if (kind === 'audio' || kind === 'video') return <Player {...props} kind={kind} />;
  return props.link;
}

/**
 * What shows in place, with the caption under it. Anything said beside the caption carries
 * `image-link-note`: it is no part of the text's words, which finding text in the conversation
 * goes by.
 */
function Frame({ caption, children }: { caption: string; children?: ReactNode }) {
  return (
    <span className="embed">
      {children}
      {caption && <span className="embed-caption">{caption}</span>}
    </span>
  );
}

/**
 * How long what was read of a file is kept past its last use: a reply drawn again at once, as one
 * is when its turn ends and it is read from the history, shows its files as they were.
 */
const KEPT_MS = 10_000;

/**
 * How the file `path` stands, asked once `read` and again whenever its folder changes, as an open
 * file is followed: one the agent writes again shows anew, and one not there yet shows once it
 * is. `gone` once it could not be asked about, which holds while it is asked about again.
 */
function useFileNow(path: string, read: boolean) {
  const runtime = useRuntime();
  const { account } = useConnection();
  const file = useQuery({
    queryKey: gatewayKey(account?.device_id, RAW, { path }),
    queryFn: ({ signal }) => fileNow(runtime.gateway, path, signal),
    enabled: Boolean(account) && read,
    gcTime: KEPT_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const { refetch } = file;
  useFolderWatch(read ? parent(path) : undefined, () => void refetch({ cancelRefetch: false }));
  return {
    now: file.error ? undefined : file.data,
    gone: Boolean(file.error) || (!file.data && file.errorUpdatedAt > 0),
  };
}

function Picture({ path, caption, link }: Embedded) {
  const runtime = useRuntime();
  const { account } = useConnection();
  const { dataSaver } = useSettings();
  // A device saving data reads a picture when it is tapped, as it does a conversation's others.
  const [asked, setAsked] = useState(false);
  const { now, gone } = useFileNow(path, !dataSaver || asked);
  const fits = now !== undefined && now.size <= MAX_PICTURE_BYTES;
  const picture = useQuery({
    queryKey: gatewayKey(account?.device_id, RAW, { path, holding: now?.version ?? '' }),
    queryFn: ({ signal }) => readPicture(runtime.gateway, path, signal),
    enabled: Boolean(account) && fits,
    // What a version of the file holds does not change; the one before shows until the next is
    // read.
    staleTime: 'static',
    gcTime: KEPT_MS,
    retry: false,
    placeholderData: keepPreviousData,
  });
  if (gone || (now && !fits) || picture.error) return link;
  if (picture.data) return <Drawn blob={picture.data} path={path} caption={caption} link={link} />;
  return (
    <Frame caption={caption}>
      {dataSaver && !asked ? (
        <Button
          className="image-link-note"
          variant="secondary"
          size="sm"
          onClick={() => setAsked(true)}
        >
          <ImageIcon size={14} aria-hidden="true" />
          Show image
        </Button>
      ) : (
        <span className="image-link-note muted small">Loading image…</span>
      )}
    </Frame>
  );
}

function Drawn({ blob, path, caption, link }: Embedded & { blob: Blob }) {
  const open = useImageViewer();
  const { url, size, undrawn, picture } = usePicture(blob);
  // The room the last one drawn took is kept while the file, changed, is drawn anew.
  const [room, setRoom] = useState<Size>();
  if (size && size !== room) setRoom(size);
  const name = basename(path);
  // A file named as a picture that the browser draws nothing of is still a file to open.
  if (undrawn) return link;
  return (
    <Frame caption={caption}>
      {url ? (
        <button
          type="button"
          className="attachment"
          aria-label={`View ${name}`}
          title={name}
          disabled={!size}
          onClick={(event) => {
            if (size)
              open({
                blob,
                size,
                title: caption || name,
                name,
                download: name,
                trigger: event.currentTarget,
              });
          }}
        >
          <img {...picture} alt={caption || name} style={sized(size ?? room)} />
        </button>
      ) : (
        <span className="image-link-note muted small">Loading image…</span>
      )}
    </Frame>
  );
}

/**
 * The size each video shown was found to have, by its path: one drawn again takes its room at
 * once, not once the browser has read it again.
 */
const videoSizes = new Map<string, Size>();

function Player({ kind, path, caption, link }: Embedded & { kind: 'audio' | 'video' }) {
  const { dataSaver } = useSettings();
  const { now, gone } = useFileNow(path, true);
  const [failed, setFailed] = useState<string>();
  const [size, setSize] = useState(() => videoSizes.get(path));
  // One that is not there, or of a kind the browser does not play, is still a file to open.
  if (gone || (now && failed === now.version)) return link;
  if (!now) return <Frame caption={caption} />;
  const { version } = now;
  const player = {
    src: rawUrl(path),
    controls: true,
    // Its length and first frame are read ahead, the rest as it plays; a device saving data reads
    // none of it until it plays.
    preload: dataSaver ? 'none' : 'metadata',
    title: basename(path),
    onError: () => setFailed(version),
  };
  // The browser reads a file written again by the player made for it.
  return (
    <Frame caption={caption}>
      {kind === 'video' ? (
        <video
          key={version}
          {...player}
          playsInline
          style={sized(size)}
          onLoadedMetadata={(event) => {
            const { videoWidth: width, videoHeight: height } = event.currentTarget;
            if (!width || !height) return;
            videoSizes.set(path, { width, height });
            setSize({ width, height });
          }}
        />
      ) : (
        <audio key={version} {...player} />
      )}
    </Frame>
  );
}

/** What states a picture's or a video's own size, once known, to the styles that fit it. */
function sized(size: Size | undefined) {
  return size && ({ '--width': size.width, '--height': size.height } as CSSProperties);
}
