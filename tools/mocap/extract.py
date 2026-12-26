"""Extract annotated PNS strokes into portable Goodminton motion-1 JSON.

Example: python tools/mocap/extract.py --strokes 1,2,3
Use --strokes all --out public/motion-local for all usable annotated clears.
"""

import argparse
import json
from pathlib import Path
import h5py
import numpy as np
import openpyxl
from scipy.spatial.transform import Rotation as R
from skeleton import NAMES, PARENTS
from processing import (
    clean_samples,
    resample,
    smooth_positions,
    quaternion_resample,
    estimate_phases,
    contact_states,
)

DEFAULT_HDF = "data/mocap/Data Archive Part2/Sub09/2023-02-01_10-37-15_streamLog_badminton-wearables_Sub09.hdf5"


def annotations(path, participant):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    return [
        dict(
            participant=r[0],
            start=float(r[1]),
            stop=float(r[2]),
            stroke=int(r[3]),
            type=r[4],
            skill=r[5],
            horizontal=r[6],
            vertical=r[7],
            hittingLocation=r[8],
            sound=r[9],
        )
        for r in list(wb.active.values)[1:]
        if r[0] == participant and r[4] == "Forehand Clear"
    ]


def world_rotations(q):
    local = [R.from_quat(q[:, j]) for j in range(21)]
    world = [local[0]]
    for j in range(1, 21):
        world.append(world[PARENTS[j]] * local[j])
    return world


def fk(local_pos, q):
    world = world_rotations(q)
    p = [local_pos[:, 0]]
    for j in range(1, 21):
        parent = PARENTS[j]
        p.append(p[parent] + world[parent].apply(local_pos[:, j]))
    return np.stack(p, axis=1)


def select_stream(f, name, start, end):
    g = f[name]
    t = g["time_s"][:].ravel()
    lo = max(0, np.searchsorted(t, start) - 2)
    hi = min(len(t), np.searchsorted(t, end) + 2)
    return t[lo:hi], g["data"][lo:hi]


def normalized_basis(p):
    # Use initial hip lateral direction, projected horizontally. Proper rotation,
    # never mirror a right-handed subject. Camera/world court heading is not measured.
    right = np.median(p[: min(15, len(p)), 1] - p[: min(15, len(p)), 4], axis=0)
    right[1] = 0
    right /= np.linalg.norm(right)
    up = np.array([0.0, 1.0, 0.0])
    return np.stack([right, up, np.cross(right, up)])


def json_array(a, digits=6):
    return np.round(a, digits).tolist()


