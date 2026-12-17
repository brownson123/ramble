import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { localDate } from '@/lib/queue-rules';

// Today's date, refreshed when the app comes back to the front: phones keep apps open overnight.
export function useToday() {
  const [today, setToday] = useState(() => localDate(new Date()));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(localDate(new Date()));
    });
    return () => sub.remove();
  }, []);
  return today;
}
