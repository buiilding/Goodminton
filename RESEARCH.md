# Rally Lab simulation notes

All three modes drive the same arm, racket and swept contact solver. Feed presets specify the machine launch. Only Court pad takes an intended landing point as input.

## Singles opponent

The CPU uses a second right-handed player rotated 180 degrees. Its controller drops a shuttle from the free hand and requests a stroke 320 ms later. The same swept racket contact, impulse and flight code resolves both sides. The CPU estimates a reachable interception from a 120 Hz forecast of the outgoing shot. Its feet wait 185 ms before chasing. The distance estimate assumes a roughly 10.8 m/s² start and 5 m/s running speed. Actual movement still goes through the footwork solver. The CPU can arrive late or swing short of the cork.

This is a deterministic opponent with perfect information about launch, drag and court position. The reaction delay, reach estimate and shot preferences are gameplay choices. The CPU favors a central first exchange and then varies width and depth according to position and rally length. It selects a Court pad target and trigger time. It cannot change the shuttle in flight. The forecourt and central rally tests in `test/rally.test.js` exercise both players winning with the same settings.

Only the receiving racket on its own side can play the next shot. Scoring uses the first ground contact, singles lines and net crossing. There is no simulation of double hits, player faults, service boxes or match progression. Each point starts with the CPU serving. The practice machine uses a separate launch path.

## Directional movement assist

With movement assist enabled, a held WASD direction requests help on the incoming flight. The planner samples the same court and shuttle physics as the predicted path. For each playable height it offsets the feet behind the cork with room for the racket, estimates travel time with acceleration and braking, and weighs contact height, running distance and lateness. A low left pickup can use a backhand stance. These offsets and cost weights are heuristics for the current right-handed athlete.

The direction check allows 70° either side of the requested heading. It considers the stance, the projected contact and the landing circle. Aiming toward the flight can brake the player in place when the stance is within 35 cm and lies behind the requested direction. A nearby alternative contact can qualify if its cost is within 0.32 of the best. These tolerances are gameplay choices.

The planner checks every 50 ms for a newly viable stance or a delayed run. It keeps a stable target once the feet settle or the swing starts. Steering and braking run every physics tick, including small corrections after overshooting. A speed limit based on remaining stopping distance reserves 12% of braking capacity for corrections. The solver still applies normal forces, momentum and ground contact. The planner approximates travel along one axis and cannot guarantee arrival, especially during a reversal or after a jump. Movement assistance never triggers a swing.

The input tape records the assist flag with the direction. A checkpoint keeps the chosen stance. Older inputs without that flag retain manual movement. The browser comparison in `scripts/movement.js` repeats the same deep left feed and A + S input with the setting on and off.

## Camera experiment

