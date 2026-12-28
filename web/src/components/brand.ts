/**
 * What this Meka Studio is called: Meka Studio, unless its config gives it a title of its own,
 * which its server writes as the page's.
 */
export function studioTitle(): string {
  return document.title;
}
