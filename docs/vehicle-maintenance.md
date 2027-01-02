# Vehicle maintenance
Open **Vehicle** from the bottom navigation or the Dashboard card.

1. Enter the vehicle name and actual odometer reading and its date.
2. Optionally enable trip-based mileage. All logs must be for the same vehicle. Trips after the reading date always count. To include additional distance on the reading date itself, enable Count trips on reading date and enter the portion already included in the actual meter; enter zero for a reading before rides. Turn this off for a reading that covers the entire day. Older profiles keep their end-of-day behavior until edited. It is an estimate, not GPS or a live odometer. Future-dated entries are excluded. Correct the baseline whenever necessary.
3. Add past completed services with the actual date, odometer and total cost. Select oil and full service together for one combined bill when performed in the same visit.
4. Edit each task's kilometre and/or day interval. Zero disables that limit. The first limit reached determines when maintenance is due. Add a last record before relying on the reminder. New users choose their own intervals; no schedule is applied automatically.
5. Use Record done after completing maintenance. Edit or delete records to correct history. Calendar exports for date-based reminders contain a one-day alert; import the file into a calendar that supports alarms. In-app distance alerts update on opening the app; there is no background push service.

Maintenance amounts added to profit by the record checkbox are deducted in Dashboard and Financial Report by service date, without modifying trip records. Uncheck if the bill was already entered as a trip expense. Older preview records stay excluded until explicitly edited. Trip-only exports retain their original accounting. Due-date estimates use recent logged distance over calendar days (at least three logged riding dates) and should not override the service manual. This version is one active vehicle per user. Do not switch the profile to a different vehicle without preserving the prior history.

## Storage
The existing owner-only /users/{uid}/userProfile/vehicleMaintenance document stores vehicle, interval settings and a bounded list of records. Writes use Firestore transactions and existing profile ownership rules (id=uid). No database rule change is required by this code; do not deploy broader rules.

## Tests
Run `node --test tests/maintenance.test.mjs` with Node 22+ (native TypeScript support).

## Quick entry
The normal flow is Add service (or Done), choose the service, enter cost, Save. Date defaults to today and km defaults to the current estimate, which is explicitly labelled and stored as estimated until corrected in Edit. For older history, use Set last and enter the actual known date and meter. Advance settings, notes, calendar exports and delete controls remain available without cluttering the normal entry.

## Custom reminders and combined bills
New bikes start without preselected reminder intervals. In Reminder settings, choose a service, set a distance and/or time interval according to your vehicle's manual, and save. Existing saved intervals and service history are unchanged. Turning off a reminder removes only its limits; service history and expense accounting stay intact. Other jobs (punctures, tyres, brakes, battery) can be recorded whenever needed. Extra non-urgent reminders are collapsed.
Select Full service to open its job checklist. Tick only work actually completed, such as oil replacement and chain cleaning/lubrication; the checklist shows previous recorded jobs and whether each is due at the entered visit date and meter. Green “Already serviced · not due” is historical information, not a checked job for the new bill. Use Select due only after confirming that the indicated jobs were actually performed. Additional jobs can be selected under More jobs. A combined record stores one cost and multiple tasks, so the cost is deducted once and every selected task's reminder recalculates. Editing/removing the record changes all its associated reminders; legacy one-task records remain valid.

Smart service planning suggests an optional combined oil/full-service visit when their targets are close (2,000 km or, for date-only comparisons, 14 days), or both are due/soon. Neither interval nor deadline changes. If oil was changed separately, it stays unticked in the full-service checklist and retains its own next target unless changed again. Calendar and distance limits still apply independently.