def extract(f, ann, hz):
    start, end = ann["start"] - 0.25, ann["stop"] + 0.35
    raw_t, p = select_stream(f, "pns-joint/global-position", start, end)
    qt, q = select_stream(f, "pns-joint/quaternion", start, end)
    lt, lp = select_stream(f, "pns-joint/local-position", start, end)
    if not np.array_equal(qt, raw_t) or not np.array_equal(lt, raw_t):
        raise ValueError("PNS stream timestamps differ; inspect before processing")
    p, lp, q = (
        p.reshape(-1, 21, 3),
        lp.reshape(-1, 21, 3),
        q.reshape(-1, 21, 4)[..., [1, 2, 3, 0]],
    )
    original_count = len(raw_t)
    valid = (
        np.all(np.isfinite(p), axis=(1, 2))
        & np.all(np.isfinite(q), axis=(1, 2))
        & np.all(np.isfinite(lp), axis=(1, 2))
        & np.all(np.linalg.norm(q, axis=-1) > 0.5, axis=1)
    )
    packed = np.concatenate(
        [p.reshape(len(p), -1), lp.reshape(len(p), -1), q.reshape(len(p), -1)], axis=1
    )
    t, packed = clean_samples(raw_t[valid], packed[valid])
    p = packed[:, :63].reshape(-1, 21, 3)
    lp = packed[:, 63:126].reshape(-1, 21, 3)
    q = packed[:, 126:].reshape(-1, 21, 4)
    error = np.linalg.norm(fk(lp, q) - p, axis=-1)
    if np.max(error) > 0.05:
        raise ValueError(
            "Local quaternion hierarchy fails stored-global-position verification"
        )
    origin_time = max(start, t[0])
    relative = np.arange(0, min(end, t[-1]) - origin_time, 1 / hz)
    target = origin_time + relative
    # Absolute seconds retain the clock origin; relative seconds preserve timing.
    target = target[target <= t[-1]]
    time = target - target[0]
    positions = resample(t, p, target) / 100
    basis = normalized_basis(positions)
    origin = positions[0, 0].copy()
    # PNS Foot is an ankle joint, not the sole. Ground is an explicit estimate.
    origin[1] = float(np.percentile(positions[:, [3, 6], 1], 5) - 0.083)
    raw = (positions - origin) @ basis.T
    filtered = smooth_positions(raw, hz)
    local = quaternion_resample(t, q, target)
    world = np.stack(
        [(R.from_matrix(basis) * r).as_quat() for r in world_rotations(local)], axis=1
    )
    for i in range(1, len(world)):
        world[i, np.sum(world[i - 1] * world[i], axis=-1) < 0] *= -1
    forces = []
    force_quality = []
    for side in ["left", "right"]:
        stream = "moticon-insole/" + side + "-totalForce"
        if stream not in f:
            forces.append(np.full(len(target), np.nan))
            force_quality.append(len(target))
            continue
        ft, values = select_stream(f, stream, target[0], target[-1])
        # Do not bridge pressure dropouts. Unknown contact is kept explicit.
        values = values.ravel()
        good = np.isfinite(values) & np.isfinite(ft)
        ft, values = ft[good], values[good]
        if len(ft) < 2:
            forces.append(np.full(len(target), np.nan))
            force_quality.append(len(target))
            continue
        sampled = np.interp(target, ft, values, left=np.nan, right=np.nan)
        k = np.clip(np.searchsorted(ft, target), 1, len(ft) - 1)
        sampled[(ft[k] - ft[k - 1]) > 0.1] = np.nan
        forces.append(sampled)
        force_quality.append(int(np.sum(~np.isfinite(sampled))))
    forces = np.stack(forces, axis=1)
    contacts = contact_states(forces)
    # Keep pressure-derived support separate from kinematic planting/foot locks.
    vel = np.gradient(filtered, time, axis=0)
    foot_speed = np.linalg.norm(vel[:, [6, 3]][:, :, [0, 2]], axis=-1)
    planted = (contacts == 1) & (foot_speed < 0.22) & (filtered[:, [6, 3], 1] < 0.14)
    events = estimate_phases(time, filtered)
    contact = next(e["time"] for e in events if e["name"] == "contact-estimate")
    across = filtered[:, 1] - filtered[:, 4]
    across[:, 1] = 0
    across /= np.linalg.norm(across, axis=-1)[:, None]
    facing = -np.cross(across, np.array([0, 1, 0]))
    trajectory = []
    for delta in [0.2, 0.4, 0.6]:
        future = np.minimum(time + delta, time[-1])
        trajectory.append(resample(time, filtered[:, 0], future) - filtered[:, 0])
    support = np.where(
        contacts[:, 0] == 1,
        np.where(contacts[:, 1] == 1, 2, 0),
        np.where(contacts[:, 1] == 1, 1, -1),
    )
    support[np.any(contacts < 0, axis=1)] = -2
    phase = np.searchsorted([e["time"] for e in events], time, side="right") - 1
    recovery = filtered[-1, 0] - filtered[int(np.argmin(abs(time - contact))), 0]
    recovery[1] = 0
    if np.linalg.norm(recovery) > 1e-6:
        recovery /= np.linalg.norm(recovery)
    h = int(np.argmin(abs(time - contact)))
    lengths = [0.0] + [
        float(
            np.median(np.linalg.norm(filtered[:, j] - filtered[:, PARENTS[j]], axis=-1))
        )
        for j in range(1, 21)
    ]
    safe_forces = [
        [None if not np.isfinite(v) else round(float(v), 2) for v in row]
        for row in forces
    ]
    return {
        "format": "goodminton-motion-1",
        "id": f"{ann['participant'].lower()}-clear-{ann['stroke']:03}",
        "participant": ann["participant"],
        "stroke": ann["stroke"],
        "strokeType": ann["type"],
        "skill": ann["skill"],
        "sampleRate": hz,
        "duration": round(float(time[-1]), 6),
        "jointNames": NAMES,
        "parents": PARENTS,
        "provenance": {
            "dataset": "MultiSenseBadminton",
            "doi": "10.6084/m9.figshare.c.6725706.v1",
            "license": "CC0-1.0",
            "file": Path(f.filename).name,
            "annotation": ann,
            "absoluteStart": float(target[0]),
            "sourceSampleTimes": json_array(t - target[0]),
            "sourceRateMedian": float(1 / np.median(np.diff(t))),
            "sourceUnits": "centimeters",
            "rotationOrder": "source local wxyz; export xyzw, unitless",
            "normalization": {
                "matrix": json_array(basis),
                "originMeters": json_array(origin),
                "ground": "5th percentile ankle minus 0.083 m; estimated",
                "heading": "initial hip lateral axis; not surveyed court heading",
            },
            "calibration": "File annotations are EMG calibration exercises. No explicit skeleton bind-pose record identified.",
            "filter": "2nd-order 12 Hz Butterworth, forward/backward; original resampled positions retained",
            "racket": "Not captured. Fixed grip approximation from recorded hand orientation; no shuttle trajectory.",
        },
        "quality": {
            "sourceSamples": original_count,
            "removedSamples": original_count - len(t),
            "maxGapSeconds": float(np.max(np.diff(t))),
            "fkMaxErrorMeters": float(np.max(error) / 100),
            "forceMissingFrames": force_quality,
            "sourceBoneLengthsMeters": lengths,
            "filterRmsMeters": float(np.sqrt(np.mean((filtered - raw) ** 2))),
        },
        "times": json_array(time),
        "positions": json_array(filtered.reshape(len(time), -1)),
        "rawPositions": json_array(raw.reshape(len(time), -1)),
        "localQuaternions": json_array(local.reshape(len(time), -1)),
        "worldQuaternions": json_array(world.reshape(len(time), -1)),
        "velocities": json_array(vel.reshape(len(time), -1)),
        "footForces": safe_forces,
        "footContacts": contacts.tolist(),
        "footPlants": planted.astype(int).tolist(),
        "events": events,
        "features": {
            "rootPosition": json_array(filtered[:, 0]),
            "rootVelocity": json_array(vel[:, 0]),
            "facing": json_array(facing),
            "supportingFoot": support.tolist(),
            "trajectoryOffsets": [0.2, 0.4, 0.6],
            "trajectory": json_array(np.stack(trajectory, axis=1)),
            "phaseIndex": phase.tolist(),
            "timeUntilContactEstimate": json_array(contact - time),
            "contactHandRelative": json_array(filtered[h, 16] - filtered[h, 0]),
            "recoveryDirection": json_array(recovery),
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hdf", default=DEFAULT_HDF)
    p.add_argument(
        "--annotations", default="data/mocap/Documentations/Annotation Data File.xlsx"
    )
    p.add_argument("--participant", default="Sub09")
    p.add_argument("--strokes", default="1,2,3")
    p.add_argument("--hz", type=float, default=96)
    p.add_argument("--out", default="public/motion")
    a = p.parse_args()
    if not 24 <= a.hz <= 240:
        p.error("--hz must be between 24 and 240")
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    anns = annotations(a.annotations, a.participant)
    wanted = (
        {int(x) for x in a.strokes.split(",")}
        if a.strokes != "all"
        else {r["stroke"] for r in anns}
    )
    clips = []
    rejected = []
    with h5py.File(a.hdf) as f:
        for ann in anns:
            if ann["stroke"] not in wanted:
                continue
            try:
                clip = extract(f, ann, a.hz)
                path = clip["id"] + ".json"
                (out / path).write_text(
                    json.dumps(clip, separators=(",", ":"), allow_nan=False),
                    encoding="utf-8",
                )
                clips.append(
                    {
                        k: clip[k]
                        for k in ["id", "participant", "stroke", "skill", "duration"]
                    }
                    | {"url": path}
                )
                print(
                    clip["id"],
                    len(clip["times"]),
                    "frames",
                    round(clip["provenance"]["sourceRateMedian"], 2),
                    "source Hz",
                    flush=True,
                )
            except ValueError as e:
                rejected.append({"stroke": ann["stroke"], "reason": str(e)})
                print("Rejected", ann["stroke"], str(e), flush=True)
    catalog = {
        "format": "goodminton-motion-catalog-1",
        "clips": clips,
        "rejected": rejected,
        "annotatedCount": len(anns),
    }
    (out / "catalog.json").write_text(json.dumps(catalog, indent=2))
    if not clips:
        raise SystemExit("No usable motion exported")


if __name__ == "__main__":
    main()
