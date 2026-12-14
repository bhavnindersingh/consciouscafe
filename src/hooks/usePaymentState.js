import { useEffect, useState } from 'react';
import { getPaymentState } from '../services/sanctuaryPayService';

/**
 * Whether paid events are paid online right now: { enabled, tax_rate,
 * hold_minutes }, or null until known. Read once per page load and shared.
 */
export default function usePaymentState() {
  const [state, setState] = useState(null);
  useEffect(() => {
    let on = true;
    getPaymentState().then((s) => { if (on) setState(s); });
    return () => { on = false; };
  }, []);
  return state;
}
