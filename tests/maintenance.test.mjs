import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyMaintenance, currentOdometer, calculateDue, calendarEvent, addCalendarDays} from '../src/lib/maintenance.ts';

// Synthetic reminder limits for deterministic calculation tests, not defaults.
const configuredMaintenance=()=>{const d=emptyMaintenance();return {...d,intervals:{...d.intervals,oil:{km:4000,days:0},service:{km:6000,days:180},chain:{km:2000,days:0}}};};
const today = '2027-01-09';
const vehicle = {name:'Bike',odometer:31400,readingDate:'2026-12-25',autoKm:true};
const trips = [{date:'2026-12-25',distance:210},{date:'2027-01-08',distance:3300},{date:today,distance:100},{date:'2027-01-10',distance:500},{date:'2027-01-07',distance:-50}];
const record = {key:'oil1',task:'oil',date:'2026-12-20',odometer:30800,cost:400,notes:''};
test('baseline excludes same-day, future, and negative mileage',()=>{
  assert.equal(currentOdometer(vehicle,trips,today),34800);
  assert.equal(currentOdometer({...vehicle,autoKm:false},trips,today),31400);
  assert.equal(currentOdometer(vehicle,trips.slice(0,2),today),34700);
});
test('due at the exact km; unknown service history is not marked safe',()=>{
  const due=calculateDue({...configuredMaintenance(),vehicle,records:[record]},trips,today);
  assert.equal(due.find(r=>r.task==='oil').status,'due');
  assert.equal(due.find(r=>r.task==='oil').dueKm,34800);
  assert.equal(due.find(r=>r.task==='chain').status,'missing');
  assert.equal(due.some(r=>r.task==='service'),false);
});
test('latest record resets the interval; edit/delete trips recomputes the due status',()=>{
  const d={...configuredMaintenance(),vehicle,records:[record,{...record,key:'oil2',date:today,odometer:34800}]};
  assert.equal(calculateDue(d,trips,today)[0].dueKm,38800);
  assert.equal(calculateDue(d,trips,today)[0].status,'ok');
  assert.equal(calculateDue({...d,records:[record]},trips.slice(0,2),today)[0].status,'soon');
});
test('date threshold takes priority over km; calendar uses date boundaries',()=>{
  const base=configuredMaintenance();
  const d={...base,intervals:{...base.intervals,chain:{km:2000,days:180}},vehicle,records:[{...record,task:'chain',date:'2026-07-13',odometer:31400}]};
  assert.equal(calculateDue(d,[],today).find(r=>r.task==='chain').status,'due');
  assert.equal(addCalendarDays('2026-12-31',1),'2027-01-01');
  const ics=calendarEvent('Chain clean / lube','2027-01-09','test',new Date('2027-01-01T00:00:00Z'));
  assert.match(ics,/DTSTART;VALUE=DATE:20270109/);
  assert.match(ics,/DTEND;VALUE=DATE:20270110/);
  assert.match(ics,/TRIGGER:-P1D/);
});

test('rider KM date estimate uses elapsed calendar days and updates on trip edits', async () => {
  const { averageCalendarKm } = await import('../src/lib/maintenance.ts');
  const v = { name:'Bike',odometer:31400,readingDate:'2027-01-01',autoKm:true };
  const logs = [{date:'2027-01-02',distance:200},{date:'2027-01-04',distance:200},{date:'2027-01-05',distance:200}];
  assert.equal(averageCalendarKm(v,logs,'2027-01-05'),150);
  assert.equal(averageCalendarKm(v,logs.slice(0,2),'2027-01-05'),0);
  assert.equal(averageCalendarKm({...v,autoKm:false},logs,'2027-01-05'),0);
  const data={...configuredMaintenance(),vehicle:v,records:[record]};
  // 34,800 due - 32,000 current = 2,800 remaining, or 19 days at 150/day.
  assert.equal(calculateDue(data,logs,'2027-01-05').find(r=>r.task==='oil').estimatedKmDate,'2027-01-24');
  assert.equal(calculateDue(data,logs.slice(0,2),'2027-01-05').find(r=>r.task==='oil').estimatedKmDate,null);
});
test('only explicitly included, in-range service costs are deducted; edits and deletes recalculate', async () => {
  const { maintenanceExpense } = await import('../src/lib/maintenance.ts');
  const records=[{...record,date:'2027-01-01',cost:400,includeInProfit:true},
    {...record,key:'duplicate',date:'2027-01-01',cost:400,includeInProfit:false},
    {...record,key:'legacy',date:'2027-01-01',cost:700},
    {...record,key:'later',date:'2027-02-01',cost:200,includeInProfit:true}];
  assert.equal(maintenanceExpense(records),600);
  assert.equal(maintenanceExpense(records,'2027-01-01','2027-01-31'),400);
  assert.equal(maintenanceExpense(records,'2027-01-02','2027-01-31'),0);
  assert.equal(maintenanceExpense([{...records[0],cost:500}]),500);
  assert.equal(maintenanceExpense(records.slice(1)),200);
});

