/**
 * G0403: Newton Ball - 2D Physics Arena Engine
 * Handles rigid-circle kinematics, walls, angled platforms, moving obstacles,
 * elastic bumpers, relay Newton balls, target detection, and trajectory preview.
 */
(function (global) {
  "use strict";

  const ARENA_WIDTH = 1280;
  const ARENA_HEIGHT = 720;
  const WALL_THICKNESS = 28;
  const PIXELS_PER_METER = 100;

  class ArenaPhysics {
    constructor(options = {}) {
      this.width = options.width ?? ARENA_WIDTH;
      this.height = options.height ?? ARENA_HEIGHT;
      this.wall = options.wall ?? WALL_THICKNESS;
      this.gravity = options.gravity ?? 760; // px/s^2
      this.airDrag = options.airDrag ?? 0.04; // velocity damping per sec
      this.substeps = options.substeps ?? 10;
      this.maxLaunchSpeed = options.maxLaunchSpeed ?? 1160;
      this.maxPullDistance = options.maxPullDistance ?? 165;

      this.platforms = []; // static & moving oriented rectangles
      this.bumpers = []; // elastic circular obstacles
      this.relays = []; // interactive suspended/free Newton relay spheres
      this.target = null; // glowing target core object
      this.launchZone = { x: 145, y: 505, radius: 74 };

      this.balls = []; // active launched balls
      this.time = 0;

      // Real-time external control force input (normalized -1..1)
      this.controlInput = { x: 0, y: 0 };
      this.controlForce = 560; // px/s^2 per unit mass (F = m * a)
      this.maxBallSpeed = 1480; // px/s safety clamp against runaway chains

      // Event hooks
      this.onWallHit = options.onWallHit || null;
      this.onPlatformHit = options.onPlatformHit || null;
      this.onBumperHit = options.onBumperHit || null;
      this.onRelayHit = options.onRelayHit || null;
      this.onTargetDamage = options.onTargetDamage || null;
      this.onTargetHit = options.onTargetHit || null;
      this.onJump = options.onJump || null;
    }

    setControlInput(x, y = 0) {
      this.controlInput.x = Math.max(-1, Math.min(1, x));
      this.controlInput.y = Math.max(-1, Math.min(1, y));
    }

    tryJump() {
      const ball = this.balls[this.balls.length - 1];
      if (!ball || (!ball.grounded && ball.groundedTimer <= 0)) return false;
      const jumpImpulse = 430; // vertical velocity boost
      ball.vy = Math.min(ball.vy, 0) - jumpImpulse;
      ball.grounded = false;
      ball.groundedTimer = 0;
      ball.squash = 0.24;
      ball.squashAngle = Math.PI * 0.5;
      ball.flash = 0.65;
      if (typeof this.onJump === "function") {
        this.onJump({ x: ball.x, y: ball.y + ball.r, ball });
      }
      return true;
    }

    loadArena(def) {
      this.gravity = def.gravity ?? 760;
      this.airDrag = def.airDrag ?? 0.04;
      this.time = 0;
      this.balls = [];

      this.launchZone = {
        x: def.launchZone.x,
        y: def.launchZone.y,
        radius: def.launchZone.radius ?? 76,
      };

      this.platforms = (def.platforms || []).map((p, idx) => ({
        id: idx,
        x: p.x, // center x
        y: p.y, // center y
        baseX: p.x,
        baseY: p.y,
        w: p.w,
        h: p.h,
        angle: ((p.angle || 0) * Math.PI) / 180,
        restitution: p.restitution ?? 0.72,
        friction: p.friction ?? 0.06,
        style: p.style || "steel", // "steel" | "ramp" | "gate" | "pillar"
        motion: p.motion || null, // { axis: "x"|"y", amp, speed, phase }
        vx: 0,
        vy: 0,
        flash: 0,
      }));

      this.bumpers = (def.bumpers || []).map((b, idx) => ({
        id: idx,
        x: b.x,
        y: b.y,
        r: b.r ?? 26,
        restitution: b.restitution ?? 1.18,
        kick: b.kick ?? 190,
        points: b.points ?? 100,
        color: b.color || "amber",
        flash: 0,
      }));

      this.relays = (def.relays || []).map((rl, idx) => ({
        id: idx,
        anchorX: rl.x,
        anchorY: rl.y - (rl.cableLen ?? 120),
        cableLen: rl.cableLen ?? 120,
        x: rl.x,
        y: rl.y,
        theta: 0,
        omega: 0,
        vx: 0,
        vy: 0,
        r: rl.r ?? 20,
        mass: rl.mass ?? 1,
        flash: 0,
      }));

      const rawTargets = Array.isArray(def.targets) && def.targets.length > 0
        ? def.targets
        : def.target
        ? [def.target]
        : [];

      this.targets = rawTargets.map((t, idx) => ({
        id: idx,
        x: t.x,
        y: t.y,
        r: t.r ?? 30,
        hp: t.hp ?? 1,
        maxHp: t.hp ?? 1,
        points: t.points ?? (t.kind === "crystal" ? 250 : 500),
        kind: t.kind || "core", // "core" | "crystal" | "armored"
        hit: false,
        flash: 0,
        shake: 0,
        pulse: 0,
      }));
      this.target = this.targets[0] || null;
    }

    getRemainingTargetsCount() {
      let count = 0;
      for (const t of this.targets) {
        if (!t.hit) count += 1;
      }
      return count;
    }

    getTotalTargetsCount() {
      return this.targets.length;
    }

    allTargetsCleared() {
      return this.targets.length > 0 && this.getRemainingTargetsCount() === 0;
    }

    /**
     * Independent per-target status snapshot for HUD & game state tracking.
     */
    getTargetStatuses() {
      return this.targets.map((t) => ({
        id: t.id,
        kind: t.kind,
        hp: t.hp,
        maxHp: t.maxHp,
        cleared: t.hit,
        x: t.x,
        y: t.y,
      }));
    }

    spawnBall(x, y, vx, vy, r = 18) {
      const ball = {
        x,
        y,
        vx,
        vy,
        ax: 0,
        ay: this.gravity,
        speed: Math.hypot(vx, vy),
        angle: 0, // rotation radians
        omega: vx / Math.max(1, r) * 0.35, // angular velocity rad/s
        r,
        mass: 1,
        momentumX: vx,
        momentumY: vy,
        momentum: Math.hypot(vx, vy),
        restitution: 0.74,
        grounded: false,
        groundedTimer: 0,
        squash: 0,
        squashAngle: 0,
        alive: true,
        age: 0,
        bounces: 0,
        hitBumpers: 0,
        hitRelays: 0,
        restTimer: 0,
        flash: 0,
        trail: [],
      };
      this.balls.push(ball);
      return ball;
    }

    /**
     * Computes instantaneous net acceleration vector from gravity, linear air drag,
     * and active player control force (a = F_net / m).
     */
    computeAcceleration(vx, vy, controlX = 0, mass = 1) {
      const fx = controlX * this.controlForce - this.airDrag * vx * mass;
      const fy = mass * this.gravity - this.airDrag * vy * mass;
      return {
        ax: fx / mass,
        ay: fy / mass,
      };
    }

    /**
     * Returns live physics telemetry (gravity, velocity, acceleration, momentum, spin, energy)
     * for the primary active ball (or ready launch state).
     */
    getTelemetry() {
      const floorY = this.height - this.wall;
      const gMeters = this.gravity / PIXELS_PER_METER;
      const active = this.balls[this.balls.length - 1];

      if (!active) {
        const hMeters = Math.max(0, (floorY - this.launchZone.y) / PIXELS_PER_METER);
        const pe = gMeters * hMeters;
        return {
          hasBall: false,
          g: gMeters,
          vx: 0,
          vy: 0,
          ax: 0,
          ay: gMeters,
          speed: 0,
          momentum: 0,
          omega: 0,
          grounded: false,
          ke: 0,
          pe,
          te: pe,
        };
      }

      const vxM = active.vx / PIXELS_PER_METER;
      const vyM = active.vy / PIXELS_PER_METER;
      const axM = active.ax / PIXELS_PER_METER;
      const ayM = active.ay / PIXELS_PER_METER;
      const speedM = Math.hypot(vxM, vyM);
      const hMeters = Math.max(0, (floorY - (active.y + active.r)) / PIXELS_PER_METER);
      const ke = 0.5 * active.mass * speedM * speedM;
      const pe = active.mass * gMeters * hMeters;

      return {
        hasBall: true,
        g: gMeters,
        vx: vxM,
        vy: vyM,
        ax: axM,
        ay: ayM,
        speed: speedM,
        momentum: active.mass * speedM,
        omega: active.omega,
        grounded: active.grounded,
        ke,
        pe,
        te: ke + pe,
      };
    }

    computeLaunchVelocity(pullX, pullY) {
      const lz = this.launchZone;
      let dx = lz.x - pullX;
      let dy = lz.y - pullY;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) return { vx: 0, vy: 0, power: 0, pullX: lz.x, pullY: lz.y };

      const clampedDist = Math.min(dist, this.maxPullDistance);
      const scale = clampedDist / dist;
      dx *= scale;
      dy *= scale;

      const power = clampedDist / this.maxPullDistance;
      const speed = power * this.maxLaunchSpeed;
      const vx = (dx / clampedDist) * speed;
      const vy = (dy / clampedDist) * speed;
      const angleDeg = (Math.atan2(-vy, vx) * 180) / Math.PI;

      return {
        vx,
        vy,
        power,
        speed,
        angleDeg,
        pullX: lz.x - dx,
        pullY: lz.y - dy,
      };
    }

    /**
     * Deterministic trajectory preview matching arena gravity, drag,
     * and first bounce reflection off walls and static platforms/ramps.
     */
    predictTrajectory(startX, startY, vx, vy, steps = 34, stepDt = 0.036, ballR = 18) {
      const pts = [];
      let x = startX;
      let y = startY;
      let curVx = vx;
      let curVy = vy;
      let bounced = false;
      let bouncePoint = null;

      const minX = this.wall + ballR;
      const maxX = this.width - this.wall - ballR;
      const minY = this.wall + ballR;
      const maxY = this.height - this.wall - ballR;

      for (let i = 0; i < steps; i++) {
        const acc = this.computeAcceleration(curVx, curVy);
        curVx += acc.ax * stepDt;
        curVy += acc.ay * stepDt;
        x += curVx * stepDt;
        y += curVy * stepDt;

        // Perimeter wall reflection
        if (!bounced) {
          if (x < minX) {
            x = minX;
            curVx = Math.abs(curVx) * 0.74;
            bounced = true;
            bouncePoint = { x, y };
          } else if (x > maxX) {
            x = maxX;
            curVx = -Math.abs(curVx) * 0.74;
            bounced = true;
            bouncePoint = { x, y };
          } else if (y < minY) {
            y = minY;
            curVy = Math.abs(curVy) * 0.74;
            bounced = true;
            bouncePoint = { x, y };
          } else if (y > maxY) {
            y = maxY;
            curVy = -Math.abs(curVy) * 0.68;
            bounced = true;
            bouncePoint = { x, y };
          }
        } else if (x < minX || x > maxX || y < minY || y > maxY) {
          break;
        }

        // Static platform / ramp reflection (skip moving gates for honest prediction)
        if (!bounced) {
          for (const p of this.platforms) {
            if (p.motion) continue;
            const cos = Math.cos(-p.angle);
            const sin = Math.sin(-p.angle);
            const rx = x - p.x;
            const ry = y - p.y;
            const lx = rx * cos - ry * sin;
            const ly = rx * sin + ry * cos;
            const hw = p.w * 0.5;
            const hh = p.h * 0.5;
            const cx = Math.max(-hw, Math.min(hw, lx));
            const cy = Math.max(-hh, Math.min(hh, ly));
            const dx = lx - cx;
            const dy = ly - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 < ballR * ballR && d2 > 0.0001) {
              const d = Math.sqrt(d2);
              const lnx = dx / d;
              const lny = dy / d;
              const wCos = Math.cos(p.angle);
              const wSin = Math.sin(p.angle);
              const nx = lnx * wCos - lny * wSin;
              const ny = lnx * wSin + lny * wCos;
              const vn = curVx * nx + curVy * ny;
              if (vn < 0) {
                x += nx * (ballR - d);
                y += ny * (ballR - d);
                curVx -= (1 + p.restitution) * vn * nx;
                curVy -= (1 + p.restitution) * vn * ny;
                bounced = true;
                bouncePoint = { x, y };
                break;
              }
            }
          }
        }

        pts.push({ x, y, bounced });
      }
      pts.bouncePoint = bouncePoint;
      return pts;
    }

    step(dt) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.035);
      if (clampedDt === 0) return;

      // Adaptive anti-tunneling substepping: guarantee max travel < 0.45 * ballRadius per substep
      let maxSpeed = 0;
      for (const b of this.balls) {
        const s = Math.hypot(b.vx, b.vy);
        if (s > maxSpeed) maxSpeed = s;
      }
      const maxDisp = maxSpeed * clampedDt;
      const requiredSubsteps = Math.ceil(maxDisp / 7.5);
      const effectiveSubsteps = Math.max(this.substeps, Math.min(36, requiredSubsteps));
      const subDt = clampedDt / effectiveSubsteps;

      for (let s = 0; s < effectiveSubsteps; s++) {
        this.time += subDt;
        this._updateMovingPlatforms(subDt);
        this._updateRelays(subDt);
        this._updateBalls(subDt);
      }

      // Fade hit flashes & record trails
      for (const p of this.platforms) p.flash = Math.max(0, p.flash - clampedDt * 4.5);
      for (const b of this.bumpers) b.flash = Math.max(0, b.flash - clampedDt * 3.8);
      for (const rl of this.relays) rl.flash = Math.max(0, rl.flash - clampedDt * 4.2);
      for (const t of this.targets) {
        t.flash = Math.max(0, t.flash - clampedDt * 4.5);
        t.shake = Math.max(0, t.shake - clampedDt * 5.2);
      }

      for (const ball of this.balls) {
        ball.speed = Math.hypot(ball.vx, ball.vy);
        ball.momentumX = ball.mass * ball.vx;
        ball.momentumY = ball.mass * ball.vy;
        ball.momentum = ball.mass * ball.speed;
        ball.squash = Math.max(0, ball.squash - clampedDt * 2.8);
        ball.flash = Math.max(0, ball.flash - clampedDt * 5);
        ball.age += clampedDt;
        const spd = Math.hypot(ball.vx, ball.vy);
        if (spd > 45) {
          ball.trail.push({ x: ball.x, y: ball.y, spd });
          if (ball.trail.length > 22) ball.trail.shift();
        } else if (ball.trail.length > 0) {
          ball.trail.shift();
        }
        if (spd < 28 && ball.age > 0.65) {
          ball.restTimer += clampedDt;
        } else {
          ball.restTimer = 0;
        }
      }
    }

    _updateMovingPlatforms(dt) {
      const invDt = dt > 0 ? 1 / dt : 0;
      for (const p of this.platforms) {
        if (!p.motion) continue;
        const prevX = p.x;
        const prevY = p.y;
        const phase = p.motion.phase || 0;
        const t = this.time * p.motion.speed + phase;

        if (p.motion.axis === "x") {
          p.x = p.baseX + Math.sin(t) * p.motion.amp;
        } else if (p.motion.axis === "y") {
          p.y = p.baseY + Math.sin(t) * p.motion.amp;
        } else if (p.motion.axis === "orbit") {
          const rx = p.motion.ampX ?? p.motion.amp ?? 70;
          const ry = p.motion.ampY ?? p.motion.amp ?? 70;
          p.x = p.baseX + Math.cos(t) * rx;
          p.y = p.baseY + Math.sin(t) * ry;
        } else if (p.motion.axis === "diagonal") {
          const s = Math.sin(t);
          const ax = p.motion.ampX ?? p.motion.amp ?? 80;
          const ay = p.motion.ampY ?? p.motion.amp ?? 80;
          p.x = p.baseX + s * ax;
          p.y = p.baseY + s * ay;
        }

        // True platform velocity in px/s for exact relative-velocity collisions
        p.vx = (p.x - prevX) * invDt;
        p.vy = (p.y - prevY) * invDt;
      }
    }

    _updateRelays(dt) {
      if (this.relays.length === 0) return;

      const damp = Math.max(0, 1 - 0.14 * dt);
      for (const rl of this.relays) {
        const gOverL = (this.gravity * 0.95) / Math.max(40, rl.cableLen);
        const alpha = -gOverL * Math.sin(rl.theta);
        rl.omega = (rl.omega + alpha * dt) * damp;
        rl.theta += rl.omega * dt;
        rl.theta = Math.max(-1.28, Math.min(1.28, rl.theta));
        this._syncRelayCartesian(rl);
      }

      // Pairwise elastic collisions between suspended relay Newton spheres!
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < this.relays.length; i++) {
          for (let j = i + 1; j < this.relays.length; j++) {
            const a = this.relays[i];
            const b = this.relays[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDist = a.r + b.r;
            const distSq = dx * dx + dy * dy;
            if (distSq >= minDist * minDist || distSq === 0) continue;

            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const imp = (-(1 + 0.985) * vn) / (1 / a.mass + 1 / b.mass);
              a.vx -= (imp * nx) / a.mass;
              a.vy -= (imp * ny) / a.mass;
              b.vx += (imp * nx) / b.mass;
              b.vy += (imp * ny) / b.mass;
              this._syncRelayOmega(a);
              this._syncRelayOmega(b);

              if (Math.abs(vn) > 65) {
                a.flash = 1;
                b.flash = 1;
                if (pass === 0 && typeof this.onRelayHit === "function") {
                  this.onRelayHit({
                    x: (a.x + b.x) * 0.5,
                    y: (a.y + b.y) * 0.5,
                    speed: Math.abs(vn),
                    isChain: true,
                  });
                }
              }
            }

            if (overlap > 0.01) {
              const corr = overlap * 0.5;
              a.x -= nx * corr;
              a.y -= ny * corr;
              b.x += nx * corr;
              b.y += ny * corr;
              a.theta = Math.atan2(a.x - a.anchorX, a.y - a.anchorY);
              b.theta = Math.atan2(b.x - b.anchorX, b.y - b.anchorY);
              this._syncRelayCartesian(a);
              this._syncRelayCartesian(b);
            }
          }
        }
      }

      // Check relay ball hitting any active Target
      for (const rl of this.relays) {
        for (const t of this.targets) {
          if (t.hit) continue;
          const dx = t.x - rl.x;
          const dy = t.y - rl.y;
          const minDist = t.r + rl.r;
          if (dx * dx + dy * dy <= minDist * minDist) {
            rl.flash = 1;
            this._applyTargetImpact(t, rl.x, rl.y, Math.hypot(rl.vx, rl.vy), true, null);
          }
        }
      }
    }

    _syncRelayCartesian(rl) {
      const s = Math.sin(rl.theta);
      const c = Math.cos(rl.theta);
      rl.x = rl.anchorX + rl.cableLen * s;
      rl.y = rl.anchorY + rl.cableLen * c;
      rl.vx = rl.omega * rl.cableLen * c;
      rl.vy = -rl.omega * rl.cableLen * s;
    }

    _syncRelayOmega(rl) {
      const s = Math.sin(rl.theta);
      const c = Math.cos(rl.theta);
      rl.omega = (rl.vx * c - rl.vy * s) / Math.max(40, rl.cableLen);
    }

    _updateBalls(dt) {
      const minX = this.wall;
      const maxX = this.width - this.wall;
      const minY = this.wall;
      const maxY = this.height - this.wall;

      for (const ball of this.balls) {
        if (!ball.alive) continue;

        ball.grounded = false;
        ball.groundedTimer = Math.max(0, ball.groundedTimer - dt);

        // Explicit Newton's 2nd Law: a = F_net / m -> v += a*dt -> p += v*dt
        const acc = this.computeAcceleration(
          ball.vx,
          ball.vy,
          this.controlInput.x,
          ball.mass
        );
        ball.ax = acc.ax;
        ball.ay = acc.ay;

        ball.vx += ball.ax * dt;
        ball.vy += ball.ay * dt;

        // Safety clamp against extreme multi-bumper chains
        const curSpeed = Math.hypot(ball.vx, ball.vy);
        if (curSpeed > this.maxBallSpeed) {
          const s = this.maxBallSpeed / curSpeed;
          ball.vx *= s;
          ball.vy *= s;
        }
        ball.speed = Math.hypot(ball.vx, ball.vy);
        ball.momentumX = ball.mass * ball.vx;
        ball.momentumY = ball.mass * ball.vy;
        ball.momentum = ball.mass * ball.speed;

        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        // Natural rotational angle integration with subtle air spin decay
        ball.angle += ball.omega * dt;
        ball.omega *= Math.max(0, 1 - 0.12 * dt);

        // 1. Arena Perimeter Walls (first pass)
        this._clampToWalls(ball, minX, maxX, minY, maxY, true);

        // 2. Iterative solver passes prevent tunneling/pinching between walls, gates & platforms
        for (let pass = 0; pass < 2; pass++) {
          for (const p of this.platforms) {
            this._collideBallPlatform(ball, p, pass === 0);
          }
          // Re-clamp perimeter walls after every platform correction so a ball can never escape
          this._clampToWalls(ball, minX, maxX, minY, maxY, pass === 0);
        }

        // 3. Elastic Bumper Obstacles
        for (const bm of this.bumpers) {
          const dx = ball.x - bm.x;
          const dy = ball.y - bm.y;
          const minDist = ball.r + bm.r;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) continue;

          const dist = distSq > 0.00001 ? Math.sqrt(distSq) : 0;
          const nx = dist > 0 ? dx / dist : 1;
          const ny = dist > 0 ? dy / dist : 0;
          ball.x = bm.x + nx * minDist;
          ball.y = bm.y + ny * minDist;

          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            ball.vx -= (1 + bm.restitution) * vn * nx;
            ball.vy -= (1 + bm.restitution) * vn * ny;
            // Extra pinball kick outward (still bounded by maxBallSpeed)
            ball.vx += nx * bm.kick;
            ball.vy += ny * bm.kick;
            const bSpd = Math.hypot(ball.vx, ball.vy);
            if (bSpd > this.maxBallSpeed) {
              const s = this.maxBallSpeed / bSpd;
              ball.vx *= s;
              ball.vy *= s;
            }
          }

          ball.bounces += 1;
          ball.hitBumpers += 1;
          ball.flash = 1;
          ball.omega += ((ball.vx * -ny + ball.vy * nx) / Math.max(1, ball.r)) * 0.4;
          this._applySquash(ball, Math.max(220, Math.abs(vn) * 1.4), Math.atan2(ny, nx));
          bm.flash = 1;

          if (typeof this.onBumperHit === "function") {
            this.onBumperHit({
              x: bm.x + nx * bm.r,
              y: bm.y + ny * bm.r,
              speed: Math.hypot(ball.vx, ball.vy),
              bumper: bm,
              ball,
            });
          }
        }

        // 4. Newton Relay Suspended Balls (exact impulse momentum transfer)
        for (const rl of this.relays) {
          const dx = rl.x - ball.x;
          const dy = rl.y - ball.y;
          const minDist = ball.r + rl.r;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) continue;

          const dist = distSq > 0.00001 ? Math.sqrt(distSq) : 0;
          const nx = dist > 0 ? dx / dist : 1;
          const ny = dist > 0 ? dy / dist : 0;
          const overlap = minDist - dist;

          const invM1 = 1 / ball.mass;
          const invM2 = 1 / rl.mass;
          const totalInv = invM1 + invM2;
          ball.x -= nx * overlap * (invM1 / totalInv);
          ball.y -= ny * overlap * (invM1 / totalInv);
          rl.x += nx * overlap * (invM2 / totalInv);
          rl.y += ny * overlap * (invM2 / totalInv);

          const rvx = rl.vx - ball.vx;
          const rvy = rl.vy - ball.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const j = (-(1 + 0.96) * vn) / totalInv;
            ball.vx -= j * nx * invM1;
            ball.vy -= j * ny * invM1;
            rl.vx += j * nx * invM2;
            rl.vy += j * ny * invM2;
            rl.theta = Math.atan2(rl.x - rl.anchorX, rl.y - rl.anchorY);
            this._syncRelayOmega(rl);
            this._syncRelayCartesian(rl);

            ball.flash = 1;
            rl.flash = 1;
            ball.hitRelays += 1;
            if (Math.abs(vn) > 55 && typeof this.onRelayHit === "function") {
              this.onRelayHit({
                x: (ball.x + rl.x) * 0.5,
                y: (ball.y + rl.y) * 0.5,
                speed: Math.abs(vn),
                isChain: false,
              });
            }
          }
        }

        // 5. Interactive Target Objects Check (with physical bounce & HP reaction)
        for (const t of this.targets) {
          if (t.hit) continue;
          const dx = ball.x - t.x;
          const dy = ball.y - t.y;
          const minDist = t.r + ball.r;
          const distSq = dx * dx + dy * dy;
          if (distSq > minDist * minDist) continue;

          const dist = distSq > 0.0001 ? Math.sqrt(distSq) : 0;
          const nx = dist > 0 ? dx / dist : 1;
          const ny = dist > 0 ? dy / dist : 0;
          ball.x = t.x + nx * minDist;
          ball.y = t.y + ny * minDist;

          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            const e = t.hp > 1 ? 0.92 : 0.72;
            ball.vx -= (1 + e) * vn * nx;
            ball.vy -= (1 + e) * vn * ny;
          }

          ball.flash = 1;
          this._applySquash(ball, Math.max(180, Math.abs(vn)), Math.atan2(ny, nx));
          this._applyTargetImpact(t, t.x, t.y, Math.hypot(ball.vx, ball.vy), false, ball);
        }
      }

      // 6. Active Ball-to-Ball Elastic Collisions (momentum transfer when 2+ balls are in play)
      this._resolveBallBallCollisions(minX, maxX, minY, maxY);
    }

    _clampToWalls(ball, minX, maxX, minY, maxY, emitEvent) {
      if (ball.x - ball.r < minX) {
        ball.x = minX + ball.r;
        const spd = Math.abs(ball.vx);
        if (ball.vx < 0) ball.vx = spd * ball.restitution;
        if (emitEvent) {
          ball.omega = (ball.vy / Math.max(1, ball.r)) * -0.5;
          this._applySquash(ball, spd, 0);
          this._notifyWall(ball, minX, ball.y, spd);
        }
      } else if (ball.x + ball.r > maxX) {
        ball.x = maxX - ball.r;
        const spd = Math.abs(ball.vx);
        if (ball.vx > 0) ball.vx = -spd * ball.restitution;
        if (emitEvent) {
          ball.omega = (ball.vy / Math.max(1, ball.r)) * 0.5;
          this._applySquash(ball, spd, 0);
          this._notifyWall(ball, maxX, ball.y, spd);
        }
      }

      if (ball.y - ball.r < minY) {
        ball.y = minY + ball.r;
        const spd = Math.abs(ball.vy);
        if (ball.vy < 0) ball.vy = spd * ball.restitution;
        if (emitEvent) {
          ball.omega = (ball.vx / Math.max(1, ball.r)) * -0.4;
          this._applySquash(ball, spd, Math.PI * 0.5);
          this._notifyWall(ball, ball.x, minY, spd);
        }
      } else if (ball.y + ball.r > maxY) {
        ball.y = maxY - ball.r;
        const spd = Math.abs(ball.vy);
        ball.grounded = true;
        ball.groundedTimer = 0.14;
        if (ball.vy > 0) ball.vy = spd > 55 ? -spd * 0.68 : 0;
        const rollFriction = Math.abs(this.controlInput.x) > 0.05 ? 0.9992 : 0.9972;
        ball.vx *= rollFriction;
        if (Math.abs(ball.vx) < 4 && Math.abs(this.controlInput.x) === 0) ball.vx = 0;
        ball.omega = ball.vx / Math.max(1, ball.r);
        if (emitEvent) {
          this._applySquash(ball, spd, Math.PI * 0.5);
          this._notifyWall(ball, ball.x, maxY, spd);
        }
      }
    }

    _resolveBallBallCollisions(minX, maxX, minY, maxY) {
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i];
          const b = this.balls[j];
          if (!a.alive || !b.alive) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) continue;

          const dist = distSq > 0.00001 ? Math.sqrt(distSq) : 0;
          const nx = dist > 0 ? dx / dist : 1;
          const ny = dist > 0 ? dy / dist : 0;
          const overlap = minDist - dist;

          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const invSum = invA + invB;
          a.x -= nx * overlap * (invA / invSum);
          a.y -= ny * overlap * (invA / invSum);
          b.x += nx * overlap * (invB / invSum);
          b.y += ny * overlap * (invB / invSum);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const e = 0.94;
            const imp = (-(1 + e) * vn) / invSum;
            a.vx -= imp * nx * invA;
            a.vy -= imp * ny * invA;
            b.vx += imp * nx * invB;
            b.vy += imp * ny * invB;

            // Keep both balls strictly within walls after separation
            this._clampToWalls(a, minX, maxX, minY, maxY, false);
            this._clampToWalls(b, minX, maxX, minY, maxY, false);

            const impactSpeed = Math.abs(vn);
            if (impactSpeed > 45) {
              a.flash = 1;
              b.flash = 1;
              this._applySquash(a, impactSpeed, Math.atan2(ny, nx));
              this._applySquash(b, impactSpeed, Math.atan2(-ny, -nx));
              if (typeof this.onRelayHit === "function") {
                this.onRelayHit({
                  x: (a.x + b.x) * 0.5,
                  y: (a.y + b.y) * 0.5,
                  speed: impactSpeed,
                  isChain: true,
                });
              }
            }
          }
        }
      }
    }

    _applyTargetImpact(t, hitX, hitY, speed, viaRelay, ball) {
      if (t.hit) return;
      t.hp -= 1;
      t.flash = 1;
      t.shake = 1;

      if (t.hp > 0) {
        if (typeof this.onTargetDamage === "function") {
          this.onTargetDamage({
            target: t,
            x: t.x,
            y: t.y,
            hitX,
            hitY,
            speed,
            viaRelay,
            ball,
          });
        }
        return;
      }

      t.hit = true;
      this.target = this.targets.find((item) => !item.hit) || null;
      const remaining = this.getRemainingTargetsCount();
      const total = this.getTotalTargetsCount();

      if (typeof this.onTargetHit === "function") {
        this.onTargetHit({
          target: t,
          x: t.x,
          y: t.y,
          speed,
          viaRelay,
          ball,
          remaining,
          total,
          allCleared: remaining === 0,
        });
      }
    }

    _applySquash(ball, impactSpeed, normalAngle) {
      if (impactSpeed < 120) return;
      const amt = Math.min(0.28, (impactSpeed - 100) / 1450);
      if (amt > ball.squash) {
        ball.squash = amt;
        ball.squashAngle = normalAngle;
      }
    }

    _notifyWall(ball, x, y, speed) {
      if (speed < 48) return;
      ball.bounces += 1;
      const impactStrength = Math.max(0, Math.min(1, speed / 900));
      ball.flash = Math.max(ball.flash, Math.min(1, speed / 420));
      if (typeof this.onWallHit === "function") {
        this.onWallHit({ x, y, speed, impactStrength, ball });
      }
    }

    _collideBallPlatform(ball, p, emitEvent = true) {
      // Transform ball center into platform local coordinates
      const cos = Math.cos(-p.angle);
      const sin = Math.sin(-p.angle);
      const relX = ball.x - p.x;
      const relY = ball.y - p.y;
      const localX = relX * cos - relY * sin;
      const localY = relX * sin + relY * cos;

      const halfW = p.w * 0.5;
      const halfH = p.h * 0.5;
      const closestX = Math.max(-halfW, Math.min(halfW, localX));
      const closestY = Math.max(-halfH, Math.min(halfH, localY));

      const dx = localX - closestX;
      const dy = localY - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq > ball.r * ball.r) return;

      // Determine local normal & penetration
      let localNx = 0;
      let localNy = -1;
      let overlap = 0;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        localNx = dx / dist;
        localNy = dy / dist;
        overlap = ball.r - dist;
      } else {
        // Ball center is inside rect; push along minimum penetration axis
        const penX = halfW - Math.abs(localX);
        const penY = halfH - Math.abs(localY);
        if (penX < penY) {
          localNx = localX >= 0 ? 1 : -1;
          localNy = 0;
          overlap = penX + ball.r;
        } else {
          localNx = 0;
          localNy = localY >= 0 ? 1 : -1;
          overlap = penY + ball.r;
        }
      }

      // Rotate normal back to world coordinates
      const wCos = Math.cos(p.angle);
      const wSin = Math.sin(p.angle);
      const nx = localNx * wCos - localNy * wSin;
      const ny = localNx * wSin + localNy * wCos;

      // Resolve penetration cleanly
      ball.x += nx * overlap;
      ball.y += ny * overlap;

      // Relative velocity against static or moving platform (exact px/s)
      const rvx = ball.vx - (p.vx || 0);
      const rvy = ball.vy - (p.vy || 0);
      const vn = rvx * nx + rvy * ny;

      if (vn < 0) {
        const e = Math.abs(vn) > 65 ? p.restitution : 0.06;
        const jNormal = -(1 + e) * vn;
        ball.vx += jNormal * nx;
        ball.vy += jNormal * ny;

        // Coulomb friction impulse clamped by mu * |jNormal| + realistic spin coupling
        const tx = -ny;
        const ty = nx;
        const vt = rvx * tx + rvy * ty;
        const mu = Math.max(0.02, Math.min(0.45, p.friction * 2.2));
        const jt = Math.max(-mu * jNormal, Math.min(mu * jNormal, -vt));
        ball.vx += jt * tx;
        ball.vy += jt * ty;

        // If hitting the top surface of a platform/ramp, mark grounded & couple rolling spin
        if (ny < -0.55) {
          ball.grounded = true;
          ball.groundedTimer = 0.14;
          ball.omega = (ball.vx * tx + ball.vy * ty) / Math.max(1, ball.r);
        } else {
          ball.omega = ((ball.vx * tx + ball.vy * ty) / Math.max(1, ball.r)) * 0.55;
        }

        const impactSpeed = Math.abs(vn);
        if (emitEvent) {
          this._applySquash(ball, impactSpeed, Math.atan2(ny, nx));
          if (impactSpeed > 65) {
            ball.bounces += 1;
            ball.flash = Math.max(ball.flash, Math.min(1, impactSpeed / 400));
            p.flash = Math.max(p.flash, Math.min(1, impactSpeed / 420));
            if (typeof this.onPlatformHit === "function") {
              const wx = p.x + (closestX * wCos - closestY * wSin);
              const wy = p.y + (closestX * wSin + closestY * wCos);
              const impactStrength = Math.max(0, Math.min(1, impactSpeed / 900));
              this.onPlatformHit({ x: wx, y: wy, speed: impactSpeed, impactStrength, platform: p, ball });
            }
          }
        }
      }
    }
  }

  global.ArenaPhysics = ArenaPhysics;
  global.ARENA_CONSTANTS = { ARENA_WIDTH, ARENA_HEIGHT, WALL_THICKNESS, PIXELS_PER_METER };
})(window);
