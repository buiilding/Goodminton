# Recorded clear play — Phase 1.5

Open **http://127.0.0.1:5188/?recorded** with the dev server running. Motion Lab also has a **Play recorded clears** link. This is an opt-in experimental controller; Court pad, Assisted, Manual and CPU spectator modes remain available.

## Try it

1. Click the court. **WASD** moves; **X** starts a real recorded clear, even without a shuttle. Let recovery finish before the next X.
2. Move the mouse horizontally **before X** to set a bounded heading (±20°). Hold left/right mouse button before X to close/open the inferred face slightly. Heading and face bias are latched for that swing. Mouse movement during it sets the next swing's heading.
3. **Enter** releases a shuttle. The dedicated **Recorded clear feed** is a fixed practice-machine setting, not a feed adjusted to your pose. With Sub09 clear 001 and the reset stance, try X around **0.44 seconds after Enter**. **T** slows both animation and physics; **R** resets. Other clips require different timing/positioning.
4. **F** selects a recording. **K** cycles analysis cameras; Footwork gives a useful full-body view. **V** replays the recent action; the Analysis panel exports/imports the input tape.
5. Switch Swing control back to Court pad/Assisted/Manual to compare. Recorded mode also works against the existing CPU, but one overhead family is insufficient for a complete singles rally. Low/net returns still require an appropriate future motion family.

Movement assistance is disabled in recorded mode. WASD always controls procedural locomotion directly. Jump/lunge/dive can be used at rest, but are not layered over an active recorded swing. Power and clip selection are not yet automatically matched to the desired shot; the selected clip retains its recorded speed. No automatic swing trigger or target-seeking pose correction is present.

## Court pad · recorded timing prototype

Open **http://127.0.0.1:5188/?timed**, or select **Court pad · recorded timing** in Swing control. This mode splits the existing clip logically into preparation and execution; there are no duplicate animation files and no search/motion-matching engine.

1. Click the court and press **Enter**. A high forehand incoming shuttle starts preparation automatically, using the existing forecast. Low/net/defensive feeds do not start overhead preparation.
2. **Slide forward toward the far court when you want to swing.** A forward displacement of at least 9 pointer units, with the pad cursor in the far quarter (`y >= 0.25`), commits the swing immediately. From the centered pad, reaching that quarter takes about 29 pointer units at default sensitivity. Sideways motion alone, small drift and backward motion do not trigger it. The old early-slide blocking window is bypassed. X is an optional accessibility alternative.
3. Diagonal direction selects heading within ±20°, latched at commitment; the body turns toward it at at most 1.8 rad/s. Mouse buttons provide the same limited inferred-face bias as standalone recorded play. Neither pad position nor gesture speed guarantees a landing point or changes recorded swing speed.
4. WASD and its existing directional movement assistance stay available. **T** slows simulation and playback together; **F** changes the clip; **V** replays; **R** resets. There is one commitment per incoming shot. You can dry-swing before feeding. Recovery centers the pad.

`src/motion/timed.js` runs the procedural movement/forecast on a background pose, without giving its arm any mouse-triggered swing. A selected recording supplies the actual torso, hips, free arm, racket arm and inferred grip. Its preparation runs toward the earlier of the estimated acceleration event and 220 ms before estimated contact, easing over the last 100 ms of source motion into a loaded pose. If no gesture comes, the missed opportunity fades back to ready. This is a limited hold, not a synthesized waiting movement; long preparation still looks less alive than real anticipation.

The gesture releases from the **current source timestamp**, even when preparation is incomplete. From then through recovery, source time advances exactly one physics timestep per tick. It never jumps to the swing boundary, retimes to the forecast or waits for the shuttle. Early gestures can finish too soon; late gestures can miss entirely. The phase/contact estimates are hand-kinematic proxies, not measured racket contact. The timing bar is approximate, particularly across different clips and stances.

Unlike standalone recorded play, root travel and foot endpoints always use procedural locomotion. Recorded hip/spine and arm directions blend over that stance with fixed-length segments and knee IK. Lunge/dive actions fade out the recorded contribution. This retains controls while sacrificing the recording's original weight transfer and full footwork; it is not full-body locomotion matching. The final hand/shaft/face requests go through the ordinary arm dynamics. The rendered racket is the collision racket; `sweep()` and `strike()` are unchanged. No shuttle trajectory, position, impulse or outcome is corrected to match the animation.

