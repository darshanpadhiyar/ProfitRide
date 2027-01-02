'use client';

import { useEffect, useMemo, useState } from 'react';
import { useFirestore, useUser } from '@/firebase';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { emptyMaintenance, normalizeTasks, type Maintenance } from '@/lib/maintenance';

export function useMaintenance() {
  const { user, isUserLoading } = useUser();
  const db = useFirestore();
  const uid = user?.uid;
  // Existing owner-only profile rules cover this separate document; no rule migration.
  const ref = useMemo(() => db && uid ? doc(db, 'users', uid, 'userProfile', 'vehicleMaintenance') : null, [db, uid]);
  const [snapshot, setSnapshot] = useState<{ uid: string; data: Maintenance; error: string | null } | null>(null);

  useEffect(() => {
    if (!ref || !uid) { setSnapshot(null); return; }
    return onSnapshot(ref, snap => {
      const defaults = emptyMaintenance();
      const raw = snap.data() as Maintenance | undefined;
      setSnapshot({ uid, data: raw ? {
        vehicle: raw.vehicle ?? null,
        intervals: { ...defaults.intervals, ...raw.intervals },
        records: Array.isArray(raw.records) ? raw.records : [],
        disabledAutoReminders: Array.isArray(raw.disabledAutoReminders) ? normalizeTasks(raw.disabledAutoReminders) : [],
      } : defaults, error: null });
    }, () => setSnapshot({ uid, data: emptyMaintenance(), error: 'Could not load maintenance data. Check your connection and try again.' }));
  }, [ref, uid]);

  async function change(update: (data: Maintenance) => Maintenance) {
    if (!ref || !uid) throw new Error('Sign in first.');
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const defaults = emptyMaintenance();
      const raw = snap.data() as Maintenance | undefined;
      const current = raw ? {
        vehicle: raw.vehicle ?? null,
        intervals: { ...defaults.intervals, ...raw.intervals },
        records: Array.isArray(raw.records) ? raw.records : [],
        disabledAutoReminders: Array.isArray(raw.disabledAutoReminders) ? normalizeTasks(raw.disabledAutoReminders) : [],
      } : defaults;
      const next = update(current);
      tx.set(ref, { ...next, id: uid, updatedAt: serverTimestamp() });
    });
  }

  const own = snapshot?.uid === uid ? snapshot : null;
  return { data: own?.data ?? emptyMaintenance(), loading: isUserLoading || (!!uid && !own), error: own?.error ?? null, change };
}
