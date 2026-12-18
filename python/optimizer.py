"""Python reference of the WattShift demo optimizer.

Same rules as src/logic/optimizer.js and the same input file
(src/data/sample.json), so the two can be compared. Run:

    python python/optimizer.py                 # partly cloudy, 32 kW target
    python python/optimizer.py clear 30        # scenario id, grid import target
"""
import json
import math
import sys
from pathlib import Path

DATA = json.loads((Path(__file__).resolve().parent.parent / "src/data/sample.json").read_text())
HOURS = range(24)
CAP_PENALTY = 500
MIN_GAIN = 1


def tariff_by_hour():
    t = [0] * 24
    for band in DATA["tariff"]["bands"]:
        for h in band["hours"]:
            t[h] = band["rate"]
    return t


def solar_by_hour(factor):
    s = DATA["solar"]
    out = []
    for h in HOURS:
        mid = h + 0.5
        if mid < s["sunrise"] or mid > s["sunset"]:
            out.append(0.0)
        else:
            out.append(s["capacityKw"] * factor * math.sin(math.pi * (mid - s["sunrise"]) / (s["sunset"] - s["sunrise"])))
    return out


def machine_load(m, starts):
    load = [0.0] * 24
    for length, start in zip(m["blocks"], starts):
        for h in range(start, min(start + length, 24)):
            load[h] = m["ratedKw"]
    return load


def site_load(schedule, exclude=None):
    total = [float(DATA["site"]["auxLoadKw"])] * 24
    for m in DATA["machines"]:
        if m["id"] == exclude:
            continue
        for h, kw in enumerate(machine_load(m, schedule[m["id"]])):
            total[h] += kw
    return total


def evaluate(total, solar, tariff, cap):
    grid_kwh = solar_kwh = cost = 0.0
    peak_grid = 0.0
    for h in HOURS:
        used = min(total[h], solar[h])
        g = total[h] - used
        grid_kwh += g
        solar_kwh += used
        cost += g * tariff[h]
        peak_grid = max(peak_grid, g)
    return {"gridKwh": grid_kwh, "solarKwh": solar_kwh, "cost": cost, "peakGridKw": peak_grid}


def objective(total, solar, tariff, cap):
    cost = 0.0
    for h in HOURS:
        g = max(0.0, total[h] - solar[h])
        cost += g * tariff[h]
        if g > cap:
            cost += (g - cap) * CAP_PENALTY
    return cost


def placements(m):
    ws, we = m["window"]
    out = []

    def rec(i, min_start, starts):
        if i == len(m["blocks"]):
            out.append(list(starts))
            return
        length = m["blocks"][i]
        s = max(ws, min_start)
        while s + length <= we:
            rec(i + 1, s + length, starts + [s])
            s += 1

    rec(0, ws, [])
    return out


def optimize(start, solar, tariff, cap):
    schedule = {k: list(v) for k, v in start.items()}
    order = sorted(DATA["machines"], key=lambda m: -m["ratedKw"])
    improved, passes = True, 0
    while improved and passes < 10:
        improved, passes = False, passes + 1
        for m in order:
            base = site_load(schedule, m["id"])

            def with_load(starts):
                ml = machine_load(m, starts)
                return [b + x for b, x in zip(base, ml)]

            cur = objective(with_load(schedule[m["id"]]), solar, tariff, cap)
            best, best_obj = schedule[m["id"]], cur
            for p in placements(m):
                o = objective(with_load(p), solar, tariff, cap)
                if o < best_obj - 1e-9:
                    best, best_obj = p, o
            if best_obj < cur - MIN_GAIN:
                schedule[m["id"]] = best
                improved = True
    return schedule


def main():
    scenario_id = sys.argv[1] if len(sys.argv) > 1 else DATA["solar"]["defaultScenario"]
    cap = float(sys.argv[2]) if len(sys.argv) > 2 else DATA["site"]["gridImportTargetKw"]
    factor = next(s["factor"] for s in DATA["solar"]["scenarios"] if s["id"] == scenario_id)
    solar, tariff = solar_by_hour(factor), tariff_by_hour()
    current = DATA["currentSchedule"]
    best = optimize(current, solar, tariff, cap)
    c = evaluate(site_load(current), solar, tariff, cap)
    o = evaluate(site_load(best), solar, tariff, cap)
    saving = c["cost"] - o["cost"]
    print(json.dumps({
        "scenario": scenario_id,
        "gridImportTargetKw": cap,
        "currentSchedule": current,
        "optimizedSchedule": best,
        "currentCostPkr": round(c["cost"], 2),
        "optimizedCostPkr": round(o["cost"], 2),
        "savingsPkr": round(saving, 2),
        "savingsPct": round(saving / c["cost"] * 100, 2),
        "currentGridKwh": round(c["gridKwh"], 2),
        "optimizedGridKwh": round(o["gridKwh"], 2),
        "currentPeakGridKw": round(c["peakGridKw"], 2),
        "optimizedPeakGridKw": round(o["peakGridKw"], 2),
    }, indent=2))


if __name__ == "__main__":
    main()
