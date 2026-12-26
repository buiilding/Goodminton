# Motion Lab — Phase 1

Open **http://127.0.0.1:5188/motion.html** after `npm ci` and `npm run dev`, or follow **Motion Lab** from the game header. `npm run motion` also starts Vite and opens the lab. Six real, annotated expert forehand clears from Sub09 and Sub11 are included (about 9 MB total). No Python, CUDA, raw HDF5, network dataset access, or source video is needed to play those motions. [Phase 1.5](RECORDED_PLAY.md) adds curated samples and an experimental playable controller.

This work starts from `84e63f4` on `experiment/mousepad-court`, on branch `feature/mocap-motion-lab`. The existing game still uses its original controls and 480 Hz physical simulation. The lab is an animation inspection workspace, not yet a motion-matching controller.

## Using the workspace

- Select participant and stroke. The bundled library contains Sub09 strokes 1–3, 46, 94 and Sub11 stroke 1. **Local library** loads an independently generated `public/motion-local/catalog.json`. **Open clip** accepts a processed `goodminton-motion-1` JSON file, including another participant processed with the same verified right-handed PNS layout.
- Play/pause, scrub, select speed, or step one exported frame in either direction. Space toggles play; arrow keys step when focus is outside an input. Export frames are interpolated 96 Hz samples; the inspected source is approximately 62.5 Hz.
- Drag to orbit, scroll to zoom, right-drag to pan. Front, side, rear and overhead buttons provide repeatable views. The three display lanes move with camera azimuth so the side view does not occlude the other figures. This changes display offsets only.
- Cyan shows the recorded 21-joint skeleton, orange the **same character renderer used by the game**, and blue the current procedural Rear corner drill. The procedural controller runs through the actual simulation, aligned at its physical contact and the mocap contact estimate. Its time is not stretched to match the recording.
- **Raw positions** disables positional smoothing for the source skeleton only. These are unfiltered, coordinate-normalized and resampled positions, not new measurements. Original acquisition timestamps remain in the clip provenance.
- **Overlay skeleton**, **Joint axes**, and the joint selector help inspect differences in anatomy and orientation. Local and world rotations are shown as unitless `x,y,z,w` quaternions; local rotations remain in the source joint convention.
- Foot support uses recorded insole total force. Green floor rings show loaded feet. A loaded foot may still move or pivot, so support and foot locking are separate states.
- Source footage is optional and local. The three camera views have independent per-stroke offsets, saved in browser local storage. Turn off **Sync playback** for native video controls; use **Open video** to inspect a full downloaded source recording.

## What the actual data contains

The reproducible [audit](motion-data-audit.json) is generated from the downloaded HDF5 rather than from assumed specifications. The [paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC10997636/) describes the collection and stream conventions. We verified the following independently:

| Finding | Evidence / handling |
| --- | --- |
| Participant | The annotation workbook has 150 Sub09 forehand-clear rows, all `Expert`; the survey identifies the dominant hand as `Right`. Stroke IDs run to 151 and omit 7. We preserve IDs rather than renumbering. |
| Skeleton | `pns-joint/global-position`, `local-position`, `Euler-angle` have 63 columns; `quaternion` has 84. All four have 141,847 rows and identical timestamps. |
| Positions | Centimeters, with +Y vertical during annotated strokes. Survey upper arm / forearm / upper leg values of 27 / 27 / 44 cm agree with recorded segment lengths. Early calibration includes inverted poses; it is not a usable bind pose. |
| Rotations | Source is local `w,x,y,z`, not degrees. Unit norms and full-chain forward kinematics verify this. Both shoulder branches attach to **Spine2**, not Neck. Sparse full-recording FK reconstruction is audited separately from selected clips. |
| Timing | Unix seconds; median interval about 15.999 ms, approximately 62.5 Hz. Whole-recording average is about 61.96 Hz because of interruptions. The paper's nominal 96 Hz is not the observed saved rate. |
| Gaps | Skeleton has a roughly 23.47 s maximum gap; force has a roughly 20.65 s maximum gap. Default demos have at most 17.0, 31.5, and 17.0 ms skeleton gaps, respectively. |
| Missing values | The audit counts nonfinite values in all four PNS streams. Selected demos have no removed samples and no missing insole force frames. Clean finite data does not establish biomechanical accuracy. |
| Calibration | `experiment-calibration/calibration` contains 30 start/stop EMG exercise annotations. No explicit PNS T-pose/bind calibration record was found. We use verified hierarchy and observed segment lengths, not an invented calibration pose. |
| Annotation source | This recording has no `experiment-activities` group. Stroke times and skill labels come from the documentation workbook, joined by participant and stroke ID. |
| Foot sensors | Separate left/right 16-channel pressure, total force, acceleration and angular velocity, plus COP. The implementation uses total force in N to estimate support, synchronized by stream timestamps. |
| Unavailable measurement | No racket tracker, shuttle trajectory, or measured impact timestamp was found. Landing and hitting-location categories do not supply a trajectory. |

