import test from "node:test";
import assert from "node:assert/strict";
import { cleanAtt, mediaOf, pathsOf, safeName, workFiles } from "../src/lib/files.ts";
import { estimate } from "../src/lib/ai/context.ts";
const F = (path: string, name: string, media: string, more = {}) => ({ type: "nx_file", path, name, media, size: 1, ...more });
test("an attachment only points into its member's own folder", () => {
  assert.equal(cleanAtt({ path: "u2/x", name: "a", media: "image/png" }, "u1"), null); assert.equal(cleanAtt({ path: "u1/../u2/x" }, "u1"), null); assert.equal(cleanAtt(null, "u1"), null);
  const a = cleanAtt({ path: "u1/p", name: "v.mp4", media: "video/mp4", size: 9, secs: 4.26, wh: "10x20", src: { path: "u2/v" }, sheets: ["u1/a", "u2/b", 5] }, "u1")!;
  assert.deepEqual(a.sheets, ["u1/a"]); assert.equal(a.src, undefined); assert.equal(a.secs, 4.3);
  assert.deepEqual(pathsOf({ type: "tool_result", content: [F("u1/p", "v", "video/mp4", { src: { path: "u1/v" }, sheets: ["u1/s"] })] }), ["u1/p", "u1/v", "u1/s"]);
});
test("workspace names are safe, unique and stable", () => {
  assert.equal(safeName("../a b'c.png"), "a_b_c.png"); assert.equal(safeName("صورة 1.jpg"), "صورة_1.jpg"); assert.equal(safeName("..."), "file"); assert.equal(mediaOf("A.MP4"), "video/mp4");
  const rows = [{ role: "user", content: [F("p1", "a b.jpg", "image/jpeg"), F("p2", "A_b.jpg", "image/jpeg"), F("p3", "x.heic", "image/jpeg"), F("p4", "d.docx", "text/plain", { src: { path: "o4" } }), F("p5", "e.docx", "text/plain"), F("p6", "big.mp4", "video/mp4", { sheets: ["s"] })] }, { role: "assistant", content: [], meta: { tools: { t: { files: [{ path: "m1", name: "out 1.png", media: "", size: 1 }] }, u: { files: [{ path: "m2", name: "out 1.png", media: "", size: 1 }] } } } }];
  const w = workFiles(rows); assert.deepEqual(w.given.map((g) => [g.name, g.path]), [["a_b.jpg", "p1"], ["A_b-2.jpg", "p2"], ["x.jpg", "p3"], ["d.docx", "o4"], ["e.docx.txt", "p5"]]); assert.deepEqual(w.made, [{ name: "out_1.png", path: "m2" }]); assert.equal(w.names.has("p6"), false);
});
test("a picture inside a tool result is not counted as text", () => { const data = "x".repeat(900_000); assert.ok(estimate([{ type: "tool_result", content: [{ type: "image", source: { data } }, { type: "text", text: "a" }] }]) < 1700); });
