/**
 * The line down the left of something opened, which folds it from anywhere along it, so a reader far
 * down it need not go back up to its title. Folding brings the title back into view, where it had
 * scrolled away. It is for a pointer alone: the title does the same for the keyboard and for screen
 * readers.
 */
export function FoldLine({
  fold = foldDetails,
}: {
  /** Folds what the line is of, drawn as it returns, and answers its title. */
  fold?: (line: HTMLElement) => HTMLElement | null | undefined;
}) {
  return (
    <button
      type="button"
      className="fold-line"
      tabIndex={-1}
      aria-hidden="true"
      // It goes as it folds, and would take the focus with it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => fold(event.currentTarget)?.scrollIntoView({ block: 'nearest' })}
    />
  );
}
function foldDetails(line: HTMLElement) {
  const details = line.closest('details');
  if (details) details.open = false;
  return details?.querySelector('summary');
}
