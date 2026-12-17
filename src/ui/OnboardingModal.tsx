import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ShieldCheck, UserCheck, AlertTriangle } from 'lucide-react';
import { sanitizeDisplayName } from '../../shared/validation.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import { DEVELOPER_NAME, GAME_NAME, SAFETY_RULES, type LegalDocId } from '../legal/legalContent.ts';
import type { LocalProfile } from '../storage/ProfileStorage.ts';
import { LegalCenter } from './LegalCenter.tsx';
import { CharacterPicker } from './CharacterPicker.tsx';
import type { CharacterId } from '../../shared/characters.ts';

export type AgeGroup = 'under_13' | '13_17' | '18_plus';

interface OnboardingModalProps {
  profile: LocalProfile;
  onComplete: (name: string, colorIndex: number, ageGroup: AgeGroup, characterId: CharacterId) => void;
}

function agreementText(ageGroup: AgeGroup): string {
  const base = 'I have read and agree to the Terms & Conditions, Privacy Policy and Safety Rules';
  if (ageGroup === '13_17') return `${base}, and I have my parent or guardian's permission to play.`;
  if (ageGroup === 'under_13') return `${base}, and my parent or guardian has allowed me to play the solo modes.`;
  return `${base}.`;
}

export function OnboardingModal({ profile, onComplete }: OnboardingModalProps) {
  const [name, setName] = useState(profile.displayName);
  const [colorIndex, setColorIndex] = useState(profile.colorIndex);
  const [characterId, setCharacterId] = useState<CharacterId>(profile.characterId);
  // Start at the most restrictive group: a player must deliberately choose
  // anything broader, and Under-13 restrictions are opt-in, never opt-out.
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('under_13');
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsFlash, setTermsFlash] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);
  const termsRef = useRef<HTMLDivElement | null>(null);
  const agreeRef = useRef<HTMLDivElement | null>(null);
  const [termsAttempts, setTermsAttempts] = useState(0);
  const termsFlashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (termsFlashTimerRef.current !== null) window.clearTimeout(termsFlashTimerRef.current);
    };
  }, []);

  // After a failed attempt, bring the tick box and its message into view (after they have rendered).
  useEffect(() => {
    if (termsAttempts === 0) return;
    agreeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [termsAttempts]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = sanitizeDisplayName(name);
    if (!check.valid) {
      setError(check.error || 'Please enter a valid explorer name (2–18 characters).');
      return;
    }
    if (!acceptedRules) {
      // Bring the agreement box into view and flash it so the player knows what is missing.
      setTermsError('Please read the Terms & Conditions and Safety Rules, then tick the box to continue.');
      setTermsAttempts((n) => n + 1);
      setTermsFlash(true);
      if (termsFlashTimerRef.current !== null) window.clearTimeout(termsFlashTimerRef.current);
      termsFlashTimerRef.current = window.setTimeout(() => {
        setTermsFlash(false);
        termsFlashTimerRef.current = null;
      }, 1800);
      return;
    }
    setError(null);
    setTermsError(null);
    onComplete(check.value, colorIndex, ageGroup, characterId);
  };

  const selectedColor = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];

  return (
    <div className="safe-area-hud absolute inset-0 z-50 flex items-center justify-center bg-[#07090d]/92 p-3 sm:p-5 overflow-y-auto">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl border border-[#d4a037]/40 bg-[#12151c] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-4">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15"
            style={{ backgroundColor: `${selectedColor.css}26` }}
          >
            <UserCheck className="h-5 w-5" style={{ color: selectedColor.css }} />
          </span>
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#f2ece1]">
              Explorer Onboarding &amp; Safety
            </h2>
            <p className="text-xs text-[#9ca3af]">
              Welcome to Lantern Maze. Set up your explorer identity and review safety rules.
            </p>
          </div>
        </div>

        {/* Form Body */}
        <form id="onboarding-form" onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Display Name & Color */}
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#0d1016] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
              1. Choose Your Explorer Name
            </h3>
            <div>
              <label htmlFor="onboarding-name" className="mb-1 block text-xs text-[#c6c1b8]">
                Display Name (2–18 characters)
              </label>
              <input
                id="onboarding-name"
                type="text"
                maxLength={18}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Ariadne"
                className="w-full rounded-lg border border-white/15 bg-[#080a0e] px-3.5 py-2 text-sm text-[#f2ece1] placeholder-[#6b7280] focus:border-[#d4a037] focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#c6c1b8]">
                <span>Suit Tie &amp; Accent Color</span>
                <span className="font-medium text-[#f2ece1]">{selectedColor.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PLAYER_COLORS.map((swatch, idx) => {
                  const active = colorIndex === idx;
                  return (
                    <button
                      key={swatch.label}
                      type="button"
                      onClick={() => setColorIndex(idx)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                          : 'border-white/10 bg-[#080a0e] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: swatch.css }}
                      />
                      <span className="min-w-0 leading-tight break-words">{swatch.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <CharacterPicker value={characterId} onChange={setCharacterId} />
          </div>

          {/* 2. Age Group */}
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#0d1016] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
              2. Select Your Age Group
            </h3>
            <p className="text-xs text-[#9ca3af]">
              Which age group are you in? This configures local safety preferences and communication modes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'under_13' as AgeGroup, label: 'Under 13', desc: 'Solo & offline play only' },
                { id: '13_17' as AgeGroup, label: '13–17', desc: 'Teammate-only chat & voice' },
                { id: '18_plus' as AgeGroup, label: '18 or older', desc: 'Full co-op features' },
              ].map((group) => {
                const active = ageGroup === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setAgeGroup(group.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                        : 'border-white/10 bg-[#080a0e] text-[#c6c1b8] hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-bold">{group.label}</div>
                    <div className="mt-0.5 text-[10px] text-[#9ca3af]">{group.desc}</div>
                  </button>
                );
              })}
            </div>
            {ageGroup === 'under_13' && (
              <div className="flex items-center gap-2 rounded-lg border border-[#f4c55b]/40 bg-[#19150d] p-2.5 text-[11px] text-[#f4c55b]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Under 13 mode: Squad rooms, team text chat, and P2P voice are disabled (Solo &amp; Campaign offline play active).</span>
              </div>
            )}
          </div>

          {/* 3. Terms, Privacy & Safety */}
          <div
            ref={termsRef}
            className={`space-y-3 rounded-xl border bg-[#0d1016] p-4 transition-colors ${
              termsFlash ? 'terms-flash border-[#e86a28]' : 'border-white/10'
            }`}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#4ad295]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
                3. Terms, Privacy &amp; Safety Rules
              </h3>
            </div>
            <p className="text-xs text-[#9ca3af]">
              Please read these before entering the game. You can open the full documents here:
            </p>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'terms', label: 'Terms & Conditions' },
                  { id: 'privacy', label: 'Privacy Policy' },
                  { id: 'safety', label: 'Safety' },
                  { id: 'copyright', label: 'Copyright' },
                ] as { id: LegalDocId; label: string }[]
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setLegalDoc(d.id)}
                  className="rounded-md border border-[#d4a037]/40 bg-[#1a160d] px-2.5 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
                >
                  {d.label}
                </button>
              ))}
            </div>

            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs text-[#d2cec5]">
              {SAFETY_RULES.map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2 rounded bg-[#080a0e] px-2.5 py-1.5">
                  <span className="font-mono-tabular text-[10px] text-[#d4a037] shrink-0">{idx + 1}.</span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>

            <div ref={agreeRef} className="space-y-2 pb-1">
            <label className="flex cursor-pointer items-start gap-2.5 pt-1">
              <input
                type="checkbox"
                checked={acceptedRules}
                onChange={(e) => {
                  setAcceptedRules(e.target.checked);
                  if (e.target.checked) setTermsError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#080a0e] text-[#d4a037] focus:ring-0"
              />
              <span className="text-xs font-medium text-[#f2ece1]">{agreementText(ageGroup)}</span>
            </label>

            {termsError && (
              <p role="alert" className="text-xs font-semibold text-[#e86a28]">
                {termsError}
              </p>
            )}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-[#e86a28]">
              {error}
            </p>
          )}
        </form>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 px-5 py-4">
          <span className="hidden text-[11px] text-[#6b7280] sm:inline">
            {GAME_NAME} · Developed by {DEVELOPER_NAME}
          </span>
          <button
            type="submit"
            form="onboarding-form"
            className="flex items-center gap-2 rounded-xl bg-[#d4a037] px-6 py-2.5 text-sm font-bold uppercase tracking-wider text-[#0e1014] shadow-lg hover:bg-[#e2b046]"
          >
            <span>Continue to Lantern Maze</span>
          </button>
        </div>
      </div>
      {legalDoc && <LegalCenter initialDoc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
