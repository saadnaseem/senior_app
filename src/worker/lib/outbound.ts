// The only place the Worker calls other services (Telegram, push services), so tests can stand in for them.
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

let override: Fetch | null = null;

export function outbound(input: string, init?: RequestInit): Promise<Response> {
  return override ? override(input, init) : fetch(input, init);
}

/** Tests only: replace outbound calls, or pass null to restore. */
export function setOutbound(fn: Fetch | null): void {
  override = fn;
}
