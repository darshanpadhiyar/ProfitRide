export const TASKS = [
  ['oil', 'Engine oil'], ['service', 'Full service'], ['chain', 'Chain clean / lube'],
  ['tyres', 'Tyres'], ['puncture', 'Puncture'], ['brakes', 'Brakes'], ['airFilter', 'Air filter replacement'], ['sparkPlug', 'Spark plug replacement'],
  ['oilFilter', 'Oil filter / strainer service'], ['forkOil', 'Fork oil replacement'], ['battery', 'Battery'], ['insurance', 'Insurance'],
  ['puc', 'PUC'], ['other', 'Other'],
] as const;
export type Task = typeof TASKS[number][0];
// Retain the legacy service key for existing bills; never offer it as a new job or reminder.
export const INDIVIDUAL_TASKS = TASKS.filter(([task])=>task!=='service');
export type Interval = { km: number; days: number };
export type Vehicle = { name: string; odometer: number; readingDate: string; autoKm: boolean; readingDayIncludedKm?: number | null };
export type MaintenanceRecord = {
  key: string; task: Task; tasks?: Task[]; date: string; odometer: number; cost: number; notes: string; includeInProfit?: boolean; odometerEstimated?: boolean;
};
export type Maintenance = { vehicle: Vehicle | null; intervals: Record<Task, Interval>; records: MaintenanceRecord[]; disabledAutoReminders?: Task[] };
export type TripDistance = { date: string; distance: number | string };

export function todayLocal(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function addCalendarDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}
export function emptyMaintenance(): Maintenance {
  const intervals = Object.fromEntries(TASKS.map(([task]) => [task, { km: 0, days: 0 }])) as Record<Task, Interval>;
  // No manufacturer defaults: riders choose their own maintenance limits.
  return { vehicle: null, intervals, records: [], disabledAutoReminders: [] };
}
// Delivery logs are daily totals. Accept ISO date/time strings from older imports
// as their written calendar date, and only finite positive numeric distances.
function tripDate(trip: TripDistance): string {
  return typeof trip.date === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(trip.date) ? trip.date.slice(0,10) : '';
}
function tripKm(trip: TripDistance): number {
  const distance = typeof trip.distance === 'number' ? trip.distance : typeof trip.distance === 'string' && trip.distance.trim() ? Number(trip.distance) : 0;
  return Number.isFinite(distance) && distance > 0 ? distance : 0;
}
export function loggedKmForDate(trips: TripDistance[], date: string): number {
  return date ? trips.reduce((sum,trip)=>sum+(tripDate(trip)===date?tripKm(trip):0),0) : 0;
}
export function readingDayAdditionalKm(vehicle: Vehicle, trips: TripDistance[]): number {
  // Unset/null preserves the legacy end-of-day baseline. A numeric value is
  // the portion of that day's total already covered by the physical reading.
  const included=vehicle.readingDayIncludedKm;
  return typeof included==='number' && Number.isFinite(included) && included>=0
    ? Math.max(0,loggedKmForDate(trips,vehicle.readingDate)-included) : 0;
}
export function currentOdometer(vehicle: Vehicle, trips: TripDistance[], today: string): number {
  if (!vehicle.autoKm || vehicle.readingDate>today) return vehicle.odometer;
  return vehicle.odometer + readingDayAdditionalKm(vehicle,trips) + trips.reduce((sum,trip)=>{
    const date=tripDate(trip);
    return date>vehicle.readingDate&&date<=today ? sum+tripKm(trip) : sum;
  },0);
}
export type MaintenanceDue = {
  task: Task; label: string; last: MaintenanceRecord | null; dueKm: number | null;
  dueDate: string | null; kmLeft: number | null; daysLeft: number | null;
  status: 'missing' | 'due' | 'soon' | 'ok'; progress: number; estimatedKmDate: string | null;
};
export function calculateDue(data: Maintenance, trips: TripDistance[], today: string): MaintenanceDue[] {
  if (!data.vehicle) return [];
  const odometer = currentOdometer(data.vehicle, trips, today);
  const dailyKm = averageCalendarKm(data.vehicle, trips, today);
  return INDIVIDUAL_TASKS.flatMap<MaintenanceDue>(([task, label]) => {
    const interval = data.intervals[task];
    if (!isReminderActive(interval)) return [];
    const last = data.records.filter(r => recordTasks(r).includes(task) && r.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date) || b.odometer - a.odometer)[0];
    if (!last) return [{ task, label, last: null, dueKm: null, dueDate: null, kmLeft: null, daysLeft: null, status: 'missing' as const, progress: 0, estimatedKmDate: null }];
    const dueKm = interval.km > 0 ? last.odometer + interval.km : null;
    const dueDate = interval.days > 0 ? addCalendarDays(last.date, interval.days) : null;
    const kmLeft = dueKm === null ? null : dueKm - odometer;
    const daysLeft = dueDate === null ? null : daysBetween(today, dueDate);
    const status = (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0) ? 'due' :
      (kmLeft !== null && kmLeft <= Math.min(500, interval.km * 0.2)) || (daysLeft !== null && daysLeft <= 7) ? 'soon' : 'ok';
    const progress = Math.max(0, Math.min(100, Math.max(
      interval.km > 0 ? (odometer - last.odometer) / interval.km * 100 : 0,
      interval.days > 0 ? daysBetween(last.date, today) / interval.days * 100 : 0)));
    const estimatedKmDate = dailyKm > 0 && kmLeft !== null && kmLeft > 0 ? addCalendarDays(today, Math.ceil(kmLeft / dailyKm)) : null;
    return [{ task, label, last, dueKm, dueDate, kmLeft, daysLeft, status, progress, estimatedKmDate }];
  });
}
// The earlier of a fixed time limit and a mileage-based forecast.
export function nextServiceDate(item: MaintenanceDue): { date: string; estimated: boolean } | null {
  if (item.estimatedKmDate && (!item.dueDate || item.estimatedKmDate < item.dueDate))
    return {date:item.estimatedKmDate, estimated:true};
  return item.dueDate ? {date:item.dueDate, estimated:false} : null;
}

