import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const VIEWPORT_MARGIN = 8;
const ANCHOR_GAP = 8;

/**
 * DaysGeneralStats — floating popover with water intake summary for a selected day (issue #26).
 *
 * Figma ref: «Home screen Tracker of water (hovers)» (desktop node #1059:28436)
 *   • Measures real rendered popup dimensions via getBoundingClientRect() after mount
 *     and clamps horizontal position within [8px, viewportWidth - 8px].
 *   • Flips above/below the anchor day button without overlapping it.
 *   • Centers horizontally on mobile (<768px) and repositions on resize/scroll.
 *   • Closes on Escape, click outside, or clicking the same day button again.
 */
function DaysGeneralStats({ day, anchorElement, onClose }) {
  const popupRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [coords, setCoords] = useState({ top: -9999, left: -9999, ready: false });

  const updatePosition = useCallback(() => {
    const popupEl = popupRef.current;
    if (!popupEl) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popupRect = popupEl.getBoundingClientRect();
    const anchorRect = anchorElement?.getBoundingClientRect();

    const maxLeft = Math.max(VIEWPORT_MARGIN, vw - popupRect.width - VIEWPORT_MARGIN);

    let left = Math.max(VIEWPORT_MARGIN, Math.min((vw - popupRect.width) / 2, maxLeft));
    let top = Math.max(VIEWPORT_MARGIN, (vh - popupRect.height) / 2);

    if (anchorRect) {
      // Horizontal: center on mobile (<768px), align near day on tablet/desktop
      if (vw >= 768) {
        const idealLeft = anchorRect.left + anchorRect.width / 2 - popupRect.width / 2;
        left = Math.max(VIEWPORT_MARGIN, Math.min(idealLeft, maxLeft));
      }

      // Vertical: prefer above the day circle without overlapping; flip below if no room above
      const spaceAbove = anchorRect.top - VIEWPORT_MARGIN - ANCHOR_GAP;
      const spaceBelow = vh - anchorRect.bottom - VIEWPORT_MARGIN - ANCHOR_GAP;

      if (spaceAbove >= popupRect.height) {
        top = anchorRect.top - popupRect.height - ANCHOR_GAP;
      } else if (spaceBelow >= popupRect.height) {
        top = anchorRect.bottom + ANCHOR_GAP;
      } else if (spaceAbove >= spaceBelow) {
        top = VIEWPORT_MARGIN;
      } else {
        top = Math.max(VIEWPORT_MARGIN, vh - popupRect.height - VIEWPORT_MARGIN);
      }
    }

    setCoords({ top: Math.round(top), left: Math.round(left), ready: true });
  }, [anchorElement]);

  useLayoutEffect(() => {
    updatePosition();
  }, [day, updatePosition]);

  useEffect(() => {
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [updatePosition]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    }

    function handleMouseDown(e) {
      if (popupRef.current?.contains(e.target)) return;
      // Ignore clicks on the trigger day button itself so its onClick can toggle cleanly
      if (anchorElement && anchorElement.contains(e.target)) return;
      onCloseRef.current();
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [anchorElement]);

  if (!day) return null;

  return createPortal(
    <div
      ref={popupRef}
      role="dialog"
      aria-label={`Statistics for ${day.date}`}
      style={{
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="fixed z-[90] flex w-max max-w-[calc(100vw-16px)] flex-col gap-4 rounded-[10px] bg-white px-4 py-6 shadow-[0px_4px_4px_0px_rgba(64,123,255,0.3)]"
    >
      <p className="font-roboto text-base font-normal leading-5 text-primary">
        {day.date}
      </p>
      <p className="font-roboto text-base font-normal leading-5 text-text">
        Daily norma:{' '}
        <span className="font-medium text-primary">{day.dailyNorma}</span>
      </p>
      <p className="font-roboto text-base font-normal leading-5 text-text">
        Fulfillment of the daily norm:{' '}
        <span className="font-medium text-primary">{day.percentage}</span>
      </p>
      <p className="font-roboto text-base font-normal leading-5 text-text">
        How many servings of water:{' '}
        <span className="font-medium text-primary">{day.servings}</span>
      </p>
    </div>,
    document.body
  );
}

export default DaysGeneralStats;
