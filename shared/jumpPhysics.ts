/**
 * Lightweight, purely cosmetic jump physics shared by the first-person
 * controller and the lobby avatar. Jumping only changes vertical screen/body
 * height: horizontal collision, wall heights, gates, timers and exit triggers
 * are intentionally untouched so a hop can never bypass maze rules.
 */

export const JUMP_GRAVITY = 24;
export const JUMP_VELOCITY = 7.4;
/** Peak height of a full jump in metres (v^2 / 2g). */
export const JUMP_HEIGHT = (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * JUMP_GRAVITY);
/** How long a jump press is remembered while airborne (seconds). */
export const JUMP_BUFFER_SECONDS = 0.13;

export interface JumpState {
  /** Height above the ground in metres (0 = grounded). */
  offset: number;
  /** Upward velocity in m/s. */
  velocity: number;
  grounded: boolean;
  /** Remaining input-buffer time in seconds. */
  buffered: number;
}

export interface JumpStepResult {
  jumped: boolean;
  landed: boolean;
  /** Downward speed at the moment of landing (m/s, 0 when not landing). */
  impactSpeed: number;
}

export function createJumpState(): JumpState {
  return { offset: 0, velocity: 0, grounded: true, buffered: 0 };
}

export function resetJumpState(state: JumpState): void {
  state.offset = 0;
  state.velocity = 0;
  state.grounded = true;
  state.buffered = 0;
}

/** Queues an edge-triggered jump press (call once per key press). */
export function queueJump(state: JumpState): void {
  state.buffered = JUMP_BUFFER_SECONDS;
}

/**
 * Advances vertical motion for one frame.
 * Uses exact kinematic integration so apex height is independent of frame rate.
 */
export function stepJump(state: JumpState, dt: number, allowJump = true): JumpStepResult {
  const result: JumpStepResult = { jumped: false, landed: false, impactSpeed: 0 };
  if (!(dt > 0)) return result;
  const safeDt = Math.min(dt, 0.1);

  if (!allowJump) {
    state.buffered = 0;
  }

  if (state.grounded && state.buffered > 0 && allowJump) {
    state.velocity = JUMP_VELOCITY;
    state.grounded = false;
    state.buffered = 0;
    result.jumped = true;
  }

  if (state.buffered > 0) {
    state.buffered = Math.max(0, state.buffered - safeDt);
  }

  if (!state.grounded) {
    state.offset += state.velocity * safeDt - 0.5 * JUMP_GRAVITY * safeDt * safeDt;
    state.velocity -= JUMP_GRAVITY * safeDt;
    if (state.offset <= 0 && state.velocity <= 0) {
      result.landed = true;
      result.impactSpeed = Math.max(0, -state.velocity);
      state.offset = 0;
      state.velocity = 0;
      state.grounded = true;
    }
  }

  return result;
}
