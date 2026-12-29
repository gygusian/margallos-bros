import { getAbilityForChar } from "../abilities/index.js";

export class Player {
  constructor(char, slot = 1, x = 60, y = 200, isMirror = false) {
    this.char = char;
    this.slot = slot;
    this.ability = getAbilityForChar(char);

    this.w = this.ability?.dimensions?.w ?? 16;
    this.h = this.ability?.dimensions?.h ?? 26;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;

    this.maxHp = char.maxHp ?? 100;
    this.hp = this.maxHp;
    this.alive = true;
    this.score = 0;
    this.survived = 0;

    this.invuln = 0;
    this.starTimer = 0;
    this.bonusTimer = 0;
    this.attack1Cooldown = 0;
    this.chargingAtk2 = false;
    this.atk2ChargeTime = 0;
    this.walkPhase = 0;
    this.jumpsLeft = 2;

    this.grabbedEntity = null;
    this.grabbedBy = null;
    this.launchTimer = 0;
    this.launchedBySlot = null;

    this.eatenItems = {};
    this.killsByType = {
      blobColossus: 0,
      arachnidOcto: 0,
      axolotlWriggler: 0,
      walkerAbomination: 0
    };

    // Stato custom del singolo personaggio (gestito dal suo modulo in src/abilities/)
    this.custom = {};

    this.colors = {
      primary: isMirror && slot === 2 ? (char.colorAccent || "#6ed6e0") : (char.colorPrimary || "#f0c29e"),
      accent: isMirror && slot === 2 ? (char.colorPrimary || "#f4c24e") : (char.colorAccent || "#b57a52")
    };

    this.ability?.init?.(this);
  }

  eatFood(item) {
    if (!item) return;
    this.eatenItems[item.id] = (this.eatenItems[item.id] || 0) + 1;
    this.hp = Math.min(this.maxHp, this.hp + (item.heal ?? 15));
    this.score += item.score ?? 25;
  }

  triggerJump(game) {
    if (this.grabbedBy) return;

    if (this.ability?.onJump?.(this, game)) {
      return;
    }

    if (this.grounded || this.jumpsLeft > 0) {
      this.vy = -255;
      this.grounded = false;
      this.jumpsLeft = Math.max(0, this.jumpsLeft - 1);
    }
  }

  triggerAttack1(game) {
    if (this.attack1Cooldown > 0 || this.grabbedBy) return;
    this.attack1Cooldown = 0.28;

    if (this.ability?.onAttack1) {
      this.ability.onAttack1(this, game);
    } else if (game?.performMeleeOrGrab) {
      game.performMeleeOrGrab(this, { range: 22, power: 1.0, knockbackX: 115 });
    }
  }

  startAttack2() {
    if (this.grabbedBy) return;
    this.chargingAtk2 = true;
    this.atk2ChargeTime = 0;
  }

  releaseAttack2(game) {
    if (!this.chargingAtk2) return;
    const chargeRatio = Math.min(1, this.atk2ChargeTime / 0.65);
    this.chargingAtk2 = false;
    this.atk2ChargeTime = 0;

    if (this.ability?.onAttack2Release) {
      this.ability.onAttack2Release(this, chargeRatio, game);
    } else if (game?.performGrabOrThrow) {
      game.performGrabOrThrow(this, { throwSpeed: 200 + chargeRatio * 90 });
    }
  }

  update(dt, input, game) {
    this.survived += dt;

    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.starTimer > 0) this.starTimer = Math.max(0, this.starTimer - dt);
    if (this.bonusTimer > 0) this.bonusTimer = Math.max(0, this.bonusTimer - dt);
    if (this.attack1Cooldown > 0) this.attack1Cooldown = Math.max(0, this.attack1Cooldown - dt);

    if (
      this.alive &&
      ((this.starTimer > 0 && this.starTimer <= 2.5) ||
        (this.bonusTimer > 0 && this.bonusTimer <= 2.5))
    ) {
      game?.sfx?.statusEnding?.();
    }

    if (this.chargingAtk2) {
      this.atk2ChargeTime += dt;
    }

    if (this.grabbedBy) {
      this.x = this.grabbedBy.x + (this.grabbedBy.w - this.w) / 2;
      this.y = this.grabbedBy.y - this.h - 2;
      this.vx = 0;
      this.vy = 0;
      return;
    }

    const handledMovement = this.ability?.onUpdate?.(this, dt, input, game) === true;

    if (!handledMovement) {
      const customSpeedMult = this.ability?.getSpeedMultiplier
        ? this.ability.getSpeedMultiplier(this)
        : (this.starTimer > 0 ? 1.2 : 1.0);
      const moveSpeed = (this.char.speed ?? 125) * customSpeedMult;
      const accel = this.grounded ? 14 : 8;

      let targetVx = 0;
      if (input.left) {
        targetVx = -moveSpeed;
        this.facing = -1;
      } else if (input.right) {
        targetVx = moveSpeed;
        this.facing = 1;
      }

      this.vx += (targetVx - this.vx) * Math.min(1, dt * accel);
      const gravityScale = this.ability?.getGravityScale ? this.ability.getGravityScale(this) : 1.0;

      this.vy += (game.GRAVITY ?? 640) * gravityScale * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }

    this.grounded = false;

    for (const pl of game.platforms || []) {
      const prevBottom = this.y + this.h - this.vy * dt;
      if (
        this.vy >= 0 &&
        this.x + this.w > pl.x &&
        this.x < pl.x + pl.w &&
        prevBottom <= pl.y + 4 &&
        this.y + this.h >= pl.y
      ) {
        this.y = pl.y - this.h;
        this.vy = 0;
        this.grounded = true;
        break;
      }
    }

    if (this.y + this.h >= game.GROUND_Y) {
      this.y = game.GROUND_Y - this.h;
      this.vy = 0;
      this.grounded = true;
    }

    if (this.grounded) {
      this.jumpsLeft = 2;
      if (Math.abs(this.vx) > 12) {
        this.walkPhase += Math.abs(this.vx) * dt * 0.22;
      }
    }

    if (this.grabbedEntity) {
      this.grabbedEntity.x = this.x + (this.w - this.grabbedEntity.w) / 2;
      this.grabbedEntity.y = this.y - this.grabbedEntity.h - 2;
    }
  }

  draw(ctx, time) {
    if (!this.alive) return;
    if (this.invuln > 0 && this.starTimer <= 0 && this.bonusTimer <= 0 && Math.floor(time * 20) % 2 === 0) {
      return;
    }

    if (this.ability?.onDraw) {
      this.ability.onDraw(this, ctx, time);
      return;
    }

    // Fallback grafico base per i Bro non ancora personalizzati
    const px = Math.round(this.x);
    const py = Math.round(this.y);

    ctx.save();
    if (this.starTimer > 0) {
      ctx.strokeStyle = Math.sin(time * 24) > 0 ? "#f4c24e" : "#6ed6e0";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 2, py - 2, this.w + 4, this.h + 4);
    }

    ctx.fillStyle = this.colors.primary;
    ctx.fillRect(px, py, this.w, this.h);
    ctx.fillStyle = this.colors.accent;
    ctx.fillRect(px, py, this.w, 6);

    ctx.fillStyle = "#0c0e16";
    const eyeX = this.facing === 1 ? px + this.w - 6 : px + 2;
    ctx.fillRect(eyeX, py + 8, 2, 2);
    ctx.fillRect(eyeX + 3, py + 8, 2, 2);

    ctx.fillStyle = this.slot === 1 ? "#f4c24e" : "#6ed6e0";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`P${this.slot}`, px + this.w / 2, py - 3);
    ctx.restore();
  }
}