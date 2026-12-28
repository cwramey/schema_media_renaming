import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui';

/** Failed `import()` of a page: its file is gone because a newer version of Schema was installed. */
const STALE_CHUNK = /dynamically imported module|importing a module script|error loading dynamically|unable to preload/i;

/** What to tell the user about an error a page threw while rendering. */
export function pageErrorText(error: unknown): { title: string; message: string } {
  const message = error instanceof Error ? error.message : String(error);
  return STALE_CHUNK.test(message)
    ? { title: 'Schema was updated', message: 'Reload to get the new version of this page.' }
    : { title: 'This page ran into a problem', message };
}

/**
 * Keeps a page that throws (or whose code no longer exists on the server) from blanking the whole
 * app. The only way out is a reload: React remembers a failed `lazy()` import.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Unknown error') };
  }

  override render() {
    if (this.state.error === null) return this.props.children;
    const { title, message } = pageErrorText(this.state.error);
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4" role="alert">
        <ErrorState title={title} error={message} retryLabel="Reload" onRetry={() => window.location.reload()} />
      </div>
    );
  }
}
