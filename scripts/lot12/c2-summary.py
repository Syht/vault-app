"""Audit the fixed #113 Windows ledger before computing milliseconds.

Run in a disposable copy with runs.jsonl. Optional pilot.jsonl and period.log
are inventoried separately. Never merge partial runs or infer missing events.
"""
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

samples = defaultdict(list)
pairs_by_key = defaultdict(dict)
expected = {}
for size in (100, 1000, 5000):
    for i in range(5):
        for mode in ("first", "off", "today", "same", "changed"):
            expected[size, mode, i, "warm", False] = "startup"
            if i < 3 and mode in ("first", "off"):
                expected[size, mode, i, f"fresh-{size}-{mode}-{i}", False] = "startup"
for i in range(3):
    for mode in ("bare", "rich"):
        expected[1000, mode, i, "warm", False] = "variant"
    for stock in (True, False):
        expected[1000, "first", f"control{i}", "warm", stock] = "control"
for i in range(5):
    for flag in (True, False):
        expected[1000, "off", f"probe{i}", "warm", flag] = "probe"
        expected[5000, "off", f"writes{i}-{str(flag).lower()}", "warm", False] = "writes"
for i in range(4):
    expected[5000, "off", f"overlap{i}", "warm", False] = "overlap"
for mode, cases in {
    "same": "edges fail lock recoverLock visible",
    "changed": "interrupt recover",
    "rich": "switch",
}.items():
    for case in cases.split():
        expected[1000, mode, case, "warm", False] = "scenario"

native = "main setup locked profiles opened webview built".split()
capture = "capture works sources library coverIndex foundation images spooled".split()
publish = ("write framed sync synced reopen unframed decoded populate insertWorks "
           "insertLibrary insertFoundation insertImages validated commit integrity "
           "checked rename renamed").split()
off = ["daily", "done"]
today = ["daily", "listed", "done"]
equal = today[:-1] + capture + ["hash", "hashed", "done"]
first = equal[:-1] + publish + ["prune", "done"]
manual = capture + publish


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(r, category):
    events = r["events"]
    require(r["visible"] == "visible" and r["viewport"] == [900, 650, 1], "viewport")
    require(0 <= r["attach"] <= r["ready"] <= r["usable"], "host ordering")
    require(0 <= r["actionMs"] <= r["usable"] - r["ready"] + 2, "action clock")
    require(r["paint"] is None or r["paint"] >= r["start"], "FCP clock")
    if category == "scenario":
        return  # No phase statistics. Fault and repeat sequences are intentional.
    mode = r["mode"]
    require(r["files"] == {"off": 0, "changed": 2}.get(mode, 1), "file count")
    if category == "probe":
        require(r["extra"] > 0, "manual duration")
    if r["stock"]:
        require(events == [], "unexpected stock events")
        return
    if category == "writes":
        extra = r["extra"]
        require(r["i"].endswith("-" + str(extra["active"]).lower()), "wrong pair arm")
        sequence = off + (manual if extra["active"] else [])
        for j in (0, 1):
            require(extra[f"rating{j}"][2] == 19 - j and extra["initial"] != 19, "rating")
            require(extra[f"progress{j}"][3]["episode"] == 5 + j, "progress")
    elif category == "overlap":
        sequence = off + off + first + today
        busy = {"duplicate", "manual", "busyPrepare"}
        refused = {"busyApply", "laterApply"}
        actions = {p + k for p in ("capture_", "publication_")
                   for k in "dashboard catalog page search detail cover rating progress".split()}
        require(set(r["extra"]) == actions | busy | refused |
                set("prepare disabled daily retry replay final sameDay".split()), "IPC inventory")
        for key, result in r["extra"].items():
            code = ("busy" if key in busy else "csv_preview_busy" if key in refused
                    else "review_expired" if key == "replay" else "ok")
            require(result[2] == code and result[1] >= 0, f"IPC {key}")
        require(r["extra"]["retry"][3] == 1 and r["extra"]["final"][3] == 5001, "CSV")
    else:
        sequence = {"off": off, "today": today, "same": equal}.get(mode, first)
        if category == "probe":
            sequence = off + manual
    markers = [e for e in events if e[1] != "job"]
    require([e[1] for e in markers] == native + sequence, "missing, repeated or reordered phase")
    stamps = [int(e[0]) for e in markers]
    require(stamps == sorted(stamps), "non-monotone phase clock")
    for e in events:
        require(abs(int(e[0]) / 1000 - r["start"]) < 120000, "clock unit or epoch")
        if e[1] == "job":
            require(len(e) == 5 and min(map(int, e[2:4])) >= 0, "job fields")
        elif e[1] in ("validated", "sources"):
            require(len(e) == 3 and int(e[2]) >= 0, "nested duration")
        else:
            require(len(e) == 2, "marker fields")
    phase_times = {e[1]: int(e[0]) for e in markers}
    for _, key, *args in markers:
        if key in ("sources", "validated"):
            parent = "works" if key == "sources" else "insertImages"
            require(int(args[0]) <= phase_times[key] - phase_times[parent], "nested clock")
    jobs = [e for e in events if e[1] == "job"]
    require(all(int(a[0]) <= int(b[0]) for a, b in zip(jobs, jobs[1:])), "job order")
    relevant = [e[4] for e in jobs if e[4] in ("profile", "dashboard", "backup")]
    startup = ["profile"] + (["backup"] if mode not in ("today", "off") else [])
    startup += ["profile", "dashboard", "profile"]
    if category == "overlap":
        startup += ["profile", "backup", "dashboard", "dashboard"]
    elif category == "writes":
        startup += ["profile"] + (["backup"] if extra["active"] else [])
    elif category == "probe":
        startup += ["backup"]
    require(relevant == startup, "profile, Dashboard or capture job sequence")
    if category == "writes":
        edits = [e for e in jobs if e[4] == "tracking"]
        require(len(edits) == 4, "tracking count")
        for job, name in zip(edits, ("rating0", "progress0", "rating1", "progress1")):
            start, elapsed = extra[name][:2]
            require(start - 2 <= int(job[0]) / 1000 <= start + elapsed + 2, name)
    if category == "overlap":
        kinds = [e[4] for e in jobs]
        burst = kinds[kinds.index("backup") + 1:]
        require(burst.count("tracking") == 4 and burst.count("detail") == 2
                and burst.count("cover") == 2 and burst.count("catalog") == 7, "burst jobs")


