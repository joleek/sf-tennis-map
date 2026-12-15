# SF Tennis

Run from this directory with Node.js 18 or later. No dependency installation is required.

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Press Ctrl+C in the terminal to stop the server.

- The map starts with all 64 locations in the [SF Rec & Park tennis directory](https://recpark.sf.gov/1446/Tennis-Court-Directory). Search by court, address, or neighborhood, or pan and zoom to update the list. Click a pin or a list entry for facility details and booking links. **Reset map view** brings back the citywide extent.
- The date and time filter counts courts with a bookable slot starting at the selected Pacific time. Drag the 9 AM–10 PM slider in 30-minute steps or select a time from the dropdown. Use **Clear date & time** to remove the filter while keeping your search. The browser fetches up to a week of [Rec](https://www.rec.us/organizations/san-francisco-rec-park) schedules on page load and keeps them in memory. Use **Refresh** for another check without changing the map view.
- **Walk-up** drops to zero outside posted outdoor park hours. The hours snapshot comes from SF Rec & Park facility pages checked December 14, 2026, including the [Glen Canyon outdoor listing](https://recpark.sf.gov/Facilities/Facility/Details/Glen-Canyon-Trails-399). Eureka Valley uses the [citywide park hours](https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_park/0-0-0-46781). During park hours, the count uses Rec's walk-up schedule where it covers the designated courts and the city's designated capacity elsewhere. Temporary closures and on-site occupancy require a separate check. [Walk-up rules](https://recpark.sf.gov/1887/Walk-Up-Tennis-Court-Rules)
- **Goldman Tennis Center** is included in the directory view. Its live calendar requires [CourtReserve sign-in](https://app.courtreserve.com/Online/Reservations/Bookings/12465?sId=16819).

The bundled directory snapshot was checked December 9, 2026. Court coordinates come from [DataSF](https://data.sf.gov/resource/ib5c-xgwu.json). The interactive basemap uses [OpenStreetMap](https://www.openstreetmap.org/copyright). Map tiles and live schedules require internet access.