### Video correspondence is unresolved

All three requested videos have been downloaded and inspected. Front and Side are 640×480 at 30 fps; Whole is 640×360 at approximately 23.976 fps. They are edited exports with different durations (about 1,053 / 1,101 / 788 seconds), rather than a common continuous recording. Front's creation tag refers to a later export date, not the capture epoch, and its timecode starts at zero. No usable camera-to-sensor time mapping was identified. The upstream [timestamp-alignment issue #2](https://github.com/dailyminiii/MultiSenseBadminton/issues/2) is open with no response at inspection time.

The included alignment configuration pairs the first three visible swing **candidates** in each edited video with the first three annotations and aligns the overhead action by visual inspection. This is **not verified stroke identity**. The observed inter-swing intervals differ, so a single global offset would be misleading. The UI explicitly labels these candidates. The 0.2 s tolerance in the configuration is an estimate for visual timing *conditional on correct pairing*, not confidence that the identity is correct.

Consequently, the core success criterion—an actual expert recording on the game character—is demonstrated. Exact, same-stroke camera correspondence is an outstanding validation item, not a completed claim. The lab supports refining it without changing the animation data. Do not use the current camera pairings as training ground truth or to claim measured racket accuracy.

## Offline setup and reproduction

Use Python 3.12. The pipeline is CPU work: HDF5 reads, filtering, quaternion interpolation, and video conversion. GPU compute would not improve these small selections materially. Browser rendering uses WebGL. No CUDA dependency is installed.

macOS/Linux:

```sh
python3 -m venv .venv-mocap
source .venv-mocap/bin/activate
python -m pip install -r tools/mocap/requirements.txt
```

Windows PowerShell (activation is optional):

```powershell
py -3.12 -m venv .venv-mocap
.\.venv-mocap\Scripts\python.exe -m pip install -r tools/mocap/requirements.txt
# Use .\.venv-mocap\Scripts\python.exe in place of python below.
```

Fetch only the necessary files. The downloader reads the ZIP central directory and checks HTTP 206 / Content-Range before accepting data. Each request resolves Figshare's short-lived redirect again; extracted ZIP entries are CRC-checked by Python's ZIP reader. Partial failures leave `.partial` files and restart that entry on rerun; completed files of the expected size are reused. This is not a full 67 GB dataset download. The selected HDF5 and three videos occupy about 964 MB uncompressed, plus small documentation files.

```sh
python tools/mocap/fetch.py docs
python tools/mocap/fetch.py part2 --match /Sub09/ --list
python tools/mocap/fetch.py part2 --match 'Sub09/2023-02-01_10-37-15' --match 'Sub09/Forehand Clear Front' --match 'Sub09/Forehand Clear Side' --match 'Sub09/Forehand Clear Whole'

python tools/mocap/inspect_data.py 'data/mocap/Data Archive Part2/Sub09/2023-02-01_10-37-15_streamLog_badminton-wearables_Sub09.hdf5' --out data/mocap/sub09-schema.json
python tools/mocap/inspect_data.py 'data/mocap/Documentations/Annotation Data File.xlsx'
python tools/mocap/extract.py --strokes 1,2,3
python tools/mocap/prepare_video.py
python tools/mocap/extract.py --strokes all --out public/motion-local
python tools/mocap/audit.py
```

All 150 annotated clears were processed locally: **144 accepted**, six rejected for gaps above 100 ms (26, 62, 100, 106, 137, 148). These rejects are listed in the generated catalog. Do not interpolate across those interruptions. The larger library is about 210 MB and only the selected clip is fetched into browser memory.

To add another participant, first inspect the recording and verify handedness, units, PNS hierarchy, clocks, missing streams and annotations. Then supply `--participant`, `--hdf`, `--annotations`, and `--out` to the extractor. Phase and grip logic currently assumes a right-handed forehand overhead; left-handed players need an explicit extension. `--hz` controls export rate, not acquisition rate. The raw sensor inspector lists all HDF5 groups, arrays, attributes and timestamp diagnostics.

