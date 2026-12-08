import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { navigate, useTitle } from '../router';

/** 001 FR-053 (improvements IMP-055): an address the app does not know. */
export function NotFound() {
  useTitle('Page not found');
  return (
    <Screen>
      <div className="flex min-h-[70dvh] flex-col justify-center">
        <h1 className="text-heading font-extrabold tracking-tight">Page not found</h1>
        <p className="mt-2 text-muted">
          That page does not exist. The link may be mistyped or old.
        </p>
        <Button className="mt-6" onClick={() => navigate('/', { replace: true })}>
          Go to Today
        </Button>
      </div>
    </Screen>
  );
}
