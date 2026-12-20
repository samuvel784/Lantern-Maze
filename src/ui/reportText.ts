import { CONTACT_URL } from '../legal/legalContent.ts';

export interface PlayerReportInput {
  playerName: string;
  roomCode?: string;
  reason?: string;
  at?: Date;
}

/**
 * Builds a copyable version of a player report. The in-game Report button sends
 * the report to the server; this text is the fallback for contacting the
 * developer directly (for example when offline or when the player prefers not
 * to use the in-game report).
 */
export function buildPlayerReport(input: PlayerReportInput): string {
  const name =
    input.playerName
      .replace(/[\r\n<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24) || 'Unknown explorer';
  const room = input.roomCode
    ? input.roomCode.replace(/[^A-Za-z0-9 -]/g, '').trim().slice(0, 16) || 'unknown room'
    : 'solo / no room';
  const reason =
    (input.reason ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 300) || '(describe what happened)';
  const stamp = (input.at ?? new Date()).toISOString();

  return [
    'Lantern Maze player report',
    `Explorer: ${name}`,
    `Room code: ${room}`,
    `Time (UTC): ${stamp}`,
    `Reason: ${reason}`,
    '',
    'In-game reports are stored for up to 30 days. If you send this copy instead, contact the developer:',
    CONTACT_URL,
  ].join('\n');
}
