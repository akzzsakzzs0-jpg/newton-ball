/**
 * G0403: Newton Ball - Core Game Logic, Renderer, Levels & UI Controller
 */
(function (global) {
  "use strict";

  const LEVELS = [
    {
      id: 1,
      name: "First Transfer",
      ballCount: 5,
      requiredPull: 1,
      targetAngleDeg: 40,
      toleranceDeg: 9,
      hitsNeeded: 2,
      maxShots: 5,
      gravity: 9.81,
      restitution: 0.998,
      damping: 0.0012,
      targetSide: "right",
      hint: "Drag 1 left ball back and release to hit 40° on the right.",
    },
    {
      id: 2,
      name: "Twin Pulse",
      ballCount: 5,
      requiredPull: 2,
      targetAngleDeg: 44,
      toleranceDeg: 9,
      hitsNeeded: 2,
      maxShots: 5,
      gravity: 9.81,
      restitution: 0.998,
      damping: 0.0012,
      targetSide: "right",
      hint: "Pull 2 left balls together and hit the 44° zone.",
    },
    {
      id: 3,
      name: "High Arc",
      ballCount: 5,
      requiredPull: 1,
      targetAngleDeg: 56,
      toleranceDeg: 8,
      hitsNeeded: 3,
      maxShots: 6,
      gravity: 9.81,
      restitution: 0.998,
      damping: 0.0015,
      targetSide: "right",
      hint: "Swing higher! Hit 56° with 1 ball for clean transfer.",
    },
    {
      id: 4,
      name: "Triple Wave",
      ballCount: 6,
      requiredPull: 3,
      targetAngleDeg: 42,
      toleranceDeg: 9,
      hitsNeeded: 2,
      maxShots: 5,
      gravity: 9.81,
      restitution: 0.998,
      damping: 0.0012,
      targetSide: "right",
      hint: "Grab the 3rd ball from the left to lift 3 balls together.",
    },
    {
      id: 5,
      name: "Lunar Lab",
      ballCount: 5,
      requiredPull: 2,
      targetAngleDeg: 50,
      toleranceDeg: 8,
      hitsNeeded: 3,
      maxShots: 6,
      gravity: 3.2,
      restitution: 0.998,
      damping: 0.001,
      targetSide: "left",
      hint: "Low gravity! Pull 2 RIGHT balls to hit 50° on the LEFT.",
    },
    {
      id: 6,
      name: "Grand Resonance",
      ballCount: 7,
      requiredPull: 2,
      targetAngleDeg: 48,
      toleranceDeg: 7,
      hitsNeeded: 3,
      maxShots: 6,
      gravity: 9.81,
      restitution: 0.985,
      damping: 0.006,
      targetSide: "right",
      hint: "Slight air drag! Pull slightly past 48° to reach the zone.",
    },
  ];

  const RAD_TO_DEG = 180 / Math.PI;
  const DEG_TO_RAD = Math.PI / 180;

  class NewtonGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");

      this.sound = new global.NewtonAssets.SoundEngine();
      this.images = global.NewtonAssets.preloadImages();

      this.physics = new global.NewtonPhysics({
        ballCount: 5,
        onCollision: (ev) => this._handleCollision(ev),
      });

      // State
      this.mode = "challenge"; // "challenge" | "sandbox"
      this.started = false;
      this.levelIndex = 0;
      this.score = 0;
      this.combo = 0;
      this.bestScore = this._loadBestScore();
      this.hits = 0;
      this.shotsLeft = 0;
      this.lastPeakAngleDeg = null;
      this.peakFade = 0;

      // Active shot tracking
      this.activeShot = null;

      // Visual FX
      this.particles = [];
      this.shockwaves = [];
      this.toastTimer = null;
      this.pulseClock = 0;
      this.pointerPos = { x: 0, y: 0 };
      this.hoveredBall = -1;

      // Cached DOM
      this.dom = {
        btnChallenge: document.getElementById("btn-mode-challenge"),
        btnSandbox: document.getElementById("btn-mode-sandbox"),
        btnMute: document.getElementById("btn-mute"),
        btnReset: document.getElementById("btn-reset"),
        hudChallenge: document.getElementById("hud-challenge"),
        hudSandbox: document.getElementById("hud-sandbox"),
        hudLevel: document.getElementById("hud-level"),
        hudScore: document.getElementById("hud-score"),
        hudCombo: document.getElementById("hud-combo"),
        hudHits: document.getElementById("hud-hits"),
        hudShots: document.getElementById("hud-shots"),
        hudCollisions: document.getElementById("hud-collisions"),
        hudConservation: document.getElementById("hud-conservation"),
        barKe: document.getElementById("bar-ke"),
        barPe: document.getElementById("bar-pe"),
        valKe: document.getElementById("val-ke"),
        valPe: document.getElementById("val-pe"),
        objectivePill: document.getElementById("objective-pill"),
        objectiveText: document.getElementById("objective-text"),
        toast: document.getElementById("toast"),
        overlayStart: document.getElementById("overlay-start"),
        btnStartGame: document.getElementById("btn-start-game"),
        btnStartSandbox: document.getElementById("btn-start-sandbox"),
        overlayResult: document.getElementById("overlay-result"),
        resultTag: document.getElementById("result-tag"),
        resultTitle: document.getElementById("result-title"),
        resultText: document.getElementById("result-text"),
        resultStat1Label: document.getElementById("result-stat-1-label"),
        resultStat1Val: document.getElementById("result-stat-1-val"),
        resultStat2Label: document.getElementById("result-stat-2-label"),
        resultStat2Val: document.getElementById("result-stat-2-val"),
        resultStat3Label: document.getElementById("result-stat-3-label"),
        resultStat3Val: document.getElementById("result-stat-3-val"),
        btnResultPrimary: document.getElementById("btn-result-primary"),
        btnResultSecondary: document.getElementById("btn-result-secondary"),
        btnPull1: document.getElementById("btn-pull-1"),
        btnPull2: document.getElementById("btn-pull-2"),
        btnPull3: document.getElementById("btn-pull-3"),
        btnStop: document.getElementById("btn-stop"),
        sliderBallsWrap: document.getElementById("wrap-balls"),
        sliderGravityWrap: document.getElementById("wrap-gravity"),
        sliderRestitutionWrap: document.getElementById("wrap-restitution"),
        sliderDampingWrap: document.getElementById("wrap-damping"),
        sliderBalls: document.getElementById("slider-balls"),
        sliderGravity: document.getElementById("slider-gravity"),
        sliderRestitution: document.getElementById("slider-restitution"),
        sliderDamping: document.getElementById("slider-damping"),
        valBalls: document.getElementById("val-balls"),
        valGravity: document.getElementById("val-gravity"),
        valRestitution: document.getElementById("val-restitution"),
        valDamping: document.getElementById("val-damping"),
      };

      this.width = 960;
      this.height = 500;
      this.dpr = 1;
      this.lastFrameTime = 0;

      this._bindEvents();
      this._resizeCanvas();
      this._updateControlLocks();
      this._syncSlidersFromPhysics();

      // Alive background motion behind the welcome card
      this.physics.pullBalls(1, 34, "left");
      this._updateHUD();
      this._loop(performance.now());
    }

    _loadBestScore() {
      try {
        return Number(localStorage.getItem("g0403_newton_ball_best") || "0");
      } catch {
        return 0;
      }
    }

    _saveBestScore(val) {
      if (val <= this.bestScore) return;
      this.bestScore = val;
      try {
        localStorage.setItem("g0403_newton_ball_best", String(val));
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }

    _bindEvents() {
      window.addEventListener("resize", () => this._resizeCanvas());

      // Mode buttons
      this.dom.btnChallenge.addEventListener("click", () => {
        this.sound.unlock();
        this.setMode("challenge");
      });
      this.dom.btnSandbox.addEventListener("click", () => {
        this.sound.unlock();
        this.setMode("sandbox");
      });

      // Header actions
      this.dom.btnMute.addEventListener("click", () => {
        this.sound.unlock();
        const muted = this.sound.toggleMute();
        this.dom.btnMute.textContent = muted ? "Sound: Off" : "Sound: On";
        this.dom.btnMute.classList.toggle("muted", muted);
      });

      this.dom.btnReset.addEventListener("click", () => {
        this.sound.unlock();
        if (this.mode === "challenge") {
          this.loadLevel(this.levelIndex);
        } else {
          this.physics.reset();
          this.lastPeakAngleDeg = null;
          this._showToast("Cradle reset", "cyan");
        }
      });

      // Welcome overlay buttons
      this.dom.btnStartGame.addEventListener("click", () => {
        this.sound.unlock();
        this.started = true;
        this.dom.overlayStart.classList.add("hidden");
        this.mode = "challenge";
        this.score = 0;
        this.combo = 0;
        this.loadLevel(0);
      });

      this.dom.btnStartSandbox.addEventListener("click", () => {
        this.sound.unlock();
        this.started = true;
        this.dom.overlayStart.classList.add("hidden");
        this.setMode("sandbox");
        this.physics.pullBalls(1, 44, "left");
      });

      // Quick pull buttons
      const triggerQuickPull = (count) => {
        this.sound.unlock();
        if (!this.started) {
          this.started = true;
          this.dom.overlayStart.classList.add("hidden");
        }
        const level = LEVELS[this.levelIndex];
        const side = this.mode === "challenge" && level.targetSide === "left" ? "right" : "left";
        const angle = this.mode === "challenge" ? level.targetAngleDeg : 46;
        const safeCount = Math.min(count, this.physics.ballCount - 1);
        this.physics.pullBalls(safeCount, angle, side);
        if (this.mode === "challenge" && this.dom.overlayResult.classList.contains("hidden")) {
          this._beginShot(safeCount, side, angle);
        }
      };

      this.dom.btnPull1.addEventListener("click", () => triggerQuickPull(1));
      this.dom.btnPull2.addEventListener("click", () => triggerQuickPull(2));
      this.dom.btnPull3.addEventListener("click", () => triggerQuickPull(3));
      this.dom.btnStop.addEventListener("click", () => {
        this.sound.unlock();
        this.physics.reset();
        this.activeShot = null;
        this.lastPeakAngleDeg = null;
      });

      // Sliders
      this.dom.sliderBalls.addEventListener("input", (e) => {
        if (this.mode !== "sandbox") return;
        const val = Number(e.target.value);
        this.physics.setBallCount(val);
        this._computeLayout();
        this.dom.valBalls.textContent = String(val);
      });

      this.dom.sliderGravity.addEventListener("input", (e) => {
        if (this.mode !== "sandbox") return;
        const val = Number(e.target.value);
        this.physics.gravity = val;
        this.dom.valGravity.textContent = `${val.toFixed(1)}`;
      });

      this.dom.sliderRestitution.addEventListener("input", (e) => {
        if (this.mode !== "sandbox") return;
        const val = Number(e.target.value);
        this.physics.restitution = val;
        this.dom.valRestitution.textContent = val.toFixed(3);
      });

      this.dom.sliderDamping.addEventListener("input", (e) => {
        if (this.mode !== "sandbox") return;
        const val = Number(e.target.value);
        this.physics.damping = val;
        this.dom.valDamping.textContent = val.toFixed(4);
      });

      // Canvas pointer events
      this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
      this.canvas.addEventListener("pointermove", (e) => this._onPointerMove(e));
      window.addEventListener("pointerup", () => this._onPointerUp());
      this.canvas.addEventListener("pointercancel", () => this._onPointerUp());

      // Keyboard shortcuts
      window.addEventListener("keydown", (e) => {
        if (e.target && e.target.tagName === "INPUT") return;
        const key = e.key.toLowerCase();
        if (key === "1") triggerQuickPull(1);
        else if (key === "2") triggerQuickPull(2);
        else if (key === "3") triggerQuickPull(3);
        else if (key === " ") {
          e.preventDefault();
          this.physics.reset();
          this.activeShot = null;
        } else if (key === "r") {
          if (this.mode === "challenge") this.loadLevel(this.levelIndex);
          else this.physics.reset();
        } else if (key === "m") {
          this.dom.btnMute.click();
        }
      });
    }

    setMode(newMode) {
      this.mode = newMode;
      this.activeShot = null;
      this.dom.overlayResult.classList.add("hidden");
      this.dom.btnChallenge.classList.toggle("active", newMode === "challenge");
      this.dom.btnSandbox.classList.toggle("active", newMode === "sandbox");
      this.dom.hudChallenge.classList.toggle("hidden", newMode !== "challenge");
      this.dom.hudSandbox.classList.toggle("hidden", newMode !== "sandbox");
      this.dom.objectivePill.classList.toggle("hidden", newMode !== "challenge");
      this._updateControlLocks();

      if (newMode === "challenge") {
        this.loadLevel(this.levelIndex);
      } else {
        this._showToast("Sandbox Mode — experiment freely!", "cyan");
        this._syncSlidersFromPhysics();
      }
      this._updateHUD();
    }

    _updateControlLocks() {
      const locked = this.mode === "challenge";
      [
        this.dom.sliderBallsWrap,
        this.dom.sliderGravityWrap,
        this.dom.sliderRestitutionWrap,
        this.dom.sliderDampingWrap,
      ].forEach((el) => el.classList.toggle("disabled", locked));
    }

    _syncSlidersFromPhysics() {
      this.dom.sliderBalls.value = String(this.physics.ballCount);
      this.dom.valBalls.textContent = String(this.physics.ballCount);
      this.dom.sliderGravity.value = String(this.physics.gravity);
      this.dom.valGravity.textContent = this.physics.gravity.toFixed(1);
      this.dom.sliderRestitution.value = String(this.physics.restitution);
      this.dom.valRestitution.textContent = this.physics.restitution.toFixed(3);
      this.dom.sliderDamping.value = String(this.physics.damping);
      this.dom.valDamping.textContent = this.physics.damping.toFixed(4);
    }

    loadLevel(index) {
      this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
      const level = LEVELS[this.levelIndex];

      this.hits = 0;
      this.shotsLeft = level.maxShots;
      this.activeShot = null;
      this.lastPeakAngleDeg = null;
      this.peakFade = 0;
      this.dom.overlayResult.classList.add("hidden");

      this.physics.gravity = level.gravity;
      this.physics.restitution = level.restitution;
      this.physics.damping = level.damping;
      this.physics.setBallCount(level.ballCount);
      this.physics.reset();
      this._computeLayout();
      this._syncSlidersFromPhysics();

      this.dom.objectiveText.textContent = `L${level.id} ${level.name}: ${level.hint}`;
      this._updateHUD();
      this._showToast(`Level ${level.id}: ${level.name}`, "amber");
    }

    _resizeCanvas() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.width = Math.max(320, rect.width);
      this.height = Math.max(260, rect.height);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this._computeLayout();
    }

    _computeLayout() {
      const ballCount = this.physics.ballCount;
      const maxSpanWidth = this.width * 0.44;
      const radiusByWidth = maxSpanWidth / Math.max(1, ballCount * 2);
      const radiusByHeight = this.height * 0.064;
      const ballRadius = Math.max(15, Math.min(31, Math.min(radiusByWidth, radiusByHeight)));

      const ropeLength = Math.max(125, Math.min(this.height * 0.52, 290));
      const centerX = this.width * 0.5;
      const pivotY = Math.max(66, (this.height - (ropeLength + ballRadius * 2.4)) * 0.46);

      this.physics.setLayout(centerX, pivotY, ropeLength, ballRadius);
    }

    _getCanvasPointer(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    }

    _findBallAt(x, y) {
      let best = -1;
      let bestDist = this.physics.ballRadius * 1.45;
      for (let i = 0; i < this.physics.balls.length; i++) {
        const b = this.physics.balls[i];
        const d = Math.hypot(x - b.x, y - b.y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    _onPointerDown(e) {
      this.sound.unlock();
      if (!this.started || !this.dom.overlayResult.classList.contains("hidden")) return;

      const pos = this._getCanvasPointer(e);
      this.pointerPos = pos;
      const idx = this._findBallAt(pos.x, pos.y);
      if (idx === -1) return;

      // Starting a new drag cancels any pending unsettled shot evaluation cleanly
      this.activeShot = null;
      this.physics.startDrag(idx);
      this.canvas.classList.add("dragging");
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    }

    _onPointerMove(e) {
      const pos = this._getCanvasPointer(e);
      this.pointerPos = pos;

      if (this.physics.dragIndex >= 0) {
        this.physics.updateDrag(pos.x, pos.y);
      } else {
        this.hoveredBall = this._findBallAt(pos.x, pos.y);
      }
    }

    _onPointerUp() {
      if (this.physics.dragIndex < 0) return;

      const pulledCount = this.physics.getDraggedCount();
      const dragBall = this.physics.balls[this.physics.dragIndex];
      const angleDeg = Math.abs(dragBall.theta * RAD_TO_DEG);
      const side = dragBall.theta < 0 ? "left" : "right";

      this.physics.endDrag();
      this.canvas.classList.remove("dragging");

      if (this.mode === "challenge" && pulledCount > 0 && angleDeg >= 8) {
        this._beginShot(pulledCount, side, angleDeg);
      }
    }

    _beginShot(pulledCount, pullSide, releaseAngleDeg) {
      this.activeShot = {
        pulledCount,
        pullSide,
        targetSide: pullSide === "left" ? "right" : "left",
        releaseAngleDeg,
        elapsed: 0,
        sawCollision: false,
        maxOppositeAngleDeg: 0,
        oppositePeakReached: false,
        oppositeMovingCount: 0,
      };
    }

    _handleCollision(ev) {
      this.sound.playClack(ev.speed);

      if (this.activeShot) {
        this.activeShot.sawCollision = true;
      }

      // Sparks & shockwave scaled by impact speed
      const intensity = Math.max(0.2, Math.min(1, ev.speed / 360));
      this.shockwaves.push({
        x: ev.x,
        y: ev.y,
        r: this.physics.ballRadius * 0.25,
        maxR: this.physics.ballRadius * (1.2 + intensity * 1.1),
        alpha: 0.75 * intensity,
        color: intensity > 0.65 ? "#f59e0b" : "#38bdf8",
      });

      const sparkCount = Math.round(4 + intensity * 10);
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.6;
        const spd = 60 + Math.random() * 180 * intensity;
        this.particles.push({
          x: ev.x,
          y: ev.y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 35,
          life: 0.28 + Math.random() * 0.24,
          maxLife: 0.52,
          size: 1.5 + Math.random() * 2.3,
          color: i % 3 === 0 ? "#fde68a" : "#7dd3fc",
        });
      }
    }

    _spawnCelebration(x, y, color) {
      for (let i = 0; i < 24; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 220;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          life: 0.55 + Math.random() * 0.35,
          maxLife: 0.9,
          size: 2.2 + Math.random() * 3,
          color: i % 2 === 0 ? color : "#ffffff",
        });
      }
    }

    _evaluateShot(dt) {
      if (!this.activeShot || this.mode !== "challenge") return;
      const shot = this.activeShot;
      const level = LEVELS[this.levelIndex];
      shot.elapsed += dt;

      if (!shot.sawCollision && shot.elapsed < 1.8) return;

      // Measure how far the target side's balls swung
      const isRight = shot.targetSide === "right";
      let movingCount = 0;
      let peakDeg = 0;
      let outerOmega = 0;

      for (const b of this.physics.balls) {
        const deg = b.theta * RAD_TO_DEG;
        if (isRight && deg > 6) {
          movingCount += 1;
          if (deg > peakDeg) peakDeg = deg;
        } else if (!isRight && deg < -6) {
          movingCount += 1;
          if (-deg > peakDeg) peakDeg = -deg;
        }
      }

      const outerBall = isRight
        ? this.physics.balls[this.physics.balls.length - 1]
        : this.physics.balls[0];
      outerOmega = isRight ? outerBall.omega : -outerBall.omega;

      if (peakDeg > shot.maxOppositeAngleDeg) {
        shot.maxOppositeAngleDeg = peakDeg;
        shot.oppositeMovingCount = Math.max(shot.oppositeMovingCount, movingCount);
      }

      const turnedBack = shot.maxOppositeAngleDeg > 10 && outerOmega < -0.15;
      if (!turnedBack && shot.elapsed < 2.6) return;

      // Finalize evaluation
      this.activeShot = null;
      this.shotsLeft = Math.max(0, this.shotsLeft - 1);
      this.lastPeakAngleDeg = Math.round(shot.maxOppositeAngleDeg);
      this.peakFade = 1;

      const diff = Math.abs(shot.maxOppositeAngleDeg - level.targetAngleDeg);
      const wrongSide = shot.targetSide !== level.targetSide;
      const wrongCount = shot.pulledCount !== level.requiredPull;
      const burstX = outerBall.x;
      const burstY = outerBall.y;

      if (wrongSide) {
        this.combo = 0;
        this.sound.playMiss();
        this._showToast(
          `Swing toward the ${level.targetSide.toUpperCase()} target!`,
          "rose"
        );
      } else if (wrongCount) {
        this.combo = 0;
        this.sound.playMiss();
        this._showToast(
          `Pull ${level.requiredPull} ball${level.requiredPull > 1 ? "s" : ""} (pulled ${shot.pulledCount})`,
          "rose"
        );
      } else if (diff <= 3.5) {
        this.combo += 1;
        this.hits += 1;
        const pts = 250 * this.combo;
        this.score += pts;
        this._saveBestScore(this.score);
        this.sound.playHit(true);
        this._spawnCelebration(burstX, burstY, "#fbbf24");
        this._showToast(`PERFECT! ${Math.round(shot.maxOppositeAngleDeg)}°  +${pts}`, "amber");
      } else if (diff <= level.toleranceDeg) {
        this.combo += 1;
        this.hits += 1;
        const pts = 120 * this.combo;
        this.score += pts;
        this._saveBestScore(this.score);
        this.sound.playHit(false);
        this._spawnCelebration(burstX, burstY, "#38bdf8");
        this._showToast(`HIT! ${Math.round(shot.maxOppositeAngleDeg)}°  +${pts}`, "green");
      } else {
        this.combo = 0;
        this.sound.playMiss();
        const hint =
          shot.maxOppositeAngleDeg < level.targetAngleDeg ? "Too short" : "Too far";
        this._showToast(
          `${hint} (${Math.round(shot.maxOppositeAngleDeg)}° vs ${level.targetAngleDeg}°)`,
          "rose"
        );
      }

      this._updateHUD();

      // Check win / lose
      if (this.hits >= level.hitsNeeded) {
        setTimeout(() => this._showLevelComplete(level), 480);
      } else if (this.shotsLeft <= 0) {
        setTimeout(() => this._showLevelFailed(level), 520);
      }
    }

    _showLevelComplete(level) {
      if (this.mode !== "challenge") return;
      this.sound.playLevelClear();
      const isLast = this.levelIndex >= LEVELS.length - 1;

      this.dom.resultTag.textContent = isLast ? "CHAMPION" : `LEVEL ${level.id} CLEARED`;
      this.dom.resultTitle.textContent = isLast ? "Lab Mastered!" : level.name;
      this.dom.resultText.textContent = isLast
        ? "You completed all 6 G0403: Newton Ball momentum challenges!"
        : `Target mastered with ${this.shotsLeft} shot${this.shotsLeft === 1 ? "" : "s"} remaining.`;

      this.dom.resultStat1Label.textContent = "Score";
      this.dom.resultStat1Val.textContent = String(this.score);
      this.dom.resultStat2Label.textContent = "Best";
      this.dom.resultStat2Val.textContent = String(this.bestScore);
      this.dom.resultStat3Label.textContent = "Combo";
      this.dom.resultStat3Val.textContent = `x${Math.max(1, this.combo)}`;

      this.dom.btnResultPrimary.textContent = isLast ? "Play Again" : "Next Level";
      this.dom.btnResultPrimary.onclick = () => {
        if (isLast) {
          this.score = 0;
          this.combo = 0;
          this.loadLevel(0);
        } else {
          this.loadLevel(this.levelIndex + 1);
        }
      };

      this.dom.btnResultSecondary.textContent = "Sandbox Mode";
      this.dom.btnResultSecondary.onclick = () => this.setMode("sandbox");
      this.dom.overlayResult.classList.remove("hidden");
    }

    _showLevelFailed(level) {
      if (this.mode !== "challenge") return;
      this.dom.resultTag.textContent = `LEVEL ${level.id}`;
      this.dom.resultTitle.textContent = "Out of Shots";
      this.dom.resultText.textContent = `You landed ${this.hits}/${level.hitsNeeded} hits. Drag cleanly to match the target arc!`;

      this.dom.resultStat1Label.textContent = "Hits";
      this.dom.resultStat1Val.textContent = `${this.hits}/${level.hitsNeeded}`;
      this.dom.resultStat2Label.textContent = "Score";
      this.dom.resultStat2Val.textContent = String(this.score);
      this.dom.resultStat3Label.textContent = "Best";
      this.dom.resultStat3Val.textContent = String(this.bestScore);

      this.dom.btnResultPrimary.textContent = "Retry Level";
      this.dom.btnResultPrimary.onclick = () => this.loadLevel(this.levelIndex);
      this.dom.btnResultSecondary.textContent = "Sandbox Mode";
      this.dom.btnResultSecondary.onclick = () => this.setMode("sandbox");
      this.dom.overlayResult.classList.remove("hidden");
    }

    _showToast(message, tone = "cyan") {
      const el = this.dom.toast;
      el.textContent = message;
      el.className = `toast visible ${tone}`;
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        el.classList.remove("visible");
      }, 1750);
    }

    _updateHUD() {
      const level = LEVELS[this.levelIndex];
      this.dom.hudLevel.textContent = `${level.id}/${LEVELS.length}`;
      this.dom.hudScore.textContent = String(this.score);
      this.dom.hudCombo.textContent = `x${Math.max(1, this.combo)}`;
      this.dom.hudHits.textContent = `${this.hits}/${level.hitsNeeded}`;
      this.dom.hudShots.textContent = String(this.shotsLeft);

      this.dom.hudCollisions.textContent = String(this.physics.collisionCount);
      this.dom.hudConservation.textContent = `${this.physics.getConservationPercent()}%`;

      const ref = Math.max(0.5, this.physics.referenceEnergy);
      const kePct = Math.min(100, (this.physics.kineticEnergy / ref) * 100);
      const pePct = Math.min(100, (this.physics.potentialEnergy / ref) * 100);
      this.dom.barKe.style.width = `${kePct.toFixed(1)}%`;
      this.dom.barPe.style.width = `${pePct.toFixed(1)}%`;
      this.dom.valKe.textContent = `${this.physics.kineticEnergy.toFixed(2)}J`;
      this.dom.valPe.textContent = `${this.physics.potentialEnergy.toFixed(2)}J`;
    }

    _updateEffects(dt) {
      this.pulseClock += dt;
      this.peakFade = Math.max(0, this.peakFade - dt * 0.28);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += 260 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const s = this.shockwaves[i];
        s.r += (s.maxR - s.r) * Math.min(1, dt * 11);
        s.alpha -= dt * 2.2;
        if (s.alpha <= 0.02) {
          this.shockwaves.splice(i, 1);
        }
      }
    }

    _render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      this._drawTargetArc(ctx);
      this._drawDragGuides(ctx);
      this._drawFrame(ctx);
      this._drawShadows(ctx);
      this._drawTrails(ctx);
      this._drawStrings(ctx);
      this._drawBalls(ctx);
      this._drawShockwaves(ctx);
      this._drawParticles(ctx);
      this._drawLastPeakMarker(ctx);
    }

    _drawFrame(ctx) {
      const balls = this.physics.balls;
      if (balls.length === 0) return;

      const r = this.physics.ballRadius;
      const L = this.physics.ropeLength;
      const topY = this.physics.pivotY;
      const leftPivot = balls[0].pivotX;
      const rightPivot = balls[balls.length - 1].pivotX;

      const barLeft = leftPivot - r * 2.3;
      const barRight = rightPivot + r * 2.3;
      const baseY = topY + L + r * 2.15;
      const pillarOffset = r * 1.1;

      // Subtle floor reflection line
      ctx.save();
      const floorGrad = ctx.createRadialGradient(
        this.physics.pivotCenterX,
        baseY + 12,
        10,
        this.physics.pivotCenterX,
        baseY + 12,
        (barRight - barLeft) * 0.85
      );
      floorGrad.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      floorGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.ellipse(
        this.physics.pivotCenterX,
        baseY + 10,
        (barRight - barLeft) * 0.78,
        18,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Side angled support pillars (back layer)
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(barLeft + 12, topY);
      ctx.lineTo(barLeft - pillarOffset * 0.85, baseY);
      ctx.moveTo(barRight - 12, topY);
      ctx.lineTo(barRight + pillarOffset * 0.85, baseY);
      ctx.stroke();

      // Metallic pillar highlight
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(barLeft + 10, topY + 2);
      ctx.lineTo(barLeft - pillarOffset * 0.85 - 2, baseY - 2);
      ctx.moveTo(barRight - 14, topY + 2);
      ctx.lineTo(barRight + pillarOffset * 0.85 - 2, baseY - 2);
      ctx.stroke();

      // Weighted base plinth
      const baseLeft = barLeft - pillarOffset * 1.15;
      const baseWidth = barRight - barLeft + pillarOffset * 2.3;
      const plinthGrad = ctx.createLinearGradient(0, baseY - 6, 0, baseY + 18);
      plinthGrad.addColorStop(0, "#475569");
      plinthGrad.addColorStop(0.28, "#1e293b");
      plinthGrad.addColorStop(1, "#0b1220");

      ctx.fillStyle = plinthGrad;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, baseLeft, baseY - 4, baseWidth, 20, 8);
      ctx.fill();
      ctx.stroke();

      // Accent top trim on base
      ctx.fillStyle = "rgba(56, 189, 248, 0.4)";
      ctx.fillRect(baseLeft + 18, baseY - 3, baseWidth - 36, 2);

      // Top crossbeam
      const beamGrad = ctx.createLinearGradient(0, topY - 10, 0, topY + 8);
      beamGrad.addColorStop(0, "#64748b");
      beamGrad.addColorStop(0.45, "#334155");
      beamGrad.addColorStop(1, "#0f172a");

      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, barLeft, topY - 10, barRight - barLeft, 18, 9);
      ctx.fill();
      ctx.stroke();

      // Corner rivets
      [barLeft + 12, barRight - 12].forEach((rx) => {
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(rx, topY - 1, 2.8, 0, Math.PI * 2);
        ctx.fill();
      });

      // Pivot mounting rings
      for (const b of balls) {
        ctx.fillStyle = "#94a3b8";
        ctx.beginPath();
        ctx.arc(b.pivotX, topY + 6, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawTargetArc(ctx) {
      if (this.mode !== "challenge") return;
      const level = LEVELS[this.levelIndex];
      const balls = this.physics.balls;
      if (balls.length === 0) return;

      const isRight = level.targetSide === "right";
      const anchor = isRight ? balls[balls.length - 1] : balls[0];
      const L = this.physics.ropeLength;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 4.2);

      const centerRad = isRight ? level.targetAngleDeg * DEG_TO_RAD : -level.targetAngleDeg * DEG_TO_RAD;
      const tolRad = level.toleranceDeg * DEG_TO_RAD;
      const perfRad = 3.5 * DEG_TO_RAD;

      // Convert physics theta (0 = down) to canvas angle (PI/2 = down, right = PI/2 - theta)
      const toCanvasAngle = (theta) => Math.PI / 2 - theta;
      const startOuter = toCanvasAngle(centerRad + tolRad);
      const endOuter = toCanvasAngle(centerRad - tolRad);
      const startPerf = toCanvasAngle(centerRad + perfRad);
      const endPerf = toCanvasAngle(centerRad - perfRad);

      ctx.save();
      // Full subtle swing guide arc
      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      const guideStart = isRight ? toCanvasAngle(70 * DEG_TO_RAD) : toCanvasAngle(0);
      const guideEnd = isRight ? toCanvasAngle(0) : toCanvasAngle(-70 * DEG_TO_RAD);
      ctx.arc(anchor.pivotX, anchor.pivotY, L, guideStart, guideEnd);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target tolerance band
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + pulse * 0.25})`;
      ctx.lineWidth = this.physics.ballRadius * 1.15;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(anchor.pivotX, anchor.pivotY, L, startOuter, endOuter);
      ctx.stroke();

      // Golden sweet spot center
      ctx.strokeStyle = `rgba(245, 158, 11, ${0.72 + pulse * 0.25})`;
      ctx.lineWidth = this.physics.ballRadius * 0.42;
      ctx.beginPath();
      ctx.arc(anchor.pivotX, anchor.pivotY, L, startPerf, endPerf);
      ctx.stroke();

      // Target label badge
      const labelRad = L + this.physics.ballRadius * 1.35;
      const lx = anchor.pivotX + Math.sin(centerRad) * labelRad;
      const ly = anchor.pivotY + Math.cos(centerRad) * labelRad;

      ctx.fillStyle = "rgba(11, 18, 34, 0.9)";
      ctx.strokeStyle = "rgba(245, 158, 11, 0.7)";
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, lx - 34, ly - 13, 68, 26, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde68a";
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${level.targetAngleDeg}°`, lx, ly + 0.5);
      ctx.restore();
    }

    _drawDragGuides(ctx) {
      if (this.physics.dragIndex < 0) return;
      const dragBall = this.physics.balls[this.physics.dragIndex];
      const deg = Math.round(Math.abs(dragBall.theta * RAD_TO_DEG));
      const count = this.physics.getDraggedCount();
      if (deg < 3) return;

      const L = this.physics.ropeLength;
      const toCanvasAngle = (theta) => Math.PI / 2 - theta;
      const a0 = toCanvasAngle(0);
      const a1 = toCanvasAngle(dragBall.theta);

      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(
        dragBall.pivotX,
        dragBall.pivotY,
        L,
        Math.min(a0, a1),
        Math.max(a0, a1)
      );
      ctx.stroke();
      ctx.setLineDash([]);

      // Floating readout near the dragged ball
      const tx = dragBall.x + (dragBall.theta < 0 ? -this.physics.ballRadius - 36 : this.physics.ballRadius + 36);
      const ty = dragBall.y - this.physics.ballRadius - 12;

      ctx.fillStyle = "rgba(11, 18, 34, 0.92)";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, tx - 38, ty - 14, 76, 28, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#e0f2fe";
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${deg}° · ${count}B`, tx, ty + 0.5);
      ctx.restore();
    }

    _drawLastPeakMarker(ctx) {
      if (this.mode !== "challenge" || this.lastPeakAngleDeg === null || this.peakFade <= 0.02) return;
      const level = LEVELS[this.levelIndex];
      const isRight = level.targetSide === "right";
      const anchor = isRight
        ? this.physics.balls[this.physics.balls.length - 1]
        : this.physics.balls[0];
      const rad = (isRight ? 1 : -1) * this.lastPeakAngleDeg * DEG_TO_RAD;
      const mx = anchor.pivotX + Math.sin(rad) * this.physics.ropeLength;
      const my = anchor.pivotY + Math.cos(rad) * this.physics.ropeLength;

      ctx.save();
      ctx.globalAlpha = this.peakFade;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    _drawShadows(ctx) {
      const r = this.physics.ballRadius;
      const baseY = this.physics.pivotY + this.physics.ropeLength + r * 2.15;

      ctx.save();
      for (const b of this.physics.balls) {
        const heightAboveRest = Math.max(0, (this.physics.pivotY + this.physics.ropeLength) - b.y);
        const scale = Math.max(0.42, 1 - heightAboveRest / 180);
        const alpha = Math.max(0.12, 0.42 - heightAboveRest / 280);

        ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(b.x, baseY + 1, r * 0.92 * scale, r * 0.24 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawTrails(ctx) {
      const r = this.physics.ballRadius;
      ctx.save();
      for (const b of this.physics.balls) {
        if (b.trail.length < 2) continue;
        for (let i = 1; i < b.trail.length; i++) {
          const p0 = b.trail[i - 1];
          const p1 = b.trail[i];
          const t = i / b.trail.length;
          ctx.strokeStyle = `rgba(56, 189, 248, ${(t * 0.24).toFixed(3)})`;
          ctx.lineWidth = r * 0.42 * t;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawStrings(ctx) {
      ctx.save();
      for (let i = 0; i < this.physics.balls.length; i++) {
        const b = this.physics.balls[i];
        const isActive = i === this.physics.dragIndex || b.hitFlash > 0.25;
        ctx.strokeStyle = isActive ? "rgba(125, 211, 252, 0.92)" : "rgba(203, 213, 225, 0.62)";
        ctx.lineWidth = isActive ? 2 : 1.5;

        // Dual braided suspension lines converging onto the sphere crown
        ctx.beginPath();
        ctx.moveTo(b.pivotX - 4, b.pivotY + 6);
        ctx.lineTo(b.x, b.y - this.physics.ballRadius * 0.92);
        ctx.moveTo(b.pivotX + 4, b.pivotY + 6);
        ctx.lineTo(b.x, b.y - this.physics.ballRadius * 0.92);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawBalls(ctx) {
      const r = this.physics.ballRadius;

      for (let i = 0; i < this.physics.balls.length; i++) {
        const b = this.physics.balls[i];
        const isHovered = i === this.hoveredBall && this.physics.dragIndex < 0;
        const isDragged = i === this.physics.dragIndex;

        ctx.save();

        // Ambient rim glow on impact or hover
        if (b.hitFlash > 0.05 || isDragged || isHovered) {
          const glowRadius = r * (isDragged ? 1.5 : 1.38);
          const glowColor =
            b.hitFlash > 0.2
              ? `rgba(245, 158, 11, ${(b.hitFlash * 0.55).toFixed(3)})`
              : `rgba(56, 189, 248, ${(isDragged ? 0.52 : 0.28).toFixed(3)})`;
          const glow = ctx.createRadialGradient(b.x, b.y, r * 0.7, b.x, b.y, glowRadius);
          glow.addColorStop(0, glowColor);
          glow.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(b.x, b.y, glowRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Polished chrome sphere shading
        const grad = ctx.createRadialGradient(
          b.x - r * 0.34,
          b.y - r * 0.36,
          r * 0.08,
          b.x,
          b.y,
          r
        );
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.24, "#cbd5e1");
        grad.addColorStop(0.55, "#64748b");
        grad.addColorStop(0.84, "#1e293b");
        grad.addColorStop(1, "#0f172a");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Warm lab floor bounce light at bottom rim
        const rim = ctx.createRadialGradient(
          b.x + r * 0.15,
          b.y + r * 0.72,
          r * 0.05,
          b.x,
          b.y,
          r
        );
        rim.addColorStop(0, "rgba(56, 189, 248, 0.32)");
        rim.addColorStop(0.45, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = rim;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Crisp border
        ctx.strokeStyle =
          b.hitFlash > 0.2
            ? "#fbbf24"
            : isDragged || isHovered
            ? "#38bdf8"
            : "rgba(226, 232, 240, 0.32)";
        ctx.lineWidth = isDragged || b.hitFlash > 0.2 ? 2 : 1;
        ctx.stroke();

        // Top-left specular highlight
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.beginPath();
        ctx.ellipse(
          b.x - r * 0.32,
          b.y - r * 0.34,
          r * 0.24,
          r * 0.14,
          -0.65,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Top hook eyelet
        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.arc(b.x, b.y - r * 0.94, 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawShockwaves(ctx) {
      ctx.save();
      for (const s of this.shockwaves) {
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawParticles(ctx) {
      ctx.save();
      for (const p of this.particles) {
        const a = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    _loop(timestamp) {
      if (!this.lastFrameTime) this.lastFrameTime = timestamp;
      const dt = Math.min(0.035, Math.max(0.001, (timestamp - this.lastFrameTime) / 1000));
      this.lastFrameTime = timestamp;

      this.physics.step(dt);
      this._evaluateShot(dt);
      this._updateEffects(dt);
      this._render();
      this._updateHUD();

      requestAnimationFrame((t) => this._loop(t));
    }
  }

  global.NewtonGame = NewtonGame;

  window.addEventListener("DOMContentLoaded", () => {
    global.game = new NewtonGame();
  });
})(window);