def audit():
    rows, seen, errors = [], set(), []
    with open("audit.csv", "w", newline="", encoding="utf-8") as out:
        report = csv.writer(out, lineterminator="\n")
        report.writerow(["file", "line", "key", "scope", "reason"])
        for name in ("pilot.jsonl", "period.log", "runs.jsonl"):
            path = Path(name)
            if name != "runs.jsonl" and not path.exists():
                continue
            for number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
                key = None
                try:
                    r = json.loads(line)
                    key = tuple(r[k] for k in ("n", "mode", "i", "profile", "stock"))
                    if name != "runs.jsonl":
                        reason = ("earlier logger, interleaved writes" if name == "pilot.jsonl"
                                  else "real timer analyzed separately")
                        report.writerow([name, number, key, "separate", r.get("error", reason)])
                        continue
                    require("error" not in r, r.get("error"))
                    require(key in expected and key not in seen, "unexpected or duplicate key")
                    category = expected[key]
                    validate(r, category)
                    seen.add(key)
                    reason = ("one-off scenario, no pooling" if category == "scenario" else "")
                    if r["paint"] is None:
                        reason += " FCP unavailable, omitted only from paint statistics"
                    report.writerow([name, number, key, category, reason])
                    if category != "scenario":
                        rows.append(r)
                except (KeyError, ValueError, TypeError, IndexError) as exc:
                    errors.append((number, str(exc)))
                    report.writerow([name, number, key, "rejected", str(exc)])
        for missing in expected.keys() - seen:
            report.writerow(["runs.jsonl", "", missing, "missing", "no valid row"])
    require(not errors and len(seen) == len(expected), f"See audit.csv: {errors[:5]}")
    print(Counter(expected[key] for key in seen))
    return rows


phases = """
main setup locked profiles opened webview built
daily listed capture works library coverIndex foundation images spooled hash hashed
write framed sync synced reopen unframed decoded populate insertWorks insertLibrary
insertFoundation insertImages validated commit integrity checked rename renamed prune done
""".split()
pairs = list(zip(phases, phases[1:])) + [
    ("capture", "spooled"), ("write", "renamed"), ("daily", "done"),
    ("main", "built"), ("populate", "commit"),
]


