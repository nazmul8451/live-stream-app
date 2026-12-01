/**
 * The page backdrop: plain graphite. The app's colour blooms read as
 * decoration on a wide desktop window, so the web keeps the surface quiet and
 * lets listings and live video carry the colour.
 */
export function AppBackground() {
  return <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 bg-canvas" />;
}
