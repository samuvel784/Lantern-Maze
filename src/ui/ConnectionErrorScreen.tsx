import { AlertTriangle, RefreshCw, ArrowLeft } from 'lucide-react';

interface ConnectionErrorScreenProps {
  title: string;
  message: string;
  onRetry: () => void;
  onReturnHome: () => void;
}

export function ConnectionErrorScreen({
  title,
  message,
  onRetry,
  onReturnHome,
}: ConnectionErrorScreenProps) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#090b10]/90 p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-xl border border-[#e86a28]/45 bg-[#14171f] p-6 shadow-2xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#e86a28]/40 bg-[#e86a28]/15">
            <AlertTriangle className="h-5 w-5 text-[#e86a28]" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#f2ece1]">{title}</h1>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-[#c6c1b8]">{message}</p>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onReturnHome}
            className="flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-[#f2ece1] hover:border-white/30"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Main Menu</span>
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-2 rounded-lg bg-[#d4a037] px-5 py-2.5 text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046]"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Reconnect</span>
          </button>
        </div>
      </div>
    </div>
  );
}
