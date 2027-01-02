'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { useTracker } from '@/hooks/use-tracker';
import { useMaintenance } from '@/hooks/use-maintenance';
import { BottomNav } from '@/components/layout/bottom-nav';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Wrench, Plus, CalendarDays, Pencil, Trash2, Settings2, Loader2, ChevronDown, Check } from 'lucide-react';
import { calculateDue, calendarEvent, currentOdometer, todayLocal, emptyMaintenance, quickRecordDefaults, TASKS, CORE_TASKS, PASSION_PLUS_MANUAL, applyPassionPlusPreset, recordTasks, normalizeTasks, type Task, type Vehicle, type MaintenanceRecord, type Interval } from '@/lib/maintenance';

const num = (value: string) => value.trim() === '' ? NaN : Number(value);
const validNumber = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const km = (n: number) => Math.round(n).toLocaleString('en-IN') + ' km';
const niceDate = (date: string) => date ? new Date(date+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '';
const taskName = (task: Task) => TASKS.find(([id])=>id===task)?.[1] ?? 'Other';
const field = 'h-12 w-full min-w-0 rounded-xl bg-muted/40 text-base';
const selectClass = 'w-full h-12 rounded-xl border bg-background px-3 text-base';
type RecordForm = { key: string; task: Task; tasks: Task[]; date: string; odometer: string; cost: string; notes: string; includeInProfit: boolean; odometerEstimated: boolean };

export default function MaintenancePage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const { entries, loading: tripsLoading } = useTracker();
  const { data, loading, error, change } = useMaintenance();
  const today = todayLocal();
  const [mode, setMode] = useState<'vehicle' | 'record' | 'interval' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showExtraDue, setShowExtraDue] = useState(false);
  const [showOtherTasks, setShowOtherTasks] = useState(false);
  const [vehiclePreset, setVehiclePreset] = useState(true);
  const [past, setPast] = useState(false);
  const [vehicle, setVehicle] = useState({ name: '', odometer: '', readingDate: '', autoKm: true });
  const [record, setRecord] = useState<RecordForm>({ key: '', task: 'oil', tasks: ['oil'], date: '', odometer: '', cost: '', notes: '', includeInProfit: true, odometerEstimated: true });
  const [interval, setInterval] = useState({ task: 'oil' as Task, km: '', days: '' });

  useEffect(() => { if (!isUserLoading && !user) router.replace('/login'); }, [isUserLoading, user, router]);
  useEffect(() => { setMode(null); setMessage(''); }, [user?.uid]);

  const odometer = data.vehicle ? currentOdometer(data.vehicle, entries, today) : 0;
  const due = calculateDue(data, entries, today);
  const extraDue = due.filter(i=> !CORE_TASKS.includes(i.task) && i.status !== 'due' && i.status !== 'soon');
  const visibleDue = showExtraDue ? due : due.filter(i=> CORE_TASKS.includes(i.task) || i.status === 'due' || i.status === 'soon');
  const records = [...data.records].sort((a,b) => b.date.localeCompare(a.date) || b.odometer - a.odometer);
  const monthly = records.filter(r => r.date.startsWith(today.slice(0,7))).reduce((s,r) => s + r.cost, 0);

  function openVehicle() {
    const v = data.vehicle;
    setVehicle({ name: v?.name ?? 'Hero Passion Plus', odometer: v ? String(v.odometer) : '', readingDate: v?.readingDate ?? today, autoKm: v?.autoKm ?? true });
    setVehiclePreset(!v); setDetails(false); setMessage(''); setMode('vehicle');
  }
  function openRecord(task?: Task, existing?: MaintenanceRecord, previous = false) {
    setPast(previous); setDetails(previous || !!existing || !data.vehicle?.autoKm);
    setShowOtherTasks(existing ? recordTasks(existing).some(t=>!CORE_TASKS.includes(t)) : !!task && !CORE_TASKS.includes(task));
    setRecord(existing ? { ...existing, tasks: recordTasks(existing), odometer: String(existing.odometer), cost: String(existing.cost), includeInProfit: existing.includeInProfit === true, odometerEstimated: existing.odometerEstimated === true } :
      { key: '', task: task ?? 'oil', tasks: task ? [task] : [], cost: '', notes: '', ...quickRecordDefaults(data.vehicle, entries, today, previous) });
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
    catch { setMessage('Could not save. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  function saveVehicle(e: FormEvent) {
    e.preventDefault();
    const value = num(vehicle.odometer);
    if (!vehicle.name.trim() || !validNumber(value, 10000000) || !vehicle.readingDate || vehicle.readingDate > today)
      return setMessage('Enter your actual bike meter reading and a valid date.');
    const next: Vehicle = { ...vehicle, name: vehicle.name.trim(), odometer: value };
    void submit(() => change(d => ({ ...(!d.vehicle && vehiclePreset ? applyPassionPlusPreset(d) : d), vehicle: next })), 'Bike saved.');
  }
  function saveRecord(e: FormEvent) {
    e.preventDefault();
    const value = num(record.odometer);
    const cost = record.cost === '' && past ? 0 : num(record.cost);
    if (!record.date || record.date > today || !validNumber(value, 10000000) || !validNumber(cost, 10000000))
      return setMessage('Enter a valid date, km and amount (0 if free).');
    if (record.odometerEstimated && record.date !== today && !record.key) return setMessage('Enter the meter reading for that past date.');
    const tasks = normalizeTasks(record.tasks);
    if (!tasks.length) return setMessage('Select at least one completed service.');
    const next: MaintenanceRecord = { ...record, task: tasks[0], tasks, key: record.key || crypto.randomUUID(), odometer: value, cost, notes: record.notes.trim() };
    void submit(() => change(d => {
      if (!d.vehicle) throw new Error('Add your vehicle first.');
      if (record.key && !d.records.some(r => r.key === record.key)) throw new Error('This record no longer exists.');
      if (!record.key && d.records.length >= 300) throw new Error('Record limit reached.');
      return { ...d, records: [...d.records.filter(r => r.key !== next.key), next] };
    }), 'Saved. Next reminder updated.');
  }
  function saveInterval(e: FormEvent) {
    e.preventDefault();
    const next: Interval = { km: num(interval.km || '0'), days: num(interval.days || '0') };
    if (!validNumber(next.km, 1000000) || !validNumber(next.days, 36500) || !Number.isInteger(next.days) || !Number.isInteger(next.km))
      return setMessage('Use whole, non-negative numbers for km and days.');
    void submit(() => change(d => ({ ...d, intervals: { ...d.intervals, [interval.task]: next } })), 'Reminder updated.');
  }
  function downloadCalendar(label: string, date: string, task: Task, key: string) {
    const url = URL.createObjectURL(new Blob([calendarEvent(label, date, task + '-' + key)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ProfitRide-' + task + '.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Open the calendar file to add the alert.');
  }
  function close() { if (!busy) {setMode(null);setMessage('');} }

  if (!user || loading || tripsLoading) return <div className="h-screen grid place-items-center"><Loader2 className="animate-spin text-primary" /></div>;

  return <div className="py-5 pb-32 space-y-4">
    <header className="flex items-center justify-between">
      <h1 className="text-3xl font-black tracking-tight">Bike Service</h1>
      {data.vehicle && <Button variant="ghost" size="icon" aria-label="Reminder settings" onClick={()=>openInterval()} disabled={busy||!!error}><Settings2 className="w-5 h-5"/></Button>}
    </header>
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {message && !mode && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{message}</p>}
    {!data.vehicle ? <Card className="glass rounded-3xl"><CardContent className="p-5 space-y-4">
      <Wrench className="w-9 h-9 text-primary"/>
      <h2 className="font-bold text-xl">Set up once</h2>
      <p className="text-sm text-muted-foreground">Enter your bike's meter reading. Ride logs will update your km automatically.</p>
      <Button className="w-full h-12" disabled={!!error||busy} onClick={openVehicle}>Set up bike</Button>
    </CardContent></Card> : <>
      <Card className="rounded-3xl bg-gradient-to-br from-primary to-primary/70 text-primary-foreground border-none">
        <CardContent className="p-5">
          <div className="flex justify-between items-center gap-2"><p className="font-bold truncate">{data.vehicle.name}</p><Button size="sm" variant="secondary" onClick={openVehicle} disabled={busy||!!error}>Edit meter</Button></div>
          <div className="mt-3 text-4xl font-black tracking-tight">{data.vehicle.autoKm ? '≈ ' : ''}{km(odometer)}</div>
          <p className="text-xs opacity-90">{data.vehicle.autoKm ? 'Estimated from trip logs' : 'Last saved meter · '+niceDate(data.vehicle.readingDate)}</p>
          <div className="mt-4 pt-3 border-t border-white/20 flex justify-between items-center"><span className="text-sm">Service cost this month</span><strong className="text-lg">{money(monthly)}</strong></div>
        </CardContent>
      </Card>
      <Button className="w-full h-12 text-base rounded-xl" disabled={busy||!!error} onClick={()=>openRecord()}><Plus className="w-5 h-5 mr-2"/> Add service</Button>
      <section className="space-y-2">
        <h2 className="font-bold text-lg">Next service</h2>
        {due.length===0 && <p className="text-sm text-muted-foreground">No reminders. Add one in settings.</p>}
        {visibleDue.map(item => {
          const remaining = item.kmLeft === null ? '' : item.kmLeft <= 0 ? km(Math.abs(item.kmLeft))+' overdue' : km(item.kmLeft)+' left';
          const dateDue = item.daysLeft !== null && item.daysLeft <= 0;
          const main = !item.last ? 'Set last service' : dateDue ? 'Date due' : remaining || (item.dueDate ? niceDate(item.dueDate) : '');
          const rule = data.intervals[item.task];
          const intervalText = 'Every ' + [rule.km > 0 ? km(rule.km) : '', rule.days > 0 ? rule.days + ' days' : ''].filter(Boolean).join(' or ');
          const secondary = item.last && (item.dueDate || item.estimatedKmDate) ? (item.dueDate && (!item.estimatedKmDate || item.dueDate <= item.estimatedKmDate) ? 'By '+niceDate(item.dueDate) : 'Est. '+niceDate(item.estimatedKmDate!)) : intervalText;
          return <Card key={item.task} className="glass rounded-2xl"><CardContent className="p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0"><h3 className="font-bold text-sm">{item.label}</h3><p className={'font-bold text-base '+(item.status==='due'?'text-rose-400':item.status==='soon'?'text-amber-500':'text-foreground')}>{item.last && remaining && (data.vehicle?.autoKm || item.last.odometerEstimated) && !dateDue ? '≈ ' : ''}{main}</p>{secondary && <p className="text-xs text-muted-foreground">{secondary}</p>}</div>
              <Button variant={item.last?'outline':'secondary'} size="sm" disabled={busy||!!error} onClick={()=>openRecord(item.task,undefined,!item.last)}>{item.last?<><Check className="w-4 h-4 mr-1"/> Done</>:'Set last'}</Button>
            </div>
            {item.last && <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Details</summary><p className="mt-2">{intervalText}</p><p>Last: {niceDate(item.last.date)} · {item.last.odometerEstimated?'≈ ':''}{km(item.last.odometer)}</p>{item.dueKm!==null&&<p>Due at {item.last.odometerEstimated?'≈ ':''}{km(item.dueKm)}</p>}{item.dueDate&&<p>Calendar due: {niceDate(item.dueDate)}</p>}<div className="flex gap-1 mt-1"><Button variant="ghost" size="sm" onClick={()=>openInterval(item.task)}>Edit reminder</Button>{item.dueDate&&<Button variant="ghost" size="sm" onClick={()=>downloadCalendar(item.label,item.dueDate!,item.task,item.last!.key)}><CalendarDays className="w-4 h-4 mr-1"/> Calendar</Button>}</div></details>}
          </CardContent></Card>;
        })}
        {extraDue.length > 0 && <Button variant="ghost" className="w-full" onClick={()=>setShowExtraDue(!showExtraDue)}>{showExtraDue?'Show fewer reminders':'More reminders ('+extraDue.length+')'}</Button>}
      </section>
      <section className="space-y-2">
        <div className="flex justify-between items-center"><h2 className="font-bold text-lg">History</h2><span className="text-xs text-muted-foreground">{money(records.reduce((s,r)=>s+r.cost,0))} total</span></div>
        {!records.length && <p className="text-sm text-muted-foreground">No service records yet.</p>}
        {(showAll?records:records.slice(0,3)).map(r=><Card key={r.key} className="glass rounded-xl"><CardContent className="p-3 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1"><p className="font-bold text-sm break-words">{recordTasks(r).map(taskName).join(' + ')}</p><p className="text-xs text-muted-foreground">{niceDate(r.date)} · {r.odometerEstimated?'≈ ':''}{km(r.odometer)}</p></div>
          <strong className="text-sm">{money(r.cost)}</strong><Button size="icon" variant="ghost" className="shrink-0" aria-label="Edit service" disabled={busy||!!error} onClick={()=>openRecord(r.task,r)}><Pencil className="w-4 h-4"/></Button>
        </CardContent></Card>)}
        {records.length>3&&<Button variant="ghost" className="w-full" onClick={()=>setShowAll(!showAll)}>{showAll?'Show less':'See all history ('+records.length+')'}</Button>}
      </section>
    </>}

    <Dialog open={!!mode} onOpenChange={v=>{if(!v)close();}}>
      <DialogContent className="w-[94vw] max-w-md max-h-[87dvh] overflow-y-auto rounded-2xl p-4">
        <DialogHeader><DialogTitle>{mode==='vehicle'?(data.vehicle?'Edit bike':'Set up bike'):mode==='interval'?'Reminder settings':record.key?'Edit service':past?'Last service':'Add service'}</DialogTitle><DialogDescription>{mode==='vehicle'?'Use your actual meter at the end of a completed day.':mode==='interval'?'Set when the task is due.':past?'Enter the last known date and km.':'Select all completed jobs and enter one total bill.'}</DialogDescription></DialogHeader>
        {message&&<p role="status" className="rounded-xl bg-muted p-3 text-sm">{message}</p>}
        {mode==='vehicle'&&<form onSubmit={saveVehicle} className="space-y-3">
          <Label className="block space-y-1">Actual meter (km)<Input autoFocus className={field} type="number" inputMode="decimal" required min="0" step="0.1" placeholder="31400" value={vehicle.odometer} onChange={e=>setVehicle({...vehicle,odometer:e.target.value,readingDate:today})}/></Label>
          <p className="text-xs text-muted-foreground">{vehicle.name} · {niceDate(vehicle.readingDate)} · {vehicle.autoKm?'Auto KM on':'Auto KM off'}</p>
          {!data.vehicle && <label className="flex items-center gap-2 rounded-xl bg-primary/10 p-3 text-sm"><input type="checkbox" checked={vehiclePreset} onChange={e=>setVehiclePreset(e.target.checked)}/> Passion Plus delivery service preset</label>}
          <Button type="button" variant="ghost" className="w-full justify-between" onClick={()=>setDetails(!details)}>Bike name &amp; settings <ChevronDown className="w-4 h-4"/></Button>
          {details&&<div className="space-y-3"><Label className="block space-y-1">Bike name<Input className={field} required maxLength={80} value={vehicle.name} onChange={e=>{setVehicle({...vehicle,name:e.target.value});if(!data.vehicle)setVehiclePreset(/passion\s*plus/i.test(e.target.value));}}/></Label><Label className="block space-y-1">Reading date<Input className={field} type="date" required max={today} value={vehicle.readingDate} onChange={e=>setVehicle({...vehicle,readingDate:e.target.value})}/></Label><label className="flex gap-2 text-sm"><input type="checkbox" checked={vehicle.autoKm} onChange={e=>setVehicle({...vehicle,autoKm:e.target.checked})}/> Count trip km automatically (same bike only)</label>{data.vehicle&&<Button type="button" variant="ghost" className="w-full text-destructive" disabled={busy} onClick={()=>{if(window.confirm('Delete this bike, all maintenance records and reminders? Trip logs stay unchanged; service costs are removed from profit.'))void submit(()=>change(()=>emptyMaintenance()),'Bike and maintenance history deleted.');}}>Delete bike &amp; history</Button>}</div>}
          <Button type="submit" disabled={busy} className="w-full h-12">Save bike</Button>
        </form>}
        {mode==='record'&&<form onSubmit={saveRecord} className="space-y-3">
          <fieldset className="space-y-2"><legend className="text-sm font-medium">Jobs completed (select all)</legend>
            <div className="grid grid-cols-2 gap-2">{TASKS.filter(([id])=>showOtherTasks || CORE_TASKS.includes(id) || record.tasks.includes(id)).map(([id,label])=><button key={id} type="button" aria-pressed={record.tasks.includes(id)} className={'rounded-xl border px-3 py-2.5 text-sm text-left flex items-center gap-2 '+(record.tasks.includes(id)?'border-primary bg-primary/10 text-primary font-bold':'bg-muted/20')} onClick={()=>setRecord(r=>({...r,tasks:r.tasks.includes(id)?r.tasks.filter(t=>t!==id):[...r.tasks,id]}))}>{record.tasks.includes(id)&&<Check className="w-4 h-4 shrink-0"/>}{label}</button>)}</div>
            <Button type="button" variant="ghost" size="sm" className="w-full" onClick={()=>setShowOtherTasks(!showOtherTasks)}>{showOtherTasks?'Show fewer jobs':'Other jobs'}</Button>
          </fieldset>
          <Label className="block space-y-1">Total bill (₹){past?' · optional':''}<Input className={field} inputMode="decimal" type="number" min="0" step="0.01" placeholder="0" required={!past} value={record.cost} onChange={e=>setRecord({...record,cost:e.target.value})}/></Label>
          {!details&&<div className="rounded-xl bg-muted/40 p-3 flex justify-between items-center text-sm"><div><p>{niceDate(record.date)}</p><p className="text-xs text-muted-foreground">{record.odometerEstimated?'Estimated: ':''}{km(num(record.odometer))}</p></div><Button type="button" size="sm" variant="ghost" onClick={()=>setDetails(true)}>Edit</Button></div>}
          {!past&&<label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={!record.includeInProfit} onChange={e=>setRecord({...record,includeInProfit:!e.target.checked})}/> Exclude from profit (already counted)</label>}
          {!details&&<Button type="button" variant="ghost" className="w-full justify-between" onClick={()=>setDetails(true)}>More options <ChevronDown className="w-4 h-4"/></Button>}
          {details&&<div className="space-y-3">
            <Label className="block space-y-1">Date<Input className={field} type="date" max={today} required value={record.date} onChange={e=>setRecord({...record,date:e.target.value,odometer:!record.key&&e.target.value!==today?'':record.odometer,odometerEstimated:!record.key&&e.target.value!==today?false:record.odometerEstimated})}/></Label>
            <Label className="block space-y-1">Meter (km){record.odometerEstimated?' · estimated':''}<Input className={field} type="number" inputMode="decimal" min="0" step="0.1" required value={record.odometer} onChange={e=>setRecord({...record,odometer:e.target.value,odometerEstimated:false})}/></Label>
            {record.odometerEstimated&&<p className="text-xs text-muted-foreground">Correct with actual meter for more accurate reminders.</p>}
            {past&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={record.includeInProfit} onChange={e=>setRecord({...record,includeInProfit:e.target.checked})}/> Include old cost in profit</label>}
            <Label className="block space-y-1">Notes (optional)<Textarea maxLength={500} value={record.notes} onChange={e=>setRecord({...record,notes:e.target.value})}/></Label>
            {record.key&&<Button type="button" variant="ghost" disabled={busy} className="w-full text-destructive" onClick={()=>{if(window.confirm('Delete this record? The next reminder and included profit cost will recalculate.'))void submit(()=>change(d=>({...d,records:d.records.filter(r=>r.key!==record.key)})),'Record deleted.');}}><Trash2 className="w-4 h-4 mr-2"/> Delete record</Button>}
          </div>}
          <p className="text-xs text-muted-foreground">One bill only. Each selected job resets its own reminder.</p>
          <Button type="submit" disabled={busy} className="w-full h-12">{busy?'Saving…':record.key?'Save changes':'Save service'}</Button>
        </form>}
        {mode==='interval'&&<form onSubmit={saveInterval} className="space-y-3">
          <Label className="block space-y-1">Service<select className={selectClass} value={interval.task} onChange={e=>openInterval(e.target.value as Task)}>{TASKS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Label>
          <div className="grid grid-cols-2 gap-3"><Label className="block space-y-1">Every (km)<Input className={field} type="number" min="0" step="1" value={interval.km} onChange={e=>setInterval({...interval,km:e.target.value})}/></Label><Label className="block space-y-1">Every (days)<Input className={field} type="number" min="0" step="1" value={interval.days} onChange={e=>setInterval({...interval,days:e.target.value})}/></Label></div>
          <p className="text-xs text-muted-foreground">0 turns off that limit. Follow your bike manual.</p>
          <details className="rounded-xl bg-muted/40 p-3 text-sm"><summary className="cursor-pointer font-medium">Passion Plus schedule</summary>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground"><li>Oil change: 4,000 km or 180 days (delivery preset; Hero normally 6,000 km)</li><li>Full service: 6,000 km or 180 days</li><li>Chain workshop check / clean / lube: 2,000 km; lubricate sooner when dry or dusty</li><li>Air filter replacement: 18,000 km (earlier if dusty)</li><li>Spark plug replacement: 12,000 km</li><li>Fork oil replacement: 30,000 km or 2 years</li></ul>
            <a className="text-xs underline text-primary" href={PASSION_PLUS_MANUAL} target="_blank" rel="noreferrer">Hero owner manual</a>
            <Button type="button" variant="outline" className="w-full mt-3" disabled={busy} onClick={()=>{if(window.confirm('Apply Passion Plus intervals? Existing service history and other custom reminders will stay; the six preset intervals will be updated.')) void submit(()=>change(applyPassionPlusPreset),'Passion Plus preset applied.');}}>Apply Passion Plus preset</Button>
          </details>
          <Button type="submit" className="w-full h-12" disabled={busy}>Save reminder</Button>
          <Button type="button" variant="ghost" className="w-full text-destructive" disabled={busy} onClick={()=>{void submit(()=>change(d=>({...d,intervals:{...d.intervals,[interval.task]:{km:0,days:0}}})),'Reminder removed.');}}>Remove reminder</Button>
        </form>}
      </DialogContent>
    </Dialog>
    <BottomNav/>
  </div>;
}
