import { ArrowLeft, ShieldCheck } from 'lucide-react';
import {
  GAME_NAME,
  LAST_UPDATED,
  LEGAL_DOCS,
  type LegalDocId,
} from '../legal/legalContent.ts';

/** Maps a URL path to a legal document, so /privacy and /terms work as direct links. */
export function legalRouteFromPath(pathname: string): LegalDocId | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/terms' || clean === '/terms-and-conditions') return 'terms';
  return null;
}

/**
 * Standalone, linkable legal page. Google Play needs a public privacy-policy URL,
 * so this renders without the game (no canvas, no splash, no onboarding).
 */
export function LegalPageRoute({ docId }: { docId: LegalDocId }) {
  const doc = LEGAL_DOCS.find((d) => d.id === docId) ?? LEGAL_DOCS[0];
  return (
    <div className="h-dvh w-screen overflow-y-auto bg-[#06070a] text-[#f2ece1]">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
        <a
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {GAME_NAME}</span>
        </a>

        <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d4a037]">
          <ShieldCheck className="h-4 w-4" />
          <span>{GAME_NAME}</span>
        </div>
        <h1 className="font-display text-3xl font-bold text-[#f2ece1] sm:text-4xl">{doc.title}</h1>
        <p className="mt-1 text-xs text-[#9ca3af]">Last updated: {LAST_UPDATED}</p>

        <div className="mt-7 space-y-6">
          {doc.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="mb-2 text-sm font-bold text-[#f4c55b]">{section.heading}</h2>
              {section.paragraphs?.map((paragraph, index) => (
                <p key={index} className="mb-2 text-sm leading-relaxed text-[#d2cec5]">
                  {paragraph}
                </p>
              ))}
              {section.bullets && (
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#d2cec5]">
                  {section.bullets.map((bullet, index) => (
                    <li key={index}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