test('quick service defaults to today and labelled estimated km, while history stays manual', async()=>{
  const {quickRecordDefaults}=await import('../src/lib/maintenance.ts');
  assert.deepEqual(quickRecordDefaults(vehicle,trips,today),{date:today,odometer:'34800',odometerEstimated:true,includeInProfit:true});
  assert.deepEqual(quickRecordDefaults(vehicle,trips,today,true),{date:'',odometer:'',odometerEstimated:false,includeInProfit:false});
  assert.equal(quickRecordDefaults({...vehicle,autoKm:false},trips,today).odometer,'');
});

test('new bikes have no forced schedule; saved custom reminders are independent',()=>{
  const d=emptyMaintenance();d.vehicle=vehicle;d.records=[record];
  assert.equal(Object.values(d.intervals).every(i=>i.km===0&&i.days===0),true);
  assert.deepEqual(calculateDue(d,trips,today),[]);
  const configured={...d,intervals:{...d.intervals,oil:{km:4000,days:180}}};
  assert.equal(calculateDue(configured,trips,today).find(i=>i.task==='oil').status,'due');
  const off={...configured,intervals:{...configured.intervals,oil:{km:0,days:0}}};
  assert.deepEqual(calculateDue(off,trips,today),[]);
  assert.equal(off.records[0],record);
});
test('combined bill resets all selected services once, edits and deletes restore previous reminders', async()=>{
  const {recordTasks,maintenanceExpense}=await import('../src/lib/maintenance.ts');
  const old={...record,key:'old',task:'service',odometer:30000};
  const combined={...record,key:'multi',task:'service',tasks:['service','oil','chain','oil'],date:today,odometer:34800,cost:900,includeInProfit:true};
  assert.deepEqual(recordTasks(combined),['service','oil','chain']);
  assert.deepEqual(recordTasks(old),['service']);
  const d=({...configuredMaintenance(),vehicle,records:[old,record,combined]});
  const map=(records)=>Object.fromEntries(calculateDue({...d,records},trips,today).map(x=>[x.task,x]));
  assert.equal(map(d.records).service,undefined);
  assert.equal(map(d.records).oil.dueKm,38800);
  assert.equal(map(d.records).chain.dueKm,36800);
  assert.equal(maintenanceExpense(d.records),900);
  const edited={...combined,tasks:['service','oil'],cost:800};
  assert.equal(map([old,record,edited]).chain.status,'missing');
  assert.equal(maintenanceExpense([old,record,edited]),800);
  assert.equal(map([old,record]).oil.dueKm,34800);
  assert.equal(map([old,record]).service,undefined);
  assert.equal(maintenanceExpense([old,record]),0);
});

test('due services are first; future calendar picks the earliest limit', async()=>{
  const {prioritizeServices,nextServiceDate}=await import('../src/lib/maintenance.ts');
  const config=configuredMaintenance();
  const d={...config,intervals:{...config.intervals,airFilter:{km:18000,days:0}},vehicle,records:[{...record,key:'chain',task:'chain',odometer:34800,date:today},record]};
  const due=calculateDue(d,trips,today);
  assert.deepEqual(prioritizeServices(due).map(i=>i.status),['due','missing','ok']);
  const base=due.find(i=>i.task==='chain');
  assert.equal(nextServiceDate({...base,dueDate:'2027-07-08',estimatedKmDate:'2027-02-08'}).estimated,true);
  assert.deepEqual(nextServiceDate({...base,dueDate:'2027-01-18',estimatedKmDate:'2027-02-08'}),{date:'2027-01-18',estimated:false});
  assert.deepEqual(nextServiceDate({...base,dueDate:null,estimatedKmDate:'2027-02-08'}),{date:'2027-02-08',estimated:true});
  assert.equal(nextServiceDate({...base,dueDate:null,estimatedKmDate:null}),null);
});

