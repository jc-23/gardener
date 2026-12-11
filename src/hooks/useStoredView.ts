import { useCallback, useState } from "react";

/**
 * A view choice (e.g. list or table) remembered per browser, not synced: it depends on the screen.
 * Anything unknown in storage, or no storage at all, gives `fallback`.
 */
export function useStoredView<V extends string>(storageKey: string, values: readonly V[], fallback: V): [V, (next: V) => void] {
  const [view, setViewState] = useState<V>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return values.find((v) => v === stored) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const setView = useCallback((next: V) => {
    setViewState(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Private mode or full storage: the choice just is not remembered.
    }
  }, [storageKey]);
  return [view, setView];
}
