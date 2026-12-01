import { create } from 'zustand';

/**
 * Global request loader store (issue #25).
 *
 * Tracks the number of in-flight HTTP requests (`pending`) rather than a
 * boolean flag so that concurrent requests never prematurely hide the loader.
 */
const useLoaderStore = create((set) => ({
  /** Number of currently active tracked API requests */
  pending: 0,
  /** Derived visibility flag: true whenever at least one request is active */
  show: false,

  /** Increment active request counter */
  increment: () =>
    set((state) => {
      const pending = state.pending + 1;
      return { pending, show: pending > 0 };
    }),

  /** Decrement active request counter (clamped at 0) */
  decrement: () =>
    set((state) => {
      const pending = Math.max(0, state.pending - 1);
      return { pending, show: pending > 0 };
    }),
}));

export default useLoaderStore;
