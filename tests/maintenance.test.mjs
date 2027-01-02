import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyMaintenance, currentOdometer, calculateDue, calendarEvent, addCalendarDays} from '../src/lib/maintenance.ts';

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
  const due=calculateDue({...emptyMaintenance(),vehicle,records:[record]},trips,today);
  assert.equal(due.find(r=>r.task==='oil').status,'due');
  assert.equal(due.find(r=>r.task==='oil').dueKm,34800);
  assert.equal(due.find(r=>r.task==='service').status,'missing');
});
test('latest record resets the interval; edit/delete trips recomputes the due status',()=>{
  const d={...emptyMaintenance(),vehicle,records:[record,{...record,key:'oil2',date:today,odometer:34800}]};
  assert.equal(calculateDue(d,trips,today)[0].dueKm,38800);
  assert.equal(calculateDue(d,trips,today)[0].status,'ok');
  assert.equal(calculateDue({...d,records:[record]},trips.slice(0,2),today)[0].status,'soon');
});
test('date threshold takes priority over km; calendar uses date boundaries',()=>{
  const d={...emptyMaintenance(),vehicle,records:[{...record,task:'service',date:'2026-07-13',odometer:31400}]};
  assert.equal(calculateDue(d,[],today).find(r=>r.task==='service').status,'due');
  assert.equal(addCalendarDays('2026-12-31',1),'2027-01-01');
  const ics=calendarEvent('Full service','2027-01-09','test',new Date('2027-01-01T00:00:00Z'));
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
  const data={...emptyMaintenance(),vehicle:v,records:[record]};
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

test('Passion Plus preset preserves history and unrelated custom reminders', async()=>{
  const {applyPassionPlusPreset,passionPlusPreset}=await import('../src/lib/maintenance.ts');
  const d=emptyMaintenance(); d.vehicle=vehicle; d.records=[record]; d.intervals.tyres={km:12000,days:0};
  const next=applyPassionPlusPreset(d);
  assert.deepEqual(next.intervals.oil,{km:4000,days:180});
  assert.deepEqual(next.intervals.service,{km:6000,days:180});
  assert.deepEqual(next.intervals.chain,{km:2000,days:0});
  assert.deepEqual(next.intervals.airFilter,{km:18000,days:0});
  assert.deepEqual(next.intervals.sparkPlug,{km:12000,days:0});
  assert.deepEqual(next.intervals.forkOil,{km:30000,days:730});
  assert.deepEqual(next.intervals.tyres,{km:12000,days:0});
  assert.equal(next.records[0],record);
  assert.equal(next.vehicle,vehicle);
  assert.equal(Object.keys(passionPlusPreset()).length,6);
});
test('combined bill resets all selected services once, edits and deletes restore previous reminders', async()=>{
  const {recordTasks,maintenanceExpense,applyPassionPlusPreset}=await import('../src/lib/maintenance.ts');
  const old={...record,key:'old',task:'service',odometer:30000};
  const combined={...record,key:'multi',task:'service',tasks:['service','oil','chain','oil'],date:today,odometer:34800,cost:900,includeInProfit:true};
  assert.deepEqual(recordTasks(combined),['service','oil','chain']);
  assert.deepEqual(recordTasks(old),['service']);
  const d=applyPassionPlusPreset({...emptyMaintenance(),vehicle,records:[old,record,combined]});
  const map=(records)=>Object.fromEntries(calculateDue({...d,records},trips,today).map(x=>[x.task,x]));
  assert.equal(map(d.records).service.dueKm,40800);
  assert.equal(map(d.records).oil.dueKm,38800);
  assert.equal(map(d.records).chain.dueKm,36800);
  assert.equal(maintenanceExpense(d.records),900);
  const edited={...combined,tasks:['service','oil'],cost:800};
  assert.equal(map([old,record,edited]).chain.status,'missing');
  assert.equal(maintenanceExpense([old,record,edited]),800);
  assert.equal(map([old,record]).oil.dueKm,34800);
  assert.equal(map([old,record]).service.dueKm,36000);
  assert.equal(maintenanceExpense([old,record]),0);
});

test('due services are first; future calendar picks the earliest limit', async()=>{
  const {prioritizeServices,nextServiceDate}=await import('../src/lib/maintenance.ts');
  const d={...emptyMaintenance(),vehicle,records:[{...record,key:'service',task:'service',odometer:34800,date:today},record]};
  const due=calculateDue(d,trips,today);
  assert.deepEqual(prioritizeServices(due).map(i=>i.status),['due','missing','ok']);
  const base=due.find(i=>i.task==='service');
  assert.equal(nextServiceDate({...base,dueDate:'2027-07-08',estimatedKmDate:'2027-02-08'}).estimated,true);
  assert.deepEqual(nextServiceDate({...base,dueDate:'2027-01-18',estimatedKmDate:'2027-02-08'}),{date:'2027-01-18',estimated:false});
  assert.deepEqual(nextServiceDate({...base,dueDate:null,estimatedKmDate:'2027-02-08'}),{date:'2027-02-08',estimated:true});
  assert.equal(nextServiceDate({...base,dueDate:null,estimatedKmDate:null}),null);
});
