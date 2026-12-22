/** True on Apple platforms, where shortcuts use Cmd instead of Ctrl. Read at call time. */
export function isMac(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}
