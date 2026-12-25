import { navigate } from '../router';

/** 018 FR-1860: one word, on the join and setup screens and in Help. */
export function PrivacyLink({ className = 'mt-6' }: { className?: string }) {
  return (
    <p className={className}>
      <a
        href="/privacy"
        onClick={(e) => {
          e.preventDefault();
          navigate('/privacy');
        }}
        className="inline-flex min-h-12 items-center font-bold text-link underline"
      >
        Privacy
      </a>
    </p>
  );
}
