"""Measure a processed library and nominate diverse, technically clean clears.

This is a review shortlist, not a biomechanical quality classifier. Video identity
and anatomical correctness cannot be established by these numerical features.
"""

import argparse
import json
from pathlib import Path
import numpy as np


def measure(c):
    t = np.array(c["times"])
    p = np.array(c["positions"]).reshape(-1, 21, 3)
    contact = next(e["time"] for e in c["events"] if e["name"] == "contact-estimate")
    i = int(np.argmin(abs(t - contact)))
    recovery = min(len(t) - 1, i + round(c["sampleRate"] * 0.8))
    return dict(
        id=c["id"],
        participant=c["participant"],
        stroke=c["stroke"],
        skill=c["skill"],
        contactTimeEstimate=contact,
        handHeightEstimate=float(p[i, 16, 1]),
        handRelativeHeightEstimate=float(p[i, 16, 1] - p[i, 0, 1]),
        preparationSpan=float(np.ptp(p[: i + 1, 16, 2])),
        recoveryX=float(p[recovery, 0, 0] - p[i, 0, 0]),
        recoveryZ=float(p[recovery, 0, 2] - p[i, 0, 2]),
        peakHandSpeed=float(
            np.max(
                np.linalg.norm(np.diff(p[:, 16], axis=0) / np.diff(t)[:, None], axis=1)
            )
        ),
        maxGapSeconds=c["quality"]["maxGapSeconds"],
        fkMaxErrorMeters=c["quality"]["fkMaxErrorMeters"],
        videoIdentity="unverified",
        renderedReview=False,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", default="public/motion-local")
    parser.add_argument("--out", default="docs/motion-shortlist.json")
    args = parser.parse_args()
    root = Path(args.library)
    cat = json.loads((root / "catalog.json").read_text())
    rows = [measure(json.loads((root / e["url"]).read_text())) for e in cat["clips"]]
    eligible = [
        r
        for r in rows
        if r["skill"] == "Expert"
        and r["maxGapSeconds"] < 0.05
        and r["peakHandSpeed"] < 20
    ]
    keys = ["handRelativeHeightEstimate", "preparationSpan", "recoveryX", "recoveryZ"]
    x = np.array([[r[k] for k in keys] for r in eligible])
    # Farthest point sampling within central 80% avoids selecting outlier artifacts.
    lo, hi = np.percentile(x, [10, 90], axis=0)
    valid = np.all((x >= lo) & (x <= hi), axis=1)
    x = (x - np.median(x, axis=0)) / np.maximum(np.std(x, axis=0), 0.01)
    chosen = [int(np.argmin(np.linalg.norm(x, axis=1) + (~valid) * 1e6))]
    while len(chosen) < min(5, int(valid.sum())):
        distance = np.min(np.linalg.norm(x[:, None] - x[chosen], axis=2), axis=1)
        distance[~valid] = -1
        distance[chosen] = -1
        chosen.append(int(np.argmax(distance)))
    result = dict(
        method="Numeric diversity shortlist; manual rendered review required. Contact features are estimates.",
        sourceLibrary=str(root),
        inspected=len(rows),
        eligible=len(eligible),
        nominated=[eligible[i]["id"] for i in chosen],
        rejectedAtExtraction=cat.get("rejected", []),
        clips=rows,
    )
    Path(args.out).write_text(json.dumps(result, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != "clips"}, indent=2))


if __name__ == "__main__":
    main()
