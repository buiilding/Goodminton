"""Write complete HDF5 stream/attribute/timestamp reports without loading videos."""

import argparse
import json
from pathlib import Path
import h5py
import numpy as np
import openpyxl


def plain(v):
    if isinstance(v, bytes):
        return v.decode("utf-8", errors="replace")
    if isinstance(v, np.ndarray):
        return [plain(x) for x in v.tolist()]
    if isinstance(v, np.generic):
        return plain(v.item())
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    return v


def inspect_hdf(path):
    report = {"file": Path(path).name, "groups": {}, "datasets": {}}
    with h5py.File(path) as f:

        def visit(name, obj):
            attrs = {k: plain(v) for k, v in obj.attrs.items()}
            if isinstance(obj, h5py.Group):
                report["groups"][name] = attrs
                return
            item = {"shape": list(obj.shape), "dtype": str(obj.dtype), "attrs": attrs}
            if obj.size:
                item["first"] = plain(obj[0])
                item["last"] = plain(obj[-1])
            if name.endswith("time_s"):
                t = obj[:].ravel()
                delta = np.diff(t)
                item["timing"] = {
                    "duration": float(t[-1] - t[0]),
                    "nonIncreasing": int(np.sum(delta <= 0)),
                    "nonfinite": int(np.sum(~np.isfinite(t))),
                    "deltaQuantiles": np.quantile(
                        delta, [0, 0.01, 0.5, 0.99, 1]
                    ).tolist(),
                    "averageHz": float((len(t) - 1) / (t[-1] - t[0])),
                }
            report["datasets"][name] = item

        f.visititems(visit)
    return report


def inspect_excel(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = {}
    for s in wb:
        rows = list(s.values)
        out[s.title] = {
            "shape": [s.max_row, s.max_column],
            "head": rows[:6],
            "sub09": [
                r for r in rows if any(str(x).lower() in ("sub09", "sub9") for x in r)
            ][:5],
        }
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("path")
    p.add_argument("--out")
    a = p.parse_args()
    result = inspect_hdf(a.path) if a.path.endswith(".hdf5") else inspect_excel(a.path)
    text = json.dumps(result, indent=2, default=str)
    if a.out:
        Path(a.out).write_text(text, encoding="utf-8")
    else:
        print(text)
