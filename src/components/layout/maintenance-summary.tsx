'use client';

import Link from 'next/link';
import { Wrench, ChevronRight } from 'lucide-react';
import { useMaintenance } from '@/hooks/use-maintenance';
import { calculateDue, todayLocal, type TripDistance } from '@/lib/maintenance';

export function MaintenanceSummary({ entries }: { entries: TripDistance[] }) {
  const { data, loading, error } = useMaintenance();
  if (loading || error) return null;
  const due = calculateDue(data, entries, todayLocal());
  const alerts = due.filter(r => r.status === 'due' || r.status === 'soon');
  const missing = due.filter(r => r.status === 'missing');
  const nextKm = due.filter(r => r.kmLeft !== null && r.kmLeft > 0).sort((a,b)=>(a.kmLeft ?? Infinity)-(b.kmLeft ?? Infinity))[0];
  const nextDate = due.filter(r => r.dueDate && r.status === 'ok').sort((a,b)=>(a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0];
  const upcoming = nextKm ? nextKm.label + ' · ' + Math.round(nextKm.kmLeft!) + ' km left' : nextDate ? nextDate.label + ' · ' + nextDate.dueDate : null;
  return <Link href="/maintenance" className="glass rounded-3xl p-4 flex items-center gap-3 border border-primary/10">
    <div className="bg-primary/10 text-primary rounded-xl p-3"><Wrench className="w-5 h-5"/></div>
    <div className="flex-1 min-w-0"><p className="font-bold">Vehicle Maintenance</p><p className="text-xs text-muted-foreground">{!data.vehicle ? 'Set up your vehicle and reminders' : alerts.length ? alerts.map(r => r.label + (r.status === 'due' ? ' due' : r.kmLeft !== null && r.kmLeft > 0 ? ' · ' + Math.round(r.kmLeft) + ' km left' : ' due soon')).join(', ') : upcoming ? upcoming + (missing.length ? ' · add missing history' : '') : missing.length ? 'Add your last service records' : due.length ? 'No upcoming maintenance alerts' : 'Set reminder intervals'}</p></div>
    <ChevronRight className="w-5 h-5 text-muted-foreground"/>
  </Link>;
}
