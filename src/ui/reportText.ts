import { CONTACT_URL } from '../legal/legalContent.ts';

export interface PlayerReportInput {
  playerName: string;
  roomCode?: string;
  reason?: string;
  at?: Date;
}

/**
 * Builds the copyable player report. Nothing is sent or stored by the game:
 * the player copies this text and sends it to the developer themselves.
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
    'Reports are not stored by the game. Send this to the developer:',
    CONTACT_URL,
  ].join('\n');
}
