import { useEffect, useRef, type ReactNode } from 'react';
import { AlertIcon, CheckIcon, WarnIcon } from './icons';

type Tone = 'error' | 'info' | 'success' | 'warning';

const tones: Record<Tone, string> = {
  error: 'bg-over-tint text-over-text font-bold',
  success: 'bg-done-tint text-done-text font-bold',
  info: 'bg-surface border-2 border-line',
  // 007 FR-613 (IMP-077): needs attention, not an alarm. Red stays for overdue doses.
  warning: 'bg-due-tint text-due-text border-l-[6px] border-due',
};

export function Message({
  tone = 'info',
  children,
  id,
  reveal = false,
}: {
  tone?: Tone;
  children: ReactNode;
  id?: string;
  /** IMP-181: the result of a tap; it comes into view when it appears. */
  reveal?: boolean;
}) {
  // IMP-181: the result of a tap is no use out of sight. A failed tap far down Today wrote its
  // reason at the top of the page; a message marked `reveal` comes into view when it appears
  // (the nearest edge, so one already on screen does not move). Nothing moves on page load.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!reveal) return;
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }, [reveal]);
  return (
    <div
      ref={ref}
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`message mt-4 flex scroll-mt-4 scroll-mb-24 items-start gap-2.5 rounded-xl px-4 py-3.5 ${tones[tone]}`}
    >
      {tone === 'error' && <AlertIcon />}
      {tone === 'success' && <CheckIcon />}
      {tone === 'warning' && <WarnIcon />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
