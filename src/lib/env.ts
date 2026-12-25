import "server-only";
/** Everything the server reads from the environment, in one place. `missing` drives the setup screen. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", supabaseAnon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", supabaseService: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  anthropicKey: process.env.ANTHROPIC_API_KEY ?? "", secret: process.env.NEXUS_SECRET ?? "", ownerEmail: (process.env.OWNER_EMAIL ?? "").trim().toLowerCase(),
  githubId: process.env.GITHUB_CLIENT_ID ?? "", githubSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
  sandbox: process.env.VERCEL_TOKEN && process.env.VERCEL_TEAM_ID && process.env.VERCEL_PROJECT_ID ? { token: process.env.VERCEL_TOKEN, teamId: process.env.VERCEL_TEAM_ID, projectId: process.env.VERCEL_PROJECT_ID } : null,
  onVercel: !!process.env.VERCEL,
};
export const missing = () => ([["NEXT_PUBLIC_SUPABASE_URL", env.supabaseUrl], ["NEXT_PUBLIC_SUPABASE_ANON_KEY", env.supabaseAnon], ["SUPABASE_SERVICE_ROLE_KEY", env.supabaseService], ["ANTHROPIC_API_KEY", env.anthropicKey], ["NEXUS_SECRET", env.secret.length >= 32 ? "ok" : ""], ["OWNER_EMAIL", env.ownerEmail]] as const).filter(([, v]) => !v).map(([k]) => k as string);
export const sandboxReady = () => !!env.sandbox || env.onVercel;