// Urgent tasks never get buried below optional reminders or missing history.
export function prioritizeServices(items: MaintenanceDue[]): MaintenanceDue[] {
  const order = {due:0,soon:1,missing:2,ok:3};
  return [...items].sort((a,b) => order[a.status]-order[b.status] ||
    (a.status === 'missing' ? 0 : b.progress-a.progress));
}

export function calendarEvent(label: string, dueDate: string, uid: string, now = new Date()): string {
  const date = dueDate.replace(/-/g, '');
  const next = addCalendarDays(dueDate, 1).replace(/-/g, '');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ProfitRide//Maintenance//EN', 'BEGIN:VEVENT',
    'UID:' + escape(uid) + '@profitride', 'DTSTAMP:' + stamp,
    'DTSTART;VALUE=DATE:' + date, 'DTEND;VALUE=DATE:' + next,
    'SUMMARY:' + escape(label + ' due'), 'DESCRIPTION:Check odometer too. Service may be due earlier by distance.',
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Maintenance due tomorrow',
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

// Estimate calendar-day riding rate using a recent, same-vehicle window,
// including inactive days. Require three logged riding dates before predicting.
export function averageCalendarKm(vehicle: Vehicle, trips: TripDistance[], today: string): number {
  if (!vehicle.autoKm) return 0;
  const recent = addCalendarDays(today, -30);
  const start = vehicle.readingDate > recent ? vehicle.readingDate : recent;
  const valid = trips.filter(t => tripDate(t) > start && tripDate(t) <= today && tripKm(t)>0);
  if (new Set(valid.map(tripDate)).size < 3) return 0;
  const elapsed = daysBetween(start,today);
  return elapsed > 0 ? valid.reduce((n,t)=>n+tripKm(t),0)/elapsed : 0;
}

// Legacy preview records were tracked separately; never silently deduct them.
// New records can opt in; a bill already entered as manual trip expense is excluded.
export function maintenanceExpense(records: MaintenanceRecord[], from?: string, to?: string): number {
  return records.reduce((total, r) => total + (r.includeInProfit === true && Number.isFinite(r.cost) && r.cost >= 0 &&
    (!from || r.date >= from) && (!to || r.date <= to) ? r.cost : 0), 0);
}

// Quick logging uses a labelled estimate for today's service. A historical
// record or a bike without automatic mileage must use the actual saved input.
export function quickRecordDefaults(vehicle: Vehicle | null, trips: TripDistance[], today: string, previous = false) {
  const canEstimate = !previous && !!vehicle?.autoKm;
  return {
    date: previous ? '' : today,
    odometer: canEstimate && vehicle ? String(Math.round(currentOdometer(vehicle,trips,today))) : '',
    odometerEstimated: canEstimate,
    includeInProfit: !previous,
  };
}

export const CORE_TASKS: Task[] = ['oil','chain','airFilter','sparkPlug'];
export function normalizeTasks(tasks: Task[]): Task[] {
  return [...new Set(tasks)].filter(task=>TASKS.some(([id])=>id===task));
}
// Existing single-service records remain valid. Combined records are one bill
// with multiple tasks; each task's reminder uses the same service date and km.
export function recordTasks(record: Pick<MaintenanceRecord,'task'|'tasks'>): Task[] {
  const selected = normalizeTasks(Array.isArray(record.tasks) ? record.tasks : []);
  return selected.length ? selected : normalizeTasks([record.task]);
}

// A previous job is evidence, not a checked box for work done on this visit.
// Use the visit's actual date/meter, not today's reading when editing history.
export function serviceJobStatus(data: Maintenance, task: Task, date: string, odometer: number | null, excludeKey = '') {
  const interval = data.intervals[task];
  const active = !!(interval?.km || interval?.days);
  const last = data.records.filter(r => r.key !== excludeKey && recordTasks(r).includes(task) &&
    !!date && (r.date < date || (r.date === date && (odometer === null || r.odometer <= odometer))))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.odometer-a.odometer)[0] ?? null;
  const kmLeft = last && interval?.km > 0 && odometer !== null && odometer >= last.odometer ? last.odometer + interval.km - odometer : null;
  const daysLeft = last && interval?.days > 0 ? daysBetween(date,addCalendarDays(last.date,interval.days)) : null;
  const status = !last ? 'missing' : !active ? 'untracked' :
    (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0) ? 'due' :
    (interval.km > 0 && kmLeft === null) ? 'unknown' :
    (kmLeft !== null && kmLeft <= Math.min(500,interval.km * 0.2)) || (daysLeft !== null && daysLeft <= 7) ? 'soon' : 'ok';
  return { last, kmLeft, daysLeft, status };
}