test('rider example: yesterday 3000, today 400 logged, oil changed at 3300',()=>{
  const v={name:'Delivery vehicle',odometer:3000,readingDate:'2027-01-01',autoKm:true};
  const d=configuredMaintenance();d.vehicle=v;d.records=[{...record,date:'2027-01-02',odometer:3300}];
  const logs=[{date:'2027-01-02',distance:400}];
  assert.equal(currentOdometer(v,logs,'2027-01-02'),3400);
  const oil=calculateDue(d,logs,'2027-01-02').find(i=>i.task==='oil');
  assert.equal(oil.kmLeft,3900);assert.equal(oil.dueKm,7300);
  assert.equal(calculateDue(d,[{...logs[0],distance:500}],'2027-01-02').find(i=>i.task==='oil').kmLeft,3800);
});
test('reading day includes only additional km, supports edits, deletion and legacy exclusion', async()=>{
  const {loggedKmForDate}=await import('../src/lib/maintenance.ts');
  const v={name:'Delivery vehicle',odometer:3000,readingDate:'2027-01-02',autoKm:true};
  const logs=[{date:'2027-01-02',distance:400}];
  assert.equal(currentOdometer(v,logs,'2027-01-02'),3000);
  assert.equal(currentOdometer({...v,readingDayIncludedKm:0},logs,'2027-01-02'),3400);
  const split={...v,odometer:3200,readingDayIncludedKm:200};
  assert.equal(currentOdometer(split,logs,'2027-01-02'),3400);
  assert.equal(currentOdometer(split,[{date:'2027-01-02',distance:100}],'2027-01-02'),3200);
  assert.equal(currentOdometer(split,[],'2027-01-02'),3200);
  assert.equal(currentOdometer(split,[...logs,{date:'2027-01-03',distance:200}],'2027-01-03'),3600);
  assert.equal(currentOdometer({...split,autoKm:false},logs,'2027-01-02'),3200);
  assert.equal(loggedKmForDate([{date:'2027-01-02T12:00:00Z',distance:'400'},{date:'2027-01-02',distance:-20}],'2027-01-02'),400);
});

test('legacy grouped checklist resets only confirmed jobs and keeps one bill',async()=>{
  const {maintenanceExpense}=await import('../src/lib/maintenance.ts');
  const d=configuredMaintenance();d.vehicle=vehicle;
  const previousOil={...record,key:'oldOil'};
  const previousChain={...record,key:'oldChain',task:'chain',odometer:34000};
  const full={...record,key:'full',task:'service',tasks:['service'],date:today,odometer:34800,cost:900,includeInProfit:true};
  const alone=calculateDue({...d,records:[previousOil,previousChain,full]},trips,today);
  assert.equal(alone.find(x=>x.task==='oil').last.key,'oldOil');
  assert.equal(alone.find(x=>x.task==='chain').last.key,'oldChain');
  const combined={...full,tasks:['service','oil','chain']};
  const saved=calculateDue({...d,records:[previousOil,previousChain,combined]},trips,today);
  assert.equal(saved.find(x=>x.task==='oil').dueKm,38800);
  assert.equal(saved.find(x=>x.task==='chain').dueKm,36800);
  assert.equal(saved.some(x=>x.task==='service'),false);
  assert.equal(maintenanceExpense([previousOil,previousChain,combined]),900);
});

test('separate oil change is recognized at a later chain visit without resetting oil',async()=>{
  const {serviceJobStatus}=await import('../src/lib/maintenance.ts');
  const d=configuredMaintenance();
  d.vehicle={name:'Delivery vehicle',odometer:32150,readingDate:today,autoKm:false};
  const last={...record,key:'visit',task:'service',tasks:['oil','service','chain'],odometer:31800,date:'2026-12-18'};
  d.records=[last];
  const initial=calculateDue(d,[],today);
  assert.equal(initial.find(x=>x.task==='oil').dueKm,35800);
  assert.equal(initial.find(x=>x.task==='service'),undefined);
  const oilOnly={...record,key:'oil-only',odometer:35800,date:'2027-01-22',includeInProfit:true};
  const visitDate='2027-02-01';
  const after={...d,vehicle:{...d.vehicle,odometer:37800,readingDate:visitDate},records:[last,oilOnly]};
  const job=serviceJobStatus(after,'oil',visitDate,37800);
  assert.equal(job.status,'ok');
  assert.equal(job.last.key,'oil-only');
  assert.equal(job.kmLeft,2000);
  const chain={...record,key:'chain',task:'chain',tasks:['chain'],date:visitDate,odometer:37800,cost:100};
  const saved=calculateDue({...after,records:[last,oilOnly,chain]},[],visitDate);
  assert.equal(saved.find(i=>i.task==='oil').dueKm,39800);
  assert.equal(saved.find(i=>i.task==='chain').dueKm,39800);
  assert.equal(serviceJobStatus({...after,records:[last,oilOnly,chain]},'chain',visitDate,37800,'chain').last.key,'visit');
  assert.equal(serviceJobStatus(after,'oil',visitDate,37800,'oil-only').status,'due');
});
test('visit checklist respects actual date, actual meter, unknown and disabled reminders',async()=>{
  const {serviceJobStatus}=await import('../src/lib/maintenance.ts');
  const d=configuredMaintenance();
  const prior={...record,date:'2027-01-01',odometer:1000};
  const later={...record,key:'later',date:'2027-01-05',odometer:2000};
  const sameDayLater={...record,key:'same',date:'2027-01-04',odometer:4000};
  const data={...d,records:[prior,later,sameDayLater]};
  const job=serviceJobStatus(data,'oil','2027-01-04',1500);
  assert.equal(job.last.key,prior.key);
  assert.equal(job.status,'ok');
  assert.equal(serviceJobStatus(data,'oil','2027-01-04',null).status,'unknown');
  assert.equal(serviceJobStatus(data,'oil','2027-01-04',900).status,'unknown');
  assert.equal(serviceJobStatus(data,'chain','2027-01-04',1500).status,'missing');
  assert.equal(serviceJobStatus({...data,intervals:{...data.intervals,oil:{km:0,days:0}}},'oil','2027-01-04',1500).status,'untracked');
  assert.equal(serviceJobStatus({...data,intervals:{...data.intervals,oil:{km:4000,days:2}}},'oil','2027-01-04',1500).status,'due');
});

