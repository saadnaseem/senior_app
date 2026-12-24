import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { Heading, Screen, tabFor } from './Screen';

/**
 * 003 FR-293 (IMP-256): a screen that fails while drawing says so, with the tab bar, instead of
 * leaving a blank page. Give it `key={path}`, so moving to another screen starts clean.
 */
export class ErrorScreen extends Component<
  { path: string; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Screen tabs={tabFor(this.props.path)}>
        <Heading>Something went wrong</Heading>
        <p role="alert" className="mt-2">
          This screen stopped working. If you just marked a dose or added a reading, reload and
          check that it is there.
        </p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </Screen>
    );
  }
}
