import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ShieldCheck, UserCheck, AlertTriangle } from 'lucide-react';
import { sanitizeDisplayName } from '../../shared/validation.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import { DEVELOPER_NAME, GAME_NAME, SAFETY_RULES, type LegalDocId } from '../legal/legalContent.ts';
import type { LocalProfile } from '../storage/ProfileStorage.ts';
import { LegalCenter } from './LegalCenter.tsx';
import { CharacterPicker } from './CharacterPicker.tsx';
import { CHARACTERS, type CharacterId } from '../../shared/characters.ts';

export type AgeGroup = 'under_13' | '13_17' | '18_plus';

interface OnboardingModalProps {
  profile: LocalProfile;
  onComplete: (name: string, colorIndex: number, ageGroup: AgeGroup, characterId: CharacterId) => void;
}

export function agreementText(ageGroup: AgeGroup | null): string {
  const base = 'I have read and agree to the Terms & Conditions, Privacy Policy and Safety Rules';
  if (ageGroup === '13_17') return `${base}, and I have my parent or guardian's permission to play.`;
  if (ageGroup === 'under_13') return `${base}, and my parent or guardian has allowed me to play the solo modes.`;
  return `${base}.`;
}

export const AGE_GROUP_ERROR = 'Please choose your age group before continuing.';

export function OnboardingModal({ profile, onComplete }: OnboardingModalProps) {
  const [name, setName] = useState(profile.displayName);
  const [colorIndex, setColorIndex] = useState(profile.colorIndex);
  const [characterId, setCharacterId] = useState<CharacterId>(profile.characterId);
  // No age group is preselected: the player must make a deliberate choice.
  const [ageGroup, setAgeGroup] = useState<AgeGroup | null>(null);
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ageError, setAgeError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsFlash, setTermsFlash] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);
  const ageRef = useRef<HTMLDivElement | null>(null);
  const agreeRef = useRef<HTMLDivElement | null>(null);
  const [ageAttempts, setAgeAttempts] = useState(0);
  const [termsAttempts, setTermsAttempts] = useState(0);
  const termsFlashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (termsFlashTimerRef.current !== null) window.clearTimeout(termsFlashTimerRef.current);
    };
  }, []);

  // After a failed attempt, bring the missing step into view (after it has rendered).
  useEffect(() => {
    if (ageAttempts === 0) return;
    ageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [ageAttempts]);

  useEffect(() => {
    if (termsAttempts === 0) return;
    agreeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [termsAttempts]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = sanitizeDisplayName(name);
    if (!check.valid) {
      setError(check.error || 'Please enter a valid explorer name (2-18 characters).');
      return;
    }
    if (!ageGroup) {
      setAgeError(AGE_GROUP_ERROR);
      setAgeAttempts((n) => n + 1);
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
    setAgeError(null);
    setTermsError(null);
    onComplete(check.value, colorIndex, ageGroup, characterId);
  };

  const selectedColor = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];
  const selectedCharacter = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];

  return (
    <div className="safe-area-hud absolute inset-0 z-50 flex items-center justify-center bg-[#07090d]/92 p-2 sm:p-5 overflow-y-auto">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl border border-[#d4a037]/40 bg-[#12151c] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15"
            style={{ backgroundColor: `${selectedColor.css}26` }}
          >
            <UserCheck className="h-5 w-5" style={{ color: selectedColor.css }} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#f2ece1]">
              Set Up Your Explorer
            </h2>
            <p className="text-[11px] text-[#9ca3af]">
              Pick a name, choose an age group, and accept the safety rules.
            </p>
          </div>
        </div>

        {/* Form Body */}
        <form id="onboarding-form" onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {/* 1. Display Name & optional appearance */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0d1016] p-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
              1. Explorer Name
            </h3>
            <div>
              <label htmlFor="onboarding-name" className="mb-1 block text-xs text-[#c6c1b8]">
                Display Name (2-18 characters)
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
                className="w-full rounded-lg border border-white/15 bg-[#080a0e] px-3 py-2 text-sm text-[#f2ece1] placeholder-[#6b7280] focus:border-[#d4a037] focus:outline-none"
              />
            </div>

            <details className="rounded-lg border border-white/10 bg-[#080a0e] px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-[#c6c1b8]">
                Customize appearance (optional): {selectedColor.label}, {selectedCharacter.name}
              </summary>
              <div className="mt-3 space-y-3">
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
            </details>
          </div>

          {/* 2. Age Group (required, no default) */}
          <div
            ref={ageRef}
            className={`space-y-2.5 rounded-xl border bg-[#0d1016] p-3 ${
              ageError ? 'border-[#e86a28]' : 'border-white/10'
            }`}
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
              2. Select Your Age Group (required)
            </h3>
            <p className="text-[11px] text-[#9ca3af]">
              Choose the group that fits you. This sets local safety preferences and communication modes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Age group">
              {[
                { id: 'under_13' as AgeGroup, label: 'Under 13', desc: 'Solo & offline play only' },
                { id: '13_17' as AgeGroup, label: '13-17', desc: 'Teammate-only chat & voice' },
                { id: '18_plus' as AgeGroup, label: '18 or older', desc: 'Full co-op features' },
              ].map((group) => {
                const active = ageGroup === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setAgeGroup(group.id);
                      setAgeError(null);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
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
            {ageError && (
              <p role="alert" className="text-xs font-semibold text-[#e86a28]">
                {ageError}
              </p>
            )}
            {ageGroup === 'under_13' && (
              <div className="flex items-center gap-2 rounded-lg border border-[#f4c55b]/40 bg-[#19150d] p-2 text-[11px] text-[#f4c55b]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Under 13 mode: Squad rooms, team text chat, and P2P voice are disabled (Solo &amp; Campaign offline play active).</span>
              </div>
            )}
          </div>

          {/* 3. Terms, Privacy & Safety */}
          <div
            className={`space-y-2.5 rounded-xl border bg-[#0d1016] p-3 transition-colors ${
              termsFlash ? 'terms-flash border-[#e86a28]' : 'border-white/10'
            }`}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#4ad295]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a037]">
                3. Terms, Privacy &amp; Safety Rules
              </h3>
            </div>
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

            <ul className="max-h-28 space-y-1 overflow-y-auto pr-1 text-[11px] text-[#d2cec5]">
              {SAFETY_RULES.map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2 rounded bg-[#080a0e] px-2.5 py-1">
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
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 px-4 py-3 sm:px-5">
          <span className="hidden text-[11px] text-[#6b7280] sm:inline">
            {GAME_NAME} - Developed by {DEVELOPER_NAME}
          </span>
          <button
            type="submit"
            form="onboarding-form"
            className="ml-auto flex items-center gap-2 rounded-xl bg-[#d4a037] px-5 py-2.5 text-sm font-bold uppercase tracking-wider text-[#0e1014] shadow-lg hover:bg-[#e2b046]"
          >
            <span>Continue</span>
          </button>
        </div>
      </div>
      {legalDoc && <LegalCenter initialDoc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
