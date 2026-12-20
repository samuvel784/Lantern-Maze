export const GAME_NAME = 'Lantern Maze';
export const DEVELOPER_NAME = 'Samuvel K';
export const CONTACT_URL = 'https://portfolio-beta-sam.vercel.app';
export const WEBSITE_URL = 'https://play.lantern-maze.workers.dev';
export const TAGLINE = 'Explore. Remember. Escape.';
export const GAME_VERSION = '1.1.0';
export const RELEASE_DATE_ISO = '2026-12-15';
export const RELEASE_DATE = 'December 15, 2026';
export const INITIAL_RELEASE_DATE_ISO = '2026-12-10';
export const INITIAL_RELEASE_DATE = 'December 10, 2026';
/** Newest first. Keep in sync with GAME_VERSION, package.json and CHANGELOG.md. */
export const RELEASES = [
  { version: '1.1.0', date: RELEASE_DATE_ISO },
  { version: '1.0.0', date: INITIAL_RELEASE_DATE_ISO },
] as const;
export const SHORT_DESCRIPTION =
  'Explore 30 first-person 3D mazes solo or with a 4-player squad.';
export const FULL_DESCRIPTION = `Lantern Maze is a free first-person 3D maze game. Light your lantern, learn the corridors and find the great castle gate — nobody tells you where the exit is.

PLAY YOUR WAY
• 30 handcrafted campaign mazes across five chapters.
• Solo, Endless and Daily runs.
• Relic Hunt: find the hidden marble before you leave.
• Ghost races: race your own best run or a friend's shared ghost.
• Maze Royale: up to 4 runners, first to escape wins.

SQUAD CO-OP
Create a private room, share the six-character code or invite link, and explore with up to three friends. Text chat, quick callouts, map pings and optional peer-to-peer voice keep the team together.

FAIR AND FREE
No ads, no purchases, no accounts and no paywalls. Progress stays on your device. Online play is optional; solo modes work offline.

Built for landscape phones, tablets and desktop. Respectful play is required — see the Safety Rules in Settings.`;
export const COPYRIGHT_YEAR = 2026;
/** Bump this when the legal text changes in a way players must agree to again. */
export const TERMS_VERSION = '2026-12-18';
export const LAST_UPDATED = 'December 18, 2026';

export const SAFETY_RULES: readonly string[] = [
  'Be respectful to every player.',
  'No bullying, harassment, threats or hate speech.',
  'Do not share personal information.',
  'Never reveal your real name, home address, phone number, school or passwords.',
  'Do not ask other players for personal information.',
  'Do not send unwanted links or suspicious files.',
  'Do not use offensive display names.',
  'Do not cheat, exploit bugs or intentionally disrupt matches.',
  'Respect teammates during voice and text communication.',
  "Do not record or distribute teammates' private voice conversations without their permission.",
  'Leave a match or mute another player whenever communication becomes uncomfortable.',
  'Never arrange an unsafe offline meeting with someone met in the game.',
];

export type LegalDocId = 'terms' | 'privacy' | 'safety' | 'copyright' | 'ownership' | 'contact';

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDoc {
  id: LegalDocId;
  title: string;
  short: string;
  sections: LegalSection[];
}

