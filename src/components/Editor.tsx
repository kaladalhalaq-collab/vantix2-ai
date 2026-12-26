"use client";
import { useMemo } from "react";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { useWrap } from "./wrap";
const lang = (p: string) => { const x = p.split(".").pop()?.toLowerCase() ?? ""; return /^(ts|tsx|js|jsx|mjs|cjs|mts)$/.test(x) ? [javascript({ jsx: true, typescript: x.startsWith("t") || x === "mts" })] : /^(css|scss|less)$/.test(x) ? [css()] : /^(html|svg|vue|xml)$/.test(x) ? [html()] : x === "json" ? [json()] : /^mdx?$/.test(x) ? [markdown()] : x === "py" ? [python()] : x === "sql" ? [sql()] : []; };
export default function Editor({ path, value, onChange, onSave, line }: { path: string; value: string; onChange(v: string): void; onSave(): void; line?: number }) {
  const wrap = useWrap(), ext = useMemo(() => [...lang(path), ...(wrap ? [EditorView.lineWrapping] : []), EditorView.contentAttributes.of({ "aria-label": path, autocapitalize: "off", autocorrect: "off", spellcheck: "false" }), EditorView.domEventHandlers({ keydown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); onSave(); return true; } return false; } })], [path, onSave, wrap]);
  return <div dir="ltr" className="h-full min-h-0 text-left"><CodeMirror value={value} onChange={onChange} extensions={ext} theme="dark" height="100%" style={{ height: "100%" }} basicSetup={{ foldGutter: false, highlightActiveLine: false }} onCreateEditor={(v) => { if (line && line <= v.state.doc.lines) { const at = v.state.doc.line(line).from; v.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) }); } }} /></div>;
}
