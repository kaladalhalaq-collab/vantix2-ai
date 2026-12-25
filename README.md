# NEXUS AI

Chat with Claude models and build real software from one place: a coding agent that works on real repositories, a file editor, a terminal in isolated machines, Git with approval, and Vercel deployments.

## Set up (about 10 minutes)

1. **Database.** In Supabase (a new project, or an existing one: every table starts with `nx_`), open the SQL editor and run `supabase/001_nexus.sql`, then `supabase/002_connectors.sql`.
2. **Sign-in links.** Supabase → Authentication → URL Configuration: add `https://YOUR-DOMAIN/auth/callback` to Redirect URLs.
3. **Vercel.** Import this repository and add the variables below, then deploy.
4. Open the site and create an account with the `OWNER_EMAIL` address. It becomes the owner. Everyone else waits for approval in Admin.
5. In Integrations, connect GitHub and Vercel.

| Variable | Needed | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Same page. Server only |
| `ANTHROPIC_API_KEY` | yes | console.anthropic.com. API credit is separate from a Claude subscription |
| `NEXUS_SECRET` | yes | 32+ random characters; encrypts saved tokens |
| `OWNER_EMAIL` | yes | Your email |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | "Connect with GitHub" button; callback `https://YOUR-DOMAIN/api/github/callback` |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID` | off Vercel only | Vercel Sandbox sign-in |

## How it works

- **Models**: `src/lib/ai`. The list, limits and abilities come from Anthropic's Models API. Nothing is hardcoded, and the chosen id is the one called. A new provider implements `Provider` in `types.ts` and joins `registry.ts`.
- **Cost**: `src/lib/ai/pricing.ts` holds the price list (the Models API has none, so add new models there). Every request shows its estimated cost, and stops to ask when it reaches the limit set in Admin → System ($0.25 at first).
- **Connectors**: `src/lib/mcp.ts` connects any remote MCP service (Streamable HTTP; OAuth or token). The model sees two small tools, so idle services cost almost nothing. Reading tools of the listed services run alone, everything else asks (`connector-policy.ts`). Member-supplied addresses can only reach the public internet (`netguard.ts`).
- **Workspace**: `src/lib/workspace.ts`. A project is its repository at one commit plus uncommitted edits in `nx_changes`. GitHub changes only through a commit the user confirms.
- **Agent**: `src/lib/engine.ts` and `agent.ts`. Reads and ordinary edits run by themselves. Deleting files, sensitive files (`.env*`, CI, deploy config, migrations) and any command outside a short safe list wait for approval (`policy.ts`).
- **Commands and live preview**: `src/lib/sandbox.ts`, one Vercel Sandbox microVM per project, with time limits and a network allow-list. No app secret or GitHub token enters it.
- **Security**: Row Level Security on every table; tokens sealed with AES-256-GCM and readable only by the server; same-origin checks, rate limits, daily allowances, audit log.

## Work on it

`cp .env.example .env.local`, `npm install`, `npm run dev`. Checks: `npm run typecheck`, `npm test`, `npm run build`.

`legacy/` keeps the 16 files that were here before (an unfinished trading app). Nothing uses them.
