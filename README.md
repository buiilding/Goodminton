# Rally Lab

A right-handed, single-shuttle badminton practice simulator. The court opens straight into practice. Everything runs locally in the browser.

## Run

Use a desktop mouse and a WebGL 2 browser. Tested with Chrome and Node 22.23.

```sh
npm ci
npm run dev
```

Open [the practice court](http://127.0.0.1:5188). The first command is only needed on a fresh checkout.

## First contact

1. Leave **High lift** selected. Click the court. Stay at base for this drill. The machine has a fixed launch direction.
2. Slide the white dot straight up into the small lime circle at the top of the guide. This takes about 200 mouse units at default sensitivity. The arm goes up and the racket folds behind the shoulder.
3. Hold that posture. Press **Enter**. The progress bar is a metronome for this particular feed. Anticipate the white notch and begin sweeping down as the bar reaches it. Cross the center in one quick motion, about 235 units in 80 ms. No click or drag.
4. **R** restores the starting pose, position and mouse origin. Use this between attempts to isolate timing. **Enter** alone feeds again from wherever you stand. Your contact counter persists through resets.
5. For more time, press **T** once before feeding and spread the sweep over about 160 ms. At quarter speed use about 320 ms. Time scaling affects your whole body and racket too.

The guide shows your requested direction and the reference rhythm. It cannot move the racket or correct timing. Turn it off with **F**. Use short gestures to keep the face out in front. To generate more speed, lay the racket back and give it room to accelerate. Lateral mouse movement during the swing can brush across the cork. The face is automatic, so wrist-roll-only deception is unavailable.

## Reading depth

The default broadcast camera is fixed above and behind the center of the baseline. **G** toggles the depth guides. The blue ring sits below the center of the strings. The lime ring sits below the cork. The closer these rings are together, the smaller the horizontal gap. The rings alone say nothing about height.

The inset looks from the side, with the net on the right. “Ahead” means the cork is closer to the net than the strings. An arrow at the edge shows a shuttle beyond the inset. Start the stroke before the dots meet so the racket has room to accelerate. After a miss, the inset holds the closest sampled pass. The distances below are relative to the string center along the three court axes. Left and right are from the player's perspective. These cues use observed positions only.

## Other drills

- **Flat drive**. Prepare wide to your right and slightly below shoulder height. Pull in and a little upward. Try a flatter path and watch the net.
- **Backhand**. Prepare across the body to your left. Brush right and up. The grip changes continuously across your torso.
- **Net feed**. Move forward before or during the feed. Extend with a lunge and work from below the cork. A hard swing may send it long.
- **Rear corner**. Get behind the flight yourself. Use the shuttle shadow, step back and right, and compare a standing overhead with a jumping one.
- **Defense**. This fast feed lands to your left. Prepare early. Try a quiet block first.
- **Custom**. Change speed, elevation, azimuth or release height in the feed settings. Some settings will feed into the tape or completely out of reach. Auto feed waits for landing and the selected interval. Shuffle draws from the six standard releases.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Position, prepare, strike and follow through. No shot buttons |
| W A S D | Move relative to the court, including diagonals |
| Shift | Split step. Aim the next push near landing, about 180 ms later |
| Space | Jump. Direction at takeoff contributes horizontal velocity |
| E / Q | Lunge / dive with the movement keys, forward by default |
| Enter / R | Feed / reset stance and clear current shuttle |
| Esc | Release mouse. A live feed pauses |
| H / F / M | Help / feed and sensitivity / mute |
| T | Cycle normal, half and quarter speed |
| P / period | Pause or resume / step one 480 Hz tick |
| G | Toggle depth guides (also switches shoulder framing in Follow) |
| C | Broadcast, side, overhead, baseline and follow cameras. Movement axes stay fixed |
| V | Replay last release, or the recent free swing. Press again to return to the paused live state |
| Backquote | Analysis panel. Close with × to keep overlays, uncheck them to hide |

During replay use **C**, **P**, **T** and **period** to study the contact. In Analysis the pink dot is your request, lime is the actual head, cyan shows the normal and body center of mass, orange marks the contact and its normal. Closest is the sampled cork-minus-head vector in world meters. Bed coordinates are millimeters across, along and normal to the strings. Save the current input tape to JSON or play a saved tape. The recording includes the numerical initial state, feed and commands. The rolling buffer holds roughly 12 seconds and the last completed feed is retained until a new feed or reset. The format is local to this build.

## Verification

```sh
npm test
npm run build
npm run calibrate
npm run lab -- 38
node scripts/drills.js
node scripts/motion.js
node scripts/probe.js
```

With the development server running and Chrome installed, run `npm run browser`. It exercises the court, records poses, uses captured mouse movements for a return, and checks both immediate replay and saved-file playback. `npm run video` also requires FFmpeg. It captures the actual browser frames of the drill and its half-speed side replay to `output/overhead.mp4` without sound. The developer-only pose harness is excluded from production.

See [simulation and research notes](RESEARCH.md) for evidence, design decisions, validation results and the limits of this prototype.

To study a successful stroke without swinging, open **Analysis → Play recording**, select [examples/overhead.json](examples/overhead.json), then use **C** for the side view.
