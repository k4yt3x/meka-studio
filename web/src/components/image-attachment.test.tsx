import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { ImageAttachment } from '../session/controller';
import { AttachmentThumbnail, ImageViewerProvider } from './image-attachment';

const shown = (image: ImageAttachment) =>
  renderToStaticMarkup(
    <ImageViewerProvider onReturnFocus={() => {}}>
      <AttachmentThumbnail image={image} sessionId={undefined} />
    </ImageViewerProvider>,
  );
const bytes = (text: string) => Buffer.from(text, 'latin1').toString('base64');

it('shows an attached image small where the browser draws it, and by its name where not', () => {
  const png = shown({
    name: 'shot.png',
    media_type: 'image/png',
    data: bytes('\x89PNG\r\n\x1a\n'),
  });
  expect(png).toContain('aria-label="View shot.png"');
  expect(png).not.toContain('attachment-thumbnail-name');
  // By what it is, not what it says: a TIFF, which Meka takes, is no picture to a browser.
  const tiff = shown({ name: 'scan.tif', media_type: 'image/png', data: bytes('II*\0') });
  expect(tiff).toContain('>scan.tif</span>');
  expect(tiff).not.toContain('<button');
  const broken = shown({ name: 'broken.png', media_type: 'image/png', data: 'not base64 !' });
  expect(broken).toContain('>broken.png</span>');
  expect(broken).not.toContain('<button');
});
