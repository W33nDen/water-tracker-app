import { create } from 'zustand';
import toast from 'react-hot-toast';
import { getMonthStats } from '../services/waterApi';

/**
 * Returns current local year-month string in "YYYY-MM" format.
 * @returns {string}
 */
export function getCurrentMonthStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Shifts a "YYYY-MM" string by `delta` months (+1 or -1).
 * @param {string} monthStr
 * @param {number} delta
 * @returns {string}
 */
export function shiftMonthStr(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Monthly water statistics store (issue #26).
 *
 * Keeps previous `days` visible while loading a new month to prevent UI flicker,
 * and uses a monotonically increasing `requestId` to discard stale responses
 * when the user clicks pagination arrows rapidly.
 */
const useMonthStatsStore = create((set, get) => ({
  month: getCurrentMonthStr(),
  days: [],
  isLoading: false,
  error: null,
  requestId: 0,

  fetch: async (targetMonth) => {
    const monthToFetch = targetMonth || get().month;
    const nextId = get().requestId + 1;
    set({ isLoading: true, error: null, requestId: nextId });

    try {
      const days = await getMonthStats(monthToFetch);
      if (get().requestId !== nextId) return; // stale response
      set({ days, isLoading: false });
    } catch (err) {
      if (get().requestId !== nextId) return;
      const message =
        err?.response?.data?.message || err?.message || 'Failed to load monthly stats';
      set({ error: message, isLoading: false });
      toast.error(message);
    }
  },

  setMonth: (newMonth) => {
    const current = getCurrentMonthStr();
    if (newMonth > current) return; // future months are disallowed
    set({ month: newMonth });
    get().fetch(newMonth);
  },

  prev: () => {
    const prevMonth = shiftMonthStr(get().month, -1);
    get().setMonth(prevMonth);
  },

  next: () => {
    const nextMonth = shiftMonthStr(get().month, 1);
    if (nextMonth > getCurrentMonthStr()) return;
    get().setMonth(nextMonth);
  },

  /** Refreshes the currently selected month if it has already been loaded. */
  refresh: async () => {
    if (get().days.length === 0) return;
    await get().fetch(get().month);
  },
}));

export default useMonthStatsStore;
