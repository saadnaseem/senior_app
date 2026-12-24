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
  /** 017: Workers AI, and Google's key. With neither, Speak is not offered. */
  AI?: Ai;
  GEMINI_API_KEY?: string;
  /** 019: only for trying a stand-in for Google's voice on this computer. */
  COMPANION_VOICE_URL?: string;
  HUB: DurableObjectNamespace<import('./lib/hub').CircleHub>;
  /** 018 (D-037): Google sign-in. Either one absent: nothing of 018 is served (FR-1801). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Only the local e2e Google server sets this: a stand-in for Google (lib/google.ts). */
  E2E_GOOGLE?: string;
  /** 014: OAuth grants and tokens for AI assistants. Absent: nothing of 014 is served (FR-1435). */
  OAUTH_KV?: KVNamespace;
  /** 014: set by the OAuth provider for the connect page. */
  OAUTH_PROVIDER?: import('@cloudflare/workers-oauth-provider').OAuthHelpers;
}
