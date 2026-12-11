import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Bottom sheet on a native modal dialog: focus is trapped and Escape closes it. A control marked
 * `data-autofocus` (the Cancel of a destructive sheet) gets the first focus.
 */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // Daily review 2026-12-10 (003 FR-270): a sheet that can delete or stop something starts on
    // its safe choice (Cancel), so a stray Enter or tap never confirms it.
    d?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-[20px] border-0 border-t-2 border-ink bg-surface p-0 text-ink sm:mx-auto sm:max-w-[480px] md:max-w-[600px]"
    >
      <div className="px-5 pt-6 pb-8">
        <h2 id="sheet-title" className="text-heading font-extrabold tracking-tight">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
