# WattShift Industrial (hackathon prototype)

A working demo of an energy monitoring and scheduling tool for a factory. Everything on screen is simulated. Nothing connects to real equipment, and the tariff, solar, machine ranges and savings are illustrative.

## Run it

You need Node 18 or newer.

```
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). For a production build use `npm run build` and `npm run preview`.

No backend, API keys or paid services are involved.

## Three-minute demo path

1. Overview. Read the headline sentence and the stat strip. It says the current schedule will spend PKR 9,900 today and pull 44.7 kW from the grid at 17:00, above the 32 kW target.
2. Live machines. Watch the readings move for a few seconds, then press "Simulate compressor fault". Machine B climbs above its demo range and an alert appears. Clear it to see the alert close.
3. Optimize. Press "Generate Optimization Plan". Compare the cost cards, the schedule timeline and the per-machine explanations. Change the solar forecast to Overcast and regenerate to see the savings shrink.

## Project layout

```
src/data/sample.json        all sample data: tariff, solar, machines, current schedule
src/logic/energyModel.js    hourly load, solar and grid split, cost
src/logic/optimizer.js      the demo optimizer and the plan builder
src/logic/liveSim.js        simulated sensor stream and alert rules
src/components/             Overview, LiveMonitoring, Optimization, shared ui
python/optimizer.py         same optimizer in Python, reads the same JSON
```

The optimizer is a pure function with no UI code in it. The Python file is a reference port, and the two give identical results (checked for Partly cloudy, Overcast and Clear with a 28 kW target). Run it with `python python/optimizer.py [scenario] [grid_target_kw]`.

## Sample scenario

| Machine | Rated | Run need | Allowed window | Current schedule |
|---|---|---|---|---|
| A Production Line | 12 kW | 10 h in one block | 07:00 to 19:00 | 08:00 to 18:00 |
| B Industrial Compressor | 25 kW | 8 h in two 4 h blocks | any time | 13:00 to 21:00 |
| C Packaging Unit | 8 kW | 6 h in one block | 08:00 to 22:00 | 16:00 to 22:00 |

Auxiliary load is 3 kW all day. Solar capacity is 30 kW. Tariff is PKR 24/kWh from 23:00 to 06:00, PKR 30/kWh by day and PKR 42/kWh from 18:00 to 22:00. The grid import target is 32 kW.

With the default Partly cloudy forecast the current schedule costs about PKR 9,900 a day and the proposal about PKR 6,659, a saving of PKR 3,241 or 32.7%.

## How the optimization works

For every hour of the day:

1. Load = rated kW of each machine running that hour, plus the auxiliary load.
2. Solar = 30 kW x forecast factor x a half-sine curve between 06:00 and 18:00.
3. Solar used = the smaller of load and solar. Anything above load is curtailed.
4. Grid energy = load minus solar used. Cost = grid kWh x that hour's tariff.

The optimizer starts from the current schedule. It takes one machine at a time, largest load first, tries every legal placement of that machine's run blocks inside its window, and keeps the cheapest one. Any hour where grid import is above the target adds PKR 500 per kW of excess to the score, which pushes the search toward plans that respect the target. It repeats passes until a whole pass gains less than PKR 1.

Savings are the current cost minus the proposed cost, both from the same forecast. Required run hours and windows never change, so machine energy is identical in both schedules. The "Why each recommendation" text is generated from the computed figures of that run (solar coverage, peak-band energy removed), not written in advance.

This is a heuristic. It is easy to explain and fast, but it is not proven to find the best possible schedule.

## Assumptions an industrial energy expert should validate

- Machines draw their rated power while running, and a fixed 3 kW covers everything else on site.
- The tariff bands and rates are made up for the demo. A real plant needs its actual utility tariff, including any maximum demand charge in PKR per kW.
- Solar output follows a smooth curve scaled by one cloud factor. Real output needs measured or forecast irradiance data.
- Solar surplus is curtailed. Net metering or export credit is not modelled, and battery storage is not included.
- The compressor can be moved to any hours in two 4 hour blocks, including night. In practice that depends on air storage capacity, downstream demand and pressure requirements.
- The production line and packaging windows are guesses. Shift patterns, labour, upstream and downstream dependencies, startup energy and changeover time are ignored.
- Expected power ranges on the monitoring screen are illustrative demo thresholds, not industrial standards. Real alert limits should come from equipment data and baseline measurements.
- The 32 kW grid import target is a placeholder. A real limit would come from the sanctioned load or a demand-charge strategy.
- The monthly figure multiplies one day by 26 operating days, which assumes every day looks the same.

## Deploy to GitHub Pages

The app is fully static, so GitHub Pages hosts it for free. The workflow in `.github/workflows/deploy.yml` builds it and publishes it on every push to `main`.

1. Create a GitHub repository and push this folder to the `main` branch.
2. In the repository, open Settings, then Pages, and set Source to GitHub Actions.
3. Open the Actions tab and wait for "Deploy to GitHub Pages" to turn green. The link appears in the run summary and under Settings, Pages.

`vite.config.js` uses a relative base path, so the site works under any repository name.
