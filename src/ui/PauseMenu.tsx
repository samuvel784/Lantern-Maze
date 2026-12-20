import { useState } from 'react';
import { LogOut, Play, RotateCcw, Settings } from 'lucide-react';
import { t } from '../i18n/index.ts';

interface PauseMenuProps {
  isSolo: boolean;
  onResume: () => void;
  onRestartSolo?: () => void;
  onOpenSettings: () => void;
  onLeaveMatch: () => void;
}

export function PauseMenu({
  isSolo,
  onResume,
  onRestartSolo,
  onOpenSettings,
  onLeaveMatch,
}: PauseMenuProps) {
  const [confirmAction, setConfirmAction] = useState<'restart' | 'leave' | null>(null);

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex items-center justify-center bg-[#090b10]/84 p-3 sm:p-4">
      <div className="w-full max-w-sm rounded-xl border border-[#d4a037]/30 bg-[#14171f] p-6 shadow-2xl">
        <h2 className="font-display mb-1 text-2xl font-bold text-[#f2ece1]">
          {t('pause.title')}
        </h2>
        <p className="mb-5 text-xs text-[#9ca3af]">
          {isSolo ? t('pause.soloSub') : t('pause.squadSub')}
        </p>

        {confirmAction ? (
          <div className="space-y-3 rounded-xl border border-[#e86a28]/40 bg-[#1a1210] p-4">
            <h3 className="text-sm font-semibold text-[#f2ece1]">
              {confirmAction === 'restart'
                ? t('pause.confirmRestart')
                : isSolo
                  ? t('pause.confirmLeaveSolo')
                  : t('pause.confirmLeaveSquad')}
            </h3>
            <p className="text-xs leading-relaxed text-[#c6c1b8]">
              {confirmAction === 'restart'
                ? t('pause.confirmRestartBody')
                : isSolo
                  ? t('pause.confirmLeaveSoloBody')
                  : t('pause.confirmLeaveSquadBody')}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="flex-1 rounded-lg border border-white/15 bg-[#0e1015] px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-white/30"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = confirmAction;
                  setConfirmAction(null);
                  if (act === 'restart' && onRestartSolo) {
                    onRestartSolo();
                  } else if (act === 'leave') {
                    onLeaveMatch();
                  }
                }}
                className="flex-1 rounded-lg bg-[#e86a28] px-3 py-2 text-xs font-semibold text-[#0e1014] hover:bg-[#f27c3d]"
              >
                {confirmAction === 'restart' ? t('pause.restartBtn') : t('pause.confirmLeaveBtn')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onResume}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4a037] px-5 py-3 text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046]"
            >
              <Play className="h-4 w-4" />
              <span>{t('pause.resume')}</span>
            </button>

            {isSolo && onRestartSolo && (
              <button
                type="button"
                onClick={() => setConfirmAction('restart')}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0e1015] px-5 py-3 text-sm font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
              >
                <RotateCcw className="h-4 w-4 text-[#d4a037]" />
                <span>{t('pause.restart')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0e1015] px-5 py-3 text-sm font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
            >
              <Settings className="h-4 w-4 text-[#d4a037]" />
              <span>{t('pause.settings')}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('leave')}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#e86a28]/40 bg-[#1a1210] px-5 py-3 text-sm font-medium text-[#f7b08a] hover:border-[#e86a28]"
            >
              <LogOut className="h-4 w-4" />
              <span>{isSolo ? t('pause.leaveSolo') : t('pause.leaveSquad')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
