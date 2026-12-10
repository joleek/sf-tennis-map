# SF Tennis

Run from this directory with Node.js 18 or later. No dependency installation is required.

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Press Ctrl+C in the terminal to stop the server.

- **All courts** shows all 64 locations in the [SF Rec & Park tennis directory](https://recpark.sf.gov/1446/Tennis-Court-Directory). Search by court, address, or neighborhood, or pan and zoom to update the list. Click a pin or a list entry for facility details and booking links.
- **By date & time** counts courts with a bookable slot starting at the selected Pacific time. Drag the slider to update the pins in 30-minute steps from 9 AM to 10 PM, or select a time from the dropdown. The browser fetches up to a week of [Rec](https://www.rec.us/organizations/san-francisco-rec-park) schedules on page load and keeps them in memory. Use **Refresh** for another check without changing the map view.
- **Walk-up** shows scheduled first-come, first-served courts where Rec publishes matching hours, and the city's designated walk-up count elsewhere. The counts describe access and do not measure on-site occupancy. [Walk-up rules](https://recpark.sf.gov/1887/Walk-Up-Tennis-Court-Rules)
- **Goldman Tennis Center** is included in the directory view. Its live calendar requires [CourtReserve sign-in](https://app.courtreserve.com/Online/Reservations/Bookings/12465?sId=16819).

The bundled directory snapshot was checked December 9, 2026. Court coordinates come from [DataSF](https://data.sf.gov/resource/ib5c-xgwu.json). The interactive basemap uses [OpenStreetMap](https://www.openstreetmap.org/copyright). Map tiles and live schedules require internet access.
