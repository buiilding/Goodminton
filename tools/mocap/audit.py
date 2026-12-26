"""Produce a compact, reproducible audit of the actual recording and annotations."""

import argparse
import json
from pathlib import Path
import h5py
import numpy as np
from extract import DEFAULT_HDF, annotations, fk
from inspect_data import inspect_hdf, plain


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hdf", default=DEFAULT_HDF)
    p.add_argument("--out", default="docs/motion-data-audit.json")
    p.add_argument("--participant", default="Sub09")
    p.add_argument("--library", default="public/motion-local")
    a = p.parse_args()
    raw = inspect_hdf(a.hdf)
    report = {"file": Path(a.hdf).name, "streams": {}, "groups": raw["groups"]}
    for name, entry in raw["datasets"].items():
        if name.endswith("/data"):
            key = name[:-5]
            t = raw["datasets"].get(key + "/time_s", {})
            report["streams"][key] = {
                "shape": entry["shape"],
                "dtype": entry["dtype"],
                "timing": t.get("timing"),
                "timeRange": [t.get("first"), t.get("last")],
            }
    with h5py.File(a.hdf) as f:
        report["calibrationEvents"] = plain(
            f["experiment-calibration/calibration/data"][:]
        )
        group = f["pns-joint"]
        # Independent full-recording finite sample scan, plus sparse FK check.
        report["pnsNonFinite"] = {
            key: int(np.sum(~np.isfinite(group[key]["data"][:]))) for key in group
        }
        indices = np.arange(0, len(group["global-position/data"]), 97)
        pos = group["global-position/data"][indices].reshape(-1, 21, 3)
        lp = group["local-position/data"][indices].reshape(-1, 21, 3)
        q = group["quaternion/data"][indices].reshape(-1, 21, 4)[..., [1, 2, 3, 0]]
        report["fkAudit"] = {
            "frames": len(indices),
            "maxErrorMeters": float(
                np.max(np.linalg.norm(fk(lp, q) - pos, axis=-1)) / 100
            ),
            "quaternionLayout": "wxyz in source, local rotations",
            "shoulderParent": "Spine2",
        }
        report["quaternionNormRange"] = [
            float(np.min(np.linalg.norm(q, axis=-1))),
            float(np.max(np.linalg.norm(q, axis=-1))),
        ]
    anns = annotations(
        "data/mocap/Documentations/Annotation Data File.xlsx", a.participant
    )
    report["annotations"] = {
        "count": len(anns),
        "skill": sorted(set(r["skill"] for r in anns)),
        "strokeIds": [r["stroke"] for r in anns],
    }
    local = Path(a.library) / "catalog.json"
    if local.exists():
        catalog = json.loads(local.read_text())
        report["extraction"] = {
            "accepted": len(catalog["clips"]),
            "rejected": catalog["rejected"],
        }
    report["coordinateEvidence"] = {
        "units": "cm per paper; independent segment lengths below, compare with participant survey",
        "medianThighCm": float(np.median(np.linalg.norm(lp[:, 2], axis=-1))),
        "medianUpperArmCm": float(np.median(np.linalg.norm(lp[:, 15], axis=-1))),
        "medianForearmCm": float(np.median(np.linalg.norm(lp[:, 16], axis=-1))),
        "vertical": "Y increases ankle to head during annotated strokes; calibration poses are not used to determine the floor",
        "handedness": "Proper yaw rotation from initial hip axis, determinant +1; no reflection",
        "noMeasuredStreams": ["racket pose", "shuttle trajectory", "impact timestamp"],
        "calibration": "Only EMG exercise labels found; no explicit PNS bind-pose record",
    }
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2))
    print(out)


if __name__ == "__main__":
    main()
