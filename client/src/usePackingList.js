import { useCallback, useEffect, useState } from 'react';
import { api, describeError } from './api.js';

// Loads one packing list and applies changes. Every change gets the latest copy back;
// if another iPad changed it first, the screen reloads instead of overwriting.
export function usePackingList(id) {
  const [pl, setPl] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setPl(await api.get(`/api/packing-lists/${id}`));
    } catch (err) {
      setNotice(describeError(err));
    }
  }, [id]);

  useEffect(() => { reload(); }, [reload]);

  const mutate = useCallback(async (fn, done) => {
    setBusy(true);
    setNotice('');
    try {
      const next = await fn(pl);
      if (next?.id) setPl(next);
      if (done) setNotice(done);
      return next;
    } catch (err) {
      setNotice(describeError(err));
      if (['stale', 'wrong_status'].includes(err?.body?.error)) await reload();
      return null;
    } finally {
      setBusy(false);
    }
  }, [pl, reload]);

  return { pl, notice, setNotice, busy, reload, mutate };
}
