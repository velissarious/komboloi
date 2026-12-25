# Komboloi — Human Error Prevention System (HEPS)

**Status:** Private development prototype, v0.9-dev (25 December 2026)  
**Origin:** Created collaboratively with ChatGPT.

> While the machines compile, man contemplates.

## Purpose

A playful statement about the changing role of human beings in AI-assisted software development. Provide a digital version of a traditional Greek komboloi to occupy the developer's hands while Codex implements the specification. The joke is that keeping hands off the keyboard prevents human error. It is not a real risk mitigation or security mechanism.

## Design

- Web-based, skeuomorphic and inspired by a traditional physical komboloi.
- Simulated polished amber, olive wood and onyx beads, a braided cord and a warm wooden surface.
- Slide or flick beads by mouse or touch; momentum, friction, gravity and collision response. Grab the knot, tassel or exposed cord and move around the centre of the loop to rotate the strand freely in either direction. The mouse wheel and trackpad rotate the whole strand; holding the middle mouse button while scrolling switches to moving the beads along the cord. Page scrolling and middle-click autoscroll are suppressed over the wooden desk. Keyboard controls are optional for accessibility.
- A skeuomorphic bead-count slider permits 7–25 beads, default 19; changing count retains the remaining beads and their motion, and Reset preserves the selected count.
- Material-specific collision samples for amber, olive wood and onyx; impact-dependent loudness, optional sound toggle, and reset.
- Minimalism: no accounts in the application, telemetry, gamification, achievements, productivity metrics, package manager or external runtime dependencies.

## Implemented prototype

The `docs/` directory is a complete static version of the current prototype. It contains original HTML, CSS, JavaScript and three generated sound-effect WAVs. The website is ready for static hosting via GitHub Pages.

To run locally from this project's folder, with Python installed:

```sh
python3 -m http.server 8000 --directory docs
```

Open <http://localhost:8000>. Any ordinary static web server can serve the files. There is no build step.

Use the Beads slider to change the number of beads in real time. Scroll up or down over the desk to turn the whole komboloi. Hold the middle mouse button while scrolling to slide the beads instead. Drag the knot around the centre of the loop to flip it through a full 360°, with momentum after a quick release. Use Q/E when the canvas has keyboard focus to rotate in either direction; Home or Reset returns the loop upright. If your browser requires an initial gesture to enable sound, click anywhere on the desk first. Browser zoom gestures (Ctrl/Command + wheel) are not intercepted.


## Verification and limitations

Local browser checks demonstrated dragging and sliding beads, changing materials, and toggling sound. JavaScript syntax validation passed. The sound sample was decoded, trimmed and level-adjusted; it was not independently auditioned.

Version 0.2 adds bidirectional wheel input, bounded momentum, normalized pixel/line/page deltas and accumulation for fine trackpad scrolls. A browser preview demonstrated wheel-induced bead movement, and automated interaction tests passed. Run `node tests/wheel.test.cjs` from this project directory to repeat those tests. The audio cue is triggered by accumulated wheel movement; audible playback still awaits an actual listening check.

Version 0.3 makes quick flicks more responsive through a stronger drag spring and measured pointer-release velocity, bounded at 1,700 simulation units/s instead of 1,100. Holding the bead or cancelling the drag does not launch a stale flick. Separate generated collision samples map to the three materials; sound gain varies with impact strength. The original amber sample was re-levelled to eliminate clipping; the olive and onyx samples were trimmed and levelled. All files decode, exhibit distinct transients and have unclipped peaks. Tests verify material routing, mute, gain and flick behavior; local browser interaction was exercised. The samples have not been independently listened to, so their resemblance to real materials remains to be judged by a listener.

Version 0.4 adds an accessible, brass-styled range control to add or remove beads while retaining remaining bead objects and velocities. Beads are spaced and repositioned within the existing cord length when necessary. The chosen 7–25 range reserves free cord for sliding; 19 is the default. Local browser checks showed both endpoints and Reset at the maximum. Automated checks passed for count, readout, count bounds, retention of existing beads and momentum, spacing, repeated changes while moving, and count persistence on Reset.

Version 0.5-dev removes the old upright restoring spring and angular clamp. Gravity now follows the orientation of the freely rotating loop, and stronger gravity with lower damping makes beads slide faster under their own weight. The unmodified wheel rotates the strand with momentum; discrete mouse-wheel detents are blended over successive physics steps to avoid abrupt angle changes. Holding the middle button preserves the former bead-sliding wheel behavior. The existing interaction tests and new rotation, touch-event, momentum, gravity, frame-bound and stress tests pass in the mocked runtime. A real Chromium test could not run in the development environment; physical feel and layout on a phone still need to be verified before release.

Version 0.6-dev adds a damped, length-preserving cord-deformation model driven by gravity and the bead distribution. The freely rotating loop also settles gently according to the actual distribution of bead, knot and cord weight; it no longer assumes a fixed upright resting angle. Deliberate wheel input and a held grip have priority. An optional virtual fingertip pinches the loop between two bead groups without adding any onscreen controls. Right-click near the cord to place it; right-click again or press Escape to release. On a touchscreen, keep the first finger on the loop or a bead and touch the cord with a second finger to hold it temporarily. In v0.6 the finger acted as a material-coordinate stop. F toggles a grip near the selected bead for keyboard users. Reset or changing bead count releases the grip. Beads cannot cross the grip, so a group can be held back while the other moves during a flip. This is a flexible 2D loop approximation, not a full rope solver or accurate 3D dynamics. These changes were developed privately before the v0.8 release.