export const LEGAL_DOCS: LegalDoc[] = [
  {
    id: 'terms',
    title: 'Terms & Conditions',
    short: 'Terms',
    sections: [
      {
        heading: '1. About these terms',
        paragraphs: [
          `${GAME_NAME} (the "Game") is a free maze exploration game designed, developed and owned by ${DEVELOPER_NAME} (the "Developer"). By ticking the agreement box and entering the Game, you confirm that you have read and agree to these Terms & Conditions, the Privacy Policy, the Safety Rules and the Copyright notice.`,
        ],
      },
      {
        heading: '2. Who may play',
        bullets: [
          'Players aged 18 or older may use every feature of the Game.',
          'Players aged 13 to 17 may use online features (private squad rooms, text chat and voice chat) only with the permission of a parent or legal guardian.',
          'Players under 13 may play only the solo and offline modes, and only with the permission of a parent or legal guardian. Online features stay switched off for them.',
          'The Game has no accounts, so these age limits are applied by the Game on your device. The Developer cannot independently verify your age, which is why you must choose your age group honestly.',
          'If you choose an age group that is not true for you, you are responsible for the consequences.',
        ],
      },
      {
        heading: '3. How you may use the Game',
        paragraphs: [
          'You may play the Game for your own personal, non-commercial entertainment. You agree to follow the Safety Rules, and not to:',
        ],
        bullets: [
          'cheat, exploit bugs, or intentionally disrupt other players or the servers;',
          'use offensive, hateful or misleading explorer names;',
          'harass, threaten or bully other players, or share their personal information;',
          'attack, overload, scrape or reverse engineer the Game or its servers;',
          'copy, sell or redistribute the Game, as explained in the Copyright notice.',
        ],
      },
      {
        heading: '4. Online play',
        paragraphs: [
          'Online play happens in private squad rooms that you share with friends using a room code. Whoever shares a room code is responsible for who they invite. The Developer may review player reports, and may block, limit or remove access for anyone who breaks these terms or puts other players at risk. Because the Game has no accounts, room controls (kicking, muting and blocking) apply locally or for the current room; reports are kept only for a limited period so the Developer can review them.',
        ],
      },
      {
        heading: '5. Free service, no guarantees',
        paragraphs: [
          'The Game is free and is provided "as is" and "as available". It runs on free hosting services that have daily limits, so online play may pause or stop at times. The Developer does not promise that the Game will be uninterrupted, error free, or that your saved progress (which is kept in your own browser or device) will never be lost.',
        ],
      },
      {
        heading: '6. Limit of responsibility',
        paragraphs: [
          'To the extent allowed by applicable law in India, the Developer is not liable for indirect or consequential loss arising from the use of the Game, or for what other players say or do. Nothing in these terms limits any right you have under law that cannot be limited by agreement.',
        ],
      },
      {
        heading: '7. Changes',
        paragraphs: [
          'The Game and these terms may change. When the terms change in an important way, the Game will ask you to read and accept them again. Continuing to play after accepting the updated terms means you agree to them.',
        ],
      },
      {
        heading: '8. Governing law',
        paragraphs: [
          'These terms are governed by the laws of India, including, where they apply, the Information Technology Act, 2000, the Indian Contract Act, 1872 and the Digital Personal Data Protection Act, 2023. Any dispute will be handled by the courts of competent jurisdiction in India.',
        ],
      },
      {
        heading: '9. Contact',
        paragraphs: [`Questions about these terms can be sent to the Developer through ${CONTACT_URL}.`],
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy Policy',
    short: 'Privacy',
    sections: [
      {
        heading: 'In short',
        paragraphs: [
          'The Game has no accounts. It does not ask for your email address, phone number, real name, location, contacts or payment details.',
        ],
      },
      {
        heading: 'What stays on your device',
        paragraphs: [
          'These are saved only in your own browser or app storage, and are not sent to the Developer:',
        ],
        bullets: [
          'your explorer name, colour, character and a random local player ID (the ID is sent when you enter a room so blocks can follow that player, and is attached to reports);',
          'your blocked players list;',
          'your settings, control layout, campaign progress and best times;',
          'your best-run "ghost" recordings;',
          'your agreement to these terms and the age group you chose.',
        ],
      },
      {
        heading: 'What is sent when you play online',
        paragraphs: [
          'Only when you create or join a private squad room, the Game sends the following to the multiplayer server, which runs on Cloudflare:',
        ],
        bullets: [
          'your explorer name, colour, character and random local player ID;',
          'your position and movement in the maze, and game actions such as pings, flares, emotes and quick callouts;',
          'text chat messages and the room code;',
          'connection details (such as network addresses) needed to set up voice chat between players;',
          'a player report, only when you choose to send one.',
        ],
      },
      {
        heading: 'Reports and moderation',
        paragraphs: [
          'If you use the Report button, the Game sends the report to the multiplayer server so the Developer can review it. A report contains the room code, match identifier, your explorer name and random local player ID, the reported player\'s explorer name and random local player ID (if available), the time, and the optional text you typed. It does not automatically include chat history, voice audio or your network address. Please do not write personal details about yourself or anyone else in a report.',
          'Reports are stored in Cloudflare Durable Object storage, separate from live match memory. They are kept for up to 30 days so they can be reviewed, then deleted. The queue is capped at 200 reports; if it is full, the oldest report is removed first. The Developer uses reports only to review safety and rule-breaking concerns. You can also copy the report text and send it through the Contact page instead of using the in-game report.',
        ],
      },
      {
        heading: 'Voice chat',
        paragraphs: [
          'Voice chat is direct between players (peer to peer). Your microphone is used only if you switch voice chat on and allow it in your browser. The Developer does not receive, record or store your voice. Because voice is direct, the other players in your room can see your network address as part of the connection, and free connection-setup (STUN) servers run by Cloudflare and Google also see it briefly. Do not use voice chat if you are not comfortable with this.',
        ],
      },
      {
        heading: 'How long it is kept',
        paragraphs: [
          'Match information, chat, callouts and positions are held in the server\'s memory only while a room is active. They are not stored in a database or kept as a history. Player reports are the exception: when you send one it is stored for up to 30 days, as described above. Your block list and blocked player names stay on your own device until you unblock them or clear your browser data or uninstall the app. Information on your own device stays until you clear your browser data or uninstall the app.',
        ],
      },
      {
        heading: 'Hosting, logs and statistics',
        paragraphs: [
          'The Game is served by Cloudflare, which, like any web host, processes technical information such as network addresses to deliver pages and protect its service. The Game may also use Cloudflare Web Analytics, a privacy-focused service that provides aggregated visitor statistics. The Game does not use advertising or tracking cookies at this time.',
        ],
      },
      {
        heading: 'Children',
        paragraphs: [
          'Players under 13 use solo and offline modes only, so no personal information is sent to the multiplayer server for them. Players aged 13 to 17 may use online features only with a parent or guardian\'s permission. In line with the Digital Personal Data Protection Act, 2023, the Developer does not knowingly track the behaviour of children or show them targeted advertising. If advertising is added to the Game in the future, this policy will be updated first.',
        ],
      },
      {
        heading: 'Your choices',
        bullets: [
          'You can clear the Game\'s data at any time by clearing your browser data or uninstalling the app.',
          'You can leave a room, mute players, block players (saved on your device across rooms) or switch voice and chat off whenever you like.',
          'You can unblock players in Settings > Blocked players. To ask about or remove a report you sent, contact the Developer with the report reference shown after sending (reports are deleted automatically after 30 days).',
          'Because there are no accounts, the Developer holds no personal profile about you to delete beyond reports you chose to send and technical logs kept by Cloudflare. If you have a privacy question or request, use the Contact page.',
        ],
      },
      {
        heading: 'Changes',
        paragraphs: [`This policy was last updated on ${LAST_UPDATED}. Important changes will be shown in the Game.`],
      },
    ],
  },
  {
    id: 'safety',
    title: 'Safety',
    short: 'Safety',
    sections: [
      {
        heading: 'Safety & community rules',
        paragraphs: ['Everyone who plays agrees to these rules:'],
        bullets: [...SAFETY_RULES],
      },
      {
        heading: 'Staying in control',
        bullets: [
          'There is no public matchmaking. You only meet players you invite with a room code.',
          'You can mute any player, turn your microphone off, and switch the speaker off at any time.',
          "You can hide a player's text chat locally for the current room session, or block them so their chat, quick callouts, emotes and voice stay hidden on this device in future rooms too.",
          'Blocked players are saved only on your device and can be removed in Settings > Blocked players.',
          'You can leave a room at any moment from the menu.',
          'Players under 13 have all online features switched off.',
        ],
      },
      {
        heading: 'For parents and guardians',
        bullets: [
          'Online rooms are private and need a code that only the host shares.',
          'Please talk with your child about not sharing personal details, and about leaving a room if anything feels wrong.',
          'You can switch on the under-13 solo mode by choosing the age group at the start.',
        ],
      },
      {
        heading: 'Reporting a problem',
        paragraphs: [
          'The squad panel has Report and Block buttons to use when someone breaks the rules. Report opens a short box where you can describe what happened (optional) and sends the report to the Developer for review; the report includes the room code, match, explorer names and local player IDs, time and your text. Reports are stored for up to 30 days and then deleted, with the queue capped at 200 reports.',
          'You can also open the Contact page and copy the report text if you prefer to contact the Developer directly. If sending fails, copy the report or use the Contact page. Block hides that player\'s chat, callouts, emotes and voice on your device and is remembered across rooms; you can unblock them in Settings.',
          'Never share your own personal details while handling a report, and leave the room if you feel unsafe.',
        ],
      },
      {
        heading: 'If you or someone else is in danger',
        bullets: [
          'Tell a trusted adult straight away.',
          'In India, you can report online crime at cybercrime.gov.in or call the national helpline 1930.',
          'Children who need help can call CHILDLINE on 1098.',
          'In an emergency, call your local emergency number.',
        ],
      },
    ],
  },
  {
    id: 'copyright',
    title: 'Copyright',
    short: 'Copyright',
    sections: [
      {
        heading: 'Ownership of the Game',
        paragraphs: [
          `Copyright © ${COPYRIGHT_YEAR} ${DEVELOPER_NAME}. All rights reserved. The Game's source code, maze layouts, level design, characters, user interface, text and other original content belong to ${DEVELOPER_NAME}.`,
        ],
      },
      {
        heading: 'What you may do',
        paragraphs: [
          'You may play the Game, share its link with friends, and share screenshots or videos of your own gameplay, as long as you do not claim the Game as your own.',
        ],
      },
      {
        heading: 'What you may not do',
        bullets: [
          'copy, sell, re-host or redistribute the Game or its code;',
          'remove the developer credit or copyright notices;',
          'reverse engineer or extract the maze data, characters or code to publish them as your own work;',
          'use the Game name or content in a way that suggests it is endorsed by or connected to someone else.',
        ],
      },
      {
        heading: 'How the Game\'s content is made',
        paragraphs: [
          'The textures, sounds and 3D characters in the Game are generated in code and built from simple shapes. The Game does not use music or sound files from other creators.',
        ],
      },
      {
        heading: 'Third-party software',
        paragraphs: [
          'The Game is built with open-source software that stays under its own licenses. They are listed on the Ownership & Credits page, with a link to each license text.',
        ],
      },
      {
        heading: 'Copyright complaints',
        paragraphs: [
          `If you believe something in the Game infringes your rights under the Copyright Act, 1957 of India or other applicable law, please contact the Developer through ${CONTACT_URL} with details of the work and where it appears, and it will be reviewed.`,
        ],
      },
    ],
  },
  {
    id: 'ownership',
    title: 'Ownership & Credits',
    short: 'Ownership',
    sections: [
      {
        heading: 'Developer and owner',
        paragraphs: [
          `${GAME_NAME} is designed, developed and owned by ${DEVELOPER_NAME}.`,
          `Copyright © ${COPYRIGHT_YEAR} ${DEVELOPER_NAME}. All rights reserved.`,
        ],
      },
      {
        heading: 'Built with open-source software',
        paragraphs: [
          'Thank you to the creators of these projects. Each stays under its own license; the full license text is linked below.',
        ],
      },
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    short: 'Contact',
    sections: [
      {
        heading: 'Contact the developer',
        paragraphs: [
          `For questions, feedback, bug reports, safety reports, copyright or privacy requests, please contact ${DEVELOPER_NAME} through the portfolio page. It opens in a new tab so your game stays open.`,
          CONTACT_URL,
        ],
      },
      {
        heading: 'When you write',
        bullets: [
          'Say what happened and which device and browser you use.',
          'For a safety report, include the room code and the explorer name of the player.',
          'Please do not send passwords or private personal details.',
        ],
      },
    ],
  },
];

export function getLegalDoc(id: LegalDocId): LegalDoc {
  return LEGAL_DOCS.find((d) => d.id === id) ?? LEGAL_DOCS[0];
}
