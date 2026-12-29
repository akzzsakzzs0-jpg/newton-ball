/**
 * G0403: Newton Ball - Polished Single-Screen 2D Physics Arena Renderer & Controller
 */
(function (global) {
  "use strict";

  const { ARENA_WIDTH, ARENA_HEIGHT, WALL_THICKNESS } = global.ARENA_CONSTANTS;
  const LEVELS = global.ARENA_LEVELS;

  const FIXED_DT = 1 / 120;
  const MAX_ACCUM_DT = 0.05;

  const GAME_STATES = Object.freeze({
    MENU: "menu",
    READY: "ready",
    AIMING: "aiming",
    SIMULATING: "simulating",
    PAUSED: "paused",
    WON: "won",
    FAILED: "failed",
  });

  class NewtonArenaGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");

      this.sound = new global.NewtonAssets.SoundEngine();
      this.images = global.NewtonAssets.preloadImages();

      this.physics = new global.ArenaPhysics({
        onWallHit: (ev) => this._onWallHit(ev),
        onPlatformHit: (ev) => this._onPlatformHit(ev),
        onBumperHit: (ev) => this._onBumperHit(ev),
        onRelayHit: (ev) => this._onRelayHit(ev),
        onTargetDamage: (ev) => this._onTargetDamage(ev),
        onTargetHit: (ev) => this._onTargetHit(ev),
        onJump: (ev) => this._onBallJump(ev),
      });

      // Live directional force keys (Arrows / WASD)
      this.keysDown = new Set();

      // Explicit Game State Machine
      this.state = GAME_STATES.MENU;
      this.stateBeforePause = GAME_STATES.READY;
      this.showTelemetry = true;
      this.levelIndex = 0;
      this.clearedLevels = new Set();
      this.score = 0;
      this.levelScore = 0;
      this.bestScore = this._loadBest();
      this.shotsLeft = 0;
      this.shotsUsed = 0;
      this.levelTimeLimit = 60;
      this.timeRemaining = 60;
      this.resultDelayTimer = 0;

      // Fixed-timestep animation loop & FPS smoothing
      this.accumulator = 0;
      this.fps = 60;
      this.fpsFrames = 0;
      this.fpsClock = 0;
      this._telemetryTimer = 0;
      this._lastHudTimerText = "";
      this._lastLevel1Step = 0;

      // Aim / Slingshot
      this.pullX = 0;
      this.pullY = 0;
      this.aimPower = 0;
      this.aimAngleDeg = 0;
      this.aimSpeed = 0;
      this.aimVx = 0;
      this.aimVy = 0;
      this.isHoveringLaunch = false;

      // Viewport transform (letterboxed crisp scaling inside single screen)
      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;
      this.scale = 1;
      this.offsetX = 0;
      this.offsetY = 0;

      // FX
      this.particles = [];
      this.shockwaves = [];
      this.popups = [];
      this.dust = this._createDust(42);
      this.screenShake = 0;
      this.hitStopTimer = 0;
      this.clock = 0;
      this.toastTimer = null;

      // Cached procedural surface patterns
      this.bgCanvas = this._buildBackgroundCache();
      this.hazardPattern = this._buildHazardPattern();

      this.dom = {
        hudLevel: document.getElementById("hud-level"),
        hudState: document.getElementById("hud-state"),
        hudTargets: document.getElementById("hud-targets"),
        hudTimer: document.getElementById("hud-timer"),
        hudShots: document.getElementById("hud-shots"),
        hudScore: document.getElementById("hud-score"),
        hudBest: document.getElementById("hud-best"),
        telemetryCard: document.getElementById("telemetry-card"),
        telGravity: document.getElementById("tel-g"),
        telVelocity: document.getElementById("tel-v"),
        telAccel: document.getElementById("tel-a"),
        telMomentum: document.getElementById("tel-p"),
        telEnergy: document.getElementById("tel-e"),
        telFps: document.getElementById("tel-fps"),
        btnMenu: document.getElementById("btn-menu"),
        btnPause: document.getElementById("btn-pause"),
        btnTelemetry: document.getElementById("btn-telemetry"),
        btnMute: document.getElementById("btn-mute"),
        btnRestart: document.getElementById("btn-restart"),
        btnResetBall: document.getElementById("btn-reset-ball"),
        btnDemoLaunch: document.getElementById("btn-demo-launch"),
        levelStrip: document.getElementById("level-strip"),
        captionText: document.getElementById("arena-caption-text"),
        toast: document.getElementById("toast"),
        overlayStart: document.getElementById("overlay-start"),
        btnStart: document.getElementById("btn-start-arena"),
        btnInstructions: document.getElementById("btn-instructions"),
        overlayInstructions: document.getElementById("overlay-instructions"),
        btnInstPlay: document.getElementById("btn-inst-play"),
        btnInstBack: document.getElementById("btn-inst-back"),
        overlayPause: document.getElementById("overlay-pause"),
        btnResume: document.getElementById("btn-resume"),
        btnPauseRestart: document.getElementById("btn-pause-restart"),
        btnPauseMenu: document.getElementById("btn-pause-menu"),
        overlayResult: document.getElementById("overlay-result"),
        resultTag: document.getElementById("result-tag"),
        resultTitle: document.getElementById("result-title"),
        resultText: document.getElementById("result-text"),
        resultStat1Val: document.getElementById("result-stat-1-val"),
        resultStat2Val: document.getElementById("result-stat-2-val"),
        resultStat3Val: document.getElementById("result-stat-3-val"),
        btnResultPrimary: document.getElementById("btn-result-primary"),
        btnResultSecondary: document.getElementById("btn-result-secondary"),
        btnResultMenu: document.getElementById("btn-result-menu"),
      };

      this.resizeObserver = null;
      this._buildLevelButtons();
      this._bindEvents();
      this._resize();
      this.loadLevel(0, false);
      this._setState(GAME_STATES.MENU);

      this.lastTime = 0;
      requestAnimationFrame((t) => this._loop(t));
    }

    _setState(nextState) {
      this.state = nextState;
      const labels = {
        [GAME_STATES.MENU]: "MENU",
        [GAME_STATES.READY]: "READY",
        [GAME_STATES.AIMING]: "AIMING",
        [GAME_STATES.SIMULATING]: "IN FLIGHT",
        [GAME_STATES.PAUSED]: "PAUSED",
        [GAME_STATES.WON]: "CLEARED",
        [GAME_STATES.FAILED]: "RETRY",
      };
      if (this.dom.hudState) {
        this.dom.hudState.textContent = labels[nextState] || nextState.toUpperCase();
      }
      if (this.dom.btnPause) {
        this.dom.btnPause.textContent = nextState === GAME_STATES.PAUSED ? "Resume" : "Pause";
      }
      if (this.dom.overlayPause) {
        this.dom.overlayPause.classList.toggle("hidden", nextState !== GAME_STATES.PAUSED);
      }
      if (this.dom.overlayStart) {
        const instOpen =
          this.dom.overlayInstructions &&
          !this.dom.overlayInstructions.classList.contains("hidden");
        this.dom.overlayStart.classList.toggle(
          "hidden",
          nextState !== GAME_STATES.MENU || instOpen
        );
      }
    }

    openMainMenu() {
      this.canvas.classList.remove("dragging");
      this.dom.overlayResult.classList.add("hidden");
      this.dom.overlayInstructions.classList.add("hidden");
      this.dom.overlayPause.classList.add("hidden");
      this.loadLevel(this.levelIndex, false);
      this._setState(GAME_STATES.MENU);
    }

    openInstructions() {
      this.dom.overlayStart.classList.add("hidden");
      this.dom.overlayInstructions.classList.remove("hidden");
    }

    closeInstructions() {
      this.dom.overlayInstructions.classList.add("hidden");
      if (this.state === GAME_STATES.MENU) {
        this.dom.overlayStart.classList.remove("hidden");
      }
    }

    startFromMenu() {
      this.sound.unlock();
      this.dom.overlayInstructions.classList.add("hidden");
      this.dom.overlayStart.classList.add("hidden");
      this.loadLevel(this.levelIndex, true);
    }

    togglePause() {
      if (this.state === GAME_STATES.MENU || this.state === GAME_STATES.WON || this.state === GAME_STATES.FAILED) {
        return;
      }
      if (this.state === GAME_STATES.PAUSED) {
        this.lastTime = performance.now();
        this.accumulator = 0;
        this._setState(this.stateBeforePause);
      } else {
        this.stateBeforePause = this.state === GAME_STATES.AIMING ? GAME_STATES.READY : this.state;
        this.canvas.classList.remove("dragging");
        this._setState(GAME_STATES.PAUSED);
      }
    }

    toggleTelemetry() {
      this.showTelemetry = !this.showTelemetry;
      if (this.dom.telemetryCard) {
        this.dom.telemetryCard.classList.toggle("hidden", !this.showTelemetry);
      }
      if (this.dom.btnTelemetry) {
        this.dom.btnTelemetry.classList.toggle("active", this.showTelemetry);
      }
    }

    _loadBest() {
      try {
        return Number(localStorage.getItem("g0403_newton_arena_best") || "0");
      } catch {
        return 0;
      }
    }

    _saveBest(val) {
      if (val <= this.bestScore) return;
      this.bestScore = val;
      try {
        localStorage.setItem("g0403_newton_arena_best", String(val));
      } catch {
        // Ignore storage errors
      }
    }

    _createDust(count) {
      const items = [];
      for (let i = 0; i < count; i++) {
        items.push({
          x: Math.random() * ARENA_WIDTH,
          y: Math.random() * ARENA_HEIGHT,
          r: 0.9 + Math.random() * 2.1,
          vx: (Math.random() - 0.5) * 14,
          vy: -4 - Math.random() * 12,
          alpha: 0.12 + Math.random() * 0.28,
          hue: i % 3 === 0 ? "amber" : "cyan",
        });
      }
      return items;
    }

    _buildBackgroundCache() {
      const off = document.createElement("canvas");
      off.width = ARENA_WIDTH;
      off.height = ARENA_HEIGHT;
      const c = off.getContext("2d");

      // Rich twilight kinetic-lab base gradient
      const sky = c.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
      sky.addColorStop(0, "#0b1a30");
      sky.addColorStop(0.52, "#0f233b");
      sky.addColorStop(1, "#081220");
      c.fillStyle = sky;
      c.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Large subtle recessed architectural wall bays
      const bayCount = 5;
      const bayW = (ARENA_WIDTH - WALL_THICKNESS * 2) / bayCount;
      for (let i = 0; i < bayCount; i++) {
        const bx = WALL_THICKNESS + i * bayW + 14;
        const bw = bayW - 28;
        const bh = 420;
        const by = 88;
        const panelGrad = c.createLinearGradient(bx, by, bx, by + bh);
        panelGrad.addColorStop(0, "rgba(30, 58, 95, 0.24)");
        panelGrad.addColorStop(0.5, "rgba(15, 29, 50, 0.14)");
        panelGrad.addColorStop(1, "rgba(7, 15, 28, 0.26)");
        c.fillStyle = panelGrad;
        c.strokeStyle = "rgba(148, 163, 184, 0.08)";
        c.lineWidth = 1.5;
        this._roundRect(c, bx, by, bw, bh, 14);
        c.fill();
        c.stroke();

        // Subtle diagonal steel cross-bracing inside outer bays
        if (i === 0 || i === bayCount - 1) {
          c.strokeStyle = "rgba(56, 189, 248, 0.06)";
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(bx + 18, by + 20);
          c.lineTo(bx + bw - 18, by + bh - 20);
          c.moveTo(bx + bw - 18, by + 20);
          c.lineTo(bx + 18, by + bh - 20);
          c.stroke();
        }
      }

      // Precision blueprint grid
      c.strokeStyle = "rgba(148, 163, 184, 0.06)";
      c.lineWidth = 1;
      for (let x = WALL_THICKNESS; x <= ARENA_WIDTH - WALL_THICKNESS; x += 48) {
        c.beginPath();
        c.moveTo(x, WALL_THICKNESS);
        c.lineTo(x, ARENA_HEIGHT - WALL_THICKNESS);
        c.stroke();
      }
      for (let y = WALL_THICKNESS; y <= ARENA_HEIGHT - WALL_THICKNESS; y += 48) {
        c.beginPath();
        c.moveTo(WALL_THICKNESS, y);
        c.lineTo(ARENA_WIDTH - WALL_THICKNESS, y);
        c.stroke();
      }

      // Overhead structural steel catwalk / truss bar
      c.fillStyle = "rgba(15, 23, 42, 0.55)";
      c.fillRect(WALL_THICKNESS, WALL_THICKNESS, ARENA_WIDTH - WALL_THICKNESS * 2, 46);
      c.strokeStyle = "rgba(148, 163, 184, 0.12)";
      c.lineWidth = 2;
      for (let x = WALL_THICKNESS; x < ARENA_WIDTH - WALL_THICKNESS; x += 64) {
        c.beginPath();
        c.moveTo(x, WALL_THICKNESS);
        c.lineTo(x + 32, WALL_THICKNESS + 46);
        c.lineTo(x + 64, WALL_THICKNESS);
        c.stroke();
      }

      // Subtle lower horizon deck glow
      const floorBand = c.createLinearGradient(0, ARENA_HEIGHT - 120, 0, ARENA_HEIGHT - WALL_THICKNESS);
      floorBand.addColorStop(0, "rgba(16, 185, 129, 0)");
      floorBand.addColorStop(1, "rgba(56, 189, 248, 0.1)");
      c.fillStyle = floorBand;
      c.fillRect(WALL_THICKNESS, ARENA_HEIGHT - 120, ARENA_WIDTH - WALL_THICKNESS * 2, 92);

      // Subtle surface grain speckles for tactile richness
      for (let i = 0; i < 1600; i++) {
        const gx = Math.random() * ARENA_WIDTH;
        const gy = Math.random() * ARENA_HEIGHT;
        const a = Math.random() * 0.035;
        c.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
        c.fillRect(gx, gy, 2, 2);
      }

      return off;
    }

    _buildHazardPattern() {
      const p = document.createElement("canvas");
      p.width = 24;
      p.height = 24;
      const c = p.getContext("2d");
      c.fillStyle = "#1e293b";
      c.fillRect(0, 0, 24, 24);
      c.fillStyle = "rgba(245, 158, 11, 0.62)";
      c.beginPath();
      c.moveTo(0, 24);
      c.lineTo(12, 24);
      c.lineTo(24, 12);
      c.lineTo(24, 0);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(0, 12);
      c.lineTo(12, 0);
      c.lineTo(0, 0);
      c.closePath();
      c.fill();
      return c.createPattern(p, "repeat");
    }

    _buildLevelButtons() {
      this.dom.levelStrip.innerHTML = `<span class="strip-label">Arena</span>`;
      LEVELS.forEach((lv, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lvl-btn";
        btn.textContent = String(lv.id);
        btn.title = `${lv.id}: ${lv.name}`;
        btn.addEventListener("click", () => {
          this.sound.unlock();
          this.dom.overlayInstructions.classList.add("hidden");
          this.dom.overlayStart.classList.add("hidden");
          this.loadLevel(i, true);
        });
        this.dom.levelStrip.appendChild(btn);
      });
    }

    _syncLevelButtons() {
      const buttons = this.dom.levelStrip.querySelectorAll(".lvl-btn");
      buttons.forEach((btn, i) => {
        btn.classList.toggle("active", i === this.levelIndex);
        btn.classList.toggle("cleared", this.clearedLevels.has(i));
      });
    }

    _bindEvents() {
      window.addEventListener("resize", () => this._resize());
      if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
        this.resizeObserver = new ResizeObserver(() => this._resize());
        this.resizeObserver.observe(this.canvas.parentElement);
      }

      document.addEventListener("visibilitychange", () => {
        if (document.hidden && this.state === GAME_STATES.SIMULATING) {
          this.togglePause();
        } else if (!document.hidden) {
          this.lastTime = performance.now();
          this.accumulator = 0;
        }
      });

      this.dom.btnStart.addEventListener("click", () => this.startFromMenu());
      this.dom.btnInstructions.addEventListener("click", () => this.openInstructions());
      this.dom.btnInstPlay.addEventListener("click", () => this.startFromMenu());
      this.dom.btnInstBack.addEventListener("click", () => this.closeInstructions());
      this.dom.btnMenu.addEventListener("click", () => this.openMainMenu());
      this.dom.btnPauseMenu.addEventListener("click", () => this.openMainMenu());
      this.dom.btnResultMenu.addEventListener("click", () => this.openMainMenu());

      if (this.dom.btnPause) {
        this.dom.btnPause.addEventListener("click", () => this.togglePause());
      }
      if (this.dom.btnResume) {
        this.dom.btnResume.addEventListener("click", () => this.togglePause());
      }
      if (this.dom.btnPauseRestart) {
        this.dom.btnPauseRestart.addEventListener("click", () => {
          this.sound.unlock();
          this.loadLevel(this.levelIndex, true);
        });
      }
      if (this.dom.btnTelemetry) {
        this.dom.btnTelemetry.addEventListener("click", () => this.toggleTelemetry());
      }

      this.dom.btnMute.addEventListener("click", () => {
        this.sound.unlock();
        const muted = this.sound.toggleMute();
        this.dom.btnMute.textContent = muted ? "Sound: Off" : "Sound: On";
        this.dom.btnMute.classList.toggle("muted", muted);
      });

      this.dom.btnRestart.addEventListener("click", () => {
        this.sound.unlock();
        this.dom.overlayInstructions.classList.add("hidden");
        this.dom.overlayStart.classList.add("hidden");
        this.loadLevel(this.levelIndex, true);
      });

      this.dom.btnResetBall.addEventListener("click", () => {
        this.sound.unlock();
        if (this.state === GAME_STATES.WON || this.state === GAME_STATES.FAILED || this.state === GAME_STATES.MENU) return;
        this._readyNextBall();
      });

      this.dom.btnDemoLaunch.addEventListener("click", () => {
        this.sound.unlock();
        if (this.state === GAME_STATES.MENU) {
          this.dom.overlayInstructions.classList.add("hidden");
          this.dom.overlayStart.classList.add("hidden");
          this._setState(GAME_STATES.READY);
        }
        if (this.state !== GAME_STATES.READY) return;
        const lv = LEVELS[this.levelIndex];
        const pull = lv.hintLaunch || { x: lv.launchZone.x - 95, y: lv.launchZone.y + 85 };
        this._fireFrom(pull.x, pull.y);
      });

      this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
      this.canvas.addEventListener("pointermove", (e) => this._onPointerMove(e));
      this.canvas.addEventListener("contextmenu", (e) => {
        if (this.state === GAME_STATES.AIMING) {
          e.preventDefault();
          this.cancelAim();
        }
      });
      window.addEventListener("pointerup", () => this._onPointerUp());
      this.canvas.addEventListener("pointercancel", () => this._onPointerUp());

      window.addEventListener("keyup", (e) => {
        const k = e.key.toLowerCase();
        this.keysDown.delete(k);
        this._syncControlInput();
      });

      window.addEventListener("blur", () => {
        this.keysDown.clear();
        this.physics.setControlInput(0, 0);
      });

      window.addEventListener("keydown", (e) => {
        const key = e.key.toLowerCase();
        const instOpen =
          this.dom.overlayInstructions &&
          !this.dom.overlayInstructions.classList.contains("hidden");

        // Real-time directional force & hop for the active controllable ball
        if (
          key === "arrowleft" ||
          key === "arrowright" ||
          key === "a" ||
          key === "d"
        ) {
          this.keysDown.add(key);
          this._syncControlInput();
          return;
        }
        if (key === "arrowup" || key === "w") {
          if (this.state === GAME_STATES.SIMULATING) {
            e.preventDefault();
            this.sound.unlock();
            this.physics.tryJump();
          }
          return;
        }

        if (key === "escape") {
          if (instOpen) {
            this.closeInstructions();
          } else if (this.state === GAME_STATES.AIMING) {
            this.cancelAim();
          } else if (this.state !== GAME_STATES.MENU) {
            this.togglePause();
          }
          return;
        }
        if (key === "enter" && (this.state === GAME_STATES.MENU || instOpen)) {
          e.preventDefault();
          this.startFromMenu();
          return;
        }
        if (key === "r") {
          this.dom.overlayInstructions.classList.add("hidden");
          this.dom.overlayStart.classList.add("hidden");
          this.loadLevel(this.levelIndex, true);
        } else if (key === "p") {
          this.togglePause();
        } else if (key === "t") {
          this.toggleTelemetry();
        } else if (key === " ") {
          e.preventDefault();
          if (this.state === GAME_STATES.MENU || instOpen) {
            this.startFromMenu();
          } else if (this.state === GAME_STATES.PAUSED) {
            this.togglePause();
          } else if (this.state === GAME_STATES.WON && !this.dom.overlayResult.classList.contains("hidden")) {
            this.dom.btnResultPrimary.click();
          } else if (this.state === GAME_STATES.FAILED && !this.dom.overlayResult.classList.contains("hidden")) {
            this.dom.btnResultPrimary.click();
          } else if (this.state === GAME_STATES.READY) {
            this.dom.btnDemoLaunch.click();
          } else if (this.state === GAME_STATES.SIMULATING) {
            this._readyNextBall();
          }
        } else if (key === "m") {
          this.dom.btnMute.click();
        } else if (key >= "1" && key <= String(LEVELS.length)) {
          this.dom.overlayInstructions.classList.add("hidden");
          this.dom.overlayStart.classList.add("hidden");
          this.loadLevel(Number(key) - 1, true);
        }
      });
    }

    loadLevel(index, announce = true) {
      this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
      const lv = LEVELS[this.levelIndex];
      this.physics.loadArena(lv);
      this.keysDown.clear();
      this.physics.setControlInput(0, 0);

      this.shotsLeft = lv.maxShots;
      this.shotsUsed = 0;
      this.levelTimeLimit = lv.timeLimit || 60;
      this.timeRemaining = this.levelTimeLimit;
      this._lastHudTimerText = "";
      this._lastLevel1Step = 0;
      if (this.levelScore > 0 && !this.clearedLevels.has(this.levelIndex)) {
        this.score = Math.max(0, this.score - this.levelScore);
      }
      this.levelScore = 0;
      this.resultDelayTimer = 0;
      this.accumulator = 0;
      this.particles = [];
      this.shockwaves = [];
      this.popups = [];
      this.screenShake = 0;
      this.hitStopTimer = 0;

      this.dom.overlayResult.classList.add("hidden");
      this.dom.captionText.textContent = `Arena ${lv.id} — ${lv.name}: ${lv.subtitle}`;
      this._setState(GAME_STATES.READY);
      this._syncLevelButtons();
      this._updateHUD();
      this._updateTelemetryHUD();

      if (announce) {
        this._showToast(`Arena ${lv.id}: ${lv.name}`, "cyan");
      }
    }

    _readyNextBall() {
      if (this.shotsLeft <= 0) return;
      this._setState(GAME_STATES.READY);
      this._showToast("Ball ready in Launch Bay", "cyan");
    }

    _resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.viewW = Math.max(320, rect.width);
      this.viewH = Math.max(220, rect.height);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.viewW * this.dpr);
      this.canvas.height = Math.round(this.viewH * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Fit full 1280x720 arena cleanly inside viewport without cropping
      const sx = this.viewW / ARENA_WIDTH;
      const sy = this.viewH / ARENA_HEIGHT;
      this.scale = Math.min(sx, sy);
      this.offsetX = (this.viewW - ARENA_WIDTH * this.scale) * 0.5;
      this.offsetY = (this.viewH - ARENA_HEIGHT * this.scale) * 0.5;
    }

    _toArenaCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      return {
        x: (px - this.offsetX) / this.scale,
        y: (py - this.offsetY) / this.scale,
      };
    }

    _onPointerDown(e) {
      this.sound.unlock();
      if (e.button === 2 && this.state === GAME_STATES.AIMING) {
        this.cancelAim();
        return;
      }
      if (e.button !== 0) return;
      if (this.state !== GAME_STATES.READY && this.state !== GAME_STATES.SIMULATING) return;
      if (!this.dom.overlayResult.classList.contains("hidden")) return;

      const pos = this._toArenaCoords(e);
      const lz = this.physics.launchZone;
      const dist = Math.hypot(pos.x - lz.x, pos.y - lz.y);

      if (dist <= lz.radius * 1.6 && this.shotsLeft > 0) {
        this._setState(GAME_STATES.AIMING);
        this._updateAim(pos.x, pos.y);
        this.canvas.classList.add("dragging");
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer capture error
        }
      }
    }

    _onPointerMove(e) {
      const pos = this._toArenaCoords(e);
      const lz = this.physics.launchZone;
      const dist = Math.hypot(pos.x - lz.x, pos.y - lz.y);
      this.isHoveringLaunch =
        (this.state === GAME_STATES.READY || this.state === GAME_STATES.SIMULATING) &&
        dist <= lz.radius * 1.6 &&
        this.shotsLeft > 0;

      if (this.state !== GAME_STATES.AIMING) return;
      this._updateAim(pos.x, pos.y);
    }

    cancelAim() {
      if (this.state !== GAME_STATES.AIMING) return;
      this.aimPower = 0;
      this.canvas.classList.remove("dragging");
      this._setState(this.physics.balls.length > 0 && this.physics.balls[this.physics.balls.length - 1].speed > 40 ? GAME_STATES.SIMULATING : GAME_STATES.READY);
      this._showToast("Launch cancelled", "cyan");
    }

    _onPointerUp() {
      if (this.state !== GAME_STATES.AIMING) return;
      this.canvas.classList.remove("dragging");

      if (this.aimPower < 0.08) {
        this._setState(GAME_STATES.READY);
        return;
      }
      this._fireFrom(this.pullX, this.pullY);
    }

    _updateAim(x, y) {
      const res = this.physics.computeLaunchVelocity(x, y);
      this.pullX = res.pullX;
      this.pullY = res.pullY;
      this.aimVx = res.vx;
      this.aimVy = res.vy;
      this.aimPower = res.power;
      this.aimAngleDeg = res.angleDeg;
      this.aimSpeed = res.speed;
    }

    _fireFrom(pullX, pullY) {
      if (this.shotsLeft <= 0) return;
      const res = this.physics.computeLaunchVelocity(pullX, pullY);
      if (res.power < 0.08) return;

      // Clear older stationary balls so the arena stays crisp & readable
      if (this.physics.balls.length >= 2) {
        this.physics.balls.shift();
      }

      const lz = this.physics.launchZone;
      this.physics.spawnBall(lz.x, lz.y, res.vx, res.vy, 18);
      this.shotsLeft -= 1;
      this.shotsUsed += 1;
      this._setState(GAME_STATES.SIMULATING);
      this.sound.playLaunch(res.power);

      // Launch burst FX
      this._spawnShockwave(lz.x, lz.y, 16, 68, "#38bdf8", 0.75);
      this._spawnSparks(lz.x, lz.y, 14, "#7dd3fc", 190);
      this._updateHUD();
    }

    _syncControlInput() {
      const left = this.keysDown.has("arrowleft") || this.keysDown.has("a");
      const right = this.keysDown.has("arrowright") || this.keysDown.has("d");
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      this.physics.setControlInput(x, 0);
    }

    _onBallJump(ev) {
      this.sound.playLaunch(0.45);
      this._spawnShockwave(ev.x, ev.y, 6, 36, "#38bdf8", 0.6);
      this._spawnSparks(ev.x, ev.y, 10, "#7dd3fc", 130);
    }

    _onWallHit(ev) {
      this.sound.playSteelHit(ev.speed);
      const count = Math.min(10, Math.max(3, Math.round(ev.speed / 85)));
      this._spawnSparks(ev.x, ev.y, count, "#93c5fd", Math.min(260, ev.speed * 0.4));
      this._spawnShockwave(ev.x, ev.y, 8, 34, "#38bdf8", 0.45);
      if (ev.speed > 420) this.screenShake = Math.max(this.screenShake, 3.5);
    }

    _onPlatformHit(ev) {
      this.sound.playSteelHit(ev.speed);
      const count = Math.min(10, Math.max(4, Math.round(ev.speed / 75)));
      this._spawnSparks(ev.x, ev.y, count, "#e2e8f0", Math.min(240, ev.speed * 0.42));
      if (ev.speed > 380) this.screenShake = Math.max(this.screenShake, 2.5);
    }

    _onBumperHit(ev) {
      this.sound.playBumper(ev.bumper.color);
      const col = ev.bumper.color === "cyan" ? "#38bdf8" : "#fbbf24";
      this._spawnShockwave(ev.bumper.x, ev.bumper.y, ev.bumper.r * 0.7, ev.bumper.r * 2.5, col, 0.85);
      this._spawnSparks(ev.x, ev.y, 16, col, 290);
      this.screenShake = Math.max(this.screenShake, 5);

      const pts = ev.bumper.points;
      this.levelScore += pts;
      this.score += pts;
      this._saveBest(this.score);
      this._addPopup(ev.bumper.x, ev.bumper.y - ev.bumper.r - 12, `+${pts}`, col);
      this._updateHUD();
    }

    _onRelayHit(ev) {
      this.sound.playRelayClack(ev.speed);
      this._spawnShockwave(ev.x, ev.y, 8, 42, "#f8fafc", 0.7);
      this._spawnSparks(ev.x, ev.y, 10, "#fde68a", 210);
      if (!ev.isChain) {
        this.levelScore += 200;
        this.score += 200;
        this._saveBest(this.score);
        this._addPopup(ev.x, ev.y - 26, "RELAY +200", "#fde68a");
        this._updateHUD();
      }
    }

    _onTargetDamage(ev) {
      this.sound.playBumper("amber");
      this.screenShake = Math.max(this.screenShake, 7);
      this._spawnShockwave(ev.x, ev.y, ev.target.r * 0.6, ev.target.r * 2.4, "#fbbf24", 0.9);
      this._spawnSparks(ev.x, ev.y, 18, "#fbbf24", 260);
      this._addPopup(ev.x, ev.y - ev.target.r - 16, `ARMOR CRACKED · ${ev.target.hp} HP`, "#fde68a");
      this._showToast(`Armor cracked! ${ev.target.hp} hit left`, "amber");
      this._updateHUD();
    }

    _onTargetHit(ev) {
      if (this.state === GAME_STATES.WON) return;
      const t = ev.target || { points: 500, kind: "core", r: 30 };
      const allCleared = ev.allCleared !== false;

      const basePts = t.points || 500;
      const relayBonus = ev.viaRelay ? 350 : 0;
      const bounceBonus = ev.ball ? Math.min(300, ev.ball.bounces * 50) : 0;
      const spareBonus = allCleared ? this.shotsLeft * 150 : 0;
      const total = basePts + relayBonus + bounceBonus + spareBonus;

      this.levelScore += total;
      this.score += total;
      this._saveBest(this.score);

      const accent =
        t.kind === "crystal" ? "#38bdf8" : t.kind === "armored" ? "#fbbf24" : "#34d399";

      // Target destruction shatter burst
      this._spawnShockwave(ev.x, ev.y, 14, allCleared ? 155 : 108, accent, 1);
      this._spawnShockwave(ev.x, ev.y, 8, 86, "#fde68a", 0.85);
      this._spawnSparks(ev.x, ev.y, allCleared ? 40 : 26, accent, allCleared ? 410 : 320);
      this._spawnSparks(ev.x, ev.y, 16, "#ffffff", 260);

      if (allCleared) {
        this._setState(GAME_STATES.WON);
        this.clearedLevels.add(this.levelIndex);
        this.sound.playTargetHit();
        this.screenShake = 11;
        this.hitStopTimer = 0.055;
        this.resultDelayTimer = 0.82;

        const lv = LEVELS[this.levelIndex];
        const label = ev.viaRelay ? `RELAY CLEAR! +${total}` : `ARENA CLEARED! +${total}`;
        this._addPopup(ev.x, ev.y - 40, label, "#6ee7b7");
        this._showToast(
          ev.viaRelay ? "NEWTON RELAY STRIKE!" : `Arena ${lv.id} Cleared!`,
          "emerald"
        );
        this._syncLevelButtons();
      } else {
        this.sound.playBumper(t.kind === "crystal" ? "cyan" : "amber");
        this.screenShake = Math.max(this.screenShake, 7.5);
        this._addPopup(
          ev.x,
          ev.y - 34,
          `+${total} · ${ev.remaining} LEFT`,
          accent
        );
        this._showToast(
          `${t.kind === "crystal" ? "Crystal" : "Target"} destroyed! ${ev.remaining} remaining`,
          t.kind === "crystal" ? "cyan" : "amber"
        );
      }
      this._updateHUD();
    }

    _spawnSparks(x, y, count, color, speedMax) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 55 + Math.random() * speedMax;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          life: 0.3 + Math.random() * 0.42,
          maxLife: 0.72,
          size: 1.8 + Math.random() * 3.2,
          color: i % 4 === 0 ? "#ffffff" : color,
        });
      }
    }

    _spawnShockwave(x, y, startR, maxR, color, alpha) {
      this.shockwaves.push({ x, y, r: startR, maxR, color, alpha });
    }

    _addPopup(x, y, text, color) {
      this.popups.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
    }

    _showToast(message, tone = "cyan") {
      const el = this.dom.toast;
      el.textContent = message;
      el.className = `toast visible ${tone}`;
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove("visible"), 1900);
    }

    _updateHUD() {
      const lv = LEVELS[this.levelIndex];
      const rem = this.physics.getRemainingTargetsCount();
      const tot = this.physics.getTotalTargetsCount();
      this.dom.hudLevel.textContent = `${lv.id}/${LEVELS.length}`;
      if (this.dom.hudTargets) {
        this.dom.hudTargets.textContent = `${rem}/${tot}`;
      }
      this.dom.hudShots.textContent = String(this.shotsLeft);
      this.dom.hudScore.textContent = String(this.score);
      this.dom.hudBest.textContent = String(this.bestScore);
      if (this.dom.hudTimer) {
        const secs = Math.max(0, Math.ceil(this.timeRemaining));
        const mm = String(Math.floor(secs / 60)).padStart(2, "0");
        const ss = String(secs % 60).padStart(2, "0");
        const timerText = `${mm}:${ss}`;
        if (timerText !== this._lastHudTimerText) {
          this._lastHudTimerText = timerText;
          this.dom.hudTimer.textContent = timerText;
          this.dom.hudTimer.className = secs <= 10 ? "value amber" : "value cyan";
        }
      }
    }

    _showWinOverlay() {
      const lv = LEVELS[this.levelIndex];
      const isLast = this.levelIndex >= LEVELS.length - 1;
      const isLevel1 = lv.id === 1;
      const shotWord = this.shotsUsed === 1 ? "shot" : "shots";

      // Trigger celebratory success burst across the arena
      this._spawnShockwave(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.45, 24, 240, "#34d399", 0.9);
      this._spawnSparks(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.42, 34, "#fbbf24", 360);
      this._spawnSparks(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.42, 26, "#34d399", 320);

      this.dom.resultTag.textContent = isLast
        ? "CHAMPION"
        : isLevel1
        ? "LEVEL 1 COMPLETE"
        : `LEVEL ${lv.id} COMPLETE`;
      this.dom.resultTitle.textContent = isLast
        ? "Vault Conquered!"
        : isLevel1
        ? "Victory! All Targets Cleared"
        : lv.name;
      this.dom.resultText.textContent = isLast
        ? "You mastered all 5 G0403: Newton Ball physics arenas!"
        : isLevel1
        ? `All targets cleared in ${this.shotsUsed} ${shotWord}! Ready for the next challenge?`
        : `All targets cleared in ${this.shotsUsed} ${shotWord}!`;

      this.dom.resultStat1Val.textContent = String(this.levelScore);
      this.dom.resultStat2Val.textContent = String(this.score);
      this.dom.resultStat3Val.textContent = String(this.bestScore);

      this.dom.btnResultPrimary.textContent = isLast
        ? "Play Again"
        : `Continue to Level ${lv.id + 1}`;
      this.dom.btnResultPrimary.onclick = () => {
        this.sound.unlock();
        this.dom.overlayResult.classList.remove("celebrate");
        if (isLast) {
          this.score = 0;
          this.clearedLevels.clear();
          this.loadLevel(0, true);
        } else {
          this.loadLevel(this.levelIndex + 1, true);
        }
      };
      this.dom.btnResultSecondary.textContent = "Replay Level";
      this.dom.btnResultSecondary.onclick = () => {
        this.sound.unlock();
        this.dom.overlayResult.classList.remove("celebrate");
        this.loadLevel(this.levelIndex, true);
      };
      this.dom.overlayResult.classList.remove("hidden");
      this.dom.overlayResult.classList.remove("celebrate");
      void this.dom.overlayResult.offsetWidth;
      this.dom.overlayResult.classList.add("celebrate");
    }

    _showFailOverlay() {
      const lv = LEVELS[this.levelIndex];
      const rem = this.physics.getRemainingTargetsCount();
      const tot = this.physics.getTotalTargetsCount();
      this.sound.playFail();
      const timeUp = this.timeRemaining <= 0;
      this.dom.resultTag.textContent = `LEVEL ${lv.id} FAILED`;
      this.dom.resultTitle.textContent = timeUp ? "Time's Up!" : "Out of Shots";
      this.dom.resultText.textContent = timeUp
        ? `Timer expired with ${rem} of ${tot} target${rem === 1 ? "" : "s"} remaining. Try again!`
        : rem === 1
        ? `So close! ${rem} of ${tot} target remained. Adjust your aim and watch the moving hazard timing.`
        : `${rem} of ${tot} targets remained. Use precise aiming, bank ramps, and momentum to clear them all!`;

      this.dom.resultStat1Val.textContent = String(this.levelScore);
      this.dom.resultStat2Val.textContent = String(this.score);
      this.dom.resultStat3Val.textContent = String(this.bestScore);

      this.dom.btnResultPrimary.textContent = `Retry Level ${lv.id}`;
      this.dom.btnResultPrimary.onclick = () => {
        this.sound.unlock();
        this.loadLevel(this.levelIndex, true);
      };
      this.dom.btnResultSecondary.textContent = "Level 1";
      this.dom.btnResultSecondary.onclick = () => {
        this.sound.unlock();
        this.loadLevel(0, true);
      };
      this.dom.overlayResult.classList.remove("celebrate");
      this.dom.overlayResult.classList.remove("hidden");
    }

    _updateTelemetryHUD() {
      if (!this.showTelemetry || !this.dom.telGravity) return;
      const t = this.physics.getTelemetry();
      this.dom.telGravity.textContent = `${t.g.toFixed(2)} m/s²`;
      this.dom.telVelocity.textContent = `${t.speed.toFixed(2)} m/s (${t.vx.toFixed(1)}, ${t.vy.toFixed(1)})`;
      this.dom.telAccel.textContent = `(${t.ax.toFixed(2)}, ${t.ay.toFixed(2)}) m/s²`;
      if (this.dom.telMomentum) {
        this.dom.telMomentum.textContent = `${t.momentum.toFixed(2)} kg·m/s · ω ${t.omega.toFixed(1)}`;
      }
      this.dom.telEnergy.textContent = `KE ${t.ke.toFixed(1)} · PE ${t.pe.toFixed(1)} J`;
      this.dom.telFps.textContent = `${Math.round(this.fps)} FPS`;
    }

    _updateFixed(dt) {
      this.clock += dt;

      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
        return;
      }

      // Physics always updates smoothly for live moving gates & relays (except when paused)
      this.physics.step(dt);

      // Dynamic countdown timer during active gameplay
      if (
        this.state === GAME_STATES.READY ||
        this.state === GAME_STATES.AIMING ||
        this.state === GAME_STATES.SIMULATING
      ) {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
        if (this.timeRemaining <= 0 && !this.physics.allTargetsCleared()) {
          this._setState(GAME_STATES.FAILED);
          this.resultDelayTimer = 0.25;
        }
      }

      // Subtle directional thrust sparks when steering the active controllable ball
      if (
        this.state === GAME_STATES.SIMULATING &&
        Math.abs(this.physics.controlInput.x) > 0.1 &&
        this.physics.balls.length > 0 &&
        Math.random() < 0.45
      ) {
        const b = this.physics.balls[this.physics.balls.length - 1];
        const dir = this.physics.controlInput.x;
        this.particles.push({
          x: b.x - dir * b.r * 0.95,
          y: b.y + (Math.random() - 0.5) * 6,
          vx: -dir * (110 + Math.random() * 80),
          vy: (Math.random() - 0.5) * 45,
          life: 0.18 + Math.random() * 0.12,
          maxLife: 0.3,
          size: 2.1,
          color: "#38bdf8",
        });
      }

      // Dust motes drift gently through spotlights
      for (const d of this.dust) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y < WALL_THICKNESS) {
          d.y = ARENA_HEIGHT - WALL_THICKNESS;
          d.x = Math.random() * ARENA_WIDTH;
        }
        if (d.x < WALL_THICKNESS) d.x = ARENA_WIDTH - WALL_THICKNESS;
        if (d.x > ARENA_WIDTH - WALL_THICKNESS) d.x = WALL_THICKNESS;
      }

      // Auto-ready next ball once launched ball settles or ages out
      if (this.state === GAME_STATES.SIMULATING && this.physics.balls.length > 0) {
        const latest = this.physics.balls[this.physics.balls.length - 1];
        if (latest.restTimer > 0.7 || latest.age > 6.5) {
          if (this.shotsLeft > 0) {
            this._setState(GAME_STATES.READY);
          } else {
            this._setState(GAME_STATES.FAILED);
            this.resultDelayTimer = 0.55;
          }
        }
      }

      // Pending win / fail overlay delay
      if (this.resultDelayTimer > 0) {
        this.resultDelayTimer -= dt;
        if (this.resultDelayTimer <= 0) {
          if (this.state === GAME_STATES.WON) this._showWinOverlay();
          else if (this.state === GAME_STATES.FAILED) this._showFailOverlay();
        }
      }

      // Particles, shockwaves, floating popups, screen shake
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += 380 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const s = this.shockwaves[i];
        s.r += (s.maxR - s.r) * Math.min(1, dt * 9);
        s.alpha -= dt * 2.1;
        if (s.alpha <= 0.02) this.shockwaves.splice(i, 1);
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life -= dt;
        pop.y -= 36 * dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }

      this.screenShake = Math.max(0, this.screenShake - dt * 28);
    }

    _render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.clearRect(0, 0, this.viewW, this.viewH);

      // Apply responsive arena letterbox + micro screen shake
      const shakeX = (Math.random() - 0.5) * this.screenShake * 1.4;
      const shakeY = (Math.random() - 0.5) * this.screenShake * 1.4;
      ctx.translate(this.offsetX + shakeX, this.offsetY + shakeY);
      ctx.scale(this.scale, this.scale);

      // 1. Textured architectural background
      ctx.drawImage(this.bgCanvas, 0, 0);

      // 2. Volumetric spotlights & ambient dust
      this._drawLighting(ctx);
      this._drawDust(ctx);

      // 3. Launch bay floor markings & trajectory preview
      this._drawLaunchArea(ctx);

      // 4. Platforms, ramps, pillars & moving gates (+ shadows)
      this._drawPlatforms(ctx);

      // 5. Suspended Newton relay cables & spheres
      this._drawRelays(ctx);

      // 6. Elastic bumper obstacles
      this._drawBumpers(ctx);

      // 6.5. Level 1 introductory two-step visual hints
      this._drawLevel1Hints(ctx);

      // 7. Glowing Quantum Target Core
      this._drawTarget(ctx);

      // 8. Active launched Newton balls & ready launch ball
      this._drawBalls(ctx);

      // 9. Armored perimeter walls & corner brackets
      this._drawWalls(ctx);

      // 10. Shockwaves, spark particles & score popups
      this._drawShockwaves(ctx);
      this._drawParticles(ctx);
      this._drawPopups(ctx);

      ctx.restore();
    }

    _drawLighting(ctx) {
      const lz = this.physics.launchZone;
      const tgt = this.physics.target;

      ctx.save();
      // Cool cyan overhead gallery spotlight on Launch Bay
      const lCone = ctx.createLinearGradient(lz.x, WALL_THICKNESS, lz.x, lz.y + 80);
      lCone.addColorStop(0, "rgba(56, 189, 248, 0.16)");
      lCone.addColorStop(0.6, "rgba(56, 189, 248, 0.05)");
      lCone.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = lCone;
      ctx.beginPath();
      ctx.moveTo(lz.x - 45, WALL_THICKNESS);
      ctx.lineTo(lz.x + 45, WALL_THICKNESS);
      ctx.lineTo(lz.x + 175, ARENA_HEIGHT - WALL_THICKNESS);
      ctx.lineTo(lz.x - 125, ARENA_HEIGHT - WALL_THICKNESS);
      ctx.closePath();
      ctx.fill();

      // Warm central skylight beam
      const midCone = ctx.createLinearGradient(640, WALL_THICKNESS, 640, ARENA_HEIGHT);
      midCone.addColorStop(0, "rgba(251, 191, 36, 0.09)");
      midCone.addColorStop(0.7, "rgba(251, 191, 36, 0.02)");
      midCone.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = midCone;
      ctx.beginPath();
      ctx.moveTo(540, WALL_THICKNESS);
      ctx.lineTo(740, WALL_THICKNESS);
      ctx.lineTo(940, ARENA_HEIGHT - WALL_THICKNESS);
      ctx.lineTo(340, ARENA_HEIGHT - WALL_THICKNESS);
      ctx.closePath();
      ctx.fill();

      // Emerald halo beam on Target Core
      if (tgt && !tgt.hit) {
        const tCone = ctx.createLinearGradient(tgt.x, WALL_THICKNESS, tgt.x, tgt.y + 120);
        tCone.addColorStop(0, "rgba(16, 185, 129, 0.15)");
        tCone.addColorStop(0.6, "rgba(16, 185, 129, 0.05)");
        tCone.addColorStop(1, "rgba(16, 185, 129, 0)");
        ctx.fillStyle = tCone;
        ctx.beginPath();
        ctx.moveTo(tgt.x - 42, WALL_THICKNESS);
        ctx.lineTo(tgt.x + 42, WALL_THICKNESS);
        ctx.lineTo(tgt.x + 150, ARENA_HEIGHT - WALL_THICKNESS);
        ctx.lineTo(tgt.x - 150, ARENA_HEIGHT - WALL_THICKNESS);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawDust(ctx) {
      ctx.save();
      for (const d of this.dust) {
        ctx.fillStyle =
          d.hue === "amber"
            ? `rgba(253, 230, 138, ${d.alpha})`
            : `rgba(125, 211, 252, ${d.alpha})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _powerColor(power) {
      if (power < 0.08) return "#64748b";
      if (power < 0.45) return "#38bdf8";
      if (power < 0.72) return "#34d399";
      if (power < 0.9) return "#fbbf24";
      return "#fb7185";
    }

    _drawLaunchArea(ctx) {
      const lz = this.physics.launchZone;
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 3.8);
      const hovered = this.isHoveringLaunch && this.state !== GAME_STATES.AIMING;
      const aiming = this.state === GAME_STATES.AIMING;
      const pColor = this._powerColor(this.aimPower);

      ctx.save();
      // Ambient radial bay glow
      const halo = ctx.createRadialGradient(lz.x, lz.y, 12, lz.x, lz.y, lz.radius * (hovered ? 1.52 : 1.35));
      halo.addColorStop(0, `rgba(56, 189, 248, ${(hovered ? 0.34 : 0.2) + pulse * 0.1})`);
      halo.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lz.x, lz.y, lz.radius * (hovered ? 1.52 : 1.35), 0, Math.PI * 2);
      ctx.fill();

      // Calibrated dashed launch ring
      ctx.strokeStyle = hovered
        ? "rgba(125, 211, 252, 0.95)"
        : `rgba(56, 189, 248, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = hovered ? 2.6 : 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(lz.x, lz.y, lz.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner target reticle crosshairs
      ctx.strokeStyle = hovered ? "rgba(186, 230, 253, 0.65)" : "rgba(125, 211, 252, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lz.x - 16, lz.y);
      ctx.lineTo(lz.x + 16, lz.y);
      ctx.moveTo(lz.x, lz.y - 16);
      ctx.lineTo(lz.x, lz.y + 16);
      ctx.stroke();

      // Pedestal anchor label
      ctx.fillStyle = hovered ? "#bae6fd" : "rgba(56, 189, 248, 0.85)";
      ctx.font = "700 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        aiming ? "RELEASE TO LAUNCH" : hovered ? "DRAG BACK TO AIM" : "LAUNCH ZONE",
        lz.x,
        lz.y + lz.radius + 17
      );

      // Rich mouse aiming guide & dual power indicator while dragging
      if (aiming) {
        const powerAngle = Math.atan2(this.aimVy, this.aimVx);
        const perpX = -Math.sin(powerAngle) * 14;
        const perpY = Math.cos(powerAngle) * 14;

        // Twin elastic slingshot tether bands anchored on Launch Bay prongs
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(lz.x + perpX, lz.y + perpY);
        ctx.lineTo(this.pullX, this.pullY);
        ctx.moveTo(lz.x - perpX, lz.y - perpY);
        ctx.lineTo(this.pullX, this.pullY);
        ctx.stroke();

        // Anchor pins
        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.arc(lz.x + perpX, lz.y + perpY, 3.6, 0, Math.PI * 2);
        ctx.arc(lz.x - perpX, lz.y - perpY, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Circular radial power gauge track + active fill
        ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(lz.x, lz.y, lz.radius + 9, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = pColor;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(
          lz.x,
          lz.y,
          lz.radius + 9,
          -Math.PI * 0.5,
          -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, this.aimPower)
        );
        ctx.stroke();

        if (this.aimPower >= 0.08) {
          // Forward launch direction vector arrow
          const arrowLen = 38 + this.aimPower * 54;
          const ax = lz.x + Math.cos(powerAngle) * arrowLen;
          const ay = lz.y + Math.sin(powerAngle) * arrowLen;
          ctx.strokeStyle = pColor;
          ctx.fillStyle = pColor;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(lz.x, lz.y);
          ctx.lineTo(ax, ay);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - Math.cos(powerAngle - 0.44) * 11, ay - Math.sin(powerAngle - 0.44) * 11);
          ctx.lineTo(ax - Math.cos(powerAngle + 0.44) * 11, ay - Math.sin(powerAngle + 0.44) * 11);
          ctx.closePath();
          ctx.fill();

          // Gravity-curved trajectory preview with 1st-bounce reflection!
          const pts = this.physics.predictTrajectory(lz.x, lz.y, this.aimVx, this.aimVy, 34, 0.036, 18);
          for (let i = 0; i < pts.length; i++) {
            const t = i / pts.length;
            const r = Math.max(2, 5.4 * (1 - t * 0.62));
            const alpha = (0.9 * (1 - t * 0.72)).toFixed(3);
            ctx.fillStyle = pts[i].bounced
              ? `rgba(251, 191, 36, ${alpha})`
              : `rgba(125, 211, 252, ${alpha})`;
            ctx.beginPath();
            ctx.arc(pts[i].x, pts[i].y, r, 0, Math.PI * 2);
            ctx.fill();
          }

          if (pts.bouncePoint) {
            ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pts.bouncePoint.x, pts.bouncePoint.y, 10, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Compact Launch Power Indicator Card anchored cleanly near Launch Bay
        const cardX = Math.max(38, Math.min(ARENA_WIDTH - 210, lz.x + lz.radius + 22));
        const cardY = Math.max(46, Math.min(ARENA_HEIGHT - 122, lz.y - 38));
        ctx.fillStyle = "rgba(7, 14, 28, 0.9)";
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 1.4;
        this._roundRect(ctx, cardX, cardY, 168, 72, 10);
        ctx.fill();
        ctx.stroke();

        const pct = Math.round(this.aimPower * 100);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 9.5px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.fillText(this.aimPower < 0.08 ? "CANCEL ZONE" : "LAUNCH POWER", cardX + 12, cardY + 16);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.fillText(`${pct}%`, cardX + 156, cardY + 16);

        // Linear power bar
        ctx.fillStyle = "rgba(51, 65, 85, 0.8)";
        this._roundRect(ctx, cardX + 12, cardY + 25, 144, 9, 4.5);
        ctx.fill();
        if (this.aimPower > 0.02) {
          ctx.fillStyle = pColor;
          this._roundRect(ctx, cardX + 12, cardY + 25, Math.max(6, 144 * this.aimPower), 9, 4.5);
          ctx.fill();
        }

        // Angle & speed readout
        const spdM = (this.aimSpeed / 100).toFixed(1);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "600 10px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${Math.round(this.aimAngleDeg)}° · ${spdM} m/s`, cardX + 12, cardY + 51);

        ctx.fillStyle = "#64748b";
        ctx.font = "600 8.8px ui-monospace, monospace";
        ctx.fillText("RMB / Esc cancel", cardX + 12, cardY + 63);
      }

      ctx.restore();
    }

    _drawPlatforms(ctx) {
      for (const p of this.physics.platforms) {
        ctx.save();

        // Draw guide rail & pulsing visual warning path behind moving hazard gates
        if (p.motion) {
          const warnPulse = 0.5 + 0.5 * Math.sin(this.clock * 5.6 + (p.motion.phase || 0));
          ctx.save();
          ctx.strokeStyle = `rgba(245, 158, 11, ${(0.22 + warnPulse * 0.2).toFixed(3)})`;
          ctx.lineWidth = 4;
          ctx.setLineDash([8, 6]);
          ctx.lineCap = "round";
          ctx.beginPath();
          if (p.motion.axis === "y") {
            ctx.moveTo(p.baseX, p.baseY - p.motion.amp - p.h * 0.35);
            ctx.lineTo(p.baseX, p.baseY + p.motion.amp + p.h * 0.35);
          } else if (p.motion.axis === "x") {
            ctx.moveTo(p.baseX - p.motion.amp - p.w * 0.35, p.baseY);
            ctx.lineTo(p.baseX + p.motion.amp + p.w * 0.35, p.baseY);
          } else if (p.motion.axis === "orbit") {
            const rx = p.motion.ampX ?? p.motion.amp ?? 70;
            const ry = p.motion.ampY ?? p.motion.amp ?? 70;
            ctx.ellipse(p.baseX, p.baseY, rx, ry, 0, 0, Math.PI * 2);
          } else if (p.motion.axis === "diagonal") {
            const ax = p.motion.ampX ?? p.motion.amp ?? 80;
            const ay = p.motion.ampY ?? p.motion.amp ?? 80;
            ctx.moveTo(p.baseX - ax, p.baseY - ay);
            ctx.lineTo(p.baseX + ax, p.baseY + ay);
          }
          ctx.stroke();
          ctx.setLineDash([]);

          // End-stop warning LED dots for linear patrols
          ctx.fillStyle = warnPulse > 0.5 ? "#fb7185" : "#f59e0b";
          if (p.motion.axis === "y") {
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY - p.motion.amp - p.h * 0.35, 4.5, 0, Math.PI * 2);
            ctx.arc(p.baseX, p.baseY + p.motion.amp + p.h * 0.35, 4.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.motion.axis === "x") {
            ctx.beginPath();
            ctx.arc(p.baseX - p.motion.amp - p.w * 0.35, p.baseY, 4.5, 0, Math.PI * 2);
            ctx.arc(p.baseX + p.motion.amp + p.w * 0.35, p.baseY, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Drop shadow
        ctx.save();
        ctx.translate(p.x + 5, p.y + 9);
        ctx.rotate(p.angle);
        ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
        this._roundRect(ctx, -p.w * 0.5, -p.h * 0.5, p.w, p.h, 6);
        ctx.fill();
        ctx.restore();

        // Main platform body
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        const grad = ctx.createLinearGradient(0, -p.h * 0.5, 0, p.h * 0.5);
        if (p.style === "ramp") {
          grad.addColorStop(0, "#7dd3fc");
          grad.addColorStop(0.18, "#334155");
          grad.addColorStop(1, "#0f172a");
        } else if (p.style === "gate") {
          grad.addColorStop(0, "#fbbf24");
          grad.addColorStop(0.22, "#475569");
          grad.addColorStop(1, "#1e293b");
        } else if (p.style === "pillar") {
          grad.addColorStop(0, "#475569");
          grad.addColorStop(1, "#0f172a");
        } else {
          grad.addColorStop(0, "#64748b");
          grad.addColorStop(0.24, "#273549");
          grad.addColorStop(1, "#0f172a");
        }

        ctx.fillStyle = grad;
        this._roundRect(ctx, -p.w * 0.5, -p.h * 0.5, p.w, p.h, 6);
        ctx.fill();

        // Caution stripe overlay on moving gates
        if (p.style === "gate") {
          ctx.save();
          ctx.globalAlpha = 0.55;
          this._roundRect(ctx, -p.w * 0.5 + 3, -p.h * 0.5 + 3, p.w - 6, p.h - 6, 4);
          ctx.clip();
          ctx.fillStyle = this.hazardPattern;
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          ctx.restore();
        }

        // Top specular rim highlight / bounce flash
        ctx.fillStyle =
          p.flash > 0.1
            ? `rgba(56, 189, 248, ${0.4 + p.flash * 0.55})`
            : p.style === "ramp"
            ? "rgba(56, 189, 248, 0.72)"
            : p.style === "gate"
            ? "rgba(251, 191, 36, 0.72)"
            : "rgba(226, 232, 240, 0.34)";
        ctx.fillRect(-p.w * 0.5 + 6, -p.h * 0.5 + 1, p.w - 12, 3);

        // Border stroke
        ctx.strokeStyle =
          p.flash > 0.15
            ? "#38bdf8"
            : p.style === "gate"
            ? "rgba(245, 158, 11, 0.65)"
            : "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = p.flash > 0.15 ? 2 : 1.2;
        this._roundRect(ctx, -p.w * 0.5, -p.h * 0.5, p.w, p.h, 6);
        ctx.stroke();

        // Rivets on wide platforms
        if (p.w >= 110) {
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.arc(-p.w * 0.5 + 12, 0, 2.2, 0, Math.PI * 2);
          ctx.arc(p.w * 0.5 - 12, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    }

    _drawRelays(ctx) {
      if (this.physics.relays.length === 0) return;

      for (const rl of this.physics.relays) {
        ctx.save();
        // Braided suspension wires
        ctx.strokeStyle = rl.flash > 0.2 ? "#fde68a" : "rgba(203, 213, 225, 0.65)";
        ctx.lineWidth = rl.flash > 0.2 ? 2.2 : 1.6;
        ctx.beginPath();
        ctx.moveTo(rl.anchorX - 4, rl.anchorY);
        ctx.lineTo(rl.x, rl.y - rl.r * 0.9);
        ctx.moveTo(rl.anchorX + 4, rl.anchorY);
        ctx.lineTo(rl.x, rl.y - rl.r * 0.9);
        ctx.stroke();

        // Pivot eyelet
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(rl.anchorX, rl.anchorY, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Chrome Newton relay sphere
        this._drawChromeSphere(ctx, rl.x, rl.y, rl.r, rl.flash, "#fbbf24");
        ctx.restore();
      }
    }

    _drawBumpers(ctx) {
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 4.5);
      for (const bm of this.physics.bumpers) {
        const isCyan = bm.color === "cyan";
        const mainColor = isCyan ? "#38bdf8" : "#f59e0b";
        const brightColor = isCyan ? "#bae6fd" : "#fde68a";
        const r = bm.r * (1 + bm.flash * 0.16);

        ctx.save();
        // Outer glow
        const halo = ctx.createRadialGradient(bm.x, bm.y, r * 0.45, bm.x, bm.y, r * 1.9);
        halo.addColorStop(
          0,
          isCyan
            ? `rgba(56, 189, 248, ${0.32 + bm.flash * 0.45 + pulse * 0.08})`
            : `rgba(245, 158, 11, ${0.32 + bm.flash * 0.45 + pulse * 0.08})`
        );
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Metallic bumper collar
        const body = ctx.createRadialGradient(bm.x - r * 0.3, bm.y - r * 0.3, 2, bm.x, bm.y, r);
        body.addColorStop(0, "#ffffff");
        body.addColorStop(0.28, brightColor);
        body.addColorStop(0.68, mainColor);
        body.addColorStop(1, "#0f172a");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Inner dark ring cap
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();

        // Core center cap
        ctx.fillStyle = bm.flash > 0.25 ? "#ffffff" : "#1e293b";
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawLevel1Hints(ctx) {
      if (this.levelIndex !== 0) return;
      const targets = this.physics.targets || [];
      if (targets.length < 2) return;

      const crystal = targets.find((t) => t.kind === "crystal");
      const core = targets.find((t) => t.kind === "core");
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 3.4);

      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 2;

      // Step 1 guide: Launch Bay -> Crystal via launch ramp
      if (crystal && !crystal.hit) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.28 + pulse * 0.22).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(165, 525);
        ctx.quadraticCurveTo(380, 390, crystal.x - 18, crystal.y + 8);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(7, 14, 28, 0.86)";
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, crystal.x - 36, crystal.y + crystal.r + 14, 72, 22, 11);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#7dd3fc";
        ctx.font = "700 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("STEP 1", crystal.x, crystal.y + crystal.r + 25.5);

        // Update caption for step 1 only when step changes
        if (this.dom.captionText && this.state !== GAME_STATES.WON && this._lastLevel1Step !== 1) {
          this._lastLevel1Step = 1;
          this.dom.captionText.textContent =
            "Step 1: Drag back in the Launch Bay and release to shatter the cyan Crystal.";
        }
      } else if (core && !core.hit) {
        // Step 2 guide: Arc over divider / bank off bumper -> Quantum Core
        ctx.strokeStyle = `rgba(52, 211, 153, ${(0.32 + pulse * 0.24).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(165, 525);
        ctx.quadraticCurveTo(640, 145, core.x - 16, core.y - 8);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(7, 14, 28, 0.86)";
        ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, core.x - 36, core.y + core.r + 14, 72, 22, 11);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#6ee7b7";
        ctx.font = "700 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("STEP 2", core.x, core.y + core.r + 25.5);

        // Update caption for step 2 only when step changes
        if (this.dom.captionText && this.state !== GAME_STATES.WON && this._lastLevel1Step !== 2) {
          this._lastLevel1Step = 2;
          this.dom.captionText.textContent =
            "Step 2: Launch with more power to arc over the divider (or bank off the bumper) into the Core!";
        }
      }

      ctx.restore();
    }

    _drawTarget(ctx) {
      const targets = this.physics.targets || [];
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 4.2);

      for (const tgt of targets) {
        if (tgt.hit) continue;

        const r = tgt.r * (1 + tgt.flash * 0.14);
        const sx = tgt.shake > 0.02 ? (Math.random() - 0.5) * tgt.shake * 7 : 0;
        const sy = tgt.shake > 0.02 ? (Math.random() - 0.5) * tgt.shake * 7 : 0;
        const tx = tgt.x + sx;
        const ty = tgt.y + sy;

        const isCrystal = tgt.kind === "crystal";
        const isArmored = tgt.kind === "armored";
        const main = isCrystal ? "#38bdf8" : isArmored ? "#f59e0b" : "#34d399";
        const light = isCrystal ? "#e0f2fe" : isArmored ? "#fef3c7" : "#ecfdf5";
        const mid = isCrystal ? "#7dd3fc" : isArmored ? "#fcd34d" : "#6ee7b7";
        const deep = isCrystal ? "#0369a1" : isArmored ? "#b45309" : "#059669";

        ctx.save();
        // Ambient halo glow
        const glow = ctx.createRadialGradient(tx, ty, r * 0.3, tx, ty, r * 2.4);
        glow.addColorStop(
          0,
          isCrystal
            ? `rgba(56, 189, 248, ${0.44 + tgt.flash * 0.4 + pulse * 0.14})`
            : isArmored
            ? `rgba(245, 158, 11, ${0.46 + tgt.flash * 0.4 + pulse * 0.14})`
            : `rgba(16, 185, 129, ${0.46 + tgt.flash * 0.4 + pulse * 0.16})`
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Rotating outer segmented energy ring
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(this.clock * (isCrystal ? -1.8 : 1.4));
        ctx.strokeStyle = tgt.flash > 0.25 ? "#ffffff" : main;
        ctx.lineWidth = isArmored ? 3.8 : 2.8;
        ctx.setLineDash(isArmored ? [16, 7] : [10, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 9 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Target body
        const core = ctx.createRadialGradient(tx - r * 0.28, ty - r * 0.28, 2, tx, ty, r);
        core.addColorStop(0, light);
        core.addColorStop(0.35, mid);
        core.addColorStop(0.72, deep);
        core.addColorStop(1, "#021814");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fill();

        // Inner bullseye / crack indicator for damaged armored targets
        ctx.strokeStyle = tgt.maxHp > 1 && tgt.hp < tgt.maxHp ? "#fb7185" : "rgba(253, 230, 138, 0.9)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 0.52, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = tgt.flash > 0.2 ? "#ffffff" : "#fef3c7";
        ctx.beginPath();
        ctx.arc(tx, ty, 4.6, 0, Math.PI * 2);
        ctx.fill();

        // HP pips below multi-HP targets
        if (tgt.maxHp > 1) {
          for (let i = 0; i < tgt.maxHp; i++) {
            const px = tx + (i - (tgt.maxHp - 1) * 0.5) * 12;
            const py = ty + r + 15;
            ctx.fillStyle = i < tgt.hp ? "#fbbf24" : "rgba(71, 85, 105, 0.65)";
            ctx.beginPath();
            ctx.arc(px, py, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Compact label above target
        ctx.fillStyle = main;
        ctx.font = "700 9.5px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          isCrystal ? "CRYSTAL" : isArmored ? `ARMOR ${tgt.hp}/${tgt.maxHp}` : "TARGET CORE",
          tx,
          ty - r - 18
        );
        ctx.restore();
      }
    }

    _drawBalls(ctx) {
      // Draw ready ball inside the launch bay
      const showReadyBall =
        (this.state === GAME_STATES.READY ||
          this.state === GAME_STATES.AIMING ||
          this.state === GAME_STATES.MENU) &&
        this.shotsLeft > 0;
      if (showReadyBall) {
        const isAim = this.state === GAME_STATES.AIMING;
        const bx = isAim ? this.pullX : this.physics.launchZone.x;
        const by = isAim ? this.pullY : this.physics.launchZone.y;
        this._drawChromeSphere(ctx, bx, by, 18, isAim ? 0.55 : 0.15, "#38bdf8");
      }

      // Draw launched balls with kinetic trails
      for (const ball of this.physics.balls) {
        if (ball.trail.length > 1) {
          ctx.save();
          for (let i = 1; i < ball.trail.length; i++) {
            const p0 = ball.trail[i - 1];
            const p1 = ball.trail[i];
            const t = i / ball.trail.length;
            ctx.strokeStyle = `rgba(56, 189, 248, ${(t * 0.42).toFixed(3)})`;
            ctx.lineWidth = ball.r * 0.72 * t;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }
        this._drawChromeSphere(ctx, ball.x, ball.y, ball.r, ball.flash, "#38bdf8", ball);

        // Subtle live velocity vector arrow when Physics Telemetry is enabled
        if (this.showTelemetry && ball.speed > 45) {
          const vScale = Math.min(0.11, 74 / ball.speed);
          const ex = ball.x + ball.vx * vScale;
          const ey = ball.y + ball.vy * vScale;
          const ang = Math.atan2(ball.vy, ball.vx);
          ctx.save();
          ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
          ctx.fillStyle = "rgba(56, 189, 248, 0.85)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ball.x, ball.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - Math.cos(ang - 0.48) * 7, ey - Math.sin(ang - 0.48) * 7);
          ctx.lineTo(ex - Math.cos(ang + 0.48) * 7, ey - Math.sin(ang + 0.48) * 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    _drawChromeSphere(ctx, x, y, r, flash, accent, physBall = null) {
      ctx.save();

      // Subtle elastic squash-and-stretch on impact bounces
      if (physBall && physBall.squash > 0.01) {
        const s = physBall.squash;
        ctx.translate(x, y);
        ctx.rotate(physBall.squashAngle);
        ctx.scale(1 - s * 0.75, 1 + s * 0.55);
        ctx.rotate(-physBall.squashAngle);
        ctx.translate(-x, -y);
      }

      if (flash > 0.08) {
        const halo = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.85);
        halo.addColorStop(0, accent);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = flash * 0.55;
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const grad = ctx.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.08, x, y, r);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.24, "#e2e8f0");
      grad.addColorStop(0.58, "#64748b");
      grad.addColorStop(0.86, "#1e293b");
      grad.addColorStop(1, "#090f1d");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      // Rotating brushed meridian seam so rolling & angular spin are clearly visible
      if (physBall) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(physBall.angle);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, -0.7, 0.7);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, Math.PI - 0.55, Math.PI + 0.55);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = flash > 0.2 ? accent : "rgba(226, 232, 240, 0.42)";
      ctx.lineWidth = flash > 0.2 ? 2 : 1.1;
      ctx.stroke();

      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      ctx.ellipse(x - r * 0.32, y - r * 0.34, r * 0.25, r * 0.14, -0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawWalls(ctx) {
      const w = ARENA_WIDTH;
      const h = ARENA_HEIGHT;
      const t = WALL_THICKNESS;

      ctx.save();
      const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
      wallGrad.addColorStop(0, "#334155");
      wallGrad.addColorStop(0.5, "#1e293b");
      wallGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = wallGrad;

      // Top, bottom, left, right armored steel frame
      ctx.fillRect(0, 0, w, t);
      ctx.fillRect(0, h - t, w, t);
      ctx.fillRect(0, 0, t, h);
      ctx.fillRect(w - t, 0, t, h);

      // Inner luminous safety border line
      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(t, t, w - t * 2, h - t * 2);

      // Subtle caution strip accents inside corners
      const corners = [
        [0, 0],
        [w - 44, 0],
        [0, h - t],
        [w - 44, h - t],
      ];
      ctx.fillStyle = this.hazardPattern;
      corners.forEach(([cx, cy]) => {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.fillRect(cx, cy, 44, t);
        ctx.restore();
      });

      // Corner mounting rivets
      const bolts = [
        [14, 14],
        [w - 14, 14],
        [14, h - 14],
        [w - 14, h - 14],
      ];
      bolts.forEach(([bx, by]) => {
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(bx, by, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(bx, by, 1.4, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    }

    _drawShockwaves(ctx) {
      ctx.save();
      for (const s of this.shockwaves) {
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.6;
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

    _drawPopups(ctx) {
      ctx.save();
      for (const pop of this.popups) {
        const a = Math.max(0, pop.life / pop.maxLife);
        ctx.globalAlpha = a;
        ctx.font = "800 15px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#050a14";
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      const rad = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    }

    _loop(ts) {
      if (!this.lastTime) this.lastTime = ts;
      const rawDt = Math.max(0, (ts - this.lastTime) / 1000);
      this.lastTime = ts;
      const frameDt = Math.min(MAX_ACCUM_DT, rawDt);

      // Rolling FPS meter
      this.fpsFrames += 1;
      this.fpsClock += rawDt;
      if (this.fpsClock >= 0.4) {
        this.fps = Math.min(240, this.fpsFrames / this.fpsClock);
        this.fpsFrames = 0;
        this.fpsClock = 0;
      }

      if (this.state !== GAME_STATES.PAUSED) {
        this.accumulator = Math.min(MAX_ACCUM_DT, this.accumulator + frameDt);
        while (this.accumulator >= FIXED_DT) {
          this._updateFixed(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }
      }

      this._render();

      // Throttle timer HUD & telemetry DOM updates to avoid per-frame layout thrashing
      this._telemetryTimer += rawDt;
      if (this._telemetryTimer >= 0.1) {
        this._telemetryTimer = 0;
        this._updateTelemetryHUD();
      }
      if (this.dom.hudTimer) {
        const secs = Math.max(0, Math.ceil(this.timeRemaining));
        const mm = String(Math.floor(secs / 60)).padStart(2, "0");
        const ss = String(secs % 60).padStart(2, "0");
        const timerText = `${mm}:${ss}`;
        if (timerText !== this._lastHudTimerText) {
          this._lastHudTimerText = timerText;
          this.dom.hudTimer.textContent = timerText;
          this.dom.hudTimer.className = secs <= 10 ? "value amber" : "value cyan";
        }
      }
      requestAnimationFrame((t) => this._loop(t));
    }
  }

  global.GAME_STATES = GAME_STATES;

  global.NewtonArenaGame = NewtonArenaGame;
  window.addEventListener("DOMContentLoaded", () => {
    global.game = new NewtonArenaGame();
  });
})(window);
