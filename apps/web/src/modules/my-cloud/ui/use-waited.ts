'use client';
// Telegram's "wait before trying again" (#700, #701), for a *Try again* that is offered at once but works only once the
// wait is over: the button stays where the person can find it, and turns on by itself.
import { useEffect, useState } from 'react';

/** True once `seconds` have passed since the component first asked; true at once for null (nothing to wait for). */
export function useWaited(seconds: number | null): boolean {
  const [waited, setWaited] = useState(seconds === null);
  useEffect(() => {
    if (seconds === null) return;
    const timer = window.setTimeout(() => setWaited(true), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);
  return waited;
}
