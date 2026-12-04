import { useEffect, useState } from 'react';
import useMonthStatsStore, { getCurrentMonthStr } from '../store/monthStatsStore';
import DaysGeneralStats from './DaysGeneralStats';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * MonthStatsTable — monthly water intake calendar grid with month paginator (issue #26).
 *
 * Figma ref: «Home screen Tracker of water (hovers)» (desktop node #1059:28436)
 *   • Header: "Month" on left; "< April, 2023 >" paginator on right.
 *   • Forward arrow hidden with `invisible` when viewing current month (preserves layout).
 *   • Grid: 10 columns on tablet/desktop, 5 columns on mobile (TODO-UNVERIFIED for 320/768).
 *   • Days with <100% fulfillment get an accent (#FF9D43) border; >=100% have no border.
 *   • Future days in the current month are shown without accent border and without %.
 *   • Clicking a day opens DaysGeneralStats popover from already-loaded data.
 */
function MonthStatsTable() {
  const { month, days, prev, next, fetch } = useMonthStatsStore();
  const [selectedDayIndex, setSelectedDayIndex] = useState(null);
  const [anchorRect, setAnchorRect] = useState(null);
  const [anchorElement, setAnchorElement] = useState(null);

  useEffect(() => {
    fetch(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close popover when switching months
  useEffect(() => {
    setSelectedDayIndex(null);
    setAnchorRect(null);
    setAnchorElement(null);
  }, [month]);

  const currentMonthStr = getCurrentMonthStr();
  const isCurrentMonth = month >= currentMonthStr;

  // Derive display label ("April, 2026") preferring API month name when loaded
  const [yearNum, monthNum] = month.split('-').map(Number);
  const apiMonthName = days[0]?.date?.split(', ')[1];
  const displayMonthName = apiMonthName || MONTH_NAMES[monthNum - 1] || '';
  const paginatorLabel = `${displayMonthName}, ${yearNum}`;

  const now = new Date();
  const todayDateNum = now.getDate();

  function handleDayClick(index, event) {
    if (selectedDayIndex === index) {
      setSelectedDayIndex(null);
      setAnchorRect(null);
      setAnchorElement(null);
      return;
    }
    const el = event.currentTarget;
    setSelectedDayIndex(index);
    setAnchorElement(el);
    setAnchorRect(el.getBoundingClientRect());
  }

  const selectedDay = selectedDayIndex !== null ? days[selectedDayIndex] : null;

  return (
    <section aria-label="Month water statistics">
      {/* ── Header: Title + Paginator ── */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-roboto text-2xl font-medium leading-8 text-text tablet:text-[26px]">
          Month
        </h2>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={prev}
            aria-label="Previous month"
            className="flex h-6 w-6 items-center justify-center text-primary transition-colors hover:text-accent"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 18l-6-6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <span className="min-w-[116px] text-center font-roboto text-base font-normal leading-5 text-primary">
            {paginatorLabel}
          </span>

          <button
            type="button"
            onClick={next}
            disabled={isCurrentMonth}
            aria-hidden={isCurrentMonth}
            tabIndex={isCurrentMonth ? -1 : 0}
            aria-label="Next month"
            className={`flex h-6 w-6 items-center justify-center text-primary transition-colors hover:text-accent ${
              isCurrentMonth ? 'invisible pointer-events-none' : ''
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M9 18l6-6-6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Days grid (TODO-UNVERIFIED: 5 cols on mobile, 10 cols on tablet/desktop) ── */}
      <div className="grid grid-cols-5 gap-x-4 gap-y-4 tablet:grid-cols-10 tablet:gap-x-[22px] tablet:gap-y-5">
        {days.map((day, idx) => {
          const dayNum = idx + 1;
          const isFutureDay = isCurrentMonth && dayNum > todayDateNum;
          const pctValue = Number.parseInt(day.percentage, 10) || 0;
          const isUnfulfilled = !isFutureDay && pctValue < 100;
          const isSelected = selectedDayIndex === idx;

          return (
            <div key={day.date} className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={(e) => handleDayClick(idx, e)}
                aria-label={
                  isFutureDay ? `${day.date}` : `${day.date}: ${day.percentage}`
                }
                aria-expanded={isSelected}
                className={`flex h-8 w-8 items-center justify-center rounded-full bg-white font-roboto text-sm leading-[18px] text-text transition-shadow hover:shadow-btn tablet:h-[34px] tablet:w-[34px] tablet:text-base tablet:leading-5 ${
                  isUnfulfilled ? 'border border-accent' : ''
                } ${isSelected ? 'ring-2 ring-primary' : ''}`}
              >
                {dayNum}
              </button>

              <span className="min-h-[14px] font-roboto text-[10px] leading-3 text-secondary tablet:text-xs tablet:leading-[14px]">
                {isFutureDay ? '' : day.percentage}
              </span>
            </div>
          );
        })}
      </div>

      {/* ── Popover with selected day stats ── */}
      {selectedDay && (
        <DaysGeneralStats
          day={selectedDay}
          anchorRect={anchorRect}
          anchorElement={anchorElement}
          onClose={() => {
            setSelectedDayIndex(null);
            setAnchorRect(null);
            setAnchorElement(null);
          }}
        />
      )}
    </section>
  );
}

export default MonthStatsTable;