**Timed clear feed** is a fixed launch `[22, 46, 3.8, 1.15]`. At the reset stance with Sub09 001, a single forward gesture around 1.135 simulation seconds after the feed produces strings contact in the deterministic test; around 1.12 s produces a frame hit, and 0.7/1.5 s miss. It does **not** currently produce a reliable clear: the unmeasured racket orientation can yield a short/downward return. This preset demonstrates physical contact and timing, not calibrated shot execution. Other recordings/positions need different timing.

Verification: seven new tests cover automatic preparation without automatic execution, immediate gesture release, unchanged post-trigger source speed after a changed shuttle trajectory, drift rejection, latched direction, one commitment per feed, all six clips' limb lengths/foot endpoints/transition bounds, movement assistance, real impacts and misses, and checkpoint replay. `npm run timed:browser` exercises actual pointer-lock mouse input (no X), two experts' rendered preparation/swing/recovery, replay, settings and switching back to ordinary Court pad. The production check also exercises this mouse gesture without development APIs. Reviewed images are in ignored `output/timed/`. The loaded poses and non-racket-arm coordination visibly differ by expert; the simple shoulder mesh, held preparation and inferred racket roll remain noticeable limitations.

## What was selected

`tools/mocap/shortlist.py` inspects the 144 usable Sub09 clears. It measures hand height at the estimated contact, relative hand height, fore-aft preparation span, recovery displacement 0.8 s after the estimate, peak hand speed, gaps and FK reconstruction error. It nominates diverse examples within the central 80% of the feature distributions, after a <50 ms gap / <20 m/s hand-speed eligibility check. These thresholds identify review candidates, not good badminton technique. The report is [motion-shortlist.json](motion-shortlist.json); the nominations are 94, 46, 99, 34 and 105. Only 94 and 46 were promoted from that list after rendered review. The other three are still numerical candidates.

Six portable recordings are bundled and selectable in both views:

| Clip | Reason for inclusion |
| --- | --- |
| Sub09 / 001 | Existing reference with candidate source-video excerpts. |
| Sub09 / 002 | More lateral recovery than 001, preserving the existing demo. |
| Sub09 / 003 | Smaller preparation span, preserving the existing demo. |
| Sub09 / 046 | Lower estimated hand-contact height and more forward recovery. |
| Sub09 / 094 | Broader preparation, with a higher hand-contact estimate than 046. |
| Sub11 / 001 | Independent second expert with different measured body proportions. |

These descriptions compare observed motion features; they do not label intended shot height, shuttle landing or measured racket contact. The six files occupy about 9 MB and load one selected asset at a time. The larger library, videos and raw recordings remain ignored.

Sub11's survey says right-handed. The first HDF5 session contains the selected forehand annotations; there are 155 annotated expert clears in total. The PNS schema again has 21 joints / 63 position columns / 84 quaternion columns, with local wxyz rotations and the same verified parent hierarchy. Observed rate is again about 62.5 Hz, exported at 96 Hz by interpolation. Sparse full-recording FK reconstruction, finite-value scans, clocks and calibration are recorded in [motion-sub11-audit.json](motion-sub11-audit.json). Source thigh/upper-arm/forearm lengths of approximately 40/28/22 cm agree with the survey; Sub09's corresponding dimensions were 44/27/27 cm. The same retargeter preserves the game's dimensions for both. Three Sub11 clears were extracted locally; one is bundled. No second-player video correspondence is claimed.

## Runtime design

`src/motion/library.js` keeps validated immutable clip assets and retarget caches outside simulation state. Checkpoints store the clip ID and small controller state, not repeated multi-megabyte animation arrays. Imported recorded tapes load that bundled clip before validation. This replay format remains local to this build: keep clip IDs/content stable for old tapes.

`src/motion/playable.js` advances at the game's existing **480 Hz**. X starts 1.05 s before the estimated hand-contact event (clamped to the clip start). Playback continues through 0.65 s after estimated recovery, capped by the clip duration. Thus idle padding is trimmed; the retained motion is **not time-warped**. Entry blends over 0.30 s and exit over 0.55 s. Quaternion/direction interpolation preserves segment lengths rather than interpolating joint endpoints into shorter limbs.

A procedural body runs alongside the recorded pose to provide continuous input-driven locomotion and a live recovery destination. Starting from a settled stance allows the recorded root and planted feet, anchored at the current location. Movement input or speed above 0.35 m/s permanently releases the recorded lower-body contribution for that stroke over roughly 0.28 s. Upper-body coordination continues over the procedural gait. Replant transitions use a small lifted foot path, floor clearance and two-bone IK. This is a transitional hybrid, not solved locomotion matching or a full biomechanical balance controller. It can look less natural during a sharp mid-swing movement reversal; it does not yet synthesize the expert's approach footwork for arbitrary travel directions.

