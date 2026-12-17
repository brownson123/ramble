import * as Sentry from '@sentry/react-native';

import { scrubMessage } from '@/lib/scrub';

// Crash reports only. Session replay, touch tracking and tracing stay off because they'd record people's notes.
// Does nothing until EXPO_PUBLIC_SENTRY_DSN is set. If you change what's sent, update src/app/privacy.tsx.
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (dsn && !__DEV__) {
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    beforeBreadcrumb: (crumb) => (crumb.category === 'console' ? null : crumb),
    beforeSend(event) {
      for (const e of event.exception?.values ?? []) if (e.value) e.value = scrubMessage(e.value);
      if (event.message) event.message = scrubMessage(event.message);
      return event;
    },
  });
}
