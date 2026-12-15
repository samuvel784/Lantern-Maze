import { memo, useEffect, useState } from 'react';
import { formatStopwatch } from '../../shared/mazeMechanics.ts';

interface LiveStopwatchProps {
  getElapsedMs: () => number;
  paused?: boolean;
}

/**
 * Ticks on its own, so the rest of the HUD does not re-render ten times a second.
 * Only the tiny text node here updates, which keeps low-end phones smooth.
 */
export const LiveStopwatch = memo(function LiveStopwatch({ getElapsedMs, paused = false }: LiveStopwatchProps) {
  const [text, setText] = useState(() => formatStopwatch(getElapsedMs()));

  useEffect(() => {
    setText(formatStopwatch(getElapsedMs()));
    if (paused) return;
    const id = window.setInterval(() => {
      const next = formatStopwatch(getElapsedMs());
      setText((prev) => (prev === next ? prev : next));
    }, 100);
    return () => window.clearInterval(id);
  }, [getElapsedMs, paused]);

  return <>{text}</>;
});