test('first completed service visit configures only selected suggested jobs; saved custom intervals win',async()=>{
  const {recordIntervalChoice,applyRecordIntervals}=await import('../src/lib/maintenance.ts');
  const d=emptyMaintenance();
  d.vehicle={...vehicle,odometer:35000,readingDate:today,autoKm:false};
  d.intervals.oil={km:3200,days:90};
  const selected=['oil','chain','airFilter','sparkPlug','tyres','oilFilter'];
  assert.equal(recordIntervalChoice(d,'chain').source,'suggested');
  const configured=applyRecordIntervals(d,selected);
  assert.deepEqual(configured.intervals.oil,{km:3200,days:90});
  assert.deepEqual(configured.intervals.service,{km:0,days:0});
  assert.deepEqual(configured.intervals.chain,{km:2000,days:0});
  assert.deepEqual(configured.intervals.airFilter,{km:18000,days:0});
  assert.deepEqual(configured.intervals.sparkPlug,{km:12000,days:0});
  for(const task of ['tyres','oilFilter','forkOil','brakes','insurance'])assert.deepEqual(configured.intervals[task],{km:0,days:0});
  assert.equal(d.intervals.chain.km,0,'preview never mutates data');
  const full={...record,task:'oil',tasks:selected,odometer:35000,date:today};
  const due=calculateDue({...configured,records:[full]},[],today);
  assert.equal(due.find(i=>i.task==='oil').dueKm,38200);
  assert.equal(due.find(i=>i.task==='airFilter').dueKm,53000);
  assert.equal(due.find(i=>i.task==='sparkPlug').dueKm,47000);
});
test('editable and disabled reminder rules persist; unselected drafts and edits do not auto-enable',async()=>{
  const {applyRecordIntervals,setReminderInterval,recordIntervalChoice}=await import('../src/lib/maintenance.ts');
  const d=emptyMaintenance();
  const saved=applyRecordIntervals(d,['oil','chain'],{oil:{km:3000,days:90},chain:{km:0,days:0},airFilter:{km:1000,days:0}});
  assert.deepEqual(saved.intervals.oil,{km:3000,days:90});
  assert.equal(saved.intervals.airFilter.km,0);
  assert.deepEqual(saved.disabledAutoReminders,['chain']);
  assert.equal(recordIntervalChoice(saved,'chain').source,'off');
  assert.equal(applyRecordIntervals(saved,['chain']).intervals.chain.km,0);
  assert.equal(applyRecordIntervals(saved,['airFilter'],{},false).intervals.airFilter.km,0);
  const edit=applyRecordIntervals(saved,['airFilter','sparkPlug'],{},['airFilter']);
  assert.equal(edit.intervals.airFilter.km,18000);
  assert.equal(edit.intervals.sparkPlug.km,0);
  const reenabled=setReminderInterval(saved,'chain',{km:800,days:7});
  assert.equal(reenabled.disabledAutoReminders.includes('chain'),false);
  assert.deepEqual(recordIntervalChoice(reenabled,'chain').interval,{km:800,days:7});
  const disabled=setReminderInterval(reenabled,'chain',{km:0,days:0});
  assert.equal(recordIntervalChoice(disabled,'chain').source,'off');
});

