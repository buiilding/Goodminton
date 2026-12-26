# Rally Lab

A right-handed badminton simulator with singles rallies against a computer opponent and repeatable practice drills. Everything runs locally in the browser.

## Run

Use a desktop mouse and a WebGL 2 browser. Tested with Chrome and Node 22.23.

```sh
npm ci
npm run dev
```

Open [the court](http://127.0.0.1:5188). The first command is only needed on a fresh checkout.

## Motion Lab: recorded expert clears

Open [Motion Lab](http://127.0.0.1:5188/motion.html), or use the link in the game header. Six actual expert forehand clears from two MultiSenseBadminton participants play on the existing character beside the source skeleton and current procedural movement. Scrub, step, orbit, inspect joint rotations and foot forces, and compare optional local camera footage. The browser needs no Python or raw dataset.

See [setup, extraction, data audit and limitations](docs/MOTION_LAB.md). The saved skeleton is approximately 62.5 Hz, resampled to 96 Hz. Racket motion and contact/phase markers are approximations. Exact correspondence between edited camera videos and individual sensor strokes remains unverified and is labeled in the lab.

## Play recorded clears · experimental

Open [recorded play](http://127.0.0.1:5188/?recorded). **WASD** moves, mouse left/right sets heading before the stroke, **X** starts the selected clear, and **Enter** feeds. **F** chooses among six recordings; **T** slows time. Try Sub09 001 with Recorded clear feed from the reset stance, pressing X about 0.44 seconds after Enter. Motion blends into preparation and back to ready; moving during a swing releases the recorded feet into procedural locomotion.

The existing racket controller and collision solver determine actual hits and misses. The inferred grip can produce low returns even though the recorded body movement is a clear. See [Phase 1.5 controls, architecture, curation and remaining limits](docs/RECORDED_PLAY.md). Court pad, Assisted, Manual and CPU spectator modes remain available. Run `npm run recorded:browser` for the playable-motion browser checks.

## Court pad with recorded preparation and mouse timing

Open [timing-controlled recorded play](http://127.0.0.1:5188/?timed). Click the court, **Enter** feeds, and the character prepares automatically for the high incoming shuttle. **Slide forward toward the far court to release the swing now**; diagonal slides set its heading. There is no automatic swing scheduling. **WASD** and movement assistance remain available; **T** slows time and **F** selects a recording. X is an optional alternative to the gesture.

This is a clear-only prototype. Preparation eases into a loaded pose, and your gesture continues the recording from that pose without skipping ahead. Root travel and foot placement stay procedural. The inferred racket bind still needs work: real contact can produce a frame hit or a short return. It is not motion matching or a guaranteed clear. See [timing controls and limitations](docs/RECORDED_PLAY.md#court-pad--recorded-timing-prototype). Use ordinary **Court pad** to return to the baseline. Browser check: `npm run timed:browser`.

## Play a rally

The court opens in **Vs CPU** with **Court pad** controls. Click the court and press **Enter**. You play in orange. The player in blue serves.

1. Try tapping **X** in the lime timing band to return the serve down the middle. To place the shot yourself, slide in the band instead. Down-left aims for the left forecourt and up-right aims for the right back corner.
2. Use **WASD** to get back into position as soon as you hit. The first exchange gives you time to settle in. Watch for wider and shorter replies as the rally develops.
3. The score shows you first, then the CPU. Press **Enter** after a point to start the next one from base, **V** to replay the last rally (up to about 12 seconds), or **R** to clear the score.

These are casual singles points. The CPU serves every time. There is no service rotation, game limit or online multiplayer. Press **Esc** to release the mouse and choose a practice feed from the **Vs CPU** menu. Changing between practice and singles resets the score.

## Watch CPU vs CPU

Choose **CPU vs CPU** from the **Vs CPU** menu or [open the spectator view](http://127.0.0.1:5188/?watch). Play starts immediately in Broadcast view. Orange is near and Blue is far. Blue serves first. After a two-second break the point winner serves. Scoring continues until you press **R** or switch modes.

Click the court or press **P** to pause and resume. **C** changes cameras, **K** opens study views and **T** slows time. **V** replays the current or just-finished rally within the recording's 12-second window. Press **V** again and **P** to resume. The mouse stays free in spectator mode. Returning to a playable mode restores your previous camera and guides.

## First practice drill

Select **High lift** in **Court pad** and stay at base.

1. Click the court and press **Enter**. Slide as the timing bar reaches the lime band. Try **down-left** for a short left return, then **Enter** to repeat. Try **up-right** for the far right corner.
2. Watch the little half-court below your shoes. The amber dot and fading trail show your mouse movement. The near edge is the net, the far edge is the baseline. The dot returns to center after each swing, including a miss.
3. For more precision, position the dot before the feed and tap **X** in the band. A quick slide requests a flatter flight than a held aim. You can also hold **left mouse** for a steeper return or **right mouse** for more height.
4. Use **WASD** to get into reach. Position and timing still matter. Watch where the shuttle lands and try the same placement from closer to the net. **F** adjusts sensitivity and **T** slows time.

Use the lime band as a timing guide. Start a little early and the shuttle can clip the frame or sail over the racket. You get one stroke per feed. After an early miss, the guide shows how early you started and how close the cork came to the center of the strings. Press **V**, then **K** for a side replay.

A **very early** slide leaves the dot in place and shows **Too early**. Stop moving for 100 ms before trying again. Continuous jiggling keeps the pad blocked.

The browser supplies relative mouse movement. A slide from center to the upper right takes about 150 units right and 115 up at default sensitivity. The cursor stops at the edges. Press **Z** to clear an aim before swinging.

## Movement assist

Movement assist starts on. Press **J** or open **F → Movement assist** to toggle it separately from the swing mode.

Hold WASD in the general direction of the return. For a deep right shot, try **D**, **S** or **S + D**. All eight directions accept nearby inputs. You can follow the shuttle or its landing circle. The player steers toward a hitting stance and brakes automatically. If you’re already in reach the player may stay put. Keep holding through the swing. **Feet set** means the player has stopped near the planned stance. Release early to brake where you are or change direction to take over. After contact, change keys to recover toward base.

No direction means no chase. A wrong direction still moves you normally. Speed, stopping distance, jumps and landing limits still apply, so a late start can leave you short. You choose when and where to swing.

## Practice three movement patterns

Select **Court pad** with movement assist on. Choose a drill, click the court and press **R** to start at base. Press **Enter** and immediately hold the direction below. Tap **X** in the timing band. To compare early and late starts, reset with **R** and delay just the direction keys.

| Drill | Keys | What to watch |
| --- | --- | --- |
| Rear corner | S + D | The player turns sideways during the approach, loads the right leg and opens the hips before the shoulders. Space still controls jumping. |
| Front left | W + A | The right foot steps across and lands heel first. The left arm opens behind the trunk for balance. E still requests a separate, forceful lunge. |
| Smash defense | A | Tap Shift as the feed starts for a split step. Look for a wide landing, a low lateral push and a compact block. |

Use **T** for slow motion and **V** to replay. From a play camera press **K** five times for **Footwork**, a close view of the whole body with flight guides hidden. In replay this view hides the pad too. Press **C** to return to Shoulder Cam.

Court pad and Assisted swing select these preparations from the actual flight and starting position, including in rallies. With **J** off you control your own braking. Manual swing retains free racket control. A late start can leave you reaching or missing. Change direction after contact to recover across the court.

## Assisted and manual swings

Press **B** to switch to **Assisted swing**. Start with **High lift** and stay at base.

1. Click the court and press **Enter**. The player turns, raises the arm and draws the racket back. You can adjust the racket with small mouse movements.
2. Start swiping **up** in the lime band around the white notch. Angle the stroke up-left or up-right. Try a gentle diagonal for a short return, then a fast swipe along the same diagonal for depth.
3. Hold **left mouse** before and through contact to close the face for a steeper shot. Hold **right mouse** for a higher return. Release both for neutral. Try changing only the timing. Meeting the shuttle farther in front tends to send it down.
4. Press **Enter** to feed again from your current position, **R** to reset your stance, **T** for slow motion. Stretch your swipe over twice as much time at half speed. **F** opens sensitivity and timing guide settings.

The meter estimates when to start the swipe. The cue comes earlier on high lifts to allow a longer wind-up. It can move as you change position. It gives a rhythm even when the shuttle is unreachable. You move with WASD. A late or stretched stroke can catch the rim or miss entirely. After a return, check the distance left or right of center and the depth past the net.

Press **B** or use the swing menu to switch modes and reset the drill. In **Manual swing**, prepare the high lift by moving the white dot up to the lime ring (about 200 mouse units). Press Enter and sweep down through center at the notch (roughly 235 units in 80 ms). Manual mode uses the original free racket mapping and automatic face orientation.

## Cameras

**Shoulder Cam** starts close behind you with your player on the left. **L** swaps sides. **Tab** toggles shuttle tracking. Tracking starts off, so the camera faces down the court as you move. High shots can leave the frame. Turn tracking on to pan and tilt toward the shuttle while keeping your chosen side and a fixed field of view.

**C** cycles through **Shoulder Cam**, **Player Cam** (a wider fixed angle), **Broadcast** (the whole court) and **Shuttle Cam**. Shuttle Cam orbits around your feet, steadies near contact and backs up for high clears. In every view, W moves toward the net and the top of the pad aims deep.

Use **K** to cycle through Side, Overhead, Baseline, Follow and Footwork during play or replay. **C** returns from those views to Shoulder Cam. Pause with **P** to compare views at the same instant.

## Reading depth

Press **Y** to toggle the pale blue **predicted flight path**. It shows the remaining flight to first ground contact, including net deflections, assuming nobody hits the shuttle. Each racket contact starts a new prediction. The same path appears in the side inset when depth guides are on.

The stationary **white circle** marks where an incoming shuttle will first touch the floor if you let it go. You can meet it earlier in the flight, so choose your own stance and leave space for the racket. Press **F** and uncheck **Landing marker** to hide the circle independently of the depth guides.

**G** toggles the depth guides. Compare the blue ring below the center of the strings with the foot of the dashed line beneath the shuttle to judge the horizontal gap. Check the side view for height.

The inset looks from the side, with the net on the right. “Ahead” means the cork is closer to the net than the strings. An arrow at the edge shows a shuttle beyond the inset. Start the stroke before the dots meet so the racket has room to accelerate. After a miss, the inset holds the closest sampled pass. The distances below are relative to the string center along the three court axes. Left and right are from the player's perspective. These cues use observed positions only.

## Net practice

Select **Net feed** with **Assisted swing**. Click the court and walk forward with **W**. Let go a little early to brake. Use **W** or **S** to settle around 1.2–1.5 m from the net. The distance is shown with the timing guide on. Press **Enter** from this stance and begin the stroke in the lime band.

- For a tight straight return, make a short, gentle upward swipe with both buttons released.
- For a cross, use a soft diagonal. Start around 45° from vertical and widen it a little to approach the singles line. Too much angle can send it wide.
- For a deep flick, make a quick upward swipe. Add a diagonal for a corner. Keep the face neutral for the first few attempts.
- Press **Enter** to repeat from the same position. **R** returns you to base.

The wrist motion changes continuously with contact height and distance from the net. The same handling applies on custom feeds. An approach at running speed changes your reach and timing, so practise stationary returns first.

## Other drills

- **Flat drive**. Watch the short countdown and use a compact forward swipe. Experiment with speed and face angle.
- **Backhand**. The shuttle approaches on the left. Try an up-right gesture. The grip changes continuously across your torso.
- **Rear corner**. Get behind the flight yourself. Step back and right, then compare a standing overhead with a jumping one.
- **Defense**. This fast feed lands to your left. Prepare early. Try a quiet block first.
- **Custom**. Change speed, elevation, azimuth or release height in the feed settings. Some settings will feed into the tape or completely out of reach. Auto feed waits for landing and the selected interval. Shuffle draws from the eight standard releases.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Slide to aim and swing in Court pad, swipe up in Assisted swing, or move the racket directly in Manual swing |
| X / Z | Swing at the held position / center the dot in Court pad |
| Left / right mouse | Hold to close / open the face in Court pad and Assisted swing |
| B | Change swing mode and reset the drill |
| W A S D | Move relative to the court, including diagonals |
| J | Toggle movement assist |
| Shift | Split step. Aim the next push near landing, about 180 ms later |
| Space | Jump. Direction at takeoff contributes horizontal velocity |
| E / Q | Lunge / dive with the movement keys, forward by default |
| Enter / R | Start point or feed / reset stance, shuttle and singles score |
| Esc | Release mouse. A live rally or feed pauses |
| H / F / M | Help / settings / mute |
| T | Cycle normal, half and quarter speed |
| P / period | Pause or resume / step one 480 Hz tick |
| Y | Toggle predicted flight path |
| G | Toggle depth guides (also switches shoulder framing in Follow) |
| C | Shoulder Cam, Player Cam, Broadcast and Shuttle Cam |
| Tab | Toggle shuttle tracking in Shoulder Cam |
| L | Switch sides in Shoulder Cam |
| K | Side, Overhead, Baseline, Follow and Footwork |
| V | Replay the last point, feed or recent free swing. Press again to return to the paused live state |
| Backquote | Analysis panel. Close with × to keep overlays, uncheck them to hide |

During replay use **C**, **K**, **P**, **T** and **period** to study the contact. In Analysis the pink dot is your request, lime is the actual head, cyan shows the normal and body center of mass, orange marks the contact and its normal. Closest is the sampled cork-minus-head vector in world meters. Bed coordinates are millimeters across, along and normal to the strings. Save the current input tape to JSON or play a saved tape. The recording includes the numerical initial state, feed and commands. The rolling buffer holds roughly 12 seconds and the last completed feed is retained until a new feed or reset. The format is local to this build.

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

With the development server running and Chrome installed, run `npm run browser`. It checks a seven-shot rally, a winning forecourt swipe, scoring, switching to practice, recorded poses, immediate replay and saved-file playback. `npm run video` also requires FFmpeg. It captures the actual browser frames of the drill and its half-speed side replay to `output/overhead.mp4` without sound. The developer-only pose harness is excluded from production.

See [simulation and research notes](RESEARCH.md) for evidence, design decisions, validation results and the limits of this prototype.

To study a successful stroke without swinging, open **Analysis → Play recording**, select [examples/overhead.json](examples/overhead.json), then use **K** for the side view.
