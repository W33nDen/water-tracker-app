import { useEffect, useState } from 'react';
import useLoaderStore from '../store/loaderStore';

/**
 * Delay before showing the loader (ms) to avoid flashing on fast responses.
 * Set to 0 to disable the delay.
 */
export const LOADER_DELAY_MS = 180;

/**
 * Global Loader (issue #25).
 *
 * Renders a centered visual-only spinner overlay above all modals (z-[120])
 * whenever at least one tracked API request is in flight for longer than
 * LOADER_DELAY_MS.
 *
 * TODO-UNVERIFIED: No Loader frame exists in the Figma file; spinner uses
 * existing project color tokens (primary #407BFF, divider #D7E3FF).
 *
 * Accessibility & Interaction:
 *   • pointer-events-none: never blocks clicks, Escape, backdrop, or modal focus.
 *   • role="status", aria-live="polite", aria-label="Loading".
 *   • Respects prefers-reduced-motion via motion-reduce:animate-none.
 */
function Loader() {
  const show = useLoaderStore((s) => s.show);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!show) {
      setVisible(false);
      return undefined;
    }

    if (LOADER_DELAY_MS <= 0) {
      setVisible(true);
      return undefined;
    }

    const timer = setTimeout(() => {
      setVisible(true);
    }, LOADER_DELAY_MS);

    return () => clearTimeout(timer);
  }, [show]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className="pointer-events-none fixed inset-0 z-[120] flex items-center justify-center"
    >
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-divider border-t-primary motion-reduce:animate-none" />
    </div>
  );
}

export default Loader;
