/** What may run or change without asking. Pure functions, covered by tests. Everything runs inside an isolated microVM anyway. */
export type Verdict = "auto" | "ask";

/** The owner's agent works without stopping to ask, unless they switched that off. It still has no way to push, deploy or read a token. */
export const isFree = (me: { role: string; prefs: Record<string, unknown> }) => me.role === "owner" && me.prefs.free !== false;

const SAFE = [
  /^(npm|pnpm|yarn|bun) (install|i|ci)( --[a-z-]+)*$/, /^(npm|pnpm|yarn|bun) (run )?(build|lint|test|typecheck|type-check|check|format:check)( --[a-z-]+)*$/,
  /^npx (--yes |-y )?(tsc|eslint|vitest run|jest|prettier --check)( [\w@./*:=-]+)*$/, /^(node|npm|pnpm|yarn|bun|python3?|pip3?) (--version|-v)$/, /^python3? -m (pytest|unittest|compileall)( [\w./=-]+)*$/, /^pytest( [\w./=-]+)*$/,
  /^(ls|pwd|cat|head|tail|wc|tree|du|grep|which)( [\w@./*:=+-]+)*$/,
];
const META = /[;&|<>`$(){}\\\n\r'"]/;
const SECRETISH = /(^|\/|\s)\.env|\.pem\b|id_rsa|\.npmrc|\.ssh|\/proc\/|\/etc\//;
const DESTRUCTIVE = /\brm\b|\bmv\b|\bdd\b|\bmkfs|\bshred\b|\btruncate\b|\bkill(all)?\b|\bchmod\b|\bchown\b|\bsudo\b|\bgit (push|reset|clean|checkout|rebase|branch -D)|\bcurl\b|\bwget\b|\bnc\b|\bssh\b|\bscp\b|>\s*[^&]|\bnpm (publish|unpublish)|\bfind\b.*(-delete|-exec)|\bdrop\b/i;

/** The agent's commands: a short list of ordinary checks runs by itself, everything else waits for the user. */
export const agentCommand = (cmd: string): Verdict => { const c = cmd.trim().replace(/\s+/g, " "); return c.length < 200 && !META.test(c) && !SECRETISH.test(c) && !DESTRUCTIVE.test(c) && SAFE.some((r) => r.test(c)) ? "auto" : "ask"; };
/** The user's own terminal: runs, but asks once more for something hard to undo. */
export const userCommand = (cmd: string): Verdict => (DESTRUCTIVE.test(cmd) ? "ask" : "auto");

const SENSITIVE = /(^|\/)(\.env[^/]*|\.npmrc|vercel\.json|.*\.(pem|key)|Dockerfile|next\.config\.[a-z]+|middleware\.[a-z]+|proxy\.[a-z]+)$|^\.github\/|(^|\/)(migrations|supabase)\//i;
export const agentWrite = (path: string): Verdict => (SENSITIVE.test(path) ? "ask" : "auto");

/** Repository-relative path or null. */
export function cleanPath(p: unknown): string | null {
  if (typeof p !== "string") return null;
  const s = p.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/{2,}/g, "/");
  if (!s || s.length > 400 || s.startsWith("/") || s.endsWith("/") || /[\0-\x1f]/.test(s)) return null;
  const parts = s.split("/");
  return parts.some((x) => x === ".." || x === "." || x === "" || x.toLowerCase() === ".git") ? null : s;
}
export const cleanBranch = (b: unknown): string | null => (typeof b === "string" && /^(?!.*(\.\.|\/\/|@\{))[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(b) && !/(\.lock|\/|\.)$/.test(b) ? b : null);
