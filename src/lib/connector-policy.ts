import type { Verdict } from "./policy";
export type ConnTool = { name: string; about: string; schema: Record<string, unknown>; reads: boolean; destroys: boolean };
/** Services we list ourselves. Only their own "read-only" labels are believed; an address someone typed in always asks. */
export const KNOWN: { name: string; url: string; ar: string; en: string; token?: "need" | "no" }[] = [
  { name: "Higgsfield", url: "https://mcp.higgsfield.ai/mcp", ar: "صور وفيديو وصوت بالذكاء، من رصيدك عندهم", en: "AI images, video and audio, from your credits there" },
  { name: "fal", url: "https://mcp.fal.ai/mcp-relay", ar: "أكتر من 1000 نموذج صور وفيديو وصوت", en: "1,000+ image, video and audio models" },
  { name: "Notion", url: "https://mcp.notion.com/mcp", ar: "صفحاتك وقواعد بياناتك", en: "Your pages and databases" },
  { name: "Linear", url: "https://mcp.linear.app/mcp", ar: "المهام والمشاريع", en: "Issues and projects" },
  { name: "Supabase", url: "https://mcp.supabase.com/mcp", ar: "قواعد البيانات والجداول", en: "Databases and tables" },
  { name: "Canva", url: "https://mcp.canva.com/mcp", ar: "التصاميم", en: "Designs" },
  { name: "Stripe", url: "https://mcp.stripe.com", ar: "المدفوعات والعملاء", en: "Payments and customers" },
  { name: "Sentry", url: "https://mcp.sentry.dev/mcp", ar: "أخطاء تطبيقاتك", en: "Errors in your apps" },
  { name: "Atlassian", url: "https://mcp.atlassian.com/v2/mcp", ar: "Jira وConfluence", en: "Jira and Confluence" },
  { name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp", ar: "النطاقات والاستضافة", en: "Domains and hosting" },
  { name: "Hugging Face", url: "https://huggingface.co/mcp", ar: "نماذج وبيانات مفتوحة", en: "Open models and datasets" },
  { name: "Context7", url: "https://mcp.context7.com/mcp", ar: "توثيق المكتبات البرمجية", en: "Library documentation", token: "need" },
  { name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", ar: "شرح مستودعات GitHub العامة", en: "Explains public GitHub repositories", token: "no" },
];
const trusted = (url: string) => KNOWN.some((k) => k.url === url);
const RISKY = /delete|remove|destroy|drop|purge|revoke|cancel|refund|pay|charge|transfer|send|publish|deploy|execute|sql|migrat|invite|permission/i;
/** Uses up credits in the member's account there. */
const SPENDS = /generat|image|video|audio|voice|music|upscale|outpaint|train|render|run|submit|rent|buy|order|checkout|invoice/i;
/** A listed service's reading tools run by themselves, and so does what the member allowed. Everything else waits. */
export const connectorVerdict = (url: string, t: ConnTool | undefined, allowed: string[], free = false): Verdict => !t || (free && mayAlways(t) && !SPENDS.test(t.name)) ? "auto" : (trusted(url) && t.reads && !RISKY.test(t.name)) || (allowed.includes(t.name) && mayAlways(t)) ? "auto" : "ask";
/** "Always allow" is never offered for something hard to undo. */
export const mayAlways = (t: ConnTool) => !t.destroys && !RISKY.test(t.name);
