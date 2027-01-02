'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { useTracker } from '@/hooks/use-tracker';
import { useMaintenance } from '@/hooks/use-maintenance';
import { BottomNav } from '@/components/layout/bottom-nav';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { Wrench, Gauge, Plus, CalendarDays, Pencil, Trash2, Settings2, Loader2 } from 'lucide-react';
import { calculateDue, calendarEvent, currentOdometer, todayLocal, emptyMaintenance, TASKS, type Task, type Vehicle, type MaintenanceRecord, type Interval } from '@/lib/maintenance';

const num = (value: string) => value.trim() === '' ? NaN : Number(value);
const validNumber = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const km = (n: number) => Math.round(n).toLocaleString('en-IN') + ' km';
const field = 'h-11 w-full min-w-0 rounded-xl bg-muted/40';
const selectClass = 'w-full h-11 rounded-xl border bg-background px-3 text-sm';

export default function MaintenancePage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const { entries, loading: tripsLoading } = useTracker();
  const { data, loading, error, change } = useMaintenance();
  const today = todayLocal();
  const editor = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'vehicle' | 'record' | 'interval' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [vehicle, setVehicle] = useState({ name: '', odometer: '', readingDate: '', autoKm: true });
  const [record, setRecord] = useState({ key: '', task: 'oil' as Task, date: '', odometer: '', cost: '', notes: '', includeInProfit: true });
  const [meterConfirmed, setMeterConfirmed] = useState(false);
  const [interval, setInterval] = useState({ task: 'oil' as Task, km: '', days: '' });

  useEffect(() => { if (!isUserLoading && !user) router.replace('/login'); }, [isUserLoading, user, router]);
  useEffect(() => { setMode(null); setMessage(''); }, [user?.uid]);
  useEffect(() => { if (mode) editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [mode, record.key]);

  function openVehicle() {
    const v = data.vehicle;
    setVehicle({ name: v?.name ?? '', odometer: v ? String(v.odometer) : '', readingDate: v?.readingDate ?? today, autoKm: v?.autoKm ?? true });
    setMessage(''); setMode('vehicle');
  }
  function openRecord(task: Task = 'oil', existing?: MaintenanceRecord) {
    setMeterConfirmed(!!existing);
    setRecord(existing ? { ...existing, odometer: String(existing.odometer), cost: String(existing.cost), includeInProfit: existing.includeInProfit === true } :
      { key: '', task, date: today, odometer: data.vehicle ? String(Math.round(currentOdometer(data.vehicle, entries, today))) : '', cost: '', notes: '', includeInProfit: true });
    setMessage(''); setMode('record');
  }
  function openInterval(task: Task = 'oil') {
    const i = data.intervals[task];
    setInterval({ task, km: String(i.km), days: String(i.days) });
    setMessage(''); setMode('interval');
  }
  async function submit(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await action(); setMode(null); setMessage(success); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to save. Please try again.'); }
    finally { setBusy(false); }
  }
  function saveVehicle(e: FormEvent) {
    e.preventDefault();
    const odometer = num(vehicle.odometer);
    if (!vehicle.name.trim() || !validNumber(odometer, 10000000) || !vehicle.readingDate || vehicle.readingDate > today)
      return setMessage('Enter a valid vehicle name, odometer and reading date.');
    const next: Vehicle = { ...vehicle, name: vehicle.name.trim(), odometer };
    void submit(() => change(d => ({ ...d, vehicle: next })), 'Vehicle saved.');
  }
  function saveRecord(e: FormEvent) {
    e.preventDefault();
    if (!meterConfirmed) return setMessage('Confirm the actual meter reading first.');
    const odometer = num(record.odometer);
    const cost = record.cost === '' ? 0 : num(record.cost);
    if (!record.date || record.date > today || !validNumber(odometer, 10000000) || !validNumber(cost, 10000000))
      return setMessage('Enter a valid date, actual odometer and amount.');
    const next: MaintenanceRecord = { ...record, key: record.key || crypto.randomUUID(), odometer, cost, notes: record.notes.trim() };
    void submit(() => change(d => {
      if (!d.vehicle) throw new Error('Add your vehicle first.');
      if (record.key && !d.records.some(r => r.key === record.key)) throw new Error('This record no longer exists.');
      if (!record.key && d.records.length >= 300) throw new Error('Record limit reached. Please retain a backup before deleting old records.');
      return { ...d, records: [...d.records.filter(r => r.key !== next.key), next] };
    }), 'Maintenance record saved.');
  }
  function saveInterval(e: FormEvent) {
    e.preventDefault();
    const next: Interval = { km: num(interval.km || '0'), days: num(interval.days || '0') };
    if (!validNumber(next.km, 1000000) || !validNumber(next.days, 36500) || !Number.isInteger(next.days) || !Number.isInteger(next.km))
      return setMessage('Use whole, non-negative numbers for km and days.');
    void submit(() => change(d => ({ ...d, intervals: { ...d.intervals, [interval.task]: next } })), 'Reminder settings saved.');
  }
  function downloadCalendar(label: string, date: string, task: Task, key: string) {
    const url = URL.createObjectURL(new Blob([calendarEvent(label, date, task + '-' + key)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ProfitRide-' + task + '.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Open the calendar file and add the event to receive calendar alerts.');
  }

  if (!user || loading || tripsLoading) return <div className="h-screen grid place-items-center"><Loader2 className="animate-spin text-primary" /></div>;
  const odometer = data.vehicle ? currentOdometer(data.vehicle, entries, today) : 0;
  const due = calculateDue(data, entries, today);
  const records = [...data.records].sort((a,b) => b.date.localeCompare(a.date) || b.odometer - a.odometer);
  const monthly = records.filter(r => r.date.startsWith(today.slice(0,7))).reduce((s,r) => s + r.cost, 0);

  return <div className="py-6 pb-32 space-y-5">
    <header className="flex items-center justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest font-bold text-primary">My garage</p><h1 className="text-3xl font-black tracking-tight">Maintenance</h1></div>
      <Wrench className="h-8 w-8 text-primary" />
    </header>
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {message && !mode && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{message}</p>}
    {!data.vehicle ? <Card className="glass rounded-3xl"><CardContent className="p-5 space-y-3">
      <h2 className="font-bold text-lg">Set up your vehicle</h2>
      <p className="text-sm text-muted-foreground">Add your actual odometer and record past services to calculate upcoming maintenance.</p>
      <Button disabled={!!error || busy} onClick={openVehicle} className="w-full"><Plus className="w-4 h-4 mr-2"/> Add vehicle</Button>
    </CardContent></Card> : <>
      <Card className="rounded-3xl bg-gradient-to-br from-primary to-primary/70 text-primary-foreground border-none">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2"><p className="font-bold break-all">{data.vehicle.name}</p><Button size="sm" variant="secondary" disabled={busy || !!error} onClick={openVehicle}><Pencil className="w-4 h-4 mr-1"/> Update</Button></div>
          <div className="flex items-center gap-3"><Gauge className="h-7 w-7"/><span className="text-4xl font-black tracking-tight">{km(odometer)}</span></div>
          <p className="text-xs opacity-90">{data.vehicle.autoKm ? 'Estimated from your reading + trip logs after ' : 'Last confirmed reading on '}{data.vehicle.readingDate}. {data.vehicle.autoKm ? 'Update from the actual meter regularly.' : 'Update the meter to keep km reminders accurate.'}</p>
        </CardContent>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Card className="glass rounded-2xl"><CardContent className="p-4"><p className="text-xs text-muted-foreground">This month</p><p className="text-2xl font-bold">{money(monthly)}</p></CardContent></Card>
        <Card className="glass rounded-2xl"><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total maintenance</p><p className="text-2xl font-bold">{money(records.reduce((s,r) => s + r.cost, 0))}</p></CardContent></Card>
      </div>
      <p className="text-xs text-muted-foreground">New records count towards your profit automatically. Uncheck this on a record if the same bill was already included in a trip expense.</p>
      <div className="flex gap-2"><Button className="flex-1" disabled={busy || !!error} onClick={() => openRecord()}><Plus className="w-4 h-4 mr-1"/> Record service</Button><Button variant="outline" disabled={busy || !!error} onClick={() => openInterval()}><Settings2 className="w-4 h-4 mr-1"/> Reminders</Button></div>
    </>}
    {mode && <div ref={editor}><Card className="glass rounded-3xl border-primary/30"><CardContent className="p-5 space-y-4">
      <div className="flex justify-between items-center"><h2 className="font-bold text-lg">{mode === 'vehicle' ? 'Vehicle reading' : mode === 'interval' ? 'Reminder interval' : record.key ? 'Edit service record' : 'Record maintenance'}</h2><Button variant="ghost" size="sm" disabled={busy} onClick={() => {setMode(null); setMessage('');}}>Cancel</Button></div>
      {message && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{message}</p>}
      {mode === 'vehicle' && <form onSubmit={saveVehicle} className="space-y-4">
        <Label className="block space-y-1">Vehicle name<Input className={field} required maxLength={80} value={vehicle.name} onChange={e=>setVehicle({...vehicle,name:e.target.value})} placeholder="e.g. Passion Plus"/></Label>
        <Label className="block space-y-1">Actual odometer (km)<Input className={field} required type="number" min="0" step="0.1" value={vehicle.odometer} onChange={e=>setVehicle({...vehicle,odometer:e.target.value})}/></Label>
        <Label className="block space-y-1">Reading date (end of day)<Input className={field} required type="date" max={today} value={vehicle.readingDate} onChange={e=>setVehicle({...vehicle,readingDate:e.target.value})}/></Label>
        <label className="flex gap-3 items-start text-sm"><input type="checkbox" checked={vehicle.autoKm} onChange={e=>setVehicle({...vehicle,autoKm:e.target.checked})}/><span>Automatically add logged trip kilometres after this date. Enable only if all those logs are for this vehicle.</span></label>
        <Button type="submit" disabled={busy} className="w-full">Save vehicle</Button>
        {data.vehicle && <Button type="button" variant="ghost" disabled={busy} className="w-full text-destructive" onClick={()=>{if(window.confirm('Delete this vehicle, its reminders and all maintenance records? This cannot be undone. Trip logs will not be deleted.')) void submit(()=>change(()=>emptyMaintenance()),'Vehicle and maintenance records deleted.');}}>Delete vehicle & history</Button>}
      </form>}
      {mode === 'record' && <form onSubmit={saveRecord} className="space-y-4">
        <Label className="block space-y-1">Maintenance type<select className={selectClass} value={record.task} onChange={e=>setRecord({...record,task:e.target.value as Task})}>{TASKS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Label>
        <div className="grid grid-cols-2 gap-3"><Label className="block space-y-1">Service date<Input className={field} required type="date" max={today} value={record.date} onChange={e=>{setMeterConfirmed(false);setRecord({...record,date:e.target.value});}}/></Label><Label className="block space-y-1">Actual odometer<Input className={field} required type="number" min="0" step="0.1" value={record.odometer} onChange={e=>{setMeterConfirmed(false);setRecord({...record,odometer:e.target.value});}}/></Label></div>
        <label className="flex gap-3 items-start text-sm"><input type="checkbox" checked={meterConfirmed} onChange={e=>setMeterConfirmed(e.target.checked)} /><span>I checked and confirmed the actual meter reading.</span></label>
        <Label className="block space-y-1">Amount (₹)<Input className={field} type="number" min="0" step="0.01" value={record.cost} onChange={e=>setRecord({...record,cost:e.target.value})}/></Label>
        <label className="flex gap-3 items-start text-sm"><input type="checkbox" checked={record.includeInProfit} onChange={e=>setRecord({...record,includeInProfit:e.target.checked})}/><span>Count this cost in profit (uncheck if already in trip expenses).</span></label>
        <Label className="block space-y-1">Workshop / notes<Textarea maxLength={500} value={record.notes} onChange={e=>setRecord({...record,notes:e.target.value})} placeholder="Parts changed, oil brand, invoice number..."/></Label>
        <p className="text-xs text-muted-foreground">Record each completed task; if a full service includes an oil change, add both records but enter the bill amount only once.</p>
        <Button type="submit" disabled={busy} className="w-full">Save record</Button>
      </form>}
      {mode === 'interval' && <form onSubmit={saveInterval} className="space-y-4">
        <Label className="block space-y-1">Task<select className={selectClass} value={interval.task} onChange={e=>openInterval(e.target.value as Task)}>{TASKS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Label>
        <div className="grid grid-cols-2 gap-3"><Label className="block space-y-1">Every (km)<Input className={field} type="number" min="0" step="1" value={interval.km} onChange={e=>setInterval({...interval,km:e.target.value})}/></Label><Label className="block space-y-1">Every (days)<Input className={field} type="number" min="0" step="1" value={interval.days} onChange={e=>setInterval({...interval,days:e.target.value})}/></Label></div>
        <p className="text-xs text-muted-foreground">Whichever limit comes first. Set 0 to disable that limit. Initial oil and service intervals are editable suggestions; follow your vehicle manual.</p>
        <Button type="submit" disabled={busy} className="w-full">Save reminder</Button>
        <Button type="button" variant="ghost" disabled={busy} className="w-full text-destructive" onClick={()=>{void submit(()=>change(d=>({...d,intervals:{...d.intervals,[interval.task]:{km:0,days:0}}})),'Reminder disabled.');}}>Remove this reminder</Button>
      </form>}
    </CardContent></Card></div>}
    {data.vehicle && <>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">Upcoming maintenance</h2>
        <p className="text-xs text-muted-foreground">In-app reminders update from your saved records and trip logs. Date-based reminders can also be added to your phone calendar.</p>
        {due.length === 0 && <p className="text-sm text-muted-foreground">No reminders set.</p>}
        {due.map(item => <Card key={item.task} className="glass rounded-2xl"><CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{item.label}</h3><span className={'text-xs font-bold rounded-full px-2 py-1 '+(item.status==='due'?'bg-rose-500/15 text-rose-400':item.status==='soon'?'bg-amber-500/15 text-amber-500':item.status==='ok'?'bg-emerald-500/15 text-emerald-500':'bg-muted text-muted-foreground')}>{item.status==='due'?'Due now':item.status==='soon'?'Due soon':item.status==='ok'?'On track':'No record'}</span></div>
          {item.last ? <><p className="text-xs text-muted-foreground">Last: {item.last.date} · {km(item.last.odometer)}</p><Progress value={item.progress}/>
            <div className="text-sm space-y-1">{item.dueKm!==null && item.kmLeft!==null && <p>At {km(item.dueKm)} · {item.kmLeft < 0 ? km(-item.kmLeft)+' overdue' : km(item.kmLeft)+' left'}</p>}{item.dueDate && item.daysLeft!==null && <p>By {item.dueDate} · {item.daysLeft<0 ? -item.daysLeft+' days overdue' : item.daysLeft+' days left'}</p>}</div>
            {item.estimatedKmDate && <p className="text-xs font-medium text-primary">Estimated KM due: {item.estimatedKmDate} (based on recent rides)</p>}
            {!data.vehicle?.autoKm && item.dueKm !== null && <p className="text-xs text-muted-foreground">Based on last meter reading; update it to check current distance.</p>}
          </> : <p className="text-xs text-muted-foreground">Add the last completed record to calculate the next due date or km.</p>}
          <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy||!!error} onClick={()=>openRecord(item.task)}>Record done</Button><Button variant="ghost" size="sm" disabled={busy||!!error} onClick={()=>openInterval(item.task)}>Edit interval</Button>{item.dueDate && item.last && <Button variant="ghost" size="sm" onClick={()=>downloadCalendar(item.label,item.dueDate!,item.task,item.last!.key)}><CalendarDays className="w-4 h-4 mr-1"/> Calendar</Button>}</div>
        </CardContent></Card>)}
      </section>
      <section className="space-y-3"><h2 className="text-lg font-bold">Maintenance history <span className="text-sm text-muted-foreground">({records.length})</span></h2>
        {!records.length && <p className="text-sm text-muted-foreground">No maintenance records yet.</p>}
        {records.map(r=><Card key={r.key} className="glass rounded-2xl"><CardContent className="p-4 space-y-2"><div className="flex items-start justify-between"><div><p className="font-bold">{TASKS.find(([id])=>id===r.task)?.[1] ?? 'Other'}</p><p className="text-xs text-muted-foreground">{r.date} · {km(r.odometer)}</p></div><p className="font-bold">{money(r.cost)}</p></div>{r.includeInProfit === true && r.cost > 0 && <p className="text-xs text-primary">Included in net profit</p>}{r.notes && <p className="text-sm break-words">{r.notes}</p>}<div className="flex justify-end gap-1"><Button variant="ghost" size="sm" disabled={busy||!!error} onClick={()=>openRecord(r.task,r)} aria-label="Edit record"><Pencil className="w-4 h-4"/></Button><Button variant="ghost" size="sm" disabled={busy||!!error} onClick={()=>{if(window.confirm('Delete this maintenance record?'))void submit(()=>change(d=>({...d,records:d.records.filter(x=>x.key!==r.key)})),'Record deleted.');}} aria-label="Delete record"><Trash2 className="w-4 h-4"/></Button></div></CardContent></Card>)}
      </section>
    </>}
    <BottomNav/>
  </div>;
}
