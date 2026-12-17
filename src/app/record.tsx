import { router } from 'expo-router';
import { useEffect } from 'react';

// ramble://record: go back to Home (not a second copy of it) and start recording there.
// The time makes each link different, so opening it twice works.
export default function RecordLink() {
  useEffect(() => {
    router.dismissTo({ pathname: '/', params: { record: String(Date.now()) } });
  }, []);
  return null;
}
