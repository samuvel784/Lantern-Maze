import { ExternalLink, FileText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CONTACT_URL,
  DEVELOPER_NAME,
  GAME_NAME,
  LAST_UPDATED,
  LEGAL_DOCS,
  getLegalDoc,
  type LegalDocId,
} from '../legal/legalContent.ts';
import { OPEN_SOURCE_NOTICES } from '../legal/openSourceNotices.ts';

interface LegalCenterProps {
  initialDoc?: LegalDocId;
  onClose: () => void;
}

export function openContactPage(): void {
  // New tab, so the player's game stays open.
  window.open(CONTACT_URL, '_blank', 'noopener,noreferrer');
}

/** Full-screen reader for the terms, privacy, safety, copyright, ownership and contact pages. */
export function LegalCenter({ initialDoc = 'terms', onClose }: LegalCenterProps) {
  const [docId, setDocId] = useState<LegalDocId>(initialDoc);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const doc = getLegalDoc(docId);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [docId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Legal and safety information"
      className="safe-area-hud absolute inset-0 z-[80] flex items-center justify-center bg-[#07090d]/95 p-2 sm:p-4"
    >
      <div className="flex h-full max-h-[34rem] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#d4a037]/40 bg-[#12151c] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[#d4a037]" aria-hidden="true" />
            <h2 className="truncate font-display text-base text-[#f2ece1]">Legal &amp; Safety</h2>
            <span className="hidden text-[11px] text-[#6b7280] sm:inline">Updated {LAST_UPDATED}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal information"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Legal documents"
            className="flex w-28 shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/10 p-2 sm:w-44"
          >
            {LEGAL_DOCS.map((d) => {
              const active = d.id === docId;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDocId(d.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                      : 'border-transparent text-[#c6c1b8] hover:bg-white/5'
                  }`}
                >
                  <span className="sm:hidden">{d.short}</span>
                  <span className="hidden sm:inline">{d.title}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={openContactPage}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#d4a037]/50 bg-[#1a160d] px-2 py-2 text-[11px] font-bold text-[#f4c55b] hover:bg-[#d4a037]/20"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Contact Me</span>
            </button>
          </nav>

          <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4">
            <h3 className="font-display text-lg text-[#f4c55b]">{doc.title}</h3>
            <div className="mt-2 space-y-4 text-xs leading-relaxed text-[#d2cec5] sm:text-[13px]">
              {doc.sections.map((section) => (
                <section key={section.heading}>
                  <h4 className="mb-1 font-semibold text-[#f2ece1]">{section.heading}</h4>
                  {section.paragraphs?.map((p) =>
                    p === CONTACT_URL ? (
                      <p key={p}>
                        <a
                          href={CONTACT_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all text-[#f4c55b] underline"
                        >
                          {p}
                        </a>
                      </p>
                    ) : (
                      <p key={p} className="mb-1.5">
                        {p}
                      </p>
                    ),
                  )}
                  {section.bullets && (
                    <ul className="ml-4 list-disc space-y-1">
                      {section.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              {docId === 'ownership' && (
                <ul className="space-y-1.5">
                  {OPEN_SOURCE_NOTICES.map((n) => (
                    <li
                      key={n.name}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0d1016] px-3 py-2"
                    >
                      <span>
                        <span className="font-semibold text-[#f2ece1]">{n.label}</span>{' '}
                        <span className="text-[#9ca3af]">
                          v{n.version} · {n.license}
                        </span>
                      </span>
                      {n.href && (
                        <a
                          href={n.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-[#f4c55b] underline"
                        >
                          License text
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {docId === 'contact' && (
                <button
                  type="button"
                  onClick={openContactPage}
                  className="flex items-center gap-2 rounded-xl bg-[#d4a037] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0e1014] hover:bg-[#e2b046]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Open {DEVELOPER_NAME}&apos;s portfolio to contact me</span>
                </button>
              )}
            </div>
            <p className="mt-6 border-t border-white/10 pt-3 text-[11px] text-[#6b7280]">
              {GAME_NAME} · Developed by {DEVELOPER_NAME}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
