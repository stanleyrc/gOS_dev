#!/usr/bin/env python3
"""Brief 66: fast-loading single-cell gOS datasets (DLP, PTA, droplet Hi-C, dATAC, ...).

One lift step for any single-cell dataset whose cells each have a JaBbA graph (<unit>/complex.json):

  1. <patient>/cells_bundle.json  per patient (stacked) report: every cell's graph in one file, in a lossless
     columnar form (format "gos-sc-graph-bundle" v1). The single-cell heat map reads this one file instead of
     one complex.json + one mutations.json request per cell. A report whose cells are exactly the union of other
     reports' cells (an "all graphs" picker card) gets a small bundle that lists those reports' bundles as
     "parts" (no duplicated data; the parts load in parallel).
  1b. <data>/cells_bundle_index.json (unit -> its bundle): gOS resolves a per-cell complex.json that the web copy
     omits from the bundles (cell report Genome view, circos, track browser, Hi-C panel), so web copies may skip
     per-cell complex.json once the fast-load bundle (feature/nyu-sc-fast-load-261206) is live.
  2. <file>.gz siblings of the bundles and of datafiles.json, listed in <data>/gz_index.json (schemaVersion 2,
     with each source's size and mtime). gOS fetches the .gz and gunzips it in the browser only while the
     source is unchanged (HEAD size + mtime), so a stale .gz is never read; the web server needs no config.

Cells missing from a bundle (added after it was built) still load one by one, so a stale bundle is slow, never
wrong about which cells exist; a re-lifted complex.json is caught by --check (size / mtime per unit).

Usage:
  make_sc_matrix.py <dataset data dir> [--patients A,B] [--check] [--dry] [--no-gz] [--manifest-only]
  e.g. make_sc_matrix.py /gpfs/data/imielinskilab/home/src7305/gos/colo320dm_dlp/data
Run it after every lift that changes cells or graphs (it rewrites only bundles whose content changed), then
publish the new files (data-only rsync of cells_bundle.json*, datafiles.json.gz, gz_index.json).
Backups of overwritten files go to <dir>/.backups/<name>.bak_<yymmdd>.
"""
import argparse
import datetime
import gzip
import json
import os
import shutil
import sys

FORMAT = "gos-sc-graph-bundle"
BUNDLE = "cells_bundle.json"
GZ_INDEX = "gz_index.json"


def encode_table(rows):
    """List of dicts -> {"t": 1, "n", "k": keys, "c": columns, "a": {key: absent row indices}}.
    A column whose values are all equal is stored as {"v": value}. Lossless (key order kept per first row)."""
    keys = []
    seen = set()
    for r in rows:
        for k in r:
            if k not in seen:
                seen.add(k)
                keys.append(k)
    cols, absent = [], {}
    for k in keys:
        col = []
        miss = []
        for i, r in enumerate(rows):
            if k in r:
                col.append(r[k])
            else:
                col.append(None)
                miss.append(i)
        if miss:
            absent[k] = miss
        first = json.dumps(col[0], sort_keys=True) if col else None
        if col and not miss and all(json.dumps(v, sort_keys=True) == first for v in col):
            cols.append({"v": col[0]})
        else:
            cols.append(col)
    out = {"t": 1, "n": len(rows), "k": keys, "c": cols}
    if absent:
        out["a"] = absent
    return out


def decode_table(t):
    rows = [dict() for _ in range(t["n"])]
    absent = t.get("a", {})
    for k, col in zip(t["k"], t["c"]):
        miss = set(absent.get(k, []))
        for i in range(t["n"]):
            if i in miss:
                continue
            rows[i][k] = col["v"] if isinstance(col, dict) else col[i]
    return rows


def encode_graph(g):
    out = {}
    for k, v in g.items():
        if isinstance(v, list) and v and all(isinstance(x, dict) for x in v):
            out[k] = encode_table(v)
        else:
            out[k] = {"raw": v}
    return out


def decode_graph(e):
    return {k: (v["raw"] if "raw" in v else decode_table(v)) for k, v in e.items()}


