export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_CODE: string;
  SESSION_SECRET: string;
}