// Editable starting points for typical commuter-bike upkeep. These aren't a
// manufacturer preset or replacement instructions. Only offered for completed
// jobs; the rider can change them to match their manual and riding conditions.
const JOB_SUGGESTIONS: Partial<Record<Task,Interval>> = {
  oil:{km:4000,days:180}, chain:{km:2000,days:0},
  airFilter:{km:18000,days:0}, sparkPlug:{km:12000,days:0},
  forkOil:{km:30000,days:730},
};
export type RecordIntervalDraft = Partial<Record<Task,Interval>>;
export const isReminderActive = (i:Interval|undefined) => !!i && (i.km>0 || i.days>0);
export function recordIntervalChoice(data:Maintenance,task:Task,overrides:RecordIntervalDraft={},allowSuggestions=true) {
  if(task==='service') return {interval:{km:0,days:0},source:'off' as const};
  const current=data.intervals[task] ?? {km:0,days:0};
  if (overrides[task]) return {interval:overrides[task]!,source:'custom' as const};
  if (isReminderActive(current)) return {interval:current,source:'saved' as const};
  if (allowSuggestions && !data.disabledAutoReminders?.includes(task) && JOB_SUGGESTIONS[task])
    return {interval:JOB_SUGGESTIONS[task]!,source:'suggested' as const};
  return {interval:current,source:'off' as const};
}
// A single atomic save updates the selected job records and their schedules.
// Only explicit edits may replace an existing custom rule; unselected jobs are
// untouched, and a reminder deliberately turned off stays off.
export function applyRecordIntervals(data:Maintenance,tasks:Task[],overrides:RecordIntervalDraft={},allowSuggestions:boolean|Task[]=true):Maintenance {
  const intervals={...data.intervals};
  const disabled=new Set(data.disabledAutoReminders??[]);
  for(const task of normalizeTasks(tasks).filter(t=>t!=='service')){
    const choice=recordIntervalChoice(data,task,overrides,typeof allowSuggestions==='boolean'?allowSuggestions:allowSuggestions.includes(task));
    if(choice.source==='custom'||choice.source==='suggested'){
      intervals[task]={...choice.interval};
      if(isReminderActive(choice.interval)) disabled.delete(task);
      else disabled.add(task);
    }
  }
  return {...data,intervals,disabledAutoReminders:[...disabled]};
}
export function setReminderInterval(data:Maintenance,task:Task,interval:Interval):Maintenance {
  return applyRecordIntervals(data,[task],{[task]:interval},false);
}


