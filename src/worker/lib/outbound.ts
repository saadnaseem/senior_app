// The only place the Worker calls other services (Telegram, push services), so tests can stand in for them.
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

let override: Fetch | null = null;

/** 005 FR-414: how long one outbound call may take, answer included. */
export const OUTBOUND_TIMEOUT_MS = 5000;

export class OutboundTimeout extends Error {
  constructor(ms = OUTBOUND_TIMEOUT_MS) {
    super(`no answer in ${ms / 1000} seconds`);
    this.name = 'OutboundTimeout';
  }
}

/**
 * One call, given up after 5 seconds (005 FR-414), or `ms` where an answer takes longer (017). The body is read here, so a service that sends
 * its headers and then stalls is given up too. Only the status and body come back.
 */
export async function outbound(
  input: string,
  init?: RequestInit,
  ms = OUTBOUND_TIMEOUT_MS,
): Promise<Response> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new OutboundTimeout(ms);
      reject(err);
      abort.abort(err);
    }, ms);
  });
  const call = (async () => {
    const opts = { ...init, signal: abort.signal };
    const res = await (override ? override(input, opts) : fetch(input, opts));
    const body = await res.arrayBuffer();
    return new Response(body.byteLength ? body : null, { status: res.status });
  })();
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Tests only: replace outbound calls, or pass null to restore. */
export function setOutbound(fn: Fetch | null): void {
  override = fn;
}
