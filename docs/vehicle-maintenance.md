# Vehicle maintenance
Open **Vehicle** from the bottom navigation or the Dashboard card.

1. Enter the vehicle name and actual end-of-day odometer reading.
2. Optionally enable trip-based mileage. This assumes all logs strictly after the reading date are for the same vehicle. It is an estimate, not GPS or a live odometer. Future-dated entries are excluded. Correct the baseline whenever necessary.
3. Add past completed services with the actual date, odometer and total cost. A full service and oil change can each have a record; assign the bill cost once.
4. Edit each task's kilometre and/or day interval. Zero disables that limit. The first limit reached determines when maintenance is due. Add a last record before relying on the reminder. Initial oil and service values are editable suggestions, not model-specific manufacturer specifications.
5. Use Record done after completing maintenance. Edit or delete records to correct history. Calendar exports for date-based reminders contain a one-day alert; import the file into a calendar that supports alarms. In-app distance alerts update on opening the app; there is no background push service.

Maintenance amounts added to profit by the record checkbox are deducted in Dashboard and Financial Report by service date, without modifying trip records. Uncheck if the bill was already entered as a trip expense. Older preview records stay excluded until explicitly edited. Trip-only exports retain their original accounting. Due-date estimates use recent logged distance over calendar days (at least three logged riding dates) and should not override the service manual. This version is one active vehicle per user. Do not switch the profile to a different vehicle without preserving the prior history.

## Storage
The existing owner-only /users/{uid}/userProfile/vehicleMaintenance document stores vehicle, interval settings and a bounded list of records. Writes use Firestore transactions and existing profile ownership rules (id=uid). No database rule change is required by this code; do not deploy broader rules.

## Tests
Run `node --test tests/maintenance.test.mjs` with Node 22+ (native TypeScript support).

## Quick entry
The normal flow is Add service (or Done), choose the service, enter cost, Save. Date defaults to today and km defaults to the current estimate, which is explicitly labelled and stored as estimated until corrected in Edit. For older history, use Set last and enter the actual known date and meter. Advance settings, notes, calendar exports and delete controls remain available without cluttering the normal entry.

## Passion Plus delivery preset and combined bills
New bike setup offers Hero Passion Plus by default, with editable oil 4,000 km/180 days (conservative delivery choice, not Hero's standard 6,000 km oil interval), full service 6,000 km/180 days, chain workshop inspection/clean/lube/adjustment 2,000 km (lubricate sooner as required), air filter replacement 18,000 km (earlier in dust), spark plug replacement 12,000 km, fork oil replacement 30,000 km/730 days. Check exact model-year manual. Source: Hero June 2026 owner manual pp. 45–47 (PDF pages 48–50). https://www.heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/Passion_June_2026.pdf#page=48
Existing riders can apply the preset in reminder settings; this replaces only those six intervals and retains all service history. No unverified historic service dates/odometer values are populated. Other items (punctures, tyres, brakes, battery) can be logged as needed. Extra non-urgent reminders are collapsed.
Select all completed jobs in Add service. A combined record stores one cost and multiple tasks, so the cost is deducted once and every selected task's reminder recalculates. Editing/removing the record changes all its associated reminders; legacy one-task records remain valid.
