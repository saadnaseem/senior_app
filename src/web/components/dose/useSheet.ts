import { useCallback, useRef, useState } from 'react';
import { isFinal } from '../../api';

/**
 * One screen's open sheet, and why its save failed. 003 FR-206 (IMP-258): a failed save says so in
 * its own sheet, which stays open with what was typed.
 */
export function useSheet<S extends object>(setPageError: (message: string) => void) {
  const [sheet, open] = useState<S | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useRef<S | null>(null);
  const setSheet = useCallback((s: S | null) => {
    now.current = s;
    setError(null);
    open(s);
  }, []);
  /** Called as a save starts: how that save closes its sheet or says it failed. */
  const saving = () => {
    const from = now.current;
    setError(null);
    /** Close the sheet the save came from, but not one opened since. */
    const close = () => {
      if (from === now.current) setSheet(null);
    };
    /**
     * FR-206: where a failed save says so: in its sheet, or on the page when it has none, it was
     * closed meanwhile, or trying again cannot help (T13b, live QA 2: never behind a sheet).
     */
    const failed = (err: unknown, message: string) => {
      if (from && from === now.current && !isFinal(err)) return setError(message);
      setPageError(message);
      close();
    };
    return { close, failed };
  };
  return { sheet, sheetError: error, setSheet, saving };
}
