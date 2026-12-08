import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 003 FR-250 (improvements IMP-045): after a failed submit, focus the first field with an error.
 * Put `ref` on the form (or the element around the fields) and call `focusError()` whenever the
 * submit finds a problem; once the errors are on screen, the first `aria-invalid` field in
 * document order gets focus (and scrolls into view).
 */
export function useFocusFirstError<T extends HTMLElement = HTMLFormElement>() {
  const ref = useRef<T>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!attempt) return;
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);
  const focusError = useCallback(() => setAttempt((n) => n + 1), []);
  return { ref, focusError };
}
