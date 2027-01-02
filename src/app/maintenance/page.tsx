'use client';

import { useEffect, useState, useRef, type FormEvent } from 'react';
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
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Wrench, Plus, CalendarDays, Pencil, Trash2, Loader2, ChevronDown, Check, Droplet, Link2, Gauge, Wallet, History, CircleAlert, ChevronRight, Bike, Clock, Bell, ArrowLeft, Wind, Zap, CircleDot, Battery, ShieldCheck, FileCheck2, Search, SlidersHorizontal, X, BellOff } from 'lucide-react';
import { calculateDue, prioritizeServices, inactiveReminderTasks, filterMaintenanceHistory, type HistoryDateFilter, serviceJobStatus, recordIntervalChoice, applyRecordIntervals, setReminderInterval, addCalendarDays, type RecordIntervalDraft, nextServiceDate, calendarEvent, currentOdometer, loggedKmForDate, readingDayAdditionalKm, todayLocal, emptyMaintenance, quickRecordDefaults, TASKS, INDIVIDUAL_TASKS, CORE_TASKS, recordTasks, normalizeTasks, type Task, type Vehicle, type MaintenanceRecord, type Interval } from '@/lib/maintenance';

const num = (value: string) => value.trim() === '' ? NaN : Number(value);
const validNumber = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const km = (n: number) => Math.round(n).toLocaleString('en-IN') + ' km';
const niceDate = (date: string) => date ? new Date(date+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '';
const taskName = (task: Task) => TASKS.find(([id])=>id===task)?.[1] ?? 'Other';
const field = 'h-12 w-full min-w-0 rounded-xl border-border bg-muted/30 text-base shadow-none focus-visible:ring-primary';
const taskIcon = (task: Task) => task==='oil'||task==='forkOil'?Droplet:task==='chain'?Link2:task==='airFilter'?Wind:task==='sparkPlug'?Zap:task==='tyres'||task==='puncture'?CircleDot:task==='battery'?Battery:task==='insurance'||task==='puc'?FileCheck2:task==='brakes'?ShieldCheck:Wrench;
const statusStyles = { due: {label:'Due now',badge:'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',bar:'bg-red-500',value:'text-red-700 dark:text-red-300'}, soon: {label:'Due soon',badge:'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',bar:'bg-amber-500',value:'text-amber-700 dark:text-amber-300'}, ok: {label:'On track',badge:'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',bar:'bg-emerald-500',value:'text-foreground'}, missing: {label:'Not set',badge:'bg-muted text-muted-foreground',bar:'bg-muted',value:'text-foreground'} } as const;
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
  const [reminderFilter,setReminderFilter]=useState<'active'|'inactive'>('active');
  const [historySearch,setHistorySearch]=useState('');
  const [historyJob,setHistoryJob]=useState<Task|'all'>('all');
  const [historyPeriod,setHistoryPeriod]=useState<HistoryDateFilter>('all');
  const [showHistoryFilters,setShowHistoryFilters]=useState(false);
  const [showOtherTasks, setShowOtherTasks] = useState(false);
  const [intervalEditing, setIntervalEditing] = useState(false);
  const [showOtherReminders, setShowOtherReminders] = useState(false);
  const [past, setPast] = useState(false);
  const [meterDateTouched, setMeterDateTouched] = useState(false);
  const [includedKmTouched,setIncludedKmTouched]=useState(false);
  const dialogTitleRef = useRef<HTMLHeadingElement>(null);
  const recordScrollRef=useRef<HTMLDivElement>(null);
  const recordReminderRef=useRef<HTMLElement>(null);
  const [vehicle, setVehicle] = useState({ name: '', odometer: '', readingDate: '', autoKm: true, countReadingDay: true, includedKm: '0' });
  const [record, setRecord] = useState<RecordForm>({ key: '', task: 'oil', tasks: ['oil'], date: '', odometer: '', cost: '', notes: '', includeInProfit: true, odometerEstimated: true });
  const [recordRules,setRecordRules]=useState<Partial<Record<Task,{km:string;days:string}>>>({});
  const [showRecordReminders,setShowRecordReminders]=useState(false);
  const [editingRecordRule,setEditingRecordRule]=useState<Task|null>(null);
  const [interval, setInterval] = useState({ task: 'oil' as Task, km: '', days: '' });

  useEffect(() => { if (!isUserLoading && !user) router.replace('/login'); }, [isUserLoading, user, router]);
  useEffect(() => { setMode(null); setMessage(''); setReminderFilter('active');setHistorySearch('');setHistoryJob('all');setHistoryPeriod('all');setShowHistoryFilters(false);setShowAll(false); }, [user?.uid]);

  const odometer = data.vehicle ? currentOdometer(data.vehicle, entries, today) : 0;
  const todayLogged = loggedKmForDate(entries,today);
  const readingDayLogged = data.vehicle ? loggedKmForDate(entries,data.vehicle.readingDate) : 0;
  const readingDayExcluded = data.vehicle?.autoKm && readingDayLogged > 0 ? readingDayLogged-readingDayAdditionalKm(data.vehicle,entries) : 0;
  const due = prioritizeServices(calculateDue(data, entries, today));
  const urgentCount = due.filter(i=>i.status === 'due').length;
  const soonCount = due.filter(i=>i.status === 'soon').length;
  const missingCore = due.filter(i=>CORE_TASKS.includes(i.task) && i.status === 'missing').length;
  const inactive = inactiveReminderTasks(data);
  const records = [...data.records].sort((a,b) => b.date.localeCompare(a.date) || b.odometer - a.odometer);
  const historyFiltered=!!historySearch.trim()||historyJob!=='all'||historyPeriod!=='all';
  const historyFilterCount=Number(historyJob!=='all')+Number(historyPeriod!=='all');
  const historyResults=filterMaintenanceHistory(records,historySearch,historyJob,historyPeriod,today);
  const historyLimit=historyFiltered?8:3;
  function clearHistoryFilters(){setHistorySearch('');setHistoryJob('all');setHistoryPeriod('all');setShowAll(false);}
  const monthly = records.filter(r => r.date.startsWith(today.slice(0,7))).reduce((s,r) => s + r.cost, 0);
  const selectedJobs = record.tasks.filter(t=>t!=='service');
  const legacyVisit = !!record.key && record.tasks.includes('service');
  const overrides = Object.fromEntries(Object.entries(recordRules).map(([task,rule])=>[task,{km:num(rule.km||'0'),days:num(rule.days||'0')}])) as RecordIntervalDraft;
  const originalRecord = data.records.find(r=>r.key===record.key);
  const originalTasks = originalRecord ? recordTasks(originalRecord):[];
  const ruleChoice = (task:Task)=>recordIntervalChoice(data,task,overrides,!record.key||!originalTasks.includes(task));
  const activeRecordReminders = selectedJobs.filter(task=>{const i=ruleChoice(task).interval;return i.km>0||i.days>0;}).length;
  const suggestedCount = selectedJobs.filter(task=>ruleChoice(task).source==='suggested').length;
  function jumpToRecordReminders() {
    setShowRecordReminders(true);
    requestAnimationFrame(()=>{const body=recordScrollRef.current;const section=recordReminderRef.current;if(body&&section) body.scrollTo({top:body.scrollTop+section.getBoundingClientRect().top-body.getBoundingClientRect().top-8,behavior:'smooth'});});
  }
  function editRecordRule(task:Task) {
    const rule=ruleChoice(task).interval;
    setRecordRules(r=>({...r,[task]:r[task]??{km:rule.km?String(rule.km):'',days:rule.days?String(rule.days):''}}));
    setEditingRecordRule(v=>v===task?null:task);
  }
  const visitMeter = record.odometer.trim() && Number.isFinite(num(record.odometer)) && num(record.odometer)>=0 ? num(record.odometer) : null;
  const visitStatus = (task: Task) => serviceJobStatus(data,task,record.date,visitMeter,record.key);
  const dueJobs = INDIVIDUAL_TASKS.map(([task])=>task).filter(task=>!['insurance','puc','puncture','other'].includes(task)&&visitStatus(task).status==='due'&&!record.tasks.includes(task));
  function toggleJob(id: Task) {
    if(id==='service') return;
    setRecord(r=>({...r,tasks:r.tasks.includes(id)?r.tasks.filter(t=>t!==id):[...r.tasks,id]}));
  }

  function openVehicle() {
    const v = data.vehicle;
    setVehicle({ name: v?.name ?? 'My vehicle', odometer: v ? String(v.odometer) : '', readingDate: v?.readingDate ?? today, autoKm: v?.autoKm ?? true, countReadingDay: v ? typeof v.readingDayIncludedKm==='number' : true, includedKm: String(v?.readingDayIncludedKm ?? (v ? 0 : todayLogged)) });
    setMeterDateTouched(false); setIncludedKmTouched(false); setDetails(false); setMessage(''); setMode('vehicle');
  }
  function openRecord(task?: Task, existing?: MaintenanceRecord, previous = false) {
    setRecordRules({});setEditingRecordRule(null);setShowRecordReminders(false);
    setPast(previous); setDetails(previous || (!existing && !data.vehicle?.autoKm) || (!!existing && (!existing.date || !Number.isFinite(existing.odometer))));
    setShowOtherTasks(false); // Selected/urgent extras are already visible; do not expand all jobs when editing.
    setRecord(existing ? { ...existing, tasks: recordTasks(existing), odometer: String(existing.odometer), cost: String(existing.cost), includeInProfit: existing.includeInProfit === true, odometerEstimated: existing.odometerEstimated === true } :
      { key: '', task: task ?? 'oil', tasks: task && task!=='service' ? [task] : [], cost: '', notes: '', ...quickRecordDefaults(data.vehicle, entries, today, previous) });
    setMessage(''); setMode('record');
  }
  function openInterval(task?: Task) {
    setIntervalEditing(!!task);
    if (task) {
      const i = data.intervals[task];
      setInterval({ task, km: i.km ? String(i.km) : '', days: i.days ? String(i.days) : '' });
    } else setShowOtherReminders(false);
    setMessage(''); setMode('interval');
  }
  async function submit(action: () => Promise<void>, success: string, stayInSettings = false) {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await action();
      if (stayInSettings) setIntervalEditing(false);
      else setMode(null);
      setMessage(success);
    }
    catch { setMessage('Could not save. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  function saveVehicle(e: FormEvent) {
    e.preventDefault();
    const value = num(vehicle.odometer);
    if (!vehicle.name.trim() || !validNumber(value, 10000000) || !vehicle.readingDate || vehicle.readingDate > today)
      return setMessage('Enter your vehicle name, actual meter reading and valid date.');
    const included = num(vehicle.includedKm);
    if (vehicle.countReadingDay && !validNumber(included,10000000)) return setMessage('Enter how many km are already included in the reading (0 if none).');
    const next: Vehicle = { name: vehicle.name.trim(), odometer: value, readingDate: vehicle.readingDate, autoKm: vehicle.autoKm, readingDayIncludedKm: vehicle.countReadingDay ? included : null };
    void submit(() => change(d => ({ ...d, vehicle: next })), 'Vehicle saved.');
  }
  function saveRecord(e: FormEvent) {
    e.preventDefault();
    const value = num(record.odometer);
    const cost = record.cost === '' && past ? 0 : num(record.cost);
    if (!record.date || record.date > today || !validNumber(value, 10000000) || !validNumber(cost, 10000000))
      return setMessage('Enter a valid date, km and amount (0 if free).');
    if (record.odometerEstimated && record.date !== today && (!record.key || data.records.find(r=>r.key===record.key)?.date !== record.date)) return setMessage('Enter the meter reading for that past date.');
    const tasks = normalizeTasks(record.tasks).filter(t=>t!=='service'||legacyVisit);
    if (!tasks.length) return setMessage('Select at least one completed service.');
    for(const task of tasks){
      const rule=overrides[task];
      if(rule&&(!validNumber(rule.km,1000000)||!validNumber(rule.days,36500)||!Number.isInteger(rule.km)||!Number.isInteger(rule.days))){
        setEditingRecordRule(task);setShowRecordReminders(true);
        return setMessage('Use whole, non-negative numbers for reminder km and days.');
      }
    }
    const next: MaintenanceRecord = { ...record, task: tasks.includes('service')?'service':tasks[0], tasks, key: record.key || crypto.randomUUID(), odometer: value, cost, notes: record.notes.trim() };
    void submit(() => change(d => {
      if (!d.vehicle) throw new Error('Add your vehicle first.');
      if (record.key && !d.records.some(r => r.key === record.key)) throw new Error('This record no longer exists.');
      if (!record.key && d.records.length >= 300) throw new Error('Record limit reached.');
      const original=d.records.find(r=>r.key===record.key);
      const allowSuggestions=original?tasks.filter(t=>!recordTasks(original).includes(t)):true;
      return { ...applyRecordIntervals(d,tasks,overrides,allowSuggestions), records: [...d.records.filter(r => r.key !== next.key), next] };
    }), 'Saved. Next reminder updated.');
  }
  function saveInterval(e: FormEvent) {
    e.preventDefault();
    const next: Interval = { km: num(interval.km || '0'), days: num(interval.days || '0') };
    if (!validNumber(next.km, 1000000) || !validNumber(next.days, 36500) || !Number.isInteger(next.days) || !Number.isInteger(next.km))
      return setMessage('Use whole, non-negative numbers for km and days.');
    if (!next.km && !next.days) return setMessage('Enter a distance or time limit. To disable an existing reminder, use Turn off reminder.');
    void submit(() => change(d => setReminderInterval(d,interval.task,next)), 'Reminder saved.', true);
  }
  function downloadCalendar(label: string, date: string, task: Task, key: string) {
    const url = URL.createObjectURL(new Blob([calendarEvent(label, date, task + '-' + key)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ProfitRide-' + task + '.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Import the calendar file for a phone alert. Export again if the estimate changes.');
  }
  function close() { if (!busy) {setMode(null);setMessage('');} }

  if (!user || loading || tripsLoading) return <div className="h-screen grid place-items-center"><Loader2 className="animate-spin text-primary" /></div>;

  return <div className="py-4 pb-28 space-y-5 md:relative md:left-1/2 md:-translate-x-1/2 md:w-[min(56rem,calc(100vw_-_2rem))]">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Bike className="h-4 w-4 text-primary" aria-hidden/> MY VEHICLE</div>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">Bike Service</h1>
      </div>
      {data.vehicle && <Button variant="outline" size="sm" className="h-11 w-11 min-[390px]:w-auto shrink-0 rounded-xl bg-card shadow-sm p-0 min-[390px]:px-3" aria-label="Reminder settings" onClick={()=>openInterval()} disabled={busy||!!error}><Bell className="w-5 h-5"/><span className="hidden min-[390px]:inline ml-2">Reminders</span></Button>}
    </header>
    {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {message && !mode && <p role="status" className="flex items-start gap-2 rounded-xl border bg-card p-3 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"/>{message}</p>}
    {!data.vehicle ? <Card className="rounded-3xl overflow-hidden border-primary/20 bg-card shadow-sm"><CardContent className="p-5 sm:p-6 space-y-4">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Bike className="w-8 h-8"/></div>
      <div className="space-y-1"><h2 className="font-bold text-xl">Set up your vehicle once</h2><p className="text-sm text-muted-foreground">Your trip logs update your km. We calculate when maintenance is due.</p></div>
      <div className="rounded-xl border border-border bg-muted/30 p-3 flex items-center gap-3"><Bell className="w-5 h-5 text-primary shrink-0"/><p className="text-sm text-muted-foreground">Choose your own service reminders for any vehicle.</p></div>
      <Button className="w-full h-12 rounded-xl text-base font-semibold" disabled={!!error||busy} onClick={openVehicle}>Set up vehicle <ChevronRight className="w-5 h-5 ml-1"/></Button>
    </CardContent></Card> : <>
      <section className="space-y-3">
        <Card className="relative overflow-hidden rounded-[1.5rem] border border-sky-500/20 bg-gradient-to-br from-[#102e49] via-[#10283d] to-[#091c2d] text-white shadow-lg">
          <Gauge className="absolute -right-7 -bottom-14 h-44 w-44 text-sky-300/10 pointer-events-none" aria-hidden/>
          <CardContent className="relative p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><Bike className="h-5 w-5 text-sky-200"/></div><div className="min-w-0"><p className="font-semibold text-sm break-words [overflow-wrap:anywhere]">{data.vehicle.name}</p><p className="text-xs text-sky-100/80">{data.vehicle.autoKm?'Auto KM on':'Manual meter'}</p></div></div>
              <Button variant="outline" size="sm" aria-label="Edit meter" className="h-11 shrink-0 rounded-xl border-white/20 bg-white/10 px-2.5 text-white hover:bg-white/20 hover:text-white" onClick={openVehicle} disabled={busy||!!error}><Pencil className="w-4 h-4 mr-1.5"/>Edit meter</Button>
            </div>
            <div className="mt-4 md:flex md:items-end md:justify-between md:gap-6">
              <div className="min-w-0">
                <p className="text-xs font-medium text-sky-100/80">{data.vehicle.autoKm?'Estimated odometer':'Last saved odometer'}</p>
                <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-[clamp(1.85rem,8vw,2.6rem)] font-bold tabular-nums tracking-tight leading-tight">{data.vehicle.autoKm?'≈ ':''}{Math.round(odometer).toLocaleString('en-IN')}</span><span className="text-sm font-medium text-sky-100/80">km</span></div>
                <p className="mt-1 text-[11px] text-sky-100/80">{data.vehicle.autoKm?'+'+km(Math.max(0,odometer-data.vehicle.odometer))+' from logs since reading':'Reading · '+niceDate(data.vehicle.readingDate)}</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 md:mt-0 md:flex-1 md:max-w-sm">
                <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 min-w-0"><p className="flex items-center gap-1.5 text-[11px] text-sky-100/90"><Gauge className="h-3.5 w-3.5 shrink-0"/>Today's ride</p><p className="mt-1 text-base sm:text-xl font-bold tabular-nums break-words">{km(todayLogged)}</p></div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 min-w-0"><p className="flex items-center gap-1.5 text-[11px] text-sky-100/90"><Wallet className="h-3.5 w-3.5 shrink-0"/>This month</p><p className="mt-1 text-base sm:text-xl font-bold tabular-nums break-words">{money(monthly)}</p></div>
              </div>
            </div>
          </CardContent>
        </Card>
        {data.vehicle.autoKm&&data.vehicle.readingDate===today&&readingDayExcluded>0&&<div className="rounded-xl border border-amber-400/40 bg-amber-50 dark:bg-amber-500/10 p-3 flex items-center gap-2 text-xs"><CircleAlert className="w-4 h-4 shrink-0 text-amber-600"/><p className="flex-1 min-w-0">{km(readingDayExcluded)} of today's log is excluded to avoid double counting. If your meter was read before riding, correct it in Edit meter.</p><Button variant="outline" size="sm" className="h-10 shrink-0" onClick={openVehicle}>Edit</Button></div>}
        <Button className="w-full h-12 text-base rounded-xl font-semibold text-slate-950 shadow-md shadow-primary/20" disabled={busy||!!error} onClick={()=>openRecord()}><Plus className="w-5 h-5 mr-2"/> Add service</Button>
      </section>
      <section className="space-y-3" aria-labelledby="next-service-title">
        <div className="flex items-center justify-between gap-2"><h2 id="next-service-title" className="font-bold text-lg">Next service</h2><div className="flex flex-wrap justify-end gap-1.5 text-[11px] font-semibold">{reminderFilter==='active'&&urgentCount>0&&<span className="rounded-full bg-red-100 dark:bg-red-500/20 px-2 py-1 text-red-800 dark:text-red-200">{urgentCount} due</span>}{reminderFilter==='active'&&soonCount>0&&<span className="rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-1 text-amber-800 dark:text-amber-200">{soonCount} soon</span>}{reminderFilter==='active'&&!urgentCount&&!soonCount&&due.length>0&&<span className="rounded-full bg-muted px-2 py-1 text-muted-foreground">{due.length} active</span>}</div></div>
        <div role="group" aria-label="Filter reminders" className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-muted/40 p-1">
          <button type="button" aria-pressed={reminderFilter==='active'} onClick={()=>setReminderFilter('active')} className={'flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-semibold transition-colors '+(reminderFilter==='active'?'bg-card text-primary shadow-sm':'text-muted-foreground hover:text-foreground')}><Bell className="h-4 w-4 shrink-0"/> Active <span className={'rounded-full px-2 py-0.5 text-xs '+(reminderFilter==='active'?'bg-primary/10':'bg-muted')}>{due.length}</span></button>
          <button type="button" aria-pressed={reminderFilter==='inactive'} onClick={()=>setReminderFilter('inactive')} className={'flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-semibold transition-colors '+(reminderFilter==='inactive'?'bg-card text-primary shadow-sm':'text-muted-foreground hover:text-foreground')}><BellOff className="h-4 w-4 shrink-0"/> Inactive <span className={'rounded-full px-2 py-0.5 text-xs '+(reminderFilter==='inactive'?'bg-primary/10':'bg-muted')}>{inactive.length}</span></button>
        </div>
        {reminderFilter==='active'?<>
        {missingCore > 0 && <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-3">
          <History className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden/>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Add your last service</p><p className="mt-1 text-xs text-muted-foreground">One entry for all jobs from the same visit.</p></div>
          <Button variant="outline" size="sm" className="h-11 shrink-0 rounded-xl" onClick={()=>openRecord(undefined,undefined,true)} disabled={busy||!!error}>Add past</Button>
        </div>}
        {due.length===0 && <Card className="rounded-2xl border border-dashed bg-card"><CardContent className="p-4 flex flex-col gap-3"><div className="flex gap-3 items-center"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Bell className="h-5 w-5"/></div><div><p className="font-semibold text-sm">Set your service reminders</p><p className="text-xs text-muted-foreground mt-1">Choose your own distance or day limits. We'll track them from your records.</p></div></div><Button className="h-11 rounded-xl" onClick={()=>setReminderFilter('inactive')} disabled={busy||!!error}>View inactive reminders <ChevronRight className="ml-1 h-4 w-4"/></Button></CardContent></Card>}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {due.map(item => {
          const remaining = item.kmLeft === null ? '' : item.kmLeft < 0 ? km(Math.abs(item.kmLeft))+' overdue' : item.kmLeft===0 ? 'Due now' : km(item.kmLeft)+' left';
          const dateDue = item.daysLeft !== null && item.daysLeft <= 0;
          const dateRemaining = item.daysLeft === null ? '' : item.daysLeft < 0 ? Math.abs(item.daysLeft)+' days overdue' : item.daysLeft===0 ? 'Due today' : item.daysLeft+' days left';
          const main = !item.last ? 'Last service not set' : dateDue ? dateRemaining : remaining || dateRemaining;
          const rule = data.intervals[item.task];
          const intervalText = 'Every ' + [rule.km > 0 ? km(rule.km) : '', rule.days > 0 ? rule.days + ' days' : ''].filter(Boolean).join(' or ');
          const nextDate = nextServiceDate(item);
          const secondary = item.last ? [item.dueKm !== null ? 'Target: '+(item.last.odometerEstimated?'≈ ':'')+km(item.dueKm):'', nextDate && item.status !== 'due' ? (nextDate.estimated?'Est. ':'By ')+niceDate(nextDate.date):''].filter(Boolean).join(' · ') : intervalText;
          const Icon = taskIcon(item.task);
          const theme = statusStyles[item.status];
          const approximate = !!item.last && item.kmLeft!==null && item.kmLeft!==0 && (data.vehicle?.autoKm || item.last.odometerEstimated) && !dateDue;
          return <Card key={item.task} className={'rounded-2xl border bg-card shadow-sm '+(item.status==='due'?'border-red-400/70 dark:border-red-500/50':item.status==='soon'?'border-amber-400/60 dark:border-amber-500/40':'border-border/80')}><CardContent className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0"><div className="flex items-center justify-center h-8 w-8 rounded-lg bg-primary/10 text-primary shrink-0"><Icon className="h-5 w-5" aria-hidden/></div><h3 className="font-semibold text-sm leading-snug">{item.label}</h3></div>
              <span className={'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold '+theme.badge}>{theme.label}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><p className={'font-bold leading-tight tabular-nums '+(item.last?'text-[1.2rem]':'text-base')+' '+theme.value}>{approximate?'≈ ':''}{main}</p><p className="mt-1 text-xs leading-snug text-muted-foreground">{secondary}</p></div>
              <Button variant={item.last?'outline':'default'} className="h-11 shrink-0 rounded-xl min-w-[76px] px-2.5 font-semibold shadow-none" disabled={busy||!!error} onClick={()=>openRecord(item.task,undefined,!item.last)}>{item.last?<><Check className="w-4 h-4 mr-1.5"/> Done</>:'Set last'}</Button>
            </div>
            {item.last && <>
              <div className="h-1 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label={item.label+' interval used'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress)}><div className={'h-full rounded-full '+theme.bar} style={{width:item.progress+'%'}}/></div>
              <details className="text-xs text-muted-foreground"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden py-1 font-medium flex items-center gap-1"><ChevronDown className="w-3.5 h-3.5"/> Details</summary><div className="mt-2 rounded-xl bg-muted/40 p-3 space-y-1"><p>{intervalText}</p>{item.dueKm!==null&&<p>Distance since service: {data.vehicle?.autoKm||item.last.odometerEstimated?'≈ ':''}{km(Math.max(0,odometer-item.last.odometer))}</p>}<p>Last: {niceDate(item.last.date)} · {item.last.odometerEstimated?'≈ ':''}{km(item.last.odometer)}</p>{item.dueKm!==null&&<p>Due at {item.last.odometerEstimated?'≈ ':''}{km(item.dueKm)}</p>}{item.dueDate&&<p>Calendar due: {niceDate(item.dueDate)}</p>}<div className="flex flex-wrap gap-1 pt-1"><Button variant="ghost" className="h-10 px-2" size="sm" onClick={()=>openInterval(item.task)}>Edit reminder</Button>{nextDate&&item.status!=='due'&&nextDate.date>=today&&<Button variant="ghost" className="h-10 px-2" size="sm" onClick={()=>downloadCalendar(item.label,nextDate.date,item.task,item.last!.key)}><CalendarDays className="w-4 h-4 mr-1"/> {nextDate.estimated?"Est. calendar":"Calendar"}</Button>}</div></div></details>
            </>}
          </CardContent></Card>;
        })}
        </div>
        </>:<>
          {inactive.length===0?<p className="rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">All individual reminders are active.</p>:<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">{inactive.map(([task,label])=>{
            const Icon=taskIcon(task);
            const last=serviceJobStatus(data,task,today,odometer).last;
            return <Card key={task} className="rounded-2xl border bg-card"><CardContent className="p-3 flex items-center gap-2.5">
              <div className="h-9 w-9 shrink-0 rounded-xl bg-muted text-muted-foreground grid place-items-center"><Icon className="h-5 w-5"/></div>
              <div className="flex-1 min-w-0"><h3 className="font-semibold text-sm leading-snug">{label}</h3><p className="text-xs text-muted-foreground mt-0.5">Reminder off</p>{last&&<p className="text-[11px] text-muted-foreground leading-snug mt-1">Last: {niceDate(last.date)} · {last.odometerEstimated?'≈ ':''}{km(last.odometer)}</p>}</div>
              <Button type="button" size="sm" variant="outline" aria-label={'Set '+label+' reminder'} disabled={busy||!!error} onClick={()=>openInterval(task)} className="h-11 shrink-0 rounded-xl px-2.5"><Plus className="h-3.5 w-3.5 mr-1"/> Set</Button>
            </CardContent></Card>;
          })}</div>}
        </>}
      </section>
      <section className="space-y-3" aria-labelledby="history-title">
        <div className="flex justify-between items-end gap-2"><h2 id="history-title" className="font-bold text-lg flex items-center gap-2"><History className="h-4 w-4 text-muted-foreground"/> History</h2><span className="text-sm font-medium text-muted-foreground">{money(historyResults.reduce((sum,r)=>sum+r.cost,0))} {historyFiltered?'matched':'total'}</span></div>
        <div className="space-y-2">
          <div className="flex gap-2 items-center">
            <div className="relative flex-1 min-w-0"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"/><Input aria-label="Search history" type="text" inputMode="search" placeholder="Search history" autoComplete="off" value={historySearch} onChange={e=>{setHistorySearch(e.target.value);setShowAll(false);}} className={'h-11 w-full min-w-0 rounded-xl bg-card pl-9 text-base md:text-base '+(historySearch?'pr-9':'pr-3')}/>{historySearch&&<button type="button" aria-label="Clear history search" onClick={()=>{setHistorySearch('');setShowAll(false);}} className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 grid place-items-center rounded-lg text-muted-foreground hover:bg-muted"><X className="h-4 w-4"/></button>}</div>
            <Button type="button" variant="outline" aria-expanded={showHistoryFilters} aria-controls="history-filters" onClick={()=>setShowHistoryFilters(v=>!v)} className={'h-11 rounded-xl shrink-0 px-2.5 '+(historyFilterCount?'border-primary text-primary':'')}><SlidersHorizontal className="h-4 w-4 mr-1.5"/> Filter{historyFilterCount>0?' ('+historyFilterCount+')':''}</Button>
          </div>
          {showHistoryFilters&&<div id="history-filters" className="rounded-xl border bg-card p-3 space-y-2">
            <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2">
              <Label className="text-xs font-semibold min-w-0 space-y-1"><span className="block">Job</span><div className="relative min-w-0"><select aria-label="History job" value={historyJob} onChange={e=>{setHistoryJob(e.target.value as Task|'all');setShowAll(false);}} className="block min-w-0 w-full max-w-full h-11 appearance-none rounded-lg border border-input bg-background text-foreground pl-2 pr-8 text-base md:text-base dark:[color-scheme:dark]"><option value="all">All jobs</option>{INDIVIDUAL_TASKS.map(([task,label])=><option key={task} value={task}>{label}</option>)}</select><ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/></div></Label>
              <Label className="text-xs font-semibold min-w-0 space-y-1"><span className="block">Date</span><div className="relative min-w-0"><select aria-label="History date" value={historyPeriod} onChange={e=>{setHistoryPeriod(e.target.value as HistoryDateFilter);setShowAll(false);}} className="block min-w-0 w-full max-w-full h-11 appearance-none rounded-lg border border-input bg-background text-foreground pl-2 pr-8 text-base md:text-base dark:[color-scheme:dark]"><option value="all">All dates</option><option value="thisMonth">This month</option><option value="lastMonth">Last month</option><option value="last30">Last 30 days</option></select><ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/></div></Label>
            </div>
          </div>}
          {historyFiltered&&<div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><p role="status">{historyResults.length} of {records.length} records{historyJob!=='all'?' · whole bills':''}</p><Button type="button" variant="ghost" size="sm" onClick={clearHistoryFilters} className="h-9 px-2 text-primary text-xs">Clear all</Button></div>}
        </div>
        {!historyResults.length&&<p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{records.length?'No matching service records.':'No service records yet.'}</p>}
        {historyResults.length>0&&<div className="rounded-2xl border border-border bg-card divide-y divide-border/80">
        {(showAll?historyResults:historyResults.slice(0,historyLimit)).map(r=>{
          const jobs=recordTasks(r);
          const isFull=jobs.includes('service');
          const included=jobs.filter(t=>t!=='service');
          return <div key={r.key} className="p-3 flex items-center justify-between gap-2 sm:p-4">
            <div className="min-w-0 flex-1"><p className="font-semibold text-sm leading-snug break-words">{isFull?'Full service (previous visit)':jobs.length>1?'Service visit':jobs.map(taskName).join(' + ')}</p>
              {(isFull||jobs.length>1)&&included.length>0&&<p className="mt-1 text-xs leading-relaxed text-foreground/80 break-words">{included.map(taskName).join(' · ')}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{niceDate(r.date)} · {r.odometerEstimated?'≈ ':''}{km(r.odometer)}</p>
              {historySearch.trim()&&r.notes&&<p className="mt-1 text-xs text-muted-foreground line-clamp-2 break-words">{r.notes}</p>}
            </div>
            <strong className="shrink-0 text-sm font-semibold tabular-nums">{money(r.cost)}</strong><Button size="icon" variant="ghost" className="shrink-0 h-11 w-11 rounded-xl" aria-label="Edit service" disabled={busy||!!error} onClick={()=>openRecord(r.task,r)}><Pencil className="w-4 h-4"/></Button>
          </div>;
        })}
        </div>}
        {historyResults.length>historyLimit&&<Button variant="outline" className="w-full h-11 rounded-xl" onClick={()=>setShowAll(!showAll)}>{showAll?'Show less':'See all history ('+historyResults.length+')'}</Button>}
      </section>
    </>}

    <Dialog open={!!mode} onOpenChange={v=>{if(!v)close();}}>
      <DialogContent onOpenAutoFocus={event=>{if((mode==='vehicle'||mode==='record')&&dialogTitleRef.current){event.preventDefault();dialogTitleRef.current.focus({preventScroll:true});}}} className={mode==='record'?'w-[96vw] max-w-lg max-h-[94dvh] flex flex-col overflow-hidden rounded-2xl border-border bg-background p-0 gap-0':'w-[94vw] max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl border-border bg-background p-4 gap-4 sm:p-6'}>
        <DialogHeader className={mode==='record'?'text-left shrink-0 border-b px-4 py-3 pr-10':'text-left pr-7'}><DialogTitle ref={dialogTitleRef} tabIndex={-1} className="text-xl font-bold leading-tight outline-none">{mode==='vehicle'?(data.vehicle?'Edit meter':'Set up vehicle'):mode==='interval'?(intervalEditing?'Edit reminder':'Reminder settings'):record.key?'Edit service':past?'Last service':'Add service'}</DialogTitle><DialogDescription>{mode==='vehicle'?'Manage your vehicle details and actual meter reading.':mode==='interval'?(intervalEditing?'Choose a distance or time limit for this service.':'Choose which services you want to track.'):past?'Enter the last known date and km.':'Choose jobs · enter bill · save.'}</DialogDescription></DialogHeader>
        {message&&<p role="status" className={mode==='record'?'mx-3 mt-2 rounded-lg bg-muted p-2 text-sm shrink-0':'rounded-xl bg-muted p-3 text-sm'}>{message}</p>}
        {mode==='vehicle'&&<form onSubmit={saveVehicle} className="space-y-3">
          {data.vehicle&&<div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#102e49] to-[#091c2d] text-white p-4 border border-sky-500/20">
            <Gauge className="absolute -right-4 -bottom-8 h-28 w-28 text-sky-300/10 pointer-events-none" aria-hidden/>
            <div className="relative flex items-center gap-3">
              <div className="h-11 w-11 shrink-0 rounded-xl bg-white/10 grid place-items-center"><Gauge className="h-6 w-6 text-sky-200"/></div>
              <div className="min-w-0"><p className="text-xs text-sky-100/80">{data.vehicle.autoKm?'Current estimated meter':'Last saved meter'}</p><p className="mt-1 font-bold text-2xl tabular-nums leading-tight">{data.vehicle.autoKm?'≈ ':''}{Math.round(odometer).toLocaleString('en-IN')} <span className="text-sm font-medium text-sky-100/80">km</span></p></div>
            </div>
            <p className="relative mt-3 pt-2 border-t border-white/15 text-xs text-sky-100/80">Actual reading: {km(data.vehicle.odometer)} · {niceDate(data.vehicle.readingDate)}</p>
          </div>}
          <div className="space-y-2">
            <Label htmlFor="vehicle-name" className="font-semibold">Vehicle name</Label>
            <Input id="vehicle-name" className={field} required maxLength={80} placeholder="Your vehicle" value={vehicle.name} onChange={e=>setVehicle(v=>({...v,name:e.target.value}))}/>
          </div>
          <div className="space-y-2">
            <Label htmlFor="actual-meter" className="flex items-center gap-2 font-semibold"><Gauge className="h-4 w-4 text-primary"/> Actual meter (km)</Label>
            <div className="relative"><Input id="actual-meter" className={field+' h-14 pr-12 font-bold text-xl tabular-nums'} type="number" inputMode="decimal" required min="0" max="10000000" step="0.1" placeholder="Enter km" value={vehicle.odometer} onChange={e=>setVehicle(v=>{const date=meterDateTouched?v.readingDate:today;return {...v,odometer:e.target.value,readingDate:date,...(date!==v.readingDate?{countReadingDay:date===today,includedKm:String(date===today?todayLogged:0)}:date===today&&v.countReadingDay&&!includedKmTouched?{includedKm:String(todayLogged)}:{})};})}/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">km</span></div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="reading-date" className="flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4 text-primary"/> Reading date</Label>
            <Input id="reading-date" className={field+" vehicle-date-input md:text-base"} type="date" required max={today} value={vehicle.readingDate} onChange={e=>{setMeterDateTouched(true);setIncludedKmTouched(false);const date=e.target.value;setVehicle(v=>({...v,readingDate:date,countReadingDay:date===today,includedKm:String(date===today?todayLogged:0)}));}}/>
            <p className="text-xs text-muted-foreground leading-relaxed">Choose the actual date this meter reading was taken.</p>
          </div>
          <div className="rounded-2xl border bg-card p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0"><Label htmlFor="vehicle-auto-km" className="block font-semibold text-sm">Auto KM tracking</Label><p id="auto-km-help" className="mt-1 text-xs text-muted-foreground leading-relaxed">Updates from your trip logs (same vehicle only).</p></div>
            <Switch id="vehicle-auto-km" type="button" aria-describedby="auto-km-help" checked={vehicle.autoKm} onCheckedChange={autoKm=>setVehicle(v=>({...v,autoKm}))} disabled={busy}/>
          </div>
          {vehicle.autoKm&&<div className="rounded-xl border bg-card p-3 space-y-3">
            <div className="flex gap-3 items-center"><div className="flex-1 min-w-0"><Label htmlFor="reading-day-count" className="font-semibold text-sm">Count trips on reading date</Label><p className="text-xs text-muted-foreground mt-1">Switch off if the meter includes the entire day's travel.</p></div><Switch id="reading-day-count" type="button" checked={vehicle.countReadingDay} onCheckedChange={countReadingDay=>{setIncludedKmTouched(true);setVehicle(v=>({...v,countReadingDay}));}}/></div>
            {vehicle.countReadingDay&&<div className="space-y-2"><Label htmlFor="included-km" className="text-sm">KM already included in meter</Label><Input id="included-km" className={field} type="number" inputMode="decimal" min="0" max="10000000" step="0.1" required value={vehicle.includedKm} onChange={e=>{setIncludedKmTouched(true);setVehicle(v=>({...v,includedKm:e.target.value}));}}/><p className="text-xs text-muted-foreground">Enter 0 for a reading before riding. Only additional distance on that day is added.</p></div>}
            <p className="text-xs text-muted-foreground">Logged on reading date: {km(loggedKmForDate(entries,vehicle.readingDate))}</p>
          </div>}
          <Button type="submit" disabled={busy} className="w-full h-12 rounded-xl font-semibold text-base">{busy?'Saving…':'Save vehicle'}</Button>
          {data.vehicle&&<details className="rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-xs text-muted-foreground font-medium">Manage vehicle</summary>
            <p className="mt-2 text-xs text-muted-foreground">Deleting removes service history, reminders and included service costs from profit. Trip logs are kept.</p>
            <Button type="button" variant="ghost" className="w-full mt-2 h-11 text-destructive justify-start" disabled={busy} onClick={()=>{if(window.confirm('Delete this vehicle and all maintenance records and reminders? Trip logs stay unchanged; service costs are removed from profit.'))void submit(()=>change(()=>emptyMaintenance()),'Vehicle and maintenance history deleted.');}}><Trash2 className="w-4 h-4 mr-2"/> Delete vehicle &amp; history</Button>
          </details>}
        </form>}
        {mode==='record'&&<form onSubmit={saveRecord} className="flex flex-col min-h-0 flex-1 overflow-hidden">
          <div ref={recordScrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 sm:px-4 space-y-3" data-testid="service-entry-scroll">
            {!details?<div className="rounded-xl border bg-muted/30 px-3 py-2 flex items-center justify-between gap-2"><div className="min-w-0"><p className="text-xs text-muted-foreground">{record.date===today?'Today':niceDate(record.date)} · {record.odometerEstimated?'Estimated':'Actual'} meter</p><p className="font-semibold text-base tabular-nums">{record.odometerEstimated?'≈ ':''}{km(num(record.odometer))}</p></div><Button type="button" size="sm" variant="ghost" className="h-11 shrink-0 rounded-xl" onClick={()=>setDetails(true)}><Pencil className="h-3.5 w-3.5 mr-1"/> Edit details</Button></div>:
            <div className="rounded-xl border bg-card p-3 space-y-2" data-testid="record-date-meter">
              <div className="grid grid-cols-1 min-[360px]:grid-cols-[78px_minmax(0,1fr)] gap-1.5 min-[360px]:items-center">
                <Label htmlFor="record-date" className="font-semibold text-xs min-w-0">Date</Label>
                <Input id="record-date" className={field+' vehicle-date-input h-11 px-3 text-base md:text-base'} type="date" max={today} required value={record.date} onChange={e=>setRecord({...record,date:e.target.value,odometer:e.target.value!==record.date?'':record.odometer,odometerEstimated:e.target.value!==record.date?false:record.odometerEstimated})}/>
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-[78px_minmax(0,1fr)] gap-1.5 min-[360px]:items-center">
                <Label htmlFor="record-meter" className="font-semibold text-xs min-w-0">Meter (km)</Label>
                <Input id="record-meter" className={field+' h-11 px-3 text-base md:text-base'} type="number" inputMode="decimal" min="0" step="0.1" required value={record.odometer} onChange={e=>setRecord({...record,odometer:e.target.value,odometerEstimated:false})}/>
              </div>
              {record.odometerEstimated&&<p className="text-xs text-muted-foreground">Estimated meter; correct if needed.</p>}
              {record.date&&record.odometer!==''&&<Button type="button" variant="ghost" size="sm" className="w-full h-10 rounded-lg text-primary" onClick={()=>setDetails(false)}>Done editing</Button>}
            </div>}
            <section aria-labelledby="entry-jobs-title" className="space-y-2">
              {legacyVisit&&<p className="rounded-xl border bg-card p-2 text-xs text-muted-foreground">Previous visit retained for history.</p>}
              <div className="flex justify-between items-center gap-2"><h3 id="entry-jobs-title" className="font-bold text-sm min-w-0">Jobs completed <span className="text-primary">({selectedJobs.length})</span></h3>
                <Button type="button" variant="outline" size="sm" className="h-10 shrink-0 rounded-xl px-2.5 text-xs" onClick={()=>setShowOtherTasks(!showOtherTasks)}>{showOtherTasks?'Fewer jobs':'More jobs'}<ChevronDown className={'h-4 w-4 ml-1 '+(showOtherTasks?'rotate-180':'')}/></Button>
              </div>
              <div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Tick only work you got done.</p>{!!dueJobs.length&&<Button type="button" size="sm" variant="ghost" className="h-10 shrink-0 px-2 text-xs rounded-lg text-primary" onClick={()=>setRecord(r=>({...r,tasks:normalizeTasks([...r.tasks,...dueJobs])}))}><Plus className="h-3.5 w-3.5 mr-1"/> Select due</Button>}</div>
              <div className="grid grid-cols-2 gap-2">{(normalizeTasks([...CORE_TASKS,...selectedJobs,...INDIVIDUAL_TASKS.map(([id])=>id).filter(t=>visitStatus(t).status==='due'||visitStatus(t).status==='soon'),...(showOtherTasks?INDIVIDUAL_TASKS.map(([id])=>id):[])])).map(id=>{
                const selected=record.tasks.includes(id);
                const previous=visitStatus(id);
                const Icon=taskIcon(id);
                const remaining = previous.kmLeft!==null&&previous.kmLeft>0?km(previous.kmLeft)+' left':previous.daysLeft!==null&&previous.daysLeft>0?previous.daysLeft+' days left':'';
                const statusLabel = previous.status==='ok'?'Not due':previous.status==='due'?'Due now':previous.status==='soon'?'Due soon':previous.status==='untracked'?'Reminder off':previous.status==='unknown'?'Check meter':selected&&originalTasks.includes(id)?'Recorded in this visit':'No history';
                const badgeColor = previous.status==='ok'?'text-emerald-700 dark:text-emerald-300':previous.status==='due'?'text-red-700 dark:text-red-300':previous.status==='soon'?'text-amber-700 dark:text-amber-300':'text-muted-foreground';
                const choice=ruleChoice(id);
                const target=choice.interval.km>0?(visitMeter!==null?'Next '+km(visitMeter+choice.interval.km):'Every '+km(choice.interval.km)):choice.interval.days>0?'Next in '+choice.interval.days+' days':'No auto reminder';
                return <button type="button" key={id} role="checkbox" aria-label={taskName(id)} aria-checked={selected} onClick={()=>toggleJob(id)} className={'min-w-0 rounded-xl border p-2.5 text-left flex flex-col gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-primary '+(selected?'border-primary bg-primary/10 ring-1 ring-primary/20':'border-border bg-card hover:border-primary/50')}>
                  <span className="flex items-center justify-between gap-2"><span className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center"><Icon className="h-4 w-4" aria-hidden/></span><span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded border '+(selected?'border-primary bg-primary text-slate-950':'border-muted-foreground/50 bg-background')}>{selected&&<Check className="h-3.5 w-3.5"/>}</span></span>
                  <span className="text-[13px] font-semibold leading-tight break-words">{taskName(id)}</span>
                  <span className={'text-[11px] leading-tight font-semibold '+badgeColor}>{previous.status==='ok'?'✓ ':''}{statusLabel}{remaining&&previous.status!=='due'?' · '+remaining:''}</span>
                  {previous.last&&<span className="text-[10px] text-muted-foreground leading-snug">{record.key?'Previous:':'Last:'} {niceDate(previous.last.date)} · {previous.last.odometerEstimated?'≈ ':''}{km(previous.last.odometer)}</span>}
                  {selected&&<span className="mt-auto text-[11px] font-semibold text-primary leading-snug">{target}{choice.source==='suggested'?' · Suggested':''}</span>}
                </button>;
              })}</div>
            </section>
          {!!selectedJobs.length&&<section ref={recordReminderRef} aria-label="Next reminders" className="rounded-2xl border border-primary/25 bg-card overflow-hidden">
            <button type="button" aria-expanded={showRecordReminders} aria-controls="record-reminder-details" className="w-full text-left p-3 flex items-center gap-2 bg-primary/5 hover:bg-primary/10" onClick={()=>setShowRecordReminders(v=>!v)}><Bell className="h-5 w-5 shrink-0 text-primary"/><div className="min-w-0 flex-1"><p className="font-bold text-sm">Next reminders</p><p className="mt-0.5 text-xs text-muted-foreground">{activeRecordReminders} to update{suggestedCount>0?' · '+suggestedCount+' suggested':''}</p></div><span className="text-xs font-semibold text-primary">{showRecordReminders?'Hide':'Review / Edit'}</span><ChevronDown className={'h-4 w-4 shrink-0 '+(showRecordReminders?'rotate-180':'')}/></button>
            {suggestedCount>0&&!showRecordReminders&&<p className="px-3 pb-2 text-[11px] text-muted-foreground">Suggested intervals: check your vehicle manual. Review to edit.</p>}
            {showRecordReminders&&<div id="record-reminder-details">
            <div className="divide-y divide-border">{selectedJobs.map(task=>{
              const {interval:rule,source}=ruleChoice(task);
              const active=rule.km>0||rule.days>0;
              const valid=validNumber(rule.km,1000000)&&validNumber(rule.days,36500)&&Number.isInteger(rule.km)&&Number.isInteger(rule.days);
              const targets=[visitMeter!==null&&rule.km>0?'At '+km(visitMeter+rule.km):'',/^\d{4}-\d{2}-\d{2}$/.test(record.date)&&Number.isFinite(Date.parse(record.date+'T00:00:00Z'))&&valid&&rule.days>0?'By '+niceDate(addCalendarDays(record.date,rule.days)):''].filter(Boolean).join(' · ');
              return <div key={task} className="p-3 space-y-2">
                <div className="flex justify-between items-start gap-2"><div className="min-w-0"><p className="text-sm font-semibold leading-snug">{taskName(task)}</p>
                  <p className="text-xs text-muted-foreground mt-1">{active&&valid?'Every '+[rule.km>0?km(rule.km):'',rule.days>0?rule.days+' days':''].filter(Boolean).join(' or '):!valid?'Check your limits':'No reminder set'}{source==='suggested'&&<span className="ml-1 text-primary font-semibold">· Suggested</span>}</p>
                  {active&&valid&&targets&&<p className="text-xs text-muted-foreground mt-0.5">{targets}</p>}
                </div><Button type="button" variant="outline" size="sm" aria-label={'Edit next '+taskName(task)+' reminder'} onClick={()=>editRecordRule(task)} className="h-10 shrink-0 rounded-lg px-2">{editingRecordRule===task?'Done':active?'Edit':'Set'}</Button></div>
                {editingRecordRule===task&&recordRules[task]&&<div className="rounded-xl border bg-muted/30 p-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2"><Label className="text-xs space-y-1"><span>Every (km)</span><Input aria-label={taskName(task)+' reminder km'} type="number" inputMode="numeric" min="0" max="1000000" step="1" placeholder="Off" className="h-11 w-full min-w-0" value={recordRules[task]!.km} onChange={e=>setRecordRules(r=>({...r,[task]:{...r[task]!,km:e.target.value}}))}/></Label><Label className="text-xs space-y-1"><span>Every (days)</span><Input aria-label={taskName(task)+' reminder days'} type="number" inputMode="numeric" min="0" max="36500" step="1" placeholder="Off" className="h-11 w-full min-w-0" value={recordRules[task]!.days} onChange={e=>setRecordRules(r=>({...r,[task]:{...r[task]!,days:e.target.value}}))}/></Label></div>
                  <Button type="button" variant="ghost" className="h-10 text-xs text-muted-foreground w-full" onClick={()=>{setRecordRules(r=>({...r,[task]:{km:'',days:''}}));setEditingRecordRule(null);}}>Keep reminder off</Button>
                </div>}
              </div>;
            })}</div>
            <p className="border-t p-3 text-xs leading-relaxed text-muted-foreground">Suggested limits are editable examples for commuter bikes, not a universal service schedule. Confirm your vehicle manual and riding conditions. Tyres, brakes and battery depend on condition. Only selected completed jobs change reminders.</p>
            </div>}
          </section>}

            <div className="rounded-xl border bg-card p-3 flex items-center justify-between gap-2">
              <div className="min-w-0"><Label htmlFor="record-profit" className="text-sm font-semibold">Count expense in profit</Label><p className="text-xs text-muted-foreground">Turn off if already counted.</p></div><Switch id="record-profit" type="button" checked={record.includeInProfit} onCheckedChange={includeInProfit=>setRecord(r=>({...r,includeInProfit}))}/>
            </div>
            {(details||record.key)&&<div className="space-y-2"><Label className="block space-y-1 text-sm">Notes (optional)<Textarea maxLength={500} value={record.notes} onChange={e=>setRecord({...record,notes:e.target.value})}/></Label>
            {record.key&&<Button type="button" variant="ghost" disabled={busy} className="w-full text-destructive h-11" onClick={()=>{if(window.confirm('Delete this record? The next reminder and included profit cost will recalculate.'))void submit(()=>change(d=>({...d,records:d.records.filter(r=>r.key!==record.key)})),'Record deleted.');}}><Trash2 className="w-4 h-4 mr-2"/> Delete record</Button>}</div>}
          </div>
          <div className="shrink-0 border-t bg-background px-3 pt-2.5 pb-3 sm:px-4 space-y-2" data-testid="service-entry-footer">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-end gap-2.5">
              <Label className="block min-w-0 space-y-1"><span className="block text-xs font-semibold">Total bill (₹){past?' · optional':''}</span><Input aria-label="Total bill (₹)" className={field+' h-12 font-bold text-xl md:text-xl tabular-nums'} inputMode="decimal" type="number" min="0" step="0.01" placeholder="0" required={!past} value={record.cost} onChange={e=>setRecord({...record,cost:e.target.value})}/></Label>
              <Button type="submit" disabled={busy||(!selectedJobs.length&&!legacyVisit)} className="w-full min-w-0 h-12 rounded-xl text-sm font-semibold text-slate-950">{busy?'Saving…':record.key?'Save changes':'Save service'}{!busy&&<Check className="h-4 w-4 ml-1 shrink-0"/>}</Button>
            </div>
            <div className="flex items-center justify-between gap-2"><p className="text-[11px] text-muted-foreground">{selectedJobs.length} selected · {activeRecordReminders} reminders</p>{!!selectedJobs.length&&<Button type="button" variant="ghost" size="sm" className="h-9 shrink-0 px-2 text-xs text-primary" onClick={jumpToRecordReminders}>Review reminders <ChevronRight className="h-3.5 w-3.5 ml-1"/></Button>}</div>
          </div>
        </form>}
        {mode==='interval'&&!intervalEditing&&<div className="space-y-4">
          <div className="rounded-2xl bg-primary/10 border border-primary/20 flex items-center gap-3 p-3">
            <div className="rounded-xl bg-primary/15 p-3 text-primary"><Bell className="h-5 w-5"/></div>
            <div className="min-w-0"><p className="font-bold">{due.length} active {due.length===1?'reminder':'reminders'}</p><p className="text-xs text-muted-foreground">Alerts appear in Bike Service and on your dashboard.</p></div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Service reminders</p>
            {INDIVIDUAL_TASKS.filter(([task])=>CORE_TASKS.includes(task)||data.intervals[task].km>0||data.intervals[task].days>0||showOtherReminders).map(([task,label])=>{
              const rule=data.intervals[task];
              const active=rule.km>0||rule.days>0;
              const Icon=taskIcon(task);
              return <button type="button" key={task} aria-label={(active?'Edit ':'Add ')+label+' reminder'} disabled={busy||!!error} onClick={()=>openInterval(task)} className="w-full flex items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary transition-colors">
                <div className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5"/></div>
                <div className="flex-1 min-w-0"><p className="font-semibold text-sm leading-snug">{label}</p><p className="text-xs mt-1 text-muted-foreground">{active?[rule.km>0?km(rule.km):'',rule.days>0?rule.days+' days':''].filter(Boolean).join(' or '):'Not set'}</p></div>
                <span className={'shrink-0 text-xs font-semibold rounded-full px-2.5 py-1 '+(active?'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200':'bg-muted text-muted-foreground')}>{active?'On':'Add'}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground"/>
              </button>;
            })}
            {INDIVIDUAL_TASKS.some(([task])=>!CORE_TASKS.includes(task)&&!data.intervals[task].km&&!data.intervals[task].days)&&<Button type="button" variant="outline" className="w-full h-11 rounded-xl justify-between" onClick={()=>setShowOtherReminders(v=>!v)}>{showOtherReminders?'Show fewer services':'More services'}<ChevronDown className={'w-4 h-4 '+(showOtherReminders?'rotate-180':'')}/></Button>}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">Use limits from your own vehicle's service schedule. Turn a reminder off without deleting your service records.</p>
        </div>}
        {mode==='interval'&&intervalEditing&&<form onSubmit={saveInterval} className="space-y-4">
          <Button type="button" variant="ghost" className="h-10 -ml-2" onClick={()=>{setIntervalEditing(false);setMessage('');}} disabled={busy}><ArrowLeft className="mr-1 h-4 w-4"/> All reminders</Button>
          <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
            <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><Wrench className="h-6 w-6"/></div><div><p className="font-bold">{taskName(interval.task)}</p><p className="text-xs text-muted-foreground">{data.intervals[interval.task].km||data.intervals[interval.task].days?'Edit existing reminder':'New reminder'}</p></div>
          </div>
          <div className="rounded-xl border p-3 space-y-2"><Label className="flex items-center gap-2" htmlFor="reminder-km"><Gauge className="w-4 h-4 text-primary"/> Every (km)</Label><div className="relative"><Input id="reminder-km" className={field+' pr-12 font-semibold'} type="number" inputMode="numeric" min="0" max="1000000" step="1" placeholder="Not set" value={interval.km} onChange={e=>setInterval({...interval,km:e.target.value})}/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">km</span></div></div>
          <div className="rounded-xl border p-3 space-y-2"><Label className="flex items-center gap-2" htmlFor="reminder-days"><CalendarDays className="w-4 h-4 text-primary"/> Every (days)</Label><div className="relative"><Input id="reminder-days" className={field+' pr-14 font-semibold'} type="number" inputMode="numeric" min="0" max="36500" step="1" placeholder="Not set" value={interval.days} onChange={e=>setInterval({...interval,days:e.target.value})}/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">days</span></div></div>
          <div className="flex items-start gap-2 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground leading-relaxed"><Clock className="mt-0.5 h-4 w-4 shrink-0"/> Use either limit or both. Leave a limit blank to ignore it. When both are set, whichever comes first is due.</div>
          <Button type="submit" className="w-full h-12 rounded-xl font-semibold text-base" disabled={busy}>{busy?'Saving…':'Save reminder'}</Button>
          {!!(data.intervals[interval.task].km||data.intervals[interval.task].days)&&<Button type="button" variant="ghost" className="w-full h-11 rounded-xl text-destructive" disabled={busy} onClick={()=>{void submit(()=>change(d=>setReminderInterval(d,interval.task,{km:0,days:0})),'Reminder turned off. Service history kept.',true);}}>Turn off reminder</Button>}
        </form>}
      </DialogContent>
    </Dialog>
    <BottomNav/>
  </div>;
}
