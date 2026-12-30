import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { gatewayKey, RuntimeContext } from '../connections/context';
import type { ConnectionRuntime } from '../connections/runtime';
import { MAX_PICTURE_BYTES, RAW, type FileNow } from '../files/picture';
import { ImageViewerProvider } from './image-attachment';
import { Markdown } from './markdown';
import { WorkspaceProvider, type Workspace } from './workspace';

beforeEach(() => {
  vi.stubGlobal('location', new URL('https://meka-studio.test/'));
});

/** Files as they stand, by path, for what is asked about them to find. */
function shown(text: string, files: Record<string, FileNow | 'gone'> = {}, dataSaver = false) {
  const queries = new QueryClient();
  for (const [path, now] of Object.entries(files)) {
    const queryKey = gatewayKey('d', RAW, { path });
    if (now !== 'gone') queries.setQueryData(queryKey, now);
    else {
      const query = queries.getQueryCache().build(queries, { queryKey });
      query.setState({
        ...query.state,
        status: 'error',
        error: new Error('gone'),
        errorUpdatedAt: 1,
      });
    }
  }
  const still = () => () => {};
  const runtime = {
    subscribe: still,
    getSnapshot: () => ({ account: { device_id: 'd' } }),
    storage: { subscribe: still, getSnapshot: () => ({ dataSaver }) },
  } as unknown as ConnectionRuntime;
  return renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <RuntimeContext.Provider value={runtime}>
        <WorkspaceProvider value={{ folder: '/w' } as Workspace}>
          <ImageViewerProvider onReturnFocus={() => {}}>
            <Markdown text={text} base="/w" />
          </ImageViewerProvider>
        </WorkspaceProvider>
      </RuntimeContext.Provider>
    </QueryClientProvider>,
  );
}
const there: FileNow = { version: '"1"', size: 100 };

it('shows a sound or a video in place by a player that starts nothing by itself', () => {
  const html = shown('![A clip](out/clip.mp4) ![A tone](/tmp/tone.mp3)', {
    '/w/out/clip.mp4': there,
    '/tmp/tone.mp3': there,
  });
  const video = /<video[^>]*>/.exec(html)?.[0];
  expect(video).toContain('src="/api/files/raw?path=%2Fw%2Fout%2Fclip.mp4"');
  expect(video).toContain('controls=""');
  expect(video).toContain('preload="metadata"');
  const audio = /<audio[^>]*>/.exec(html)?.[0];
  expect(audio).toContain('src="/api/files/raw?path=%2Ftmp%2Ftone.mp3"');
  expect(audio).toContain('preload="metadata"');
  expect(html).not.toMatch(/autoplay/i);
  expect(html).toContain('<span class="embed-caption">A clip</span>');
  expect(html).toContain('<span class="embed-caption">A tone</span>');
  // A device saving data reads none of either until it plays.
  const saving = shown('![A clip](out/clip.mp4)', { '/w/out/clip.mp4': there }, true);
  expect(saving).toContain('preload="none"');
});

it('reads a picture only once asked to on a device saving data, and never by its address', () => {
  const files = { '/w/chart.png': there };
  const reading = shown('![The chart](chart.png)', files);
  expect(reading).toContain('Loading image…');
  expect(reading).toContain('<span class="embed-caption">The chart</span>');
  // The picture is drawn from what was read within bounds, not by the page asking for the file.
  expect(reading).not.toMatch(/<img|api\/files/);
  const saving = shown('![The chart](chart.png)', files, true);
  expect(saving).toContain('Show image');
  expect(saving).not.toContain('Loading image…');
  expect(saving).toContain('<span class="embed-caption">The chart</span>');
});

it('shows as a link what is not there, too large, or no picture, sound or video', () => {
  const html = shown(
    '![gone](gone.png) ![silent](gone.mp3) ![huge](huge.png) ![the report](report.pdf) ![](data.csv) ![docs](docs/) ![clips](clips.mp4/)',
    {
      '/w/gone.png': 'gone',
      '/w/gone.mp3': 'gone',
      '/w/huge.png': { ...there, size: MAX_PICTURE_BYTES + 1 },
    },
  );
  expect(html).not.toMatch(/class="embed"|<img|<audio|<video|Loading image/);
  for (const [words, path] of [
    ['gone', '/w/gone.png'],
    ['silent', '/w/gone.mp3'],
    ['huge', '/w/huge.png'],
    ['the report', '/w/report.pdf'],
    ['docs', '/w/docs'],
    // A folder is one whatever its name ends in, and is not asked about as a video.
    ['clips', '/w/clips.mp4'],
  ])
    expect(html).toMatch(new RegExp(`<a [^>]*title="${path}"[^>]*>${words}</a>`));
  // A file with no caption is named, in words that are none of the text's.
  expect(html).toMatch(
    /<a [^>]*title="\/w\/data.csv"[^>]*><span class="image-link-note">data.csv<\/span><\/a>/,
  );
  // One exactly as large as may be shown is read.
  expect(
    shown('![edge](edge.png)', { '/w/edge.png': { ...there, size: MAX_PICTURE_BYTES } }),
  ).toContain('Loading image…');
});

it('never reads a picture, sound or video from elsewhere, nor from an address of its own', () => {
  const html = shown(
    [
      '![far](https://example.invalid/a.png) ![clip](https://example.invalid/a.mp4)',
      '![near](//example.invalid/a.png) ![inline](data:image/png;base64,AAAA)',
      '![script](javascript:alert%281%29) ![own](/api/files/zip?path=/home)',
    ].join(' '),
  );
  expect(html).not.toMatch(/<img|<audio|<video|class="embed"/);
  // One written with no scheme takes the page's, and is the first again.
  expect(html.match(/ href="https:\/\/example\.invalid\/a\.png" /g)).toHaveLength(2);
  expect(html).toContain(' href="https://example.invalid/a.mp4" ');
  expect(html).not.toContain('"//example.invalid');
  expect(html).not.toMatch(/data:|javascript:|href="\/api/);
  expect(html).toContain('inline');
  // What looks like an address of Meka Studio's is a path among the files, as any other is.
  expect(html).toMatch(/<a [^>]*title="\/api\/files\/zip\?path=\/home"[^>]*>own<\/a>/);
});