Shuttle Cam takes inspiration from the [Rocket League Car Cam and Ball Cam comparison](https://www.techoverwrite.com/rocket-league-hard-gameplay-tips/) and the [airborne gameplay frame](https://www.pcgames.de/screenshots/1280x/2015/07/Rocket_League_Test_18-pc-games.jpg). The images show a low player position and a view aligned with the ball even when the vehicle faces elsewhere. The following geometry and damping are our own tuning choices. Still frames cannot establish the original tracking algorithm.

The camera orbits a smoothed point at the feet on a 4.5 m radius with a 25 cm shoulder offset. At desktop proportions the vertical field of view stays at 66°. The lens points above the feet so they normally sit 78% down the frame. On lifts the camera lowers around that pivot and pitches up. The radius grows only to fit high or wide flights. A low shuttle behind the player can tilt the view down farther. The horizontal orbit eases toward the shuttle bearing, softens inside arm’s reach and stops at 82° either side of the court axis to avoid reversing the court on misses.

The orbit uses a 95 ms time constant, with 50 ms for following the feet and 45 ms for extending the radius. Rotation slows during preparation and holds for about the final 200 ms before a reachable planned contact. Manual mode estimates proximity from the shuttle and body positions. Camera motion uses simulation time and leaves the court-relative controls unchanged.

Compare a rear clear, a net pickup and a flat drive in the three play views. Check for disorientation when changing direction and whether the view settles early enough for a precise swing. The projection tests cover standard feeds at 1280 × 800 proportions. They cannot establish whether movement feels natural or whether the racket briefly obscures the shuttle.

## Landing marker

The white circle predicts the first floor contact on an incoming flight. Once per incoming shot, the renderer advances a copy of the shuttle at 480 Hz for up to five seconds, using the live drag, gravity, swept court boundaries and net response. Rotation is omitted because it currently has no effect on translation. A change in drag triggers a new prediction. A return or floor contact removes the marker.

This prediction assumes no further racket contact and makes no recommendation about stance or swing timing. It uses the simulated state directly, including on shots that will land out. The marker is independent of the assisted arm’s coarser free-flight estimate. See `test/landing.test.js` for comparisons with actual landings and a rally with the guide enabled and disabled.

## Court pad experiment

This is a control design hypothesis. The browser supplies relative motion through pointer lock. The virtual cursor spans 300 by 230 sensitivity-adjusted units, with positive vertical motion toward the back line. The edges request up to 2.4 m either side of center and depths of 0.7 to 6.4 m beyond the net. A 750 ms trace shows the recent cursor path in simulation time. When a swing finishes or a new feed interrupts it, the cursor returns to center and its old trail clears. A new aim made between swings carries into the next feed. The controls and trace are recorded for replay.

The assisted controller estimates the contact time. In Court pad the nominal lead ranges from 216 to 250 ms. A swipe can start before the lime band. Input opens up to 225 ms before the cue, capped at 52% of the time from the feed to the cue for faster passes. Moving more than two sensitivity-adjusted units before that opening blocks sliding and X until 100 ms of stillness. A net displacement of nine units starts a swing up to 240 ms after the cue. Reversals cancel during detection. These rules also apply with the guide hidden.

On an early start, the controller can lengthen preparation by up to 8 ms for compact strokes and 42 ms for full overheads. Its reach correction can track a point at most 15 ms earlier than the planned contact. The wrist still follows through if the shuttle has yet to arrive. Swept contact remains active throughout, so a mistimed attempt can graze the rim, catch the shuttle during follow-through or miss completely. There is one swing per feed. These timing limits are engineering choices. The controller reads the cursor until 64 ms before planned contact. Sliding faster requests less clearance. The buttons bias the height. A stationary tap requests the more lofted version.

In the high lift timing test, starting the same up-right swipe 95 ms before the cue produced a frame hit. Starting 105, 150 and 200 ms early produced progressively wider misses. The HUD measures from the cork center to the string center at the closest simulation tick. The air gap to the rim can be smaller. See `test/courtPad.test.js` and the side-view replay in `scripts/courtPad.js`.

To estimate the required launch, the controller approximates quadratic drag along the horizontal path. It iterates the slope profile five times on 32 segments, solving for initial slope and speed from the requested net height and landing depth. For short returns from deep positions the controller allows up to 64 cm more depth to keep the swing feasible. It estimates a centered impact, retaining 58% of tangential velocity with a normal impulse factor of 1.63. These are tuning values for the arm request. The collision solver still uses the actual impact position, face, velocity and racket properties. There is no in-flight correction.

In a Chrome High lift check, six movements of 25 units left and 20 down at 16 ms intervals near the cue landed about 2.30 m left and 1.09 m deep. Reversing both directions from center landed 2.51 m right and 6.38 m deep. See `scripts/courtPad.js` and `test/courtPad.test.js`. Fast drives near the sidelines can go wide. A player at base still misses the rear corner feed. These tests measure repeatability and direction. Human testing is needed to judge the sensitivity, timing and ease of tracking the dot.

## Assisted control experiment

In Assisted swing and Court pad, the arm controller reads the incoming shuttle. It samples the drag and gravity model at 120 Hz, scores high contacts slightly in front of the racket shoulder, and updates the preferred point as the player moves. The guide shows when to start a stroke at this point. Hiding the guide leaves the controller unchanged. The legs receive only the player's commands. The torso can lean by up to 19 cm of extra horizontal displacement before the usual spine limit. The shoulder-to-hand reach is capped at 66.5 cm including recoil.

In Assisted swing away from the forecourt, a swipe starts after six sensitivity-adjusted units of upward travel and ten units of total displacement within 125 ms. We retain sideways motion before the forward component. The controller then measures displacement over active gesture time, with an 85 ms minimum duration. It stops gathering motion after a 40 ms pause, a draw back beyond three units, 200 ms after triggering or 26 ms before expected contact, whichever comes first. This reduces sensitivity to short speed spikes and counts horizontal movement during a curved swipe. Very short flicks need enough displacement to generate power.

In Assisted swing the controller varies the wind-up and keeps the 112 ms forward wrist arc. At the cue it allows about 234 ms from trigger to contact on a high lift and 160 ms for a fast pass. Early swipes lengthen preparation and late swipes shorten it. During preparation and the early swing the controller refines the hand request from updated flight estimates. The requested interception stays within 90 ms early and 116 ms late on the forecast flight. Corrections stop at least 38 ms before the planned impact. The wrist unwinds 86% of the setup offset in the first 90 ms of the forward arc. The guide band on a high lift spans 90 ms either side of the cue. It indicates a suggested start time, with no guarantee of contact.

The angle of the swipe steers the swing plane. Softer strokes turn the face farther sideways to compensate for shorter travel. These are tuned controls. The grip position servo, racket torque, roll limits and real contact geometry still determine the return. Button bias affects both face and swing plane. Independent pronation and reverse slices remain limited.

### Forecourt wrist control

The controller blends in a compact stroke as the requested contact moves from 2.70 to 1.55 m from the net and from 2.38 to 1.78 m above the floor. At full assistance it accepts three units upward and five units total. The minimum duration for estimating gesture speed falls to 52 ms so a short flick can produce power. The change depends on contact geometry across all feeds.

The model in `src/net.js` converts gesture speed, heading, contact height and depth into an intended velocity. It estimates the face direction and normal racket speed needed for a centered impulse, using nominal normal and tangential response factors of 1.63 and 0.42. These are controller approximations. The predicted incoming velocity can supply enough energy for a soft touch, in which case the wrist gives way. Increasing swipe speed adds a forward and upward push. The player can still bias the face independently. The common arm servos, physical collision and drag solver determine the actual result. No landing point is selected. The hand withdraws before returning to ready to avoid striking the same slow shuttle twice.

The wrist model does not simulate individual fingers or the feather skirt catching the strings. It was tuned on stationary pickups. Hitting while braking or lunging can produce larger deviations. In `test/net.test.js` a soft stroke at 53° from vertical reached within five centimeters of either sideline from the test stance. At 56° it went out. The suite also checks wide feeds from either side and a short flick to the rear court. `scripts/net.js` exercises captured pointer input and manual positioning in Chrome.

### Assisted control checks

In the fixed-step high lift test, a 120-unit up-left displacement per axis over 200 ms was repeated with three speed profiles. Each half used 30%, 100% or 170% of mean speed, keeping total displacement constant. In the previous build (5d6437b), starting at its cue, depth ranged from 3.76 to 5.65 m beyond the net. With the new cue and controller all three landed within 2 cm of each other in depth. Tests in `test/assist.test.js` also cover curved gestures, misses and early versus late reach adjustments.

In Chrome on High lift, seven up-left movements at 16 ms intervals starting around 1.20 s produced leftward landings about 1.4 m past the net at 3 units per axis per movement and 5.7 m at 19 units. The fast gesture with the left button launched around −7°, and with the right around +22°. These are regression examples from `scripts/assisted.js`. A late swipe leaves less input to measure before contact. Human consistency also depends on the mouse, timing, display, event batching and OS settings.

## Manual control experiment

The original manual arm controller does not read the shuttle. Its optional timing notch is fixed at 1.35 s for the initial high lift. The original mapping and measurements below describe manual control unless otherwise stated.

## Evidence and engineering choices

### Control and skill

[Jacob and colleagues](https://www.cs.tufts.edu/~jacob/papers/tochi.pdf) studied matching the structure of a task to the input device. This project treats the two mouse axes as one coupled movement. There is no button to switch between aiming, windup and swing. [Latency experiments on pointing and steering](https://pubmed.ncbi.nlm.nih.gov/27045915/) motivated keeping camera smoothing out of the control loop. Browser events accumulate relative displacement until the next simulation update. Physical acceleration introduces a real lag. OS acceleration, the display and browser event batching also matter. No end-to-end sensor latency has been measured.

Two mappings were considered. The earlier separate depth and rotation controls give fine control of the face but require additional simultaneous controls. For this build, an exponential map converts a two-dimensional request to a unit direction about the forward axis. Distance from the center determines how far to lay back. Direction selects a continuous swing plane. The arm reaches farthest partway through the stroke. The shaft follows at a different angular gain. The mapping stays stable across feeds, and pulling inward works from high, low, left and right. Near the center the shaft points forward, making a projected face direction poorly conditioned. The controller transports the previous face and limits roll speed. Do not expect arbitrary 6-DOF racket placements.

[Research on movement planning](https://journals.physiology.org/doi/full/10.1152/jn.1999.81.5.2140) discusses smoothness and dynamic constraints. A precomputed minimum-jerk move requires a destination and duration the player can change mid-stroke. Here a bounded velocity controller pursues the latest demand, with a braking-distance bound on shaft rotation. The shaft solver uses a 13.4 N·m effective torque ceiling. This is a tuning parameter for the whole chain. It is not a measured wrist torque. Sensitivity only scales the request.

The face is normal to the shaft and built from a court-forward neutral grip. A continuous thumb-grip blend, torso twist and signed crosswise arm motion rotate it about the shaft. [Regular and reverse slice kinematics](https://ojs.ub.uni-konstanz.de/cpa/article/view/6096) suggest a player can vary racket pan and shoulder action independently. Here a diagonal brush can change impulse and spin, but two identical strokes from identical states have exactly the same face. A future independent roll input would allow a better experiment with held shots and reverse slices.

[Wulf's review of attentional focus](https://gwulf.faculty.unlv.edu/wp-content/uploads/2018/11/Wulf_AF_review_2013.pdf) informed separating outcome feedback from optional joint inspection. Test transfer by removing the metronome after a short block of guided practice. There is no evidence yet of transfer to real badminton.

### Player

The model combines ground-plane acceleration, ballistic flight and procedural foot placement with analytical [two-link inverse kinematics](https://developer.unigine.com/en/docs/latest/content/animations/graph/node_library/skeleton/two_bone_ik). [SIMBICON](https://www.cs.sfu.ca/~kkyin/papers/BipedController.pdf) motivates feedback-based stepping. This implementation is a reduced controller. It predicts foot placement from travel velocity, holds the support foot in world space, shortens step time and narrows stance at speed, opens the lead foot laterally and lets the trailing foot cross. It lowers the pelvis to keep the legs within reach. The rear toe can slide during a deep lunge. Joint centers are constrained by segment length, bend poles, reach envelopes and floor clearance. Some limb intersections remain possible.

The player has 45 cm thighs and shins, a 51.8 cm pelvis-to-shoulder segment and 31.6 cm upper arms. The distal arm includes the hand. Center of mass is a weighted segment estimate for inspection. Ground motion is driven by a controlled root with limited braking and propulsion, not by solving all joint reactions. The split hop starts at 0.89 m/s. Its landing load decays over 160 ms and is consumed by acceleration. Ground acceleration is unavailable in flight. The extra force is a model of stored loading. [Split-step research](https://pubmed.ncbi.nlm.nih.gov/38790367/) supports changes to loading rate and force timing, but does not establish this magnitude or decay curve.

[Jump smash kinematics](https://www.mdpi.com/2076-3417/10/4/1248) and [the study of trunk rotation](https://pubmed.ncbi.nlm.nih.gov/28149406/) motivate separating pelvis and shoulder yaw, raising the free arm on preparation and allowing distal rotation to lag. Shoulder translation contributes to racket velocity. The pelvis, torso and elbow use procedural coordination, with a limited scissor exchange in flight. [Landing mechanics](https://journal.racketsportscience.org/index.php/ijrss/article/view/149) merit further work. Launch impulses, landing compression, jump-outs, lunge and dive recovery are approximations. There is no muscle simulation, independent scapula or full-body angular momentum conservation.

### Racket and collision

[Towler's experimental racket table](https://www.sportsengineering.org/wp-content/uploads/2019/12/ISEA-2019-Student-Competition-Harley-Towler.pdf) gives 94 g, 313 mm balance and 96.3 kg·cm² about a point 90 mm from the butt for racket 3. The [subsequent swingweight study](https://www.nature.com/articles/s41598-023-37108-x) motivates exploring the speed and impact tradeoff. The model uses those three measurements, a 670 mm nominal length, an elliptical 196 by 250 mm hoop and estimated axial inertia. The analysis slider isolates transverse inertia at fixed mass and balance. It does not recreate all five rackets. Shaft bending is deferred.

A 13 mm cork sphere is swept against a moving elliptical string surface and a tubular rim. Grip translation is linear over the 2.08 ms step. Orientation uses quaternion interpolation. The solver advances by estimated clearance divided by a relative travel bound and checks the earliest contact against environmental hits. Rim distance uses a radial approximation to the ellipse. Extremely shallow grazes, simultaneous contacts, the shaft and feather-first contacts are limitations. Racket contacts have a 12 ms separation guard. The net uses a swept mesh plane, rounded cord and cylindrical posts. The floor stops the feed at first cork contact. The empty space outside the court is playable runoff until the player reaches the practice bounds.

Surface velocity is grip translation plus angular velocity crossed with the offset to the actual contact point. Directional inverse effective mass is 1/m plus the quadratic form of the moment arm crossed with the normal under inverse center-of-mass inertia. Swingweight is converted with the parallel axis theorem. The solver divides closing speed times 1 + restitution by the combined inverse mass, then adds a friction-limited tangential impulse. It applies equal-direction-opposed recoil through an approximate coupled grip inertia. [Measured impact-location effects](https://pubmed.ncbi.nlm.nih.gov/32662349/) motivate sensitivity to eccentricity. The chosen 0.81 central restitution, radial loss, 0.34 rim restitution and slip coefficients are estimates. The frame label uses actual rim contact. The string and off-center labels are descriptive and have no threshold effect on the impulse.

### Shuttle and court

[Cohen et al., The physics of badminton](https://rainbow.ldeo.columbia.edu/~alexeyk/Papers/Cohen_2015_New_J._Phys._17_063001.pdf) is the reference for the aligned-flight equation. With 5 g mass, air density 1.2 kg/m³, area 28 cm² and drag coefficient near 0.65, use drag length L = 4.6 m. Midpoint integration advances acceleration g − |v|v/L. Terminal speed tends to √(9.81 L), about 6.72 m/s. The nose has angular velocity, a speed-dependent restoring torque and damping. A separate spin state receives a tangential kick. The model approximates flipping and oscillation. It does not model skirt deformation, lift or changing drag during tumbling. Spin cannot curve the flight independently. Tight spinning net shots therefore remain an open problem.

The [BWF court and equipment laws](https://www.worldbadminton.com/rules/) supply the 13.4 by 6.1 m doubles rectangle, 5.18 m singles width, 40 mm lines, 1.98 m short service distance, 0.76 m long service inset, 1.55 m posts and 1.524 m net center. The [Sport England dimensional drawing](https://sportengland-production-files.s3.eu-west-2.amazonaws.com/s3fs-public/badminton-design-guide-dec-2011.pdf#page=5) resolves line offsets. The doubles long service line spans 5.90–5.94 m from the net. The visual mesh is decimated for readability. Landing feedback uses the cork center and singles boundaries, not a match umpire. [Moving-shadow perception experiments](https://pubmed.ncbi.nlm.nih.gov/9274752/) motivated an earlier experiment with a projected shadow and ground ring, both since removed. A damped follow camera raises its view during lifts. The visible shuttle grows at distance while the collision radius stays fixed.

### Design references

I reviewed public descriptions, not the games' source code or instrumented play sessions. [Puck](https://store.steampowered.com/app/2994020/) and [Slapshot Rebound](https://store.steampowered.com/app/1173370/) informed continuous implement control. [Pure Badminton](https://store.steampowered.com/app/2591310/) emphasizes positioning and timing. [Table Tennis Pro](https://store.steampowered.com/app/1513550/Table_Tennis_Pro/) and [Badminton Kings VR](https://store.steampowered.com/app/802330/) suggest testing finesse and spin. [ShuttleSet](https://arxiv.org/abs/2306.04948) is useful for eventual tactical sampling. Its stroke labels do not provide the continuous 3D joint torques or contact normals needed here. No dataset shots are played back by the controller.

## Measurements and limits

Run `npm run calibrate` to repeat these comparisons. They measure numerical behavior. They do not validate player feel.

| Check | Result |
| --- | --- |
| Range error at 100 m/s, −8°, 2 m height against the same equation at 15,360 Hz | 18.72 mm at 120 Hz, 4.25 mm at 240 Hz, 1.01 mm at 480 Hz |
| First angular minimum after approximate reversal at 18.6 m/s and 206 rad/s | 16.7 ms versus about 15 ms in Cohen figure 3 |
| Same comparison at 10.4 m/s and 28 rad/s | 35.4 ms versus about 35 ms |
| Final crossing of 5° error in these two trials | 123 and 210 ms. The paper describes about 130 and 180 ms with its own alignment criterion |
| Peak angular speed for the same large mouse step at 85.6, 96.3 and 106.8 kg·cm² | 35.16, 33.87 and 32.89 rad/s |
| First 100 ms of lateral movement from rest | 5.5 cm without splitting, 10.3 cm immediately after landing, 7.0 cm after 83 ms delay and 5.5 cm after 167 ms |

The overhead timing sweep in `npm run lab -- 38` applies 201 units of preparation and 238 units of follow-through over 38 ticks for the forward stroke. In 6.25 ms samples, contact spans about 1.329–1.373 s of start time with centered hits concentrated near 1.35 s. A slightly shallower feed went into the net with the original gesture. Changing machine speed and azimuth yielded a centered first drill. A separate test at 24 m/s, 46° elevation and 2.3° azimuth produced an upward return around 22.6° landing about 6.26 m beyond the net. The drive tests include both racket sides. The tests check that a change in brush can shift landing, without assigning a named shot.

The same commands on the same ticks reproduce the same state across 30, 60 and 144 Hz rendering schedules. A Chrome run uses real pointer-lock mouse events with a controlled frame clock. Browser runs can differ by a physics tick due to event delivery phase. Replaying each recorded tape reproduced that run's result, including after JSON export and reload. The fixed clock limits wall-time catch-up to 100 ms after a stall. This deliberately avoids a long burst of invisible play.

For the next human session, keep the same mouse and sensitivity. Try ten stationary high lifts at half speed, ten at normal speed and ten with the guide hidden. Record centered hits, frame clips, misses, landing dispersion and whether preparation feels late. Repeat after moving the base backward 20 cm. Check whether deliberate brushing changes the angle predictably. If these tests fail, prioritize control mapping and depth perception before adding shot types.