// View-only filters: they never change service records, expenses or intervals.
export function inactiveReminderTasks(data: Maintenance) {
  return INDIVIDUAL_TASKS.filter(([task])=>!isReminderActive(data.intervals[task]));
}
export type HistoryDateFilter = 'all'|'thisMonth'|'lastMonth'|'last30';
const historyDateFormat=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const normalizeSearch=(value:string)=>value.toLowerCase().replace(/,/g,'').replace(/[^\p{L}\p{N}.]+/gu,' ').trim();
export function filterMaintenanceHistory(records:MaintenanceRecord[],query:string,job:Task|'all',period:HistoryDateFilter,today:string):MaintenanceRecord[]{
  const terms=normalizeSearch(query).split(/\s+/).filter(Boolean);
  const month=today.slice(0,7);
  const currentMonthStart=month+'-01';
  const lastMonth=addCalendarDays(currentMonthStart,-1).slice(0,7);
  const days30=addCalendarDays(today,-29);
  return records.filter(r=>{
    const jobs=recordTasks(r);
    if(job!=='all'&&!jobs.includes(job)) return false;
    if(period==='thisMonth'&&(!r.date.startsWith(month)||r.date>today))return false;
    if(period==='lastMonth'&&!r.date.startsWith(lastMonth))return false;
    if(period==='last30'&&(r.date<days30||r.date>today))return false;
    if(!terms.length)return true;
    const labels=jobs.map(t=>TASKS.find(([id])=>id===t)?.[1]??'Other');
    const aliases=[jobs.includes('oil')?'oil change':'',jobs.includes('service')?'previous visit full service':'',jobs.length>1?'service visit':''];
    const date=Number.isFinite(Date.parse(r.date+'T00:00:00Z'))?historyDateFormat.format(new Date(r.date+'T00:00:00Z')):'';
    const searchable=normalizeSearch([...labels,...aliases,r.notes??'',r.date,date,String(r.odometer),String(r.cost),Number.isFinite(r.odometer)?r.odometer.toLocaleString('en-IN'):'',Number.isFinite(r.cost)?r.cost.toLocaleString('en-IN'):''].join(' '));
    return terms.every(term=>searchable.includes(term));
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.odometer-a.odometer);
}
