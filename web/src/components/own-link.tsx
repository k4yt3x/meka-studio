import type { ReactNode } from 'react';
import { OWN_LINK } from './external-links';

/**
 * A link to another site whose address Meka Studio wrote, as to its documentation: it opens at
 * once, where a link in someone else's words asks first.
 */
export function OwnLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      target="_blank"
      rel="noreferrer noopener"
      {...{ [OWN_LINK]: '' }}
    >
      {children}
    </a>
  );
}
