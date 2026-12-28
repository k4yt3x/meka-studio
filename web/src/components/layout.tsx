import { studioTitle } from './brand';

export function MekaStudioLink() {
  return (
    <a href="https://github.com/k4yt3x/meka-studio" target="_blank" rel="noreferrer noopener">
      Meka Studio
    </a>
  );
}

/**
 * This Meka Studio's logo: Meka's, as its app icon draws it, unless its config gives one of its
 * own. Beside the title, it says nothing more.
 */
export function Logo() {
  return <img className="brand-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="" />;
}

/**
 * This Meka Studio's logo and title, as they head the sidebar, or the window's title bar where
 * the page draws it.
 */
export function Brand() {
  return (
    <span className="brand">
      <Logo />
      <span className="brand-title">{studioTitle()}</span>
    </span>
  );
}
