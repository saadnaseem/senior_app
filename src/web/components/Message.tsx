import type { ReactNode } from 'react';
import { AlertIcon, CheckIcon } from './icons';

type Tone = 'error' | 'info' | 'success';

const tones: Record<Tone, string> = {
  error: 'bg-over-tint text-over-text font-bold',
  success: 'bg-done-tint text-done-text font-bold',
  info: 'bg-surface border-2 border-line',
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
      <div className="min-w-0">{children}</div>
    </div>
  );
}
