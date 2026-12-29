let lock: WakeLockSentinel | null = null;
let wanted = false;

/** Keeps the screen on while recording. Returns false if the phone does not allow it. */
export async function keepScreenOn(on: boolean): Promise<boolean> {
  wanted = on;
  if (!on) {
    await lock?.release().catch(() => {});
    lock = null;
    return true;
  }
  if (lock && !lock.released) return true;
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return false;
  try {
    lock = await navigator.wakeLock.request('screen');
    if (!wanted) await lock.release();
    return true;
  } catch {
    return false;
  }
}
