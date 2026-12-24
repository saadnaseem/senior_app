export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_CODE: string;
  SESSION_SECRET: string;
  TELEGRAM_BOT_TOKEN?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /** Only the local e2e clock server sets this (scripts/e2e-clock.vars; tech-stack §8). */
  E2E_CLOCK?: string;
  HUB: DurableObjectNamespace<import('./lib/hub').CircleHub>;
  /** 014: OAuth grants and tokens for AI assistants. Absent: nothing of 014 is served (FR-1435). */
  OAUTH_KV?: KVNamespace;
  /** 014: set by the OAuth provider for the connect page. */
  OAUTH_PROVIDER?: import('@cloudflare/workers-oauth-provider').OAuthHelpers;
}
