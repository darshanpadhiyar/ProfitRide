'use client';

import Link from 'next/link';
import { Wrench, ChevronRight } from 'lucide-react';
import { useMaintenance } from '@/hooks/use-maintenance';
import { calculateDue, prioritizeServices, nextServiceDate, todayLocal, type TripDistance } from '@/lib/maintenance';

export function MaintenanceSummary({ entries }: { entries: TripDistance[] }) {
  const { data, loading, error } = useMaintenance();
  if (loading || error) return null;
  const due = prioritizeServices(calculateDue(data, entries, todayLocal()));
  const urgent = due.filter(r => r.status === 'due');
  const soon = due.filter(r => r.status === 'soon');
  const missing = due.filter(r => r.status === 'missing');
  const alerts = [...urgent,...soon];
  const next = due.find(r => r.status === 'ok');
  const item = alerts[0] ?? next;
  const date = item ? nextServiceDate(item) : null;
  const nextText = item ? item.label + ' · ' + (item.status === 'due' ? 'due now' :
    item.daysLeft !== null && item.daysLeft <= 7 ? item.daysLeft+' days left' :
    item.kmLeft !== null && item.kmLeft > 0 ? Math.round(item.kmLeft).toLocaleString('en-IN')+' km left' :
    date ? (date.estimated?'est. ':'by ')+new Date(date.date+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'}) : 'on track') : '';
  const description = !data.vehicle ? 'Set up your vehicle and reminders' : alerts.length ? nextText + (alerts.length > 1 ? ' + '+(alerts.length-1)+' more' : '') : item ? nextText : missing.length ? 'Add your last service records' : 'Set reminder intervals';
  return <Link href="/maintenance" className={'glass rounded-3xl p-4 flex items-center gap-3 border '+(urgent.length ? 'border-red-400/70' : soon.length ? 'border-amber-400/60' : 'border-primary/10')}>
    <div className="bg-primary/10 text-primary rounded-xl p-3 shrink-0"><Wrench className="w-5 h-5"/></div>
    <div className="flex-1 min-w-0">
      <div className="flex flex-wrap items-center gap-2"><p className="font-bold">Bike Service</p>{urgent.length>0 ? <span className="text-[11px] font-semibold rounded-full bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-200 px-2 py-0.5">{urgent.length} due now</span> : soon.length>0 ? <span className="text-[11px] font-semibold rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 px-2 py-0.5">{soon.length} due soon</span> : null}</div>
      <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      {!!data.vehicle && missing.length>0 && !!item && <p className="mt-1 text-xs text-muted-foreground">{missing.length} reminders need last service details</p>}
    </div>
    <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0"/>
  </Link>;
}
