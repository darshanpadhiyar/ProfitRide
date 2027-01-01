# Vehicle maintenance
Open **Vehicle** from the bottom navigation or the Dashboard card.

1. Enter the vehicle name and actual end-of-day odometer reading.
2. Optionally enable trip-based mileage. This assumes all logs strictly after the reading date are for the same vehicle. It is an estimate, not GPS or a live odometer. Future-dated entries are excluded. Correct the baseline whenever necessary.
3. Add past completed services with the actual date, odometer and total cost. A full service and oil change can each have a record; assign the bill cost once.
4. Edit each task's kilometre and/or day interval. Zero disables that limit. The first limit reached determines when maintenance is due. Add a last record before relying on the reminder. Initial oil and service values are editable suggestions, not model-specific manufacturer specifications.
5. Use Record done after completing maintenance. Edit or delete records to correct history. Calendar exports for date-based reminders contain a one-day alert; import the file into a calendar that supports alarms. In-app distance alerts update on opening the app; there is no background push service.

Maintenance amounts are reported separately and do not automatically change Trips' profit, avoiding duplication with already recorded manual expenses. This version is one active vehicle per user. Do not switch the profile to a different vehicle without preserving the prior history.

## Storage
The existing owner-only /users/{uid}/userProfile/vehicleMaintenance document stores vehicle, interval settings and a bounded list of records. Writes use Firestore transactions and existing profile ownership rules (id=uid). No database rule change is required by this code; do not deploy broader rules.

## Tests
Run `node --test tests/maintenance.test.mjs` with Node 22+ (native TypeScript support).