test('removed full service is never a new reminder; legacy grouped history and cost stay intact',async()=>{
  const {INDIVIDUAL_TASKS,recordTasks,maintenanceExpense,recordIntervalChoice,applyRecordIntervals}=await import('../src/lib/maintenance.ts');
  const d=configuredMaintenance();
  const old={...record,task:'service',tasks:['service','oil'],odometer:30000,cost:900,includeInProfit:true};
  const legacyOnly={...old,key:'legacy-only',tasks:['service'],cost:700};
  const data={...d,vehicle,records:[old,legacyOnly]};
  assert.equal(INDIVIDUAL_TASKS.some(([id])=>id==='service'),false);
  assert.deepEqual(recordTasks(old),['service','oil']);
  assert.deepEqual(recordTasks(legacyOnly),['service']);
  assert.equal(maintenanceExpense(data.records),1600);
  assert.equal(calculateDue(data,trips,today).some(i=>i.task==='service'),false);
  assert.equal(calculateDue(data,trips,today).find(i=>i.task==='oil').dueKm,34000);
  assert.equal(recordIntervalChoice(data,'service').source,'off');
  assert.deepEqual(applyRecordIntervals(data,['service'],{service:{km:2,days:1}}).intervals.service,d.intervals.service);
});

test('active and inactive reminder filters partition all individual jobs; legacy package absent',async()=>{
  const {inactiveReminderTasks,INDIVIDUAL_TASKS,setReminderInterval,recordTasks}=await import('../src/lib/maintenance.ts');
  const d=configuredMaintenance();d.vehicle=vehicle;
  const active=calculateDue(d,trips,today).map(x=>x.task);
  const inactive=inactiveReminderTasks(d).map(([task])=>task);
  assert.deepEqual(active.sort(),['chain','oil']);
  assert.equal(active.length+inactive.length,INDIVIDUAL_TASKS.length);
  assert.equal(inactive.includes('service'),false);
  assert.equal(inactive.includes('airFilter'),true);
  const next=setReminderInterval(d,'airFilter',{km:18000,days:0});
  assert.equal(inactiveReminderTasks(next).some(([id])=>id==='airFilter'),false);
  assert.equal(calculateDue(next,trips,today).find(x=>x.task==='airFilter').status,'missing');
  const disabled=setReminderInterval(next,'oil',{km:0,days:0});
  assert.equal(inactiveReminderTasks(disabled).some(([id])=>id==='oil'),true);
  assert.equal(calculateDue(disabled,trips,today).some(x=>x.task==='oil'),false);
  assert.deepEqual(disabled.records,d.records);
});
test('history search combines jobs, note, dates, formatted meter and costs; grouped records kept once',async()=>{
  const {filterMaintenanceHistory,maintenanceExpense}=await import('../src/lib/maintenance.ts');
  const rows=[
    {...record,key:'group',task:'service',tasks:['service','oil','chain'],date:'2026-12-17',odometer:31800,cost:1500,notes:'Oil and chain at garage',includeInProfit:true},
    {...record,key:'tyre',task:'tyres',date:'2027-01-01',odometer:32000,cost:250,notes:'rear puncture',includeInProfit:true},
    {...record,key:'oil',task:'oil',date:'2027-01-02',odometer:32150,cost:450,notes:'fresh oil',includeInProfit:true},
    {...record,key:'old',task:'chain',date:'2026-11-25',odometer:29000,cost:100,notes:'chain clean'}
  ];
  const snapshot=JSON.stringify(rows);
  const find=(query,job='all',period='all')=>filterMaintenanceHistory(rows,query,job,period,'2027-01-02').map(r=>r.key);
  assert.deepEqual(find(''),['oil','tyre','group','old']);
  assert.deepEqual(find('OIL CHANGE'),['oil','group']);
  assert.deepEqual(find('31,800'),['group']);
  assert.deepEqual(find('17 Dec 2026'),['group']);
  assert.deepEqual(find('₹1,500'),['group']);
  assert.deepEqual(find('rear puncture'),['tyre']);
  assert.deepEqual(find('full service'),['group']);
  assert.deepEqual(find('oil','chain','lastMonth'),['group']);
  assert.deepEqual(find('','oil','thisMonth'),['oil']);
  assert.deepEqual(find('','all','lastMonth'),['group']);
  assert.deepEqual(find('','all','last30'),['oil','tyre','group']);
  assert.deepEqual(find('not found'),[]);
  assert.equal(JSON.stringify(rows),snapshot);
  assert.equal(maintenanceExpense(rows),2200);
});
