import * as THREE from 'three';
import {
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  WALK_SPEED,
  distanceToExit,
  resolveStartPlazaCollision,
} from '../../shared/collision.ts';
import {
  createJumpState,
  queueJump,
  resetJumpState,
  stepJump,
} from '../../shared/jumpPhysics.ts';
import type { MazeDefinition } from '../../shared/types.ts';
import type { AudioManager } from '../audio/AudioManager.ts';
import type { SprintMode } from '../storage/SettingsStorage.ts';

export interface PlayerInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  lookUp: boolean;
  lookDown: boolean;
}

export class PlayerController {
  public yaw = 0;
  public pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  public readonly position = new THREE.Vector3(0, PLAYER_EYE_HEIGHT, 0);
  public isPointerLocked = false;
  public pointerLockError = false;
  public isMoving = false;
  public isSprinting = false;

  private readonly jump = createJumpState();

  private readonly velocity = new THREE.Vector2(0, 0);
  private readonly input: PlayerInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    turnLeft: false,
    turnRight: false,
    lookUp: false,
    lookDown: false,
  };

  private virtualJoyX = 0;
  private virtualJoyY = 0;
  private touchSprintActive = false;
  private sprintToggled = false;
  // Gamepad input is merged with keyboard/touch every frame.
  private padMoveX = 0;
  private padMoveY = 0;
  private padLookX = 0;
  private padLookY = 0;
  private padSprint = false;
  // Set while the engine is showing a spectator camera: skip local movement.
  private cameraOverride = false;
  // Set during the starting-gate intro: look around, but do not walk yet.
  private movementFrozen = false;
  /** R key: latches running on/off until pressed again, released by walking backwards, pause or blur. */
  private runLatched = false;
  /** Notified whenever the R-key run latch changes (used for the HUD hint). */
  onRunLatchChange: ((on: boolean) => void) | null = null;

  private isDraggingLook = false;
  private pendingClickLockTimer: number | null = null;
  private pointerLockActivatedAt = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragTravelPx = 0;
  private headBobPhase = 0;
  private bobCurrent = 0;
  private enabled = false;
  private paused = false;

  private sensitivity = 1.0;
  private invertY = false;
  private lookSmoothing = true;
  private sprintMode: SprintMode = 'hold';
  private headBobEnabled = true;

  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly wishDir = new THREE.Vector2();
  private readonly movementInputScratch = {
    moveForward: 0,
    moveRight: 0,
    isSprinting: false,
  };
  private readonly lookKeyInputScratch = { turnX: 0, lookY: 0 };

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    private readonly audio: AudioManager,
    private readonly onPointerLockChange?: (locked: boolean, fallbackNotice: boolean) => void,
  ) {
    this.bindEvents();
  }

  setSettings(
    sensitivity: number,
    invertY: boolean,
    lookSmoothing: boolean,
    sprintMode: SprintMode,
    headBobEnabled: boolean,
  ): void {
    this.sensitivity = sensitivity;
    this.invertY = invertY;
    this.lookSmoothing = lookSmoothing;
    this.sprintMode = sprintMode;
    this.headBobEnabled = headBobEnabled;
    if (sprintMode === 'hold') {
      this.sprintToggled = false;
    }
  }

  private cancelPendingClickLock(): void {
    if (this.pendingClickLockTimer !== null) {
      window.clearTimeout(this.pendingClickLockTimer);
      this.pendingClickLockTimer = null;
    }
  }

  setEnabled(active: boolean): void {
    this.enabled = active;
    if (!active) {
      this.paused = false;
      this.clearKeys();
      this.isDraggingLook = false;
      this.cancelPendingClickLock();
      this.releasePointerLock();
    }
  }

  setLobbyMode(active: boolean): void {
    this.enabled = active;
    this.paused = false;
    this.cancelPendingClickLock();
    this.releasePointerLock(true);
  }

  private setRunLatched(on: boolean): void {
    if (this.runLatched === on) return;
    this.runLatched = on;
    this.onRunLatchChange?.(on);
  }

  getMovementInput(): { moveForward: number; moveRight: number; isSprinting: boolean } {
    let moveForward = 0;
    let moveRight = 0;
    if (this.input.forward) moveForward += 1;
    if (this.input.backward) moveForward -= 1;
    if (this.input.right) moveRight += 1;
    if (this.input.left) moveRight -= 1;

    moveRight += this.virtualJoyX + this.padMoveX;
    moveForward += this.virtualJoyY + this.padMoveY;

    const isSprinting =
      this.input.sprint ||
      this.sprintToggled ||
      this.runLatched ||
      this.touchSprintActive ||
      this.padSprint;

    this.movementInputScratch.moveForward = moveForward;
    this.movementInputScratch.moveRight = moveRight;
    this.movementInputScratch.isSprinting = isSprinting;
    return this.movementInputScratch;
  }

  getLookKeyInput(): { turnX: number; lookY: number } {
    let turnX = 0;
    let lookY = 0;
    if (this.input.turnLeft) turnX -= 1;
    if (this.input.turnRight) turnX += 1;
    if (this.input.lookUp) lookY += 1;
    if (this.input.lookDown) lookY -= 1;
    turnX += this.padLookX;
    lookY += this.padLookY;
    this.lookKeyInputScratch.turnX = turnX;
    this.lookKeyInputScratch.lookY = lookY;
    return this.lookKeyInputScratch;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearKeys();
      this.isDraggingLook = false;
      this.cancelPendingClickLock();
      this.releasePointerLock(true);
    }
  }

  /** Queues a jump (Space / touch button / gamepad). Grounded-only, cosmetic vertical motion. */
  requestJump(): void {
    if (!this.enabled || this.paused || this.movementFrozen || this.cameraOverride) return;
    queueJump(this.jump);
  }

  /** Current cosmetic jump height above the ground in metres. */
  getJumpOffset(): number {
    return this.jump.offset;
  }

  isAirborne(): boolean {
    return !this.jump.grounded;
  }

  private stepJumpPhysics(dt: number, allowJump: boolean): void {
    const event = stepJump(this.jump, dt, allowJump);
    if (event.jumped) {
      this.audio.playJump();
    } else if (event.landed) {
      this.audio.playLand(event.impactSpeed);
    }
  }

  /**
   * Advances jump physics without touching the camera: used by the third-person
   * lobby, where the engine drives the avatar and orbit camera itself.
   */
  updateLobbyJump(dt: number): void {
    if (this.cameraOverride) return;
    this.stepJumpPhysics(dt, !this.paused);
  }

  setPose(x: number, z: number, yaw = 0, pitch = 0): void {
    this.position.set(x, PLAYER_EYE_HEIGHT, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.targetYaw = yaw;
    this.targetPitch = pitch;
    this.velocity.set(0, 0);
    this.bobCurrent = 0;
    resetJumpState(this.jump);
    this.camera.position.copy(this.position);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  setVirtualJoystick(x: number, y: number): void {
    // x: right (+1) / left (-1), y: forward (+1) / backward (-1)
    this.virtualJoyX = Math.max(-1, Math.min(1, x));
    this.virtualJoyY = Math.max(-1, Math.min(1, y));
  }

  setTouchSprint(active: boolean): void {
    this.touchSprintActive = active;
  }

  /** Analog gamepad state, polled by the engine each frame. Sticks are already dead-zoned. */
  setGamepadInput(
    moveX: number,
    moveY: number,
    lookX: number,
    lookY: number,
    sprint: boolean,
  ): void {
    this.padMoveX = Math.max(-1, Math.min(1, moveX));
    this.padMoveY = Math.max(-1, Math.min(1, moveY));
    this.padLookX = Math.max(-1, Math.min(1, lookX));
    this.padLookY = Math.max(-1, Math.min(1, lookY));
    this.padSprint = sprint;
  }

  /** While a spectator camera is active the local player must not move. */
  setCameraOverride(active: boolean): void {
    this.cameraOverride = active;
    if (active) {
      this.clearKeys();
      resetJumpState(this.jump);
    }
  }

  /** Freezes walking (but not looking) during the starting-gate intro. */
  setMovementFrozen(frozen: boolean): void {
    this.movementFrozen = frozen;
    if (frozen) this.velocity.set(0, 0);
  }

  applyTouchLook(dx: number, dy: number): void {
    if (!this.enabled || this.paused) return;
    // Touch drags turn smoothly across full 360° horizontally and full up/down vertically
    this.applyDragLookDelta(dx * 2.35, dy * 2.15);
  }

  requestPointerLock(): void {
    if (!this.enabled || this.paused) return;
    try {
      const res = this.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          this.pointerLockError = true;
          this.onPointerLockChange?.(false, true);
        });
      }
    } catch {
      this.pointerLockError = true;
      this.onPointerLockChange?.(false, true);
    }
  }

  releasePointerLock(_suppressPause = false): void {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  clearKeys(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.turnLeft = false;
    this.input.turnRight = false;
    this.input.lookUp = false;
    this.input.lookDown = false;
    this.virtualJoyX = 0;
    this.virtualJoyY = 0;
    this.touchSprintActive = false;
    this.sprintToggled = false;
    this.padMoveX = 0;
    this.padMoveY = 0;
    this.padLookX = 0;
    this.padLookY = 0;
    this.padSprint = false;
    this.setRunLatched(false);
  }

  private applyLookDelta(dx: number, dy: number): void {
    const sens = 0.0024 * this.sensitivity;
    const ySign = this.invertY ? -1 : 1;
    this.targetYaw -= dx * sens;
    this.targetPitch -= dy * sens * ySign;
    const maxPitch = Math.PI / 2 - 0.015;
    this.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, this.targetPitch));
    if (!this.lookSmoothing) {
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
    }
  }

  private applyDragLookDelta(dx: number, dy: number): void {
    const sens = 0.0046 * this.sensitivity;
    const ySign = this.invertY ? -1 : 1;
    // Dragging right turns right (same direction as the mouse), dragging left turns left.
    this.targetYaw -= dx * sens;
    this.targetPitch -= dy * sens * ySign;
    const maxPitch = Math.PI / 2 - 0.015;
    this.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, this.targetPitch));
    if (!this.lookSmoothing) {
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
    }
  }

  private isInteractiveTarget(target: HTMLElement | null): boolean {
    if (!target) return false;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    ) {
      return true;
    }
    return target.closest('button, a, [role="button"], summary') !== null;
  }

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled || this.paused) return;
    // Do not hijack typing inside chat or input fields
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }
    // Space should still activate focused UI buttons instead of jumping.
    if (e.code === 'Space' && this.isInteractiveTarget(target)) return;

    switch (e.code) {
      case 'KeyW':
      case 'KeyS':
      case 'KeyA':
      case 'KeyD':
        this.audio.unlockAndStartAmbient();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        this.audio.unlockAndStartAmbient();
        break;
    }

    switch (e.code) {
      case 'KeyW':
        this.input.forward = true;
        break;
      case 'KeyS':
        this.input.backward = true;
        break;
      case 'KeyA':
        this.input.left = true;
        break;
      case 'KeyD':
        this.input.right = true;
        break;
      case 'Space':
        e.preventDefault();
        this.audio.unlockAndStartAmbient();
        if (!e.repeat) this.requestJump();
        break;
      case 'KeyR':
        // R always toggles running, whatever the sprint setting is.
        if (!e.repeat) {
          this.setRunLatched(!this.runLatched);
        }
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        if (this.sprintMode === 'toggle' && !e.repeat) {
          this.sprintToggled = !this.sprintToggled;
        }
        this.input.sprint = true;
        break;
      case 'ArrowLeft':
        this.input.turnLeft = true;
        break;
      case 'ArrowRight':
        this.input.turnRight = true;
        break;
      case 'ArrowUp':
        this.input.lookUp = true;
        break;
      case 'ArrowDown':
        this.input.lookDown = true;
        break;
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'Space':
        break;
      case 'KeyW':
        this.input.forward = false;
        break;
      case 'KeyS':
        this.input.backward = false;
        break;
      case 'KeyA':
        this.input.left = false;
        break;
      case 'KeyD':
        this.input.right = false;
        break;
      case 'KeyR':
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
      case 'ArrowLeft':
        this.input.turnLeft = false;
        break;
      case 'ArrowRight':
        this.input.turnRight = false;
        break;
      case 'ArrowUp':
        this.input.lookUp = false;
        break;
      case 'ArrowDown':
        this.input.lookDown = false;
        break;
    }
  };

  private readonly handleMouseMove = (e: MouseEvent) => {
    if (!this.enabled || this.paused) return;
    if (this.isPointerLocked) {
      this.applyLookDelta(e.movementX, e.movementY);
    } else if (this.isDraggingLook) {
      if ((e.buttons & 1) === 0) {
        this.isDraggingLook = false;
        return;
      }
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.dragTravelPx += Math.hypot(dx, dy);
      this.applyDragLookDelta(-dx, dy);
    }
  };

  private readonly handleMouseDown = (e: MouseEvent) => {
    if (!this.enabled || this.paused || e.button !== 0) return;
    this.audio.unlockAndStartAmbient();
    // A second press inside the double-click window cancels the pending
    // single-click lock so the double-click handler can toggle cleanly.
    this.cancelPendingClickLock();
    if (!this.isPointerLocked) {
      this.isDraggingLook = true;
      this.dragTravelPx = 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private readonly handleMouseUp = () => {
    const wasClick = this.isDraggingLook && this.dragTravelPx < 5;
    this.isDraggingLook = false;
    this.dragTravelPx = 0;
    if (wasClick && this.enabled && !this.paused && !this.isPointerLocked && !this.pointerLockError) {
      this.cancelPendingClickLock();
      // Hold briefly so a double-click can cancel the single-click lock and
      // toggle mouse look once (instead of locking and then unlocking).
      this.pendingClickLockTimer = window.setTimeout(() => {
        this.pendingClickLockTimer = null;
        if (this.enabled && !this.paused && !this.isPointerLocked && !this.pointerLockError) {
          this.requestPointerLock();
        }
      }, 340);
    }
  };

  /** Double-clicking the viewport toggles mouse look (pointer lock) on or off. */
  private readonly handleDoubleClick = (e: MouseEvent) => {
    if (!this.enabled || this.paused) return;
    e.preventDefault();
    this.cancelPendingClickLock();
    this.audio.unlockAndStartAmbient();
    if (this.isPointerLocked || document.pointerLockElement === this.domElement) {
      // If the first click of this double-click just enabled mouse look, keep
      // it ON; a deliberate double-click on an already-locked view turns it OFF.
      if (performance.now() - this.pointerLockActivatedAt > 700) {
        this.releasePointerLock();
      }
    } else {
      this.pointerLockError = false;
      this.requestPointerLock();
    }
  };

  private readonly handlePointerLockChange = () => {
    const locked = document.pointerLockElement === this.domElement;
    this.isPointerLocked = locked;
    if (locked) {
      this.pointerLockError = false;
      this.pointerLockActivatedAt = performance.now();
    }
    // A clean unlock is intentional: the player needs the cursor for the UI
    // buttons (bag, handbook, light, audio), so the game is not paused here.
    this.onPointerLockChange?.(locked, this.pointerLockError);
  };

  private readonly handlePointerLockError = () => {
    this.pointerLockError = true;
    this.isPointerLocked = false;
    this.onPointerLockChange?.(false, true);
  };

  private readonly handleWindowBlur = () => {
    this.clearKeys();
    this.isDraggingLook = false;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove, { passive: true });
    this.domElement.addEventListener('mousedown', this.handleMouseDown);
    this.domElement.addEventListener('dblclick', this.handleDoubleClick);
    window.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  update(
    dt: number,
    maze: MazeDefinition,
    closedGateCoords?: ReadonlySet<string>,
    startGate?: { open: boolean; sealed: boolean },
  ): {
    exitDistance: number;
    movedDistance: number;
    speed: number;
    isMoving: boolean;
    isSprinting: boolean;
    isAirborne: boolean;
  } {
    if (this.cameraOverride) {
      return {
        exitDistance: 0,
        movedDistance: 0,
        speed: 0,
        isMoving: false,
        isSprinting: false,
        isAirborne: false,
      };
    }

    this.stepJumpPhysics(dt, !this.movementFrozen);
    const airborne = !this.jump.grounded;

    // Gamepad right stick look (analog, frame-rate independent)
    if (this.padLookX !== 0) this.targetYaw -= this.padLookX * 2.8 * dt;
    if (this.padLookY !== 0) {
      const padPitchLimit = Math.PI / 2 - 0.015;
      this.targetPitch = Math.max(
        -padPitchLimit,
        Math.min(padPitchLimit, this.targetPitch - this.padLookY * 2.2 * dt),
      );
    }

    // Full 360° yaw & full vertical up/down keyboard look for accessibility / locked iframes
    const keyTurnSpeed = 2.5 * this.sensitivity;
    const keyPitchSpeed = 2.1 * this.sensitivity;
    const maxPitch = Math.PI / 2 - 0.015;
    if (this.input.turnLeft) this.targetYaw += keyTurnSpeed * dt;
    if (this.input.turnRight) this.targetYaw -= keyTurnSpeed * dt;
    if (this.input.lookUp) {
      this.targetPitch = Math.min(maxPitch, this.targetPitch + keyPitchSpeed * dt);
    }
    if (this.input.lookDown) {
      this.targetPitch = Math.max(-maxPitch, this.targetPitch - keyPitchSpeed * dt);
    }

    // Frame-rate independent smooth look interpolation (snappy on mouse, silky on mobile touch)
    if (this.lookSmoothing) {
      const lookBlend = 1 - Math.exp(-32 * dt);
      this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, lookBlend);
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, lookBlend);
    } else {
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
    }

    // Compute horizontal forward & right basis from camera yaw
    this.forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const keyZ = Number(this.input.forward) - Number(this.input.backward);
    const keyX = Number(this.input.right) - Number(this.input.left);
    const moveZ = Math.max(-1, Math.min(1, keyZ + this.virtualJoyY));
    const moveX = Math.max(-1, Math.min(1, keyX + this.virtualJoyX));

    this.wishDir.set(
      this.forwardVec.x * moveZ + this.rightVec.x * moveX,
      this.forwardVec.z * moveZ + this.rightVec.z * moveX,
    );

    const wishLenSq = this.wishDir.lengthSq();
    const hasInput = !this.movementFrozen && wishLenSq > 0.002;
    let analogScale = 0;
    if (hasInput) {
      const len = Math.sqrt(wishLenSq);
      analogScale = Math.min(1, len);
      this.wishDir.divideScalar(len);
    } else if (this.sprintMode === 'toggle' && this.sprintToggled) {
      this.sprintToggled = false;
    }

    const joyMagnitude = Math.hypot(this.virtualJoyX, this.virtualJoyY);
    // Walking backwards (and not forwards) ends a latched run, like a joystick pulled the other way.
    if (this.runLatched && (this.input.backward && !this.input.forward || this.virtualJoyY < -0.5)) {
      this.setRunLatched(false);
    }
    const sprintWanted =
      this.touchSprintActive ||
      this.runLatched ||
      joyMagnitude > 0.88 ||
      (this.sprintMode === 'toggle' ? this.sprintToggled : this.input.sprint);
    const sprinting = hasInput && sprintWanted && analogScale > 0.55;
    const targetSpeed = (sprinting ? SPRINT_SPEED : WALK_SPEED) * analogScale;
    const targetVx = hasInput ? this.wishDir.x * targetSpeed : 0;
    const targetVz = hasInput ? this.wishDir.y * targetSpeed : 0;

    // Smooth responsive acceleration & deceleration
    const accelRate = hasInput ? 18 : 14;
    const blend = 1 - Math.exp(-accelRate * dt);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, blend);
    this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, targetVz, blend);
    if (this.movementFrozen) this.velocity.set(0, 0);

    const speed = this.velocity.length();
    this.isMoving = speed > 0.35;
    this.isSprinting = sprinting && speed > WALK_SPEED * 1.05;

    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.y * dt;

    const resolved = resolveStartPlazaCollision(
      maze,
      nextX,
      nextZ,
      PLAYER_RADIUS,
      {
        gateOpen: startGate?.open ?? true,
        gateSealed: startGate?.sealed ?? false,
        closedGateCoords,
      },
    );
    if (resolved.collided && speed > 2.2) {
      this.audio.playWallBump();
    }

    const actualDist = Math.hypot(resolved.x - this.position.x, resolved.z - this.position.z);
    this.position.set(resolved.x, PLAYER_EYE_HEIGHT, resolved.z);

    // Smooth camera head-bob while walking on the ground (suspended mid-jump)
    let bobTarget = 0;
    if (actualDist > 0.002 && this.isMoving && !airborne) {
      if (this.headBobEnabled) {
        this.headBobPhase += dt * (this.isSprinting ? 12 : 8.5);
        bobTarget = Math.sin(this.headBobPhase) * 0.032;
      } else {
        this.headBobPhase = 0;
      }
    } else {
      this.headBobPhase = 0;
    }

    this.bobCurrent = THREE.MathUtils.lerp(this.bobCurrent, bobTarget, 1 - Math.exp(-16 * dt));
    this.camera.position.set(
      this.position.x,
      PLAYER_EYE_HEIGHT + this.bobCurrent + this.jump.offset,
      this.position.z,
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const exitDistance = distanceToExit(maze, this.position.x, this.position.z);

    return {
      exitDistance,
      movedDistance: actualDist,
      speed,
      isMoving: this.isMoving,
      isSprinting: this.isSprinting,
      isAirborne: airborne,
    };
  }

  dispose(): void {
    this.releasePointerLock();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    // passive listeners are removed with the same (ignored) options
    this.domElement.removeEventListener('mousedown', this.handleMouseDown);
    this.domElement.removeEventListener('dblclick', this.handleDoubleClick);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.cancelPendingClickLock();
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    window.removeEventListener('blur', this.handleWindowBlur);
  }
}
