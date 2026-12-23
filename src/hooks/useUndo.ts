import { useState, useCallback, useRef } from "react";

interface UndoAction {
  label: string;
  /** Returns false when the step was already taken back elsewhere (its toast): the step before it is undone then. */
  undo: () => void | false;
}

/**
 * Small per-component undo stack (max 20). The stack lives in a ref so the
 * undo side effect runs exactly once — calling it inside a state updater ran
 * it twice under StrictMode.
 */
export function useUndo() {
  const stack = useRef<UndoAction[]>([]);
  const [size, setSize] = useState(0);

  const pushUndo = useCallback((action: UndoAction) => {
    stack.current = [...stack.current.slice(-19), action];
    setSize(stack.current.length);
  }, []);

  const undo = useCallback(() => {
    while (stack.current.pop()?.undo() === false);
    setSize(stack.current.length);
  }, []);

  return { pushUndo, undo, canUndo: size > 0 };
}
