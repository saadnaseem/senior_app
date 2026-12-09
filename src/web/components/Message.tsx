import type { ReactNode } from 'react';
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
}: {
  tone?: Tone;
  children: ReactNode;
  id?: string;
}) {
  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`mt-4 flex items-start gap-2.5 rounded-xl px-4 py-3.5 ${tones[tone]}`}
    >
      {tone === 'error' && <AlertIcon />}
      {tone === 'success' && <CheckIcon />}
      {tone === 'warning' && <WarnIcon />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
