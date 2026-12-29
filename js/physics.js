/**
 * G0403: Newton Ball - 2D Pendulum & Elastic Collision Physics Engine
 * Decoupled from rendering and game rules so it can run standalone.
 */
(function (global) {
  "use strict";

  const MAX_ANGLE = (72 * Math.PI) / 180;
  const PIXELS_PER_METER = 260;

  class NewtonPhysics {
    constructor(options = {}) {
      this.ballCount = options.ballCount ?? 5;
      this.gravity = options.gravity ?? 9.81; // m/s^2
      this.restitution = options.restitution ?? 0.998; // 0..1
      this.damping = options.damping ?? 0.0015; // angular velocity damping per second
      this.substeps = options.substeps ?? 20;
      this.solverPasses = options.solverPasses ?? 8;

      // Geometry (updated by layout)
      this.pivotCenterX = 480;
      this.pivotY = 120;
      this.ropeLength = 250; // px
      this.ballRadius = 26; // px
      this.spacing = this.ballRadius * 2;

      this.balls = [];
      this.dragIndex = -1;
      this.dragAngle = 0;

      // Metrics
      this.collisionCount = 0;
      this.totalEnergy = 0;
      this.kineticEnergy = 0;
      this.potentialEnergy = 0;
      this.referenceEnergy = 0;

      // Per-frame event sink
      this.onCollision = options.onCollision || null;
      this._initBalls();
    }

    _initBalls() {
      this.balls = [];
      const totalSpan = (this.ballCount - 1) * this.spacing;
      const startX = this.pivotCenterX - totalSpan / 2;

      for (let i = 0; i < this.ballCount; i++) {
        const pivotX = startX + i * this.spacing;
        const ball = {
          index: i,
          pivotX,
          pivotY: this.pivotY,
          theta: 0,
          omega: 0,
          mass: 1,
          x: pivotX,
          y: this.pivotY + this.ropeLength,
          vx: 0,
          vy: 0,
          lastHitSpeed: 0,
          hitFlash: 0,
          trail: [],
        };
        this.balls.push(ball);
      }

      this.collisionCount = 0;
      this.referenceEnergy = 0;
      this.updateMetrics();
    }

    setLayout(centerX, pivotY, ropeLength, ballRadius) {
      this.pivotCenterX = centerX;
      this.pivotY = pivotY;
      this.ropeLength = ropeLength;
      this.ballRadius = ballRadius;
      this.spacing = ballRadius * 2;

      const totalSpan = (this.ballCount - 1) * this.spacing;
      const startX = this.pivotCenterX - totalSpan / 2;

      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i];
        b.pivotX = startX + i * this.spacing;
        b.pivotY = this.pivotY;
        this._syncCartesian(b);
      }
      this.updateMetrics();
    }

    setBallCount(count) {
      const clamped = Math.max(3, Math.min(7, Math.round(count)));
      if (clamped === this.ballCount && this.balls.length === clamped) return;
      this.ballCount = clamped;
      this.dragIndex = -1;
      this._initBalls();
    }

    reset() {
      this.dragIndex = -1;
      for (const b of this.balls) {
        b.theta = 0;
        b.omega = 0;
        b.lastHitSpeed = 0;
        b.hitFlash = 0;
        b.trail.length = 0;
        this._syncCartesian(b);
      }
      this.collisionCount = 0;
      this.referenceEnergy = 0;
      this.updateMetrics();
    }

    pullBalls(count, angleDeg = 46, side = "left") {
      this.reset();
      const clampedCount = Math.max(1, Math.min(this.ballCount - 1, count));
      const rad = Math.min(MAX_ANGLE, Math.abs((angleDeg * Math.PI) / 180));
      const sign = side === "right" ? 1 : -1;

      if (sign < 0) {
        for (let i = 0; i < clampedCount; i++) {
          this.balls[i].theta = -rad;
          this.balls[i].omega = 0;
          this._syncCartesian(this.balls[i]);
        }
      } else {
        for (let i = this.ballCount - clampedCount; i < this.ballCount; i++) {
          this.balls[i].theta = rad;
          this.balls[i].omega = 0;
          this._syncCartesian(this.balls[i]);
        }
      }

      this.updateMetrics();
      this.referenceEnergy = this.totalEnergy;
    }

    startDrag(ballIndex) {
      if (ballIndex < 0 || ballIndex >= this.balls.length) return;
      this.dragIndex = ballIndex;
      this.dragAngle = this.balls[ballIndex].theta;
      this.balls[ballIndex].omega = 0;
    }

    updateDrag(pointerX, pointerY) {
      if (this.dragIndex < 0) return;
      const b = this.balls[this.dragIndex];
      const dx = pointerX - b.pivotX;
      const dy = Math.max(12, pointerY - b.pivotY);
      const rawAngle = Math.atan2(dx, dy);
      const clamped = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, rawAngle));

      this.dragAngle = clamped;
      b.theta = clamped;
      b.omega = 0;
      this._syncCartesian(b);

      // Push neighboring balls naturally so grabbing an inner ball pulls a group
      if (clamped < 0) {
        for (let i = this.dragIndex - 1; i >= 0; i--) {
          if (this.balls[i].theta > this.balls[i + 1].theta) {
            this.balls[i].theta = this.balls[i + 1].theta;
            this.balls[i].omega = 0;
            this._syncCartesian(this.balls[i]);
          }
        }
        // Prevent pushing into resting balls on the right
        for (let i = this.dragIndex + 1; i < this.balls.length; i++) {
          if (this.balls[i].theta < this.balls[i - 1].theta) {
            this.balls[i].theta = this.balls[i - 1].theta;
            this.balls[i].omega = 0;
            this._syncCartesian(this.balls[i]);
          }
        }
      } else {
        for (let i = this.dragIndex + 1; i < this.balls.length; i++) {
          if (this.balls[i].theta < this.balls[i - 1].theta) {
            this.balls[i].theta = this.balls[i - 1].theta;
            this.balls[i].omega = 0;
            this._syncCartesian(this.balls[i]);
          }
        }
        for (let i = this.dragIndex - 1; i >= 0; i--) {
          if (this.balls[i].theta > this.balls[i + 1].theta) {
            this.balls[i].theta = this.balls[i + 1].theta;
            this.balls[i].omega = 0;
            this._syncCartesian(this.balls[i]);
          }
        }
      }

      this.updateMetrics();
      this.referenceEnergy = this.totalEnergy;
    }

    endDrag() {
      if (this.dragIndex < 0) return;
      this.dragIndex = -1;
      this.updateMetrics();
      this.referenceEnergy = this.totalEnergy;
    }

    getDraggedCount() {
      if (this.dragIndex < 0) return 0;
      const threshold = 0.04;
      return this.balls.filter((b) => Math.abs(b.theta) > threshold).length;
    }

    step(dt) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.035);
      if (clampedDt === 0) return;

      const subDt = clampedDt / this.substeps;
      const lengthMeters = Math.max(0.25, this.ropeLength / PIXELS_PER_METER);
      const gOverL = this.gravity / lengthMeters;
      const dampFactor = Math.max(0, 1 - this.damping * subDt * 18);

      const frameCollisions = [];

      for (let s = 0; s < this.substeps; s++) {
        // 1. Midpoint (RK2) integration for angular pendulum motion
        for (let i = 0; i < this.balls.length; i++) {
          const b = this.balls[i];
          if (i === this.dragIndex) {
            b.theta = this.dragAngle;
            b.omega = 0;
            this._syncCartesian(b);
            continue;
          }

          const a1 = -gOverL * Math.sin(b.theta);
          const midTheta = b.theta + 0.5 * b.omega * subDt;
          const midOmega = b.omega + 0.5 * a1 * subDt;
          const a2 = -gOverL * Math.sin(midTheta);

          b.theta += midOmega * subDt;
          b.omega = (b.omega + a2 * subDt) * dampFactor;

          if (b.theta > MAX_ANGLE) {
            b.theta = MAX_ANGLE;
            b.omega *= -0.4;
          } else if (b.theta < -MAX_ANGLE) {
            b.theta = -MAX_ANGLE;
            b.omega *= -0.4;
          }

          this._syncCartesian(b);
        }

        // 2. Iterative pairwise elastic collision solver (alternating sweep)
        for (let pass = 0; pass < this.solverPasses; pass++) {
          const forward = pass % 2 === 0;
          const start = forward ? 0 : this.balls.length - 2;
          const end = forward ? this.balls.length - 1 : -1;
          const inc = forward ? 1 : -1;

          for (let i = start; i !== end; i += inc) {
            const a = this.balls[i];
            const b = this.balls[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minDist = this.ballRadius * 2;

            if (distSq >= minDist * minDist || distSq === 0) continue;

            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            // Relative velocity along contact normal
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const e = this.restitution;
              const j = (-(1 + e) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
              const ix = j * nx;
              const iy = j * ny;

              const aLocked = i === this.dragIndex;
              const bLocked = i + 1 === this.dragIndex;

              if (!aLocked && !bLocked) {
                a.vx -= ix / a.mass;
                a.vy -= iy / a.mass;
                b.vx += ix / b.mass;
                b.vy += iy / b.mass;
              } else if (!aLocked) {
                a.vx -= (ix * 1.4) / a.mass;
                a.vy -= (iy * 1.4) / a.mass;
              } else if (!bLocked) {
                b.vx += (ix * 1.4) / b.mass;
                b.vy += (iy * 1.4) / b.mass;
              }

              this._syncAngularVelocity(a);
              this._syncAngularVelocity(b);

              const impactSpeed = Math.abs(velAlongNormal);
              if (impactSpeed > 18) {
                a.hitFlash = 1;
                b.hitFlash = 1;
                a.lastHitSpeed = impactSpeed;
                b.lastHitSpeed = impactSpeed;

                if (pass === 0 && impactSpeed > 32) {
                  frameCollisions.push({
                    x: (a.x + b.x) * 0.5,
                    y: (a.y + b.y) * 0.5,
                    speed: impactSpeed,
                    indexA: i,
                    indexB: i + 1,
                  });
                }
              }
            }

            // Positional correction to prevent overlap drift
            if (overlap > 0.01) {
              const aLocked = i === this.dragIndex;
              const bLocked = i + 1 === this.dragIndex;
              const corr = overlap * 0.52;

              if (!aLocked && !bLocked) {
                a.x -= nx * corr;
                a.y -= ny * corr;
                b.x += nx * corr;
                b.y += ny * corr;
                a.theta = Math.atan2(a.x - a.pivotX, a.y - a.pivotY);
                b.theta = Math.atan2(b.x - b.pivotX, b.y - b.pivotY);
                this._syncCartesian(a);
                this._syncCartesian(b);
              } else if (!aLocked) {
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                a.theta = Math.atan2(a.x - a.pivotX, a.y - a.pivotY);
                this._syncCartesian(a);
              } else if (!bLocked) {
                b.x += nx * overlap;
                b.y += ny * overlap;
                b.theta = Math.atan2(b.x - b.pivotX, b.y - b.pivotY);
                this._syncCartesian(b);
              }
            }
          }
        }
      }

      // Fade hit flash and update motion trails
      for (const b of this.balls) {
        b.hitFlash = Math.max(0, b.hitFlash - clampedDt * 5.2);
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 65 || Math.abs(b.theta) > 0.12) {
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 14) b.trail.shift();
        } else if (b.trail.length > 0) {
          b.trail.shift();
        }
      }

      // Aggregate collision callback (keep strongest per pair to avoid spam)
      if (frameCollisions.length > 0) {
        const bestByPair = new Map();
        for (const ev of frameCollisions) {
          const key = `${ev.indexA}-${ev.indexB}`;
          const prev = bestByPair.get(key);
          if (!prev || ev.speed > prev.speed) bestByPair.set(key, ev);
        }
        for (const ev of bestByPair.values()) {
          this.collisionCount += 1;
          if (typeof this.onCollision === "function") {
            this.onCollision(ev);
          }
        }
      }

      this.updateMetrics();
    }

    _syncCartesian(ball) {
      const sinT = Math.sin(ball.theta);
      const cosT = Math.cos(ball.theta);
      ball.x = ball.pivotX + this.ropeLength * sinT;
      ball.y = ball.pivotY + this.ropeLength * cosT;
      ball.vx = ball.omega * this.ropeLength * cosT;
      ball.vy = -ball.omega * this.ropeLength * sinT;
    }

    _syncAngularVelocity(ball) {
      const sinT = Math.sin(ball.theta);
      const cosT = Math.cos(ball.theta);
      ball.omega = (ball.vx * cosT - ball.vy * sinT) / this.ropeLength;
    }

    updateMetrics() {
      const lengthMeters = Math.max(0.25, this.ropeLength / PIXELS_PER_METER);
      let ke = 0;
      let pe = 0;

      for (const b of this.balls) {
        const vMeters = b.omega * lengthMeters;
        const hMeters = lengthMeters * (1 - Math.cos(b.theta));
        ke += 0.5 * b.mass * vMeters * vMeters;
        pe += b.mass * this.gravity * hMeters;
      }

      this.kineticEnergy = ke;
      this.potentialEnergy = pe;
      this.totalEnergy = ke + pe;
      if (this.totalEnergy > this.referenceEnergy) {
        this.referenceEnergy = this.totalEnergy;
      }
    }

    getConservationPercent() {
      if (this.referenceEnergy < 0.02) return 100;
      return Math.min(100, Math.round((this.totalEnergy / this.referenceEnergy) * 100));
    }

    isNearlyAtRest() {
      for (const b of this.balls) {
        if (Math.abs(b.theta) > 0.025 || Math.abs(b.omega) > 0.06) return false;
      }
      return true;
    }
  }

  global.NewtonPhysics = NewtonPhysics;
  global.NewtonPhysicsConstants = { MAX_ANGLE, PIXELS_PER_METER };
})(window);