`prepare_video.py` uses the bundled FFmpeg executable from `imageio-ffmpeg`, transcodes short H.264 excerpts, and writes a local video manifest. Edit `tools/mocap/video-alignment.json` when correspondence is established. Original videos are unchanged. The script does not download models or infer a skeleton from video.

## Extraction and retargeting decisions

1. Read the annotated interval with 250 ms preparation and 350 ms recovery padding. Reject long gaps rather than inventing unobserved motion. Sort samples, discard invalid rows, and collapse duplicate timestamps deterministically.
2. Verify local quaternions by reconstructing stored global positions from local translations and the hierarchy. This is also a guard against silently using the wrong order or skeleton.
3. Convert cm to meters. Apply a proper yaw rotation (determinant +1) based on the initial hip lateral axis so initial facing is approximately -Z. Subtract the initial horizontal root. This is not a surveyed court orientation. Preserve subsequent root translation and yaw.
4. Estimate the floor from the fifth-percentile ankle height minus the existing character's 83 mm ankle clearance. Retain this estimate in provenance. IMU root drift and a small foot/ground modeling error remain possible.
5. Resample positions linearly and rotations by shortest-arc quaternion SLERP onto an explicit timeline. Apply a second-order, 12 Hz, zero-phase Butterworth filter to positions only. Keep unfiltered resampled positions for comparison. There is no temporal warping or normalization of swing duration.
6. Use insole force hysteresis (45 N on, 25 N off). Missing force remains unknown, not zero. A foot is eligible for locking only while loaded, below 14 cm, and moving horizontally below 0.22 m/s. Lock intervals longer than 90 ms to an anchor with 60 ms eased entry/exit. Pivoting feet remain free.
7. Retarget hip and shoulder frames, trunk direction, both upper-arm and forearm directions, and head direction. Fixed target dimensions remain 45 cm thigh/shin, 51.8 cm trunk, 31.6 cm upper arms, 35.5/35.3 cm distal arms, 20.6 cm hip width and 39.2 cm shoulder width. Distal arms already include the hand in this character.
8. Scale root/foot trajectories by the ratio of target to source mean leg length. Use recorded knee planes as poles for the existing two-bone IK, lower the pelvis if necessary for leg reach, and continuously constrain shoe pitch to avoid floor penetration. Precompute foot targets so seeking, backward stepping, and frame-rate changes do not alter pose history.
9. The racket uses the existing geometry and `racket()` transform, with a fixed hand-frame grip approximation (shaft along normalized `[-1, .18, 0]`, face reference `[0,0,1]`). This does not measure finger grip, shaft flex, or real racket orientation. It deliberately does not aim at any shuttle. Hand IMU rotation can produce a visibly abrupt racket snap during the fastest part of the stroke.

Phase events are heuristic landmarks: deepest pre-peak hand retraction, a short acceleration window, peak overhead hand speed as a **contact proxy**, and subsequent slowing/recovery. These are not measured impact labels. In particular, real racket impact can occur later than peak hand speed. Contact height in features is the estimated-event **hand** position, not a measured racket/shuttle intersection.

## Browser format and future motion matching

Each `goodminton-motion-1` file contains:

| Field | Meaning |
| --- | --- |
| `times`, `duration`, `sampleRate` | Relative seconds and export sampling; source rate/timestamps are separate. |
| `jointNames`, `parents` | Topologically ordered 21-joint skeleton. |
| `positions`, `rawPositions` | Frame-major flat arrays of 63 normalized coordinates in meters; filtered and unfiltered. |
| `localQuaternions`, `worldQuaternions` | 84 values per frame, `xyzw`, unit norm. Local uses the source joint convention; world includes the proper normalization rotation. |
| `velocities` | 63 joint world velocity components in m/s, derived from filtered positions and explicit times. |
| `footForces`, `footContacts`, `footPlants` | Left then right; force N or null, contact 0/1/-1 unknown, kinematic plant eligibility. |
| `events` | Named phase events with frame, time, method, and `kind: estimated`. |
| `features` | Root pose/velocity, facing, support, phase index, future root displacement at 0.2/0.4/0.6 s, estimated time to contact, hand-relative contact proxy, and horizontal recovery direction. Future trajectory clamps at clip end; it does not invent continuation. Support is 0 left, 1 right, 2 both, -1 unloaded, -2 unknown. |
| `provenance`, `quality` | Source member, annotation row, source timestamps/rate, coordinate transform, filtering, calibration limits, bone lengths, gaps, removed samples, missing force and FK reconstruction error. |