def cells_by_patient(records):
    """patient id -> ordered unit folders of its cell records (same rules as gOS cellsForPatient)."""
    pats = {}
    for r in records:
        et = r.get("entry_type") or r.get("entryType")
        pid = r.get("patient_id")
        if et == "patient":
            pats.setdefault(str(pid if pid not in (None, "") else r.get("pair")), [])
    for r in records:
        if (r.get("entry_type") or r.get("entryType")) != "cell":
            continue
        pid = r.get("patient_id")
        if pid in (None, ""):
            continue
        cid = r.get("caseReportId") or r.get("case_id_clean") or r.get("case_id") or r.get("pair") or r.get("id")
        if cid in (None, ""):
            continue
        folder = str(r.get("source_unit") or cid)
        lst = pats.setdefault(str(pid), [])
        if folder not in lst:
            lst.append(folder)
    return pats


def stamp(path):
    s = os.stat(path)
    return s.st_size, int(s.st_mtime * 1000)


def backup(path):
    if not os.path.exists(path):
        return
    d = os.path.join(os.path.dirname(path), ".backups")
    os.makedirs(d, exist_ok=True)
    tag = datetime.date.today().strftime("%y%m%d")
    dst = os.path.join(d, f"{os.path.basename(path)}.bak_{tag}")
    n = 1
    while os.path.exists(dst):
        n += 1
        dst = os.path.join(d, f"{os.path.basename(path)}.bak_{tag}_{n}")
    shutil.copy2(path, dst)


def write_atomic(path, data, dry):
    if dry:
        return
    tmp = f"{path}.tmp_b66"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def gz_bytes(raw):
    return gzip.compress(raw, compresslevel=9, mtime=0)


