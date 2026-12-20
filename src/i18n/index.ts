/**
 * Lightweight in-app language support (English + Tamil).
 *
 * Strings live in a typed dictionary so the Tamil list can never silently miss
 * an English key: `TAMIL_STRINGS` is checked against `ENGLISH_STRINGS` at
 * compile time and every lookup falls back to English, then to the key name.
 */

export type Language = 'en' | 'ta';
export const DEFAULT_LANGUAGE: Language = 'en';

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  id: Language;
  label: string;
  nativeLabel: string;
}> = [
  { id: 'en', label: 'English', nativeLabel: 'English' },
  { id: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
];

export const ENGLISH_STRINGS = {
  'app.name': 'Lantern Maze',
  'common.cancel': 'Cancel',
  'common.done': 'Done',
  'common.reset': 'Reset',
  'common.close': 'Close',
  'common.save': 'Save',

  'intro.skip': 'Skip Intro',
  'intro.enter': 'Enter Lantern Maze',
  'intro.tagline1': 'Beyond the familiar roads lie vast labyrinths beneath the open sky.',
  'intro.p2':
    'Every maze is designed by hand, and every passage has a purpose. Explore alone or with teammates, remember your route, and find the exit gate.',
  'intro.tagline2': 'THE EXIT IS YOUR OBJECTIVE.',

  'pause.title': 'Expedition Paused',
  'pause.soloSub': 'Solo exploration and timer are paused.',
  'pause.squadSub': 'Match continues in real time for your squad.',
  'pause.resume': 'Resume Exploration',
  'pause.restart': 'Restart Level',
  'pause.settings': 'Settings',
  'pause.leaveSolo': 'Return to Lobby',
  'pause.leaveSquad': 'Leave Match',
  'pause.confirmRestart': 'Restart current level?',
  'pause.confirmLeaveSolo': 'Return to Lobby?',
  'pause.confirmLeaveSquad': 'Leave active Co-op match?',
  'pause.confirmRestartBody': 'Your current run timer will reset from the courtyard archway.',
  'pause.confirmLeaveSoloBody': 'Current maze progress for this run will be discarded.',
  'pause.confirmLeaveSquadBody':
    'Your audio/voice connection will close cleanly; teammates continue uninterrupted.',
  'pause.restartBtn': 'Restart',
  'pause.confirmLeaveBtn': 'Confirm Leave',

  'rotate.required': 'Landscape Mode Required',
  'rotate.title': 'Please rotate your device to landscape mode.',
  'rotate.playing':
    'Gameplay is paused while your screen is in portrait orientation. Turn your device sideways to resume automatically.',
  'rotate.lobby':
    'Turn your device sideways for widescreen 3D navigation and dual-thumb touch controls.',
  'rotate.enter': 'Enter Landscape Fullscreen',

  'settings.title': 'Settings',
  'settings.layout': 'Layout & Device Mode',
  'settings.graphics': 'Graphics & Device Performance',
  'settings.audio': 'Audio',
  'settings.movement': 'Movement, Look & HUD',
  'settings.backup': 'Back up progress',
  'settings.blocked': 'Blocked players',
  'settings.legal': 'Legal, Safety & Contact',
  'settings.macros': 'Quick-Chat Macros',
  'settings.accessibility': 'Accessibility & Language',
  'settings.language': 'Language',
  'settings.languageNote':
    'Changes section headings, key menus and the Tamil Heritage chapter. Chat, callouts and shared phrases stay exactly as typed.',
  'settings.haptics': 'Haptic Vibration (touch devices)',
  'settings.hapticsNote':
    'Vibrates on start, victory, new bests and errors on phones that support it.',
  'settings.hapticsTest': 'Test vibration',
  'settings.hapticsUnsupported': 'Vibration is not available in this browser.',
  'settings.wakeLock': 'Keep Screen Awake During Runs',
  'settings.wakeLockNote':
    'Stops the screen from dimming while you are exploring (supported browsers only).',
  'settings.wakeLockUnsupported': 'Screen wake lock is not available in this browser.',
  'settings.wakeLockActive': 'Screen wake lock is active in runs.',
  'settings.lanternTint': 'Lantern Tint',
  'settings.lanternLocked': 'Locked - {requirement}',
  'settings.lanternUnlocked': 'Unlocked',
  'settings.resetNote':
    'Resetting restores default preferences but keeps your profile, age group and progress.',

  'lobby.campaign': 'Campaign',
  'lobby.squadRoom': 'Squad Room',
  'lobby.soloSquadPrep': 'Solo / Squad Prep',

  'handbook.title': "Explorer's Survival Handbook",
  'handbook.subtitle': 'Field Bag Equipment, Controls & Labyrinth Lore',
  'handbook.tamilTab': 'Tamil Heritage',
  'handbook.tamilShort': 'Tamil',
  'heritage.title': 'Tamil Heritage · தமிழ் மரபு',
  'heritage.intro':
    'A short, sourced chapter on the Tamil language and its cultural heritage.',
  'heritage.sources': 'Sources & Citations',
  'heritage.sourcesNote':
    'Facts in this chapter are summarised from the references below; open them for full detail and context.',
} as const;

export type StringKey = keyof typeof ENGLISH_STRINGS;
export type StringVars = Record<string, string | number>;
export type StringTable = Record<StringKey, string>;

export const TAMIL_STRINGS: StringTable = {
  'app.name': 'Lantern Maze',
  'common.cancel': 'ரத்து செய்',
  'common.done': 'முடிந்தது',
  'common.reset': 'மீட்டமை',
  'common.close': 'மூடு',
  'common.save': 'சேமி',

  'intro.skip': 'அறிமுகத்தைத் தவிர்',
  'intro.enter': 'லாந்தர்ன் மேஸுக்குள் நுழை',
  'intro.tagline1':
    'பரிச்சயமான சாலைகளுக்கு அப்பால், விரிந்த வானத்தின் கீழ் பரந்த பாசறைகள் காத்திருக்கின்றன.',
  'intro.p2':
    'ஒவ்வொரு பாசறையும் கையால் வடிவமைக்கப்பட்டது; ஒவ்வொரு வழியும் ஒரு நோக்கம் கொண்டது. தனியாகவோ குழுவாகவோ ஆராய்ந்து, வழியை நினைவில் வைத்து, வெளியேறும் வாசலைக் கண்டறியுங்கள்.',
  'intro.tagline2': 'வெளியேறும் வாசலே உங்கள் இலக்கு.',

  'pause.title': 'பயணம் இடைநிறுத்தப்பட்டது',
  'pause.soloSub': 'தனிநபர் ஆராய்ச்சியும் நேரக் கடிகாரமும் இடைநிறுத்தப்பட்டுள்ளன.',
  'pause.squadSub': 'உங்கள் குழுவுக்கான ஆட்டம் நிகழ்நேரத்தில் தொடர்கிறது.',
  'pause.resume': 'ஆராய்ச்சியைத் தொடர்',
  'pause.restart': 'நிலையை மறுதொடக்கம் செய்',
  'pause.settings': 'அமைப்புகள்',
  'pause.leaveSolo': 'முகப்புக்குத் திரும்பு',
  'pause.leaveSquad': 'ஆட்டத்திலிருந்து வெளியேறு',
  'pause.confirmRestart': 'தற்போதைய நிலையை மறுதொடக்கம் செய்யவா?',
  'pause.confirmLeaveSolo': 'முகப்புக்குத் திரும்பவா?',
  'pause.confirmLeaveSquad': 'நடப்பு கூட்டு ஆட்டத்திலிருந்து வெளியேறவா?',
  'pause.confirmRestartBody':
    'உங்கள் தற்போதைய ஓட்ட நேரம் முற்றத்தின் வளைவிலிருந்து மீட்டமைக்கப்படும்.',
  'pause.confirmLeaveSoloBody':
    'இந்த ஓட்டத்திற்கான தற்போதைய பாசறை முன்னேற்றம் நீக்கப்படும்.',
  'pause.confirmLeaveSquadBody':
    'உங்கள் ஒலி/குரல் இணைப்பு சுத்தமாக மூடப்படும்; உங்கள் குழுவினர் தொடர்ந்து விளையாடுவார்கள்.',
  'pause.restartBtn': 'மறுதொடக்கம்',
  'pause.confirmLeaveBtn': 'வெளியேறுவதை உறுதி செய்',

  'rotate.required': 'நிலைமாற்றப் பயன்முறை தேவை',
  'rotate.title': 'உங்கள் சாதனத்தை கிடைமட்டமாகச் சுழற்றவும்.',
  'rotate.playing':
    'உங்கள் திரை செங்குத்தாக இருக்கும்போது ஆட்டம் இடைநிறுத்தப்படுகிறது. சாதனத்தைப் பக்கவாட்டாகத் திருப்பினால் தானாகத் தொடரும்.',
  'rotate.lobby':
    'அகலத்திரை 3D வழிசெலுத்தலுக்கும் இரு-கட்டைவிரல் தொடு கட்டுப்பாடுகளுக்கும் சாதனத்தைப் பக்கவாட்டாகத் திருப்பவும்.',
  'rotate.enter': 'கிடைமட்ட முழுத்திரையில் நுழை',

  'settings.title': 'அமைப்புகள்',
  'settings.layout': 'தளவமைப்பு & சாதனப் பயன்முறை',
  'settings.graphics': 'வரைகலை & சாதன செயல்திறன்',
  'settings.audio': 'ஒலி',
  'settings.movement': 'அசைவு, பார்வை & HUD',
  'settings.backup': 'முன்னேற்றத்தைக் காப்புப் பிரதி எடு',
  'settings.blocked': 'தடுக்கப்பட்ட வீரர்கள்',
  'settings.legal': 'சட்டம், பாதுகாப்பு & தொடர்பு',
  'settings.macros': 'விரைவு அரட்டை மேக்ரோக்கள்',
  'settings.accessibility': 'அணுகல்தன்மை & மொழி',
  'settings.language': 'மொழி',
  'settings.languageNote':
    'பிரிவுத் தலைப்புகள், முக்கிய மெனுக்கள் மற்றும் தமிழ் மரபுப் பகுதியை மொழி மாற்றுகிறது. அரட்டை, அழைப்புகள் மற்றும் பகிர்ந்த சொற்றொடர்கள் நீங்கள் தட்டச்சு செய்தபடியே இருக்கும்.',
  'settings.haptics': 'ஹாப்டிக் அதிர்வு (தொடு சாதனங்கள்)',
  'settings.hapticsNote':
    'ஆதரிக்கும் தொலைபேசிகளில் தொடக்கம், வெற்றி, புதிய சாதனை மற்றும் பிழைகளின்போது அதிரும்.',
  'settings.hapticsTest': 'அதிர்வைச் சோதி',
  'settings.hapticsUnsupported': 'இந்த உலாவியில் அதிர்வு ஆதரவு இல்லை.',
  'settings.wakeLock': 'ஓட்டங்களின்போது திரையை இயக்கத்தில் வை',
  'settings.wakeLockNote':
    'ஆராய்ச்சியின் போது திரை தானாக இருண்டு போவதைத் தடுக்கும் (ஆதரிக்கும் உலாவிகளில் மட்டும்).',
  'settings.wakeLockUnsupported': 'இந்த உலாவியில் திரை-விழிப்பு பூட்டு ஆதரவு இல்லை.',
  'settings.wakeLockActive': 'ஓட்டங்களில் திரை-விழிப்பு பூட்டு செயலில் உள்ளது.',
  'settings.lanternTint': 'விளக்கு நிறம்',
  'settings.lanternLocked': 'பூட்டப்பட்டுள்ளது - {requirement}',
  'settings.lanternUnlocked': 'திறக்கப்பட்டது',
  'settings.resetNote':
    'மீட்டமைத்தால் இயல்புநிலை விருப்பங்கள் மட்டுமே திரும்பும்; உங்கள் சுயவிவரம், வயதுப் பிரிவு மற்றும் முன்னேற்றம் பாதுகாக்கப்படும்.',

  'lobby.campaign': 'பயணம்',
  'lobby.squadRoom': 'குழு அறை',
  'lobby.soloSquadPrep': 'தனிநபர் / குழு தயாரிப்பு',

  'handbook.title': 'ஆராய்ச்சியாளரின் உயிர்வாழ்வுக் கையேடு',
  'handbook.subtitle': 'பயணப் பை, கட்டுப்பாடுகள் & பாசறை வரலாறு',
  'handbook.tamilTab': 'தமிழ் மரபு',
  'handbook.tamilShort': 'தமிழ்',
  'heritage.title': 'தமிழ் மரபு · Tamil Heritage',
  'heritage.intro':
    'தமிழ் மொழி மற்றும் அதன் பண்பாட்டு மரபு பற்றிய சுருக்கமான, மூலங்களுடன் கூடிய பகுதி.',
  'heritage.sources': 'மூலங்கள் & மேற்கோள்கள்',
  'heritage.sourcesNote':
    'இந்தப் பகுதியில் உள்ள தகவல்கள் கீழே உள்ள மூலங்களிலிருந்து சுருக்கமாக எடுக்கப்பட்டவை; முழு விவரங்களுக்கும் சூழலுக்கும் மூலங்களைத் திறக்கவும்.',
};

const STRING_TABLES: Record<Language, StringTable> = {
  en: ENGLISH_STRINGS,
  ta: TAMIL_STRINGS,
};

let currentLanguage: Language = DEFAULT_LANGUAGE;

export function sanitizeLanguage(value: unknown): Language {
  return value === 'ta' || value === 'en' ? value : DEFAULT_LANGUAGE;
}

export function setLanguage(language: Language): void {
  currentLanguage = sanitizeLanguage(language);
}

export function getLanguage(): Language {
  return currentLanguage;
}

/** Returns the active language string, falling back to English and then the key. */
export function translate(
  language: Language,
  key: StringKey,
  vars?: StringVars,
): string {
  const table = STRING_TABLES[sanitizeLanguage(language)];
  const template = table[key] ?? ENGLISH_STRINGS[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

/** Translate using the active language (set by App from saved settings). */
export function t(key: StringKey, vars?: StringVars): string {
  return translate(currentLanguage, key, vars);
}