There is no search index, nearest-neighbor matching, blending between recorded clips, or collision-driven animation correction yet. The [Phase 1.5 playable controller](RECORDED_PLAY.md) now blends a selected recording with procedural locomotion, drives physical racket requests and continues to let `sweep()` / `strike()` determine hits. No guaranteed contact, assigned shot outcomes, shuttle teleportation or in-flight correction was added.

## Validation and remaining work

- Baseline before changes: 86 JavaScript tests and production build passed.
- Phase 1 validation before the Phase 1.5 extension: 92 JavaScript tests, nine Python tests, all ten existing browser scripts, the Motion Lab browser checks and the production build passed. Production playback was also checked with optional local media/library requests deliberately blocked: the three bundled recordings and game both render without errors or external requests.
- Added JavaScript checks cover real clip provenance, fixed limb lengths on every demonstration frame, floor clearance, joint continuity, locked-foot stability, reverse seeking, quaternion antipodes, invalid inputs, and an actual physical contact in the procedural comparison.
- Python tests exercise invalid/duplicate samples, long gaps, no extrapolation, force hysteresis/unknown states, zero-phase filtering, quaternion interpolation and hierarchy correctness.
- `npm run motion:browser` checks the actual rendered lab: loading, stroke selection, play/pause, stepping, video seeking/offsets, camera views, joint inspection and a narrow layout. It saves screenshots under ignored `output/motion/` for review.
- All 144 local clips were mechanically inspected (59,389 exported frames): minimum ankle height 0.083 m and maximum leg-length error below 2e-14 m. Largest adjacent exported-frame hand displacement was 0.2201 m; largest knee displacement was 0.1101 m. These are diagnostics, not an assurance that every clip looks natural. Only the three bundled demonstrations received phase-by-phase rendered review.
- Rendered preparation, extension, follow-through and recovery were compared from multiple cameras. The recordings show coordinated non-racket-arm motion, a small jump, a faster release and a more compact recovery than the procedural rear-corner example. They are different movement situations: the procedural example includes an approach to a rear feed, whereas the recorded clear is largely stationary. Do not interpret that contrast as a controlled quality score.
- Remaining visible limits: the simple game mesh can let the free hand approach/intersect the head or shirt; the torso has one segment rather than independent scapulae/spine joints; finger motion and the actual racket are absent. Quiet-stance locking helps drift but cannot recover true surveyed ground contact or remove all IMU translation error. Numerical correctness does not establish anatomical or coaching validity.
- Exact video stroke identity/alignment remains unresolved as described above. The mocap-to-character mapping itself is traceable to the HDF5 and workbook.
- The browser path contains only JavaScript/Three.js and compact JSON, and uses no platform-specific compute. It is intended to run on the Apple M4/16 GB machine, but has not been tested on that physical Mac. `npm run build` produces both `index.html` and `motion.html`; `npx vite preview` serves them. Production builds exclude `public/motion-local`, even when it exists locally. Only the six selected recordings are bundled; local libraries and camera excerpts are served by the development server.

Useful checks:

```sh
npm test
python -m unittest discover -s tools/mocap -p 'test_*.py'
npm run build
# Keep npm run dev running for the following:
npm run browser
npm run motion:browser
```

## Data attribution and repository hygiene

MultiSenseBadminton, Minwoo Seong and colleagues (2024), [dataset collection](https://doi.org/10.6084/m9.figshare.c.6725706.v1), [official project](https://github.com/dailyminiii/MultiSenseBadminton), [paper](https://doi.org/10.1038/s41597-024-03144-z). The Figshare API identifies [Part 2](https://api.figshare.com/v2/articles/25383001) and [documentation](https://api.figshare.com/v2/articles/25383004) as CC0. The derived sample attribution and changes are recorded in `public/motion/ATTRIBUTION.md`.

Ignored paths: `data/mocap/` (raw files, downloaded reference repository, metadata), `.venv-mocap/`, `__pycache__/`, `public/motion-local/` (larger library and source excerpts), `output/`, `dist/`. Do not add those paths with `git add -f`. Only small processed demonstrations, pipeline source, audit and documentation belong in the feature branch.
