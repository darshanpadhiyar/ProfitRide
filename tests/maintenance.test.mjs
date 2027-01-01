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
