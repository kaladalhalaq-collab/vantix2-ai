# VANTIX AI

Chat with AI models and build real software from one place: a coding agent that works on real repositories, a file editor, a terminal in isolated machines, Git with approval, and Vercel deployments.

## Set up (about 10 minutes)

1. **Database.** In Supabase (a new project, or an existing one: every table starts with `nx_`), open the SQL editor and run `supabase/001_nexus.sql`, then `supabase/002_connectors.sql` and `supabase/003_background_models.sql`.
2. **Sign-in links.** Supabase → Authentication → URL Configuration: add `https://YOUR-DOMAIN/auth/callback` to Redirect URLs.
3. **Vercel.** Import this repository and add the variables below, then deploy.
4. Open the site and create an account with the `OWNER_EMAIL` address. It becomes the owner. Everyone else waits for approval in Admin.
5. In Integrations, connect GitHub and Vercel.

| Variable | Needed | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Same page. Server only |
| `ANTHROPIC_API_KEY` | yes | console.anthropic.com. API credit is separate from a Claude subscription |
| `NX_STEP_MS` | no | tests only: how long one invocation takes new steps |
| `NEXUS_SECRET` | yes | 32+ random characters; encrypts saved tokens |
| `OWNER_EMAIL` | yes | Your email |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | "Connect with GitHub" button; callback `https://YOUR-DOMAIN/api/github/callback` |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID` | off Vercel only | Vercel Sandbox sign-in |

## How it works

- **Models**: `src/lib/ai`. The list, limits and abilities come from Anthropic's Models API. Nothing is hardcoded, and the chosen id is the one called. Members can add their own key for any OpenAI-compatible service in Integrations (`compat.ts`); its models then appear beside Claude's.
- **Cost**: `src/lib/ai/pricing.ts` holds the price list (the Models API has none, so add new models there). Every request shows its estimated cost, and stops to ask when it reaches the limit set in Admin → System ($0.25 at first).
- **Connectors**: `src/lib/mcp.ts` connects any remote MCP service (Streamable HTTP; OAuth or token). The model sees two small tools, so idle services cost almost nothing. Reading tools of the listed services run alone, everything else asks (`connector-policy.ts`). Member-supplied addresses can only reach the public internet (`netguard.ts`).
- **Workspace**: `src/lib/workspace.ts`. A project is its repository at one commit plus uncommitted edits in `nx_changes`. GitHub changes only through a commit the user confirms.
- **Agent**: `src/lib/engine.ts` and `agent.ts`. Reads and ordinary edits run by themselves. Deleting files, sensitive files (`.env*`, CI, deploy config, migrations) and any command outside a short safe list wait for approval (`policy.ts`). The owner's own agent skips those questions and has open internet unless Settings → Full freedom is off; spending or destructive tools of connected services still ask, and only the user can push or deploy.
- **Work without a page**: a request belongs to the server, not to the open page (`work` in `engine.ts`). One invocation lives 300 s; longer work hands itself to a fresh one through `/api/chat/continue` with a sealed ticket. Stop changes the conversation's lock time, which the running work watches. When it ends, `push.ts` notifies the member's devices; the signing keys are made on first use and kept encrypted. On a preview deployment behind Vercel protection, work past the first invocation needs Protection Bypass for Automation, or an open page.
- **Commands and live preview**: `src/lib/sandbox.ts`, one Vercel Sandbox microVM per project, with time limits and a network allow-list. No app secret or GitHub token enters it.
- **Chat workspace**: `src/lib/bench.ts`, one private Vercel Sandbox microVM per member with a folder per conversation, for members who may run commands. Attached files are copied in; the model runs Python or bash on them, looks at its own result, and sends finished files back. `bench-kit.ts` holds what is installed there, including `vx` (Arabic text on pictures, video frames, speech to text). It reaches only package, font and speech-model hosts, and sleeps after about 10 idle minutes.
- **Attachments**: `src/components/attach.ts` and `src/lib/files.ts`. A video becomes frames on the phone itself, so it can be read even when it is over the 50 MB upload limit; the original follows for editing and sound. The private bucket is widened on the first such upload.
- **Web**: Claude models that support it search and read the web by themselves; searches ($0.01 each) are counted in the request's cost.
- **Security**: Row Level Security on every table; tokens sealed with AES-256-GCM and readable only by the server; same-origin checks, rate limits, daily allowances, audit log.

## Work on it

`cp .env.example .env.local`, `npm install`, `npm run dev`. Checks: `npm run typecheck`, `npm test`, `npm run build`.

`legacy/` keeps the 16 files that were here before (an unfinished trading app). Nothing uses them.