def build_bundle(data, patient, folders):
    units, missing, muts = {}, [], []
    for u in folders:
        p = os.path.join(data, u, "complex.json")
        if os.path.exists(os.path.join(data, u, "mutations.json")):
            muts.append(u)
        if not os.path.exists(p):
            missing.append(u)
            continue
        with open(p) as f:
            g = json.load(f)
        size, mtime = stamp(p)
        units[u] = {"size": size, "mtime": mtime, "g": encode_graph(g)}
    return {
        "format": FORMAT,
        "version": 1,
        "patient": patient,
        "builder": "gos/scripts/make_sc_matrix.py (brief 66)",
        "n_units": len(folders),
        "units": units,
        "no_graph": missing,
        "mutations": muts,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data", help="dataset data dir (holds datafiles.json)")
    ap.add_argument("--patients", default=None, help="comma-separated patient ids (default: every patient record with cells)")
    ap.add_argument("--min-cells", type=int, default=50, help="bundle only reports with at least this many cells (default 50)")
    ap.add_argument("--check", action="store_true", help="report stale / missing bundles and exit (1 when any)")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--no-gz", action="store_true", help="skip .gz siblings and gz_index.json")
    ap.add_argument("--manifest-only", action="store_true", help="only datafiles.json.gz + gz_index.json (no bundles)")
    a = ap.parse_args()
    data = os.path.abspath(a.data)
    with open(os.path.join(data, "datafiles.json")) as f:
        records = json.load(f)
    pats = {k: v for k, v in cells_by_patient(records).items() if len(v) >= a.min_cells}
    if a.manifest_only:
        pats = {}
    if a.patients:
        want = a.patients.split(",")
        pats = {k: v for k, v in pats.items() if k in want}
    # composite reports: cells == union of >= 2 other (disjoint) reports' cells -> parts
    sets = {k: set(v) for k, v in pats.items()}
    parts_of = {}
    for k, s in sets.items():
        subs = [q for q, t in sets.items() if q != k and t and t < s]
        subs.sort(key=lambda q: -len(sets[q]))
        chosen, cover = [], set()
        for q in subs:
            if not (sets[q] & cover):
                chosen.append(q)
                cover |= sets[q]
        if len(chosen) >= 2 and cover == s:
            parts_of[k] = sorted(chosen, key=lambda q: pats[k].index(pats[q][0]) if pats[q] else 0)
    stale = 0
    gz_entries = {}
    for pid, folders in pats.items():
        out = os.path.join(data, pid, BUNDLE)
        if a.check:
            if not os.path.exists(out):
                print(f"MISSING {pid}: no {BUNDLE} ({len(folders)} cells)")
                stale += 1
                continue
            with open(out) as f:
                b = json.load(f)
            if pid in parts_of:
                print(f"ok      {pid}: parts {b.get('parts')}")
                continue
            have = set(b.get("units", {})) | set(b.get("no_graph", []))
            new = [u for u in folders if u not in have]
            changed = []
            for u, e in b.get("units", {}).items():
                p = os.path.join(data, u, "complex.json")
                if not os.path.exists(p) or stamp(p) != (e["size"], e["mtime"]):
                    changed.append(u)
            gone = [u for u in b.get("no_graph", []) if os.path.exists(os.path.join(data, u, "complex.json"))]
            flag = "STALE  " if (new or changed or gone) else "ok     "
            stale += bool(new or changed or gone)
            print(f"{flag} {pid}: {len(folders)} cells; not in bundle {len(new)}; graph changed {len(changed)}; graph added {len(gone)}")
            continue
        if not os.path.isdir(os.path.join(data, pid)):
            print(f"skip {pid}: no folder {pid}/ (the report needs its own folder)")
            continue
        if pid in parts_of:
            b = {"format": FORMAT, "version": 1, "patient": pid, "builder": "gos/scripts/make_sc_matrix.py (brief 66)", "n_units": len(folders), "parts": [f"{q}/{BUNDLE}" for q in parts_of[pid]]}
        else:
            b = build_bundle(data, pid, folders)
        raw = json.dumps(b, separators=(",", ":")).encode()
        old = None
        if os.path.exists(out):
            with open(out, "rb") as f:
                old = f.read()
        if old != raw:
            if old is not None and not a.dry:
                backup(out)
            write_atomic(out, raw, a.dry)
            what = "written"
        else:
            what = "unchanged"
        info = f"parts {len(b['parts'])}" if "parts" in b else f"units {len(b['units'])}, no graph {len(b['no_graph'])}, mutations {len(b['mutations'])}"
        line = f"{what:9s} {pid}/{BUNDLE}: {len(raw)/1e6:.2f} MB, {len(folders)} cells, {info}"
        if not a.no_gz and "units" in b:
            gz = gz_bytes(raw)
            gzp = f"{out}.gz"
            if not (os.path.exists(gzp) and open(gzp, "rb").read() == gz):
                write_atomic(gzp, gz, a.dry)
            line += f"; .gz {len(gz)/1e6:.2f} MB"
            if not a.dry:
                size, mtime = stamp(out)
                gz_entries[f"{pid}/{BUNDLE}"] = {"source": f"{pid}/{BUNDLE}", "size": size, "mtime": mtime}
        print(line)
    if a.check:
        sys.exit(1 if stale else 0)
    # unit -> bundle index, so gOS resolves a per-cell complex.json the web copy omits (cell report, circos, ...)
    if pats and not a.dry:
        unit_index = {}
        for pid, folders in pats.items():
            if pid in parts_of or not os.path.exists(os.path.join(data, pid, BUNDLE)):
                continue
            for u in folders:
                unit_index.setdefault(u, f"{pid}/{BUNDLE}")
        uip = os.path.join(data, "cells_bundle_index.json")
        raw = json.dumps({"schemaVersion": 1, "units": unit_index}, separators=(",", ":")).encode()
        if not (os.path.exists(uip) and open(uip, "rb").read() == raw):
            backup(uip)
            write_atomic(uip, raw, False)
        if not a.no_gz:
            write_atomic(f"{uip}.gz", gz_bytes(raw), False)
            size, mtime = stamp(uip)
            gz_entries["cells_bundle_index.json"] = {"source": "cells_bundle_index.json", "size": size, "mtime": mtime}
        print(f"written   cells_bundle_index.json: {len(unit_index)} units")
    if a.no_gz or a.dry:
        return
    # datafiles.json.gz (read by gOS through gz_index.json only while datafiles.json is unchanged)
    dfp = os.path.join(data, "datafiles.json")
    with open(dfp, "rb") as f:
        gz = gz_bytes(f.read())
    write_atomic(f"{dfp}.gz", gz, False)
    size, mtime = stamp(dfp)
    gz_entries["datafiles.json"] = {"source": "datafiles.json", "size": size, "mtime": mtime}
    print(f"written   datafiles.json.gz: {size/1e6:.2f} -> {len(gz)/1e6:.2f} MB")
    # merge into gz_index.json (entries of other tools kept)
    gip = os.path.join(data, GZ_INDEX)
    idx = {"schemaVersion": 2, "files": {}}
    if os.path.exists(gip):
        with open(gip) as f:
            old = json.load(f)
        if old.get("schemaVersion") == 2:
            idx = old
        backup(gip)
    idx["files"].update(gz_entries)
    write_atomic(gip, json.dumps(idx, indent=1).encode(), False)
    print(f"written   {GZ_INDEX}: {len(idx['files'])} entries")


if __name__ == "__main__":
    main()