The body blend supplies hand, shaft, face and an elbow-pole request to the existing `swing()` controller. Existing hand acceleration, grip torque, shaft inertia, twist limits and impact recoil still apply. The actual rendered racket is the same pose consumed by **unchanged `sweep()` and `strike()`**. The only arm-controller extension is an optional recorded elbow pole. The playable racket can lag the raw Motion Lab retarget because it passes through that physical controller. Contact is never inferred from the dataset's event markers.

The controller does not read the shuttle, predicted path, closest pass, CPU aim or desired landing. The fixed practice feed is `[27, 46, 4.3, 1.15]` in the existing launch parameter convention; it never adapts to your recording, timing or stance. At the reference stance, different trigger times produce string hits, frame contacts and complete misses. A nominal string hit can produce a **low return**, since the source has no measured racket orientation. No named clear outcome is imposed. Improving the grip model requires independent evidence, not adjusting the outgoing shuttle to resemble a clear.

The new high feed exposed a shoulder-camera framing limit. A small upward tracking adjustment retains the fixed lens and bounded pan speed while keeping that incoming shuttle in frame; existing camera tests cover all feeds.

## Video validation remains open

Exact video-to-stroke correspondence could **not** be resolved from the available exports and documentation. The publisher's [alignment issue](https://github.com/dailyminiii/MultiSenseBadminton/issues/2) was rechecked on 2026-12-20 and still has no alignment answer. Sub09 001–003 retain explicitly unverified candidate pairings. The newly selected clears have no assigned camera excerpts. The UI clears the old video when switching to an unpaired clip, rather than showing another stroke's footage. None of these pairings is suitable as training ground truth. Closing this part of the plan needs a reliable camera-to-annotation mapping or an independently verified cross-modal match.

## Reproduce and verify

First follow [Motion Lab setup](MOTION_LAB.md) to create the Python environment and extract the Sub09 library. Then, from the repository root (use `.venv-mocap/Scripts/python.exe` on Windows):

```sh
python tools/mocap/shortlist.py
python tools/mocap/fetch.py part2 --match Sub11/2023-02-02_10-42-36
python tools/mocap/extract.py --participant Sub11 --hdf 'data/mocap/Data Archive Part2/Sub11/2023-02-02_10-42-36_streamLog_badminton-wearables_Sub11.hdf5' --strokes 1,2,3 --out public/motion-local/sub11
python tools/mocap/audit.py --participant Sub11 --hdf 'data/mocap/Data Archive Part2/Sub11/2023-02-02_10-42-36_streamLog_badminton-wearables_Sub11.hdf5' --library public/motion-local/sub11 --out docs/motion-sub11-audit.json
python tools/mocap/bundle.py
npm test
python -m unittest discover -s tools/mocap -p 'test_*.py'
npm run build
# With npm run dev already running and Chrome installed:
npm run browser
npm run motion:browser
npm run recorded:browser
npm run recorded:production
```

The selection manifest is `tools/mocap/playable-selection.json`. Re-running the old default extractor writes a three-clip catalog; run `bundle.py` afterwards to restore the curated six-clip bundle. Source data is CC0 as documented in `public/motion/ATTRIBUTION.md`. Production builds omit `public/motion-local` even when present on disk; the development server still serves it for local review. No Python, raw HDF5, source videos or CUDA is required at runtime; a physical Apple M4 run has not been performed.

Validation passed: **99 JavaScript tests, nine Python tests, all ten existing browser scripts, Motion Lab checks, recorded-play checks, production build and portable production checks**. Checks cover every bundled clip's finite poses, fixed limb lengths, floor clearance, transition continuity, no automatic swing, shuttle-independent animation, active movement, real collisions and misses, compact replay export, and exact replay across 30/144 Hz display schedules. Browser checks exercise actual rendered sequences, clip selection, keyboard swing, source inspection, replay, movement and switching back to the procedural game. The production check verifies both experts with no local library/videos, no external requests and no development inspection globals. Screenshots are saved in ignored `output/motion/` and `output/recorded/`.

Rendered review confirms visibly different preparations, non-racket-arm coordination and recovery patterns, with consistent game proportions for the second expert. Remaining visual limits include the simple torso/shoulder mesh, occasional near-body hand intersections, inferred racket snapping/servo lag, and transitions that are less natural than the uninterrupted recording. The next substantive work is evidence-based racket/grip calibration and a locomotion-aware transition/search model, not a larger pile of interchangeable swing clips.