Version 0.7-dev experiments with a true stationary grip: placing the finger enters a separate articulated 2D closed-rope model with 48 segments, fixed-length constraints, gravity, independently moving branches, and spatial impacts between the two held groups. Normal ungripped operation continues to use the v0.6 loop.

- **Mouse:** Right-click near the cord to pinch it. Drag the visible finger upward to lift the grip, then grab and flick a free portion of the cord around the grip. Ordinary scrolling kicks the branch containing the selected bead; middle-button scrolling slides the beads. Right-click again or Escape releases the grip.
- **Touch:** While the first touch holds the knot or a bead, place the second touch on the cord. This becomes the stationary grip. Move the grip upward if needed, flick a free branch with the first touch, and repeat while the grip remains held. Lifting the grip finger returns to the ordinary loop.
- The held grip maintains two bead groups; they can swing on opposite sides and produce the existing material-specific clack on approaching spatial contact. The prototype is a 2D particle-and-constraint model, not a fully accurate rope or hand simulation. Releasing the grip restores the ordinary loop shape approximately, so that transition can look abrupt. The automated tests verify a stationary grip, lifting one branch while the other hangs, cross-branch impact detection and two-touch capture. Real browser and phone playtesting of repeated tricks is still pending.

Version 0.8 makes the two interaction styles explicit with one mode selector. **Classic** is the default: the semi-rigid v0.6 loop, including the sliding fingertip stop, individual bead flicks and ordinary rotation. **Simulation** enables the articulated v0.7 rope when a finger grips the cord. The ungripped loop still rotates normally. Simulation expands the wooden desk and independently fits a square swing envelope based on the actual loop perimeter plus tassel clearance. The cord length, bead dimensions and count range remain identical; the projected beads are smaller, especially on narrow phones. Drag the grip near the centre of the desk for the greatest swing clearance. A grip near an edge can still encounter the boundary. Changing modes releases the grip and ends active gestures, but retains bead positions, count, material and sound preference. Reset stays in the selected mode. Automated tests exercise both mode buttons, Classic two-touch handling, setting and capture preservation, full swing clearance at desktop and phone viewport dimensions, and a complete guided revolution around a central grip with no wall contacts. Actual browser rendering and freehand trick feel still require playtesting. Both modes are included in the v0.8 release; Simulation remains an experimental 2D interaction model.

Version 0.9-dev makes Simulation a continuously running closed-rope physics sandbox. The cord falls under gravity and settles at the lower edge of the wooden tray when not held; releasing any grip leaves the remaining grips in place, rather than snapping the rope back to the semi-rigid loop. The length-preserving particle model supports multiple independent grip points and spatial contacts between beads anywhere along the cord, including on the floor. Cord constraints limit how far apart the grips can move.

- **Touch / Simulation:** Touch near any part of the cord or its beads to pick it up. Additional fingers can grip exposed cord independently; touching directly on a bead while holding the rope can slide that bead. Lift a finger to release only its own grip; lift all fingers to drop the loop. A generous screen-space pickup radius helps when zoomed out. Real touch grips do not draw a fake fingertip.
- **Mouse / Simulation:** The left button picks up and moves the rope; release it to drop. Right-click near the cord to toggle a persistent virtual fingertip. Drag that finger to move the suspension point, or drag a bead/section of exposed cord with the left button. Scroll to swing, middle-button scroll to slide. F toggles a virtual grip for keyboard users, Escape releases all holds, and Reset returns the rope to its initial shape before it falls again.
- **Classic:** Keeps the semi-rigid strand, scrolling behaviour, and desktop right-click finger. Two-finger touch handling has a larger hit tolerance and no fake fingertip for the actual second finger. When the main finger is lifted, a new finger can manipulate the beads without dropping the remaining stop.
- Verification: the regression suite checks Classic touch tolerance and replacement touches, independent three-finger grips and release, bead sliding while suspended, free fall and floor settling at the default and maximum count, spatial contacts without a grip, retained cord length, a full guided 360-degree swing without wall contact, desktop virtual grip, mode switching and pointer capture cleanup. Actual browser rendering and phone performance have not been independently tested for this version.
- Current limitations: This is still a 2D approximate particle-and-constraint model, not a fully accurate 3D hand or collision simulation. Grips are snapped to nearby material coordinates; in a very tightly packed section, a grip can pin the rope without creating a bead barrier if no feasible gap fits. Near-overlap and cord stretching can occur temporarily during extreme gestures. Individual touch targets and responsiveness must be verified on a real phone.

## Possible next steps

- Test on real touch devices.
- Refine bead appearances, click response and cord motion; consider a flexible-cord model if it improves the experience.
- Preserve the original scope: no unnecessary features, no dependency-heavy framework.
- Decide whether to choose an open-source license. No license has been selected yet.
