# Komboloi — Human Error Prevention System (HEPS)

**Status:** Working browser prototype, v0.4 (24 December 2026)  
**Origin:** Created collaboratively with ChatGPT.

> While the machines compile, man contemplates.

## Purpose

A playful statement about the changing role of human beings in AI-assisted software development. Provide a digital version of a traditional Greek komboloi to occupy the developer's hands while Codex implements the specification. The joke is that keeping hands off the keyboard prevents human error. It is not a real risk mitigation or security mechanism.

## Design

- Web-based, skeuomorphic and inspired by a traditional physical komboloi.
- Simulated polished amber, olive wood and onyx beads, a braided cord and a warm wooden surface.
- Slide or flick beads by mouse or touch; momentum, friction, gravity and collision response. The mouse wheel and trackpad move the whole group of beads along the cord in either direction, without page scrolling while the pointer is over the wooden desk. Keyboard controls are optional for accessibility.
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

Use the Beads slider to change the number of beads in real time. Scroll up or down over the desk to move the beads. If your browser requires an initial gesture to enable sound, click anywhere on the desk first. Browser zoom gestures (Ctrl/Command + wheel) are not intercepted.


## Verification and limitations

Local browser checks demonstrated dragging and sliding beads, changing materials, and toggling sound. JavaScript syntax validation passed. The sound sample was decoded, trimmed and level-adjusted; it was not independently auditioned.

Version 0.2 adds bidirectional wheel input, bounded momentum, normalized pixel/line/page deltas and accumulation for fine trackpad scrolls. A browser preview demonstrated wheel-induced bead movement, and automated interaction tests passed. Run `node tests/wheel.test.cjs` from this project directory to repeat those tests. The audio cue is triggered by accumulated wheel movement; audible playback still awaits an actual listening check.

Version 0.3 makes quick flicks more responsive through a stronger drag spring and measured pointer-release velocity, bounded at 1,700 simulation units/s instead of 1,100. Holding the bead or cancelling the drag does not launch a stale flick. Separate generated collision samples map to the three materials; sound gain varies with impact strength. The original amber sample was re-levelled to eliminate clipping; the olive and onyx samples were trimmed and levelled. All files decode, exhibit distinct transients and have unclipped peaks. Tests verify material routing, mute, gain and flick behavior; local browser interaction was exercised. The samples have not been independently listened to, so their resemblance to real materials remains to be judged by a listener.

Version 0.4 adds an accessible, brass-styled range control to add or remove beads while retaining remaining bead objects and velocities. Beads are spaced and repositioned within the existing cord length when necessary. The chosen 7–25 range reserves free cord for sliding; 19 is the default. Local browser checks showed both endpoints and Reset at the maximum. Automated checks passed for count, readout, count bounds, retention of existing beads and momentum, spacing, repeated changes while moving, and count persistence on Reset.

The simulation uses a constrained 2D loop with a swinging knot rather than a fully flexible cord or accurate 3D bead dynamics. Physical realism and touch feel remain to be tested on a phone.

## Possible next steps

- Test on real touch devices.
- Refine bead appearances, click response and cord motion; consider a flexible-cord model if it improves the experience.
- Preserve the original scope: no unnecessary features, no dependency-heavy framework.
- Decide whether to choose an open-source license. No license has been selected yet.
