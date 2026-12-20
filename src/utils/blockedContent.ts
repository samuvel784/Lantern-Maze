import type { MatchWorldState } from '../../shared/types.ts';

/**
 * Removes pings and trail markers authored by players blocked on this device.
 * Chat, callouts, emotes and voice are filtered separately, but world markers
 * would otherwise still let a blocked player draw the squad's attention.
 */
export function filterWorldStateForBlockedPlayers(
  state: MatchWorldState,
  blockedIds: readonly string[],
): MatchWorldState {
  if (blockedIds.length === 0) return state;
  const blocked = new Set(blockedIds);
  return {
    ...state,
    markers: state.markers.filter((marker) => !blocked.has(marker.ownerId)),
    pings: state.pings.filter((ping) => !blocked.has(ping.ownerId)),
  };
}

/** True when a ping/marker author is on the local block list. */
export function isBlockedAuthor(
  authorId: string | undefined,
  blockedIds: readonly string[],
): boolean {
  return Boolean(authorId) && blockedIds.includes(authorId as string);
}
