/** Provider-neutral shapes. A new provider implements `Provider` and is added to the registry; chat and agent stay as they are. */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type ModelInfo = { id: string; provider: string; name: string; line: string | null; createdAt: string; lifecycle: string; retiresAt: string | null; maxInput: number | null; maxOutput: number | null; images: boolean; pdf: boolean; /** can search and read the web by itself */ web?: boolean; efforts: Effort[]; thinking: boolean; price?: { in: number; out: number } | null; /** the member's own service this comes from; absent for the app's own */ from?: string };
export type Params = { effort?: Effort; maxTokens?: number; system?: string };
export type Block = { type: string; [k: string]: unknown };
export type Turn = { role: "user" | "assistant"; content: Block[] };
export type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; /** web searches, billed apart */ searches?: number };
export type StreamEvent = { type: "text"; text: string } | { type: "thinking"; text: string } | { type: "tool_start"; id: string; name: string };
export type Result = { content: Block[]; stop: string; usage: Usage; model: string };
export type Provider = {
  id: string; name: string; ready(): boolean;
  models(): Promise<ModelInfo[]>;
  stream(o: { model: ModelInfo; system: string; turns: Turn[]; params: Params; tools?: ToolDef[]; web?: boolean; signal: AbortSignal; onEvent(e: StreamEvent): void }): Promise<Result>;
};