for r in audit():
    if str(r["i"]).startswith("writes"):
        for metric in ("rating0", "progress0", "rating1", "progress1"):
            pairs_by_key["writes", metric, r["i"].split("-")[0]][r["extra"]["active"]] = r["extra"][metric][1]
    elif str(r["i"]).startswith(("probe", "control")):
        probe = r["i"].startswith("probe")
        key = ("probe", "manual") if probe else ("control", "ready")
        pairs_by_key[key + (r["i"],)][not r["stock"]] = r["extra"] if probe else r["ready"]
    if str(r["i"]).startswith("writes"):
        result = r["extra"]
        mode = "manual" if result["active"] else "idle"
        for name in ("rating0", "progress0", "rating1", "progress1"):
            samples[(r["n"], "writes", mode, name)].append(result[name][1])
        jobs = [e for e in r["events"] if e[1] == "job" and e[4] == "tracking"]
        for index, (_, _, wait, service, _) in enumerate(jobs):
            samples[(r["n"], "writes", mode, f"wait{index}")].append(int(wait) / 1000)
            samples[(r["n"], "writes", mode, f"service{index}")].append(int(service) / 1000)
        continue
    if str(r["i"]).startswith("probe"):
        key = "stock" if r["stock"] else "trace"
        samples[(r["n"], "probe", key, "manual")].append(r["extra"])
        continue
    overlap = str(r["i"]).startswith("overlap")
    group = (r["n"], r["mode"], "fresh" if r["profile"] != "warm" else "warm")
    if overlap:
        # Worker categories span the process. Burst requests have no correlation IDs.
        for event in r["events"]:
            if event[1] == "job":
                _, _, wait, cost, kind = event
                for metric, value in [("wait", wait), ("service", cost)]:
                    samples[(r["n"], "worker", kind, metric)].append(int(value) / 1000)
        for name, result in r["extra"].items():
            samples[(r["n"], "overlap", result[2], name)].append(result[1])
        continue
    if str(r["i"]).startswith("control"):
        group = (r["n"], "control", "stock" if r["stock"] else "trace")
    for key in ["attach", "ready", "usable", "actionMs"]:
        samples[group + (key,)].append(r[key])
    if r.get("paint"):
        samples[group + ("FCP",)].append(r["paint"] - r["start"])
    events = r["events"]
    if not events:
        continue
    for event in events:
        if event[1] == "job":
            _, _, wait, cost, kind = event
            if kind in ("profile", "dashboard", "backup"):
                samples[group + (kind + "Wait",)].append(int(wait) / 1000)
                samples[group + (kind + "Service",)].append(int(cost) / 1000)
    profiles = [e for e in events if e[1] == "job" and e[4] == "profile"]
    samples[group + ("secondProfileWait",)].append(int(profiles[1][2]) / 1000)
    times = {key: int(t) for t, key, *_ in events}
    for key in ["main", "daily", "done", "built"]:
        samples[group + ("spawn-" + key,)].append(times[key] / 1000 - r["start"])
    if r["mode"] == "same":
        samples[group + ("hashed-done",)].append((times["done"] - times["hashed"]) / 1000)
    for a, b in pairs:
        if a in times and b in times and (a, b) != ("built", "daily"):
            samples[group + (a + "-" + b,)].append((times[b] - times[a]) / 1000)
    for t, name, *args in events:
        if name == "sources":
            samples[group + ("sources",)].append(int(args[0]) / 1000)
        if name == "validated":
            samples[group + ("JPEG",)].append(int(args[0]) / 1000)
    jobs = [(int(t), int(wait), int(cost)) for t, k, wait, cost, kind in
            (x for x in events if x[1] == "job")]
    if jobs:
        samples[group + ("maxWait",)].append(max(j[1] for j in jobs) / 1000)
        samples[group + ("maxService",)].append(max(j[2] for j in jobs) / 1000)

with open("paired.csv", "w", newline="", encoding="utf-8") as out:
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["series", "metric", "pair", "baseline_ms", "test_ms", "delta_ms"])
    for (series, metric, index), arms in sorted(pairs_by_key.items()):
        delta = arms[True] - arms[False]
        writer.writerow([series, metric, index, arms[False], arms[True], round(delta, 3)])
        samples[(5000 if series == "writes" else 1000, series, "pairedDelta", metric)].append(delta)

with open("summary.csv", "w", newline="", encoding="utf-8") as target:
    writer = csv.writer(target, lineterminator="\n")
    writer.writerow(["works", "condition", "group", "metric", "n", "median", "MAD", "min", "max"])
    for key, values in sorted(samples.items()):
        mid = median(values)
        mad = median(abs(v - mid) for v in values)
        writer.writerow([*key, len(values), *[round(x, 3) for x in (mid, mad, min(values), max(values))]])
