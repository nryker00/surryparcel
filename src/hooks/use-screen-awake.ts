import { useEffect, useRef, useState } from "react";

export function useScreenAwake() {
  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const [supported, setSupported] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<WakeLockSentinel | null>(null);

  useEffect(() => { setSupported("wakeLock" in navigator); }, []);
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    let disposed = false;
    let pending = false;
    const acquire = async () => {
      if (disposed || pending || document.visibilityState !== "visible" || (sentinel.current && !sentinel.current.released)) return;
      pending = true;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (disposed || document.visibilityState !== "visible") { await lock.release(); return; }
        sentinel.current = lock;
        setActive(true);
        setFailed(false);
        lock.addEventListener("release", () => { if (sentinel.current === lock) { sentinel.current = null; setActive(false); } });
      } catch { if (!disposed) { setActive(false); setFailed(true); } }
      finally { pending = false; }
    };
    const visibility = () => {
      if (document.visibilityState === "visible") void acquire();
      else { setActive(false); void sentinel.current?.release().catch(() => {}); }
    };
    void acquire();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", visibility);
      const lock = sentinel.current;
      sentinel.current = null;
      setActive(false);
      void lock?.release().catch(() => {});
    };
  }, [enabled]);
  return { enabled, active, supported, failed, toggle: () => setEnabled((value) => !value) };
}