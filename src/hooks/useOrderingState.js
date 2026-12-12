import { useState, useEffect } from 'react';
import { getOrderingState } from '../services/foodOrderService';

/**
 * Is online ordering on, and open right now? Read live each time `active`
 * turns true (checkout opening), never cached: the café switches it in Mise OS
 * and the hours turn over while a tab sits open.
 *
 * Returns `{ state, loading }`. `state` is null while loading and when it
 * can't be read — checkoutMode() treats that as the WhatsApp checkout.
 */
export function useOrderingState(active = true) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(active);

  // Reset during render, as usePackagingRates does, so a reopened drawer
  // never paints one frame of the last open's answer.
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) { setState(null); setLoading(true); }
  }

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    getOrderingState().then((s) => {
      if (cancelled) return;
      setState(s);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [active]);

  return { state, loading };
}
