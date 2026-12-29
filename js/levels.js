/**
 * G0403: Newton Ball - Single-Screen 2D Physics Arena Level Definitions
 * Coordinates live in the virtual 1280x720 arena (inside walls: x=28..1252, y=28..692).
 */
(function (global) {
  "use strict";

  const ARENA_LEVELS = [
    {
      id: 1,
      name: "Kinetic Launchpad",
      subtitle: "Step 1: Shatter the Crystal using the launch ramp. Step 2: Bank momentum over the divider to clear the Core.",
      parShots: 2,
      maxShots: 6,
      gravity: 740,
      airDrag: 0.032,
      accent: "#38bdf8",
      launchZone: { x: 165, y: 525, radius: 74 },
      target: { x: 1070, y: 382, r: 30 },
      targets: [
        { x: 595, y: 405, r: 26, kind: "crystal", points: 250 },
        { x: 1070, y: 382, r: 30, kind: "core", points: 500 },
      ],
      platforms: [
        { x: 165, y: 632, w: 224, h: 24, style: "steel" }, // Launch deck
        { x: 470, y: 565, w: 220, h: 22, angle: -18, style: "ramp", restitution: 0.86 }, // Step 1 momentum ramp
        { x: 765, y: 540, w: 34, h: 260, style: "pillar", restitution: 0.82 }, // Static divider obstacle
        { x: 1070, y: 452, w: 220, h: 26, style: "steel" }, // Step 2 target deck
        { x: 1070, y: 575, w: 150, h: 22, style: "pillar" }, // Target deck support
      ],
      bumpers: [
        { x: 765, y: 270, r: 26, restitution: 1.18, kick: 200, color: "amber", points: 150 },
      ],
      relays: [],
      hintLaunch: { x: 55, y: 608 },
    },
    {
      id: 2,
      name: "Ricochet Bay",
      subtitle: "Time the moving hazard gate, bank off the ceiling deflector, and clear both dual targets!",
      parShots: 2,
      maxShots: 6,
      gravity: 760,
      airDrag: 0.032,
      accent: "#f59e0b",
      launchZone: { x: 162, y: 525, radius: 74 },
      target: { x: 1065, y: 482, r: 30 },
      targets: [
        { x: 815, y: 245, r: 23, kind: "crystal", points: 300 },
        { x: 1065, y: 482, r: 30, kind: "core", points: 550 },
      ],
      platforms: [
        { x: 162, y: 632, w: 220, h: 24, style: "steel" }, // Launch deck
        { x: 430, y: 525, w: 170, h: 22, angle: -24, style: "ramp", restitution: 0.86 }, // Lower launch ramp
        { x: 600, y: 515, w: 38, h: 350, style: "pillar", restitution: 0.8 }, // Static armored divider
        { x: 660, y: 122, w: 270, h: 22, angle: 16, style: "ramp", restitution: 0.88 }, // Ceiling deflector
        {
          x: 910,
          y: 380,
          w: 28,
          h: 138,
          style: "gate",
          restitution: 0.88,
          motion: { axis: "y", amp: 96, speed: 1.85, phase: 0.4 },
        }, // Dynamic oscillating hazard gate
        { x: 1065, y: 548, w: 228, h: 26, style: "steel" }, // Target deck
        { x: 1110, y: 268, w: 165, h: 20, angle: 30, style: "ramp", restitution: 0.86 }, // Corner bank ramp
      ],
      bumpers: [
        { x: 425, y: 278, r: 25, restitution: 1.2, kick: 210, color: "cyan", points: 140 },
        { x: 755, y: 410, r: 22, restitution: 1.18, kick: 195, color: "amber", points: 160 },
        { x: 960, y: 185, r: 23, restitution: 1.2, kick: 200, color: "amber", points: 180 },
      ],
      relays: [],
      hintLaunch: { x: 62, y: 618 },
    },
    {
      id: 3,
      name: "Newton Relay",
      subtitle: "Strike the suspended Newton spheres to transfer momentum straight into the Core!",
      parShots: 1,
      maxShots: 5,
      gravity: 740,
      airDrag: 0.032,
      accent: "#10b981",
      launchZone: { x: 162, y: 365, radius: 74 },
      target: { x: 860, y: 345, r: 30 },
      platforms: [
        { x: 162, y: 472, w: 202, h: 24, style: "steel" },
        { x: 690, y: 158, w: 260, h: 20, style: "steel" }, // Overhead relay beam
        { x: 560, y: 590, w: 350, h: 22, angle: -9, style: "ramp", restitution: 0.84 },
        { x: 960, y: 495, w: 240, h: 26, style: "steel" },
      ],
      bumpers: [
        { x: 390, y: 220, r: 24, restitution: 1.16, kick: 190, color: "amber", points: 150 },
        { x: 1120, y: 230, r: 24, restitution: 1.16, kick: 190, color: "cyan", points: 150 },
      ],
      relays: [
        { x: 648, y: 365, r: 21, cableLen: 197 },
        { x: 690, y: 365, r: 21, cableLen: 197 },
        { x: 732, y: 365, r: 21, cableLen: 197 },
      ],
      hintLaunch: { x: 51, y: 397 },
    },
    {
      id: 4,
      name: "Bumper Cascade",
      subtitle: "Time the moving gate and chain elastic bumpers into the target alcove.",
      parShots: 1,
      maxShots: 6,
      gravity: 760,
      airDrag: 0.032,
      accent: "#38bdf8",
      launchZone: { x: 158, y: 530, radius: 74 },
      target: { x: 1085, y: 505, r: 30 },
      targets: [
        { x: 1085, y: 505, r: 30, kind: "core", points: 500 },
        { x: 965, y: 350, r: 22, kind: "crystal", points: 250 },
      ],
      platforms: [
        { x: 158, y: 632, w: 210, h: 24, style: "steel" },
        {
          x: 635,
          y: 360,
          w: 28,
          h: 176,
          style: "gate",
          restitution: 0.86,
          motion: { axis: "y", amp: 135, speed: 1.65, phase: 0 },
        },
        { x: 395, y: 570, w: 170, h: 20, angle: -22, style: "ramp", restitution: 0.86 },
        { x: 1080, y: 175, w: 210, h: 22, angle: 34, style: "ramp", restitution: 0.88 },
        { x: 1085, y: 572, w: 210, h: 26, style: "steel" },
      ],
      bumpers: [
        { x: 445, y: 278, r: 26, restitution: 1.2, kick: 210, color: "amber", points: 150 },
        { x: 825, y: 228, r: 28, restitution: 1.22, kick: 220, color: "cyan", points: 180 },
        { x: 845, y: 515, r: 24, restitution: 1.18, kick: 200, color: "amber", points: 140 },
      ],
      relays: [],
      hintLaunch: { x: 34, y: 620 },
    },
    {
      id: 5,
      name: "Grand Kinetic Vault",
      subtitle: "Thread past the oscillating shield, bank off the ramps, and breach the vault core!",
      parShots: 2,
      maxShots: 6,
      gravity: 750,
      airDrag: 0.03,
      accent: "#f59e0b",
      launchZone: { x: 155, y: 315, radius: 74 },
      target: { x: 1095, y: 360, r: 30 },
      targets: [
        { x: 1095, y: 360, r: 30, kind: "armored", hp: 2, points: 700 },
        { x: 765, y: 365, r: 22, kind: "crystal", points: 250 },
      ],
      platforms: [
        { x: 155, y: 418, w: 196, h: 24, style: "steel" },
        { x: 375, y: 572, w: 255, h: 22, angle: -22, style: "ramp", restitution: 0.88 },
        {
          x: 645,
          y: 215,
          w: 185,
          h: 22,
          style: "gate",
          restitution: 0.86,
          motion: { axis: "x", amp: 110, speed: 1.75, phase: 0.7 },
        },
        { x: 650, y: 562, w: 36, h: 260, style: "pillar", restitution: 0.8 },
        { x: 915, y: 148, w: 190, h: 18, style: "steel" }, // Overhead relay beam
        { x: 1095, y: 428, w: 196, h: 26, style: "steel" },
      ],
      bumpers: [
        { x: 495, y: 325, r: 24, restitution: 1.2, kick: 210, color: "cyan", points: 150 },
        { x: 855, y: 515, r: 26, restitution: 1.2, kick: 215, color: "amber", points: 180 },
        { x: 1110, y: 188, r: 24, restitution: 1.18, kick: 200, color: "amber", points: 160 },
      ],
      relays: [
        { x: 894, y: 332, r: 20, cableLen: 175 },
        { x: 934, y: 332, r: 20, cableLen: 175 },
      ],
      hintLaunch: { x: 4, y: 360 },
    },
  ];

  global.ARENA_LEVELS = ARENA_LEVELS;
})(window);
