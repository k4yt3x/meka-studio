import { splitName } from './split-name';

/** Text that, where it does not fit, is cut in the middle, keeping its last part. */
export function MiddleEllipsis({ text }: { text: string }) {
  const [head, tail] = splitName(text);
  return (
    <span className="middle-ellipsis">
      <span>{head}</span>
      {tail && <span>{tail}</span>}
    </span>
  );
}
