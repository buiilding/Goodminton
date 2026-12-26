"""Small deterministic signal-processing primitives; no trained model or GPU."""

import numpy as np
from scipy.signal import butter, sosfiltfilt
from scipy.spatial.transform import Rotation, Slerp


def clean_samples(t, values, max_gap=0.1):
    t = np.asarray(t, dtype=float).ravel()
    values = np.asarray(values, dtype=float)
    valid = np.isfinite(t) & np.all(np.isfinite(values.reshape(len(t), -1)), axis=1)
    t, values = t[valid], values[valid]
    order = np.argsort(t, kind="stable")
    t, values = t[order], values[order]
    keep = np.r_[True, np.diff(t) > 1e-7]
    t, values = t[keep], values[keep]
    if len(t) < 3 or np.max(np.diff(t)) > max_gap:
        raise ValueError(
            f"Insufficient samples or gap above {max_gap}s; do not bridge an unobserved stroke"
        )
    return t, values


def resample(t, values, target):
    if target[0] < t[0] or target[-1] > t[-1]:
        raise ValueError("Resampling would extrapolate")
    shape = values.shape[1:]
    flat = values.reshape(len(t), -1)
    return np.stack(
        [np.interp(target, t, flat[:, i]) for i in range(flat.shape[1])], axis=1
    ).reshape((len(target),) + shape)


def smooth_positions(p, hz=96, cutoff=12):
    # Offline zero-phase filter preserves sample times; raw positions remain available.
    return sosfiltfilt(butter(2, cutoff, fs=hz, output="sos"), p, axis=0)


def quaternion_resample(t, xyzw, target):
    q = np.asarray(xyzw, float).copy()
    norm = np.linalg.norm(q, axis=-1)
    if np.any(norm < 0.5) or not np.all(np.isfinite(q)):
        raise ValueError("Invalid quaternion sample")
    q /= norm[..., None]
    out = np.stack(
        [
            Slerp(t, Rotation.from_quat(q[:, j]))(target).as_quat()
            for j in range(q.shape[1])
        ],
        axis=1,
    )
    for i in range(1, len(out)):
        out[i, np.sum(out[i - 1] * out[i], axis=-1) < 0] *= -1
    return out


def estimate_phases(t, positions):
    """Kinematic landmarks, not measured shuttle/racket contacts."""
    velocity = np.gradient(positions[:, 16], t, axis=0)
    speed = np.linalg.norm(velocity, axis=1)
    # Exclude movements with the racket hand below the shoulder: overhead only.
    eligible = positions[:, 16, 1] > positions[:, 14, 1] + 0.05
    eligible[: max(1, int(0.2 / np.median(np.diff(t))))] = False
    eligible[-max(1, int(0.25 / np.median(np.diff(t)))) :] = False
    if not np.any(eligible):
        raise ValueError("No overhead hand motion in annotated interval")
    hit = int(np.argmax(np.where(eligible, speed, -1)))
    dt = np.median(np.diff(t))
    before = max(0, hit - int(0.65 / dt))
    # Deepest hand retraction relative to the shoulder before peak speed.
    back = before + int(
        np.argmax(
            (positions[:, 16, 2] - positions[:, 14, 2])[
                before : max(before + 1, hit - int(0.08 / dt))
            ]
        )
    )
    accel = max(back, hit - int(0.16 / dt))
    after = min(len(t) - 1, hit + int(0.22 / dt))
    settling = np.flatnonzero(
        (np.arange(len(t)) > after) & (speed < max(0.5, speed[hit] * 0.2))
    )
    recover = (
        int(settling[0]) if len(settling) else min(len(t) - 1, hit + int(0.7 / dt))
    )
    events = [
        ("preparation", 0),
        ("backswing", back),
        ("acceleration", accel),
        ("contact-estimate", hit),
        ("follow-through", min(hit + 1, len(t) - 1)),
        ("recovery", recover),
    ]
    return [
        {
            "name": name,
            "time": round(float(t[i]), 6),
            "frame": i,
            "kind": "estimated",
            "method": "overhead hand kinematics; contact proxy is peak hand speed",
        }
        for name, i in events
    ]


def contact_states(force, on=45, off=25):
    """Force hysteresis in Newtons. Invalid force stays unknown (-1)."""
    result = np.full(force.shape, -1, dtype=int)
    for side in range(2):
        active = False
        for i, value in enumerate(force[:, side]):
            if not np.isfinite(value):
                active = False
                continue
            active = value >= (off if active else on)
            result[i, side] = int(active)
    return result
