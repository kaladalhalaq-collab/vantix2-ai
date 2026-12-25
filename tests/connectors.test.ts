import test from "node:test";
import assert from "node:assert/strict";
import { privateAddress, publicUrl } from "../src/lib/netguard.ts";
import { connectorVerdict, mayAlways } from "../src/lib/connector-policy.ts";
test("inside addresses are refused", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.1.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "not-an-ip"]) assert.equal(privateAddress(ip), true, ip);
  for (const ip of ["1.1.1.1", "140.82.112.3", "2606:4700::1111"]) assert.equal(privateAddress(ip), false, ip);
  for (const u of ["http://example.com/mcp", "https://localhost/mcp", "https://127.1/mcp", "https://2130706433/", "https://[::1]/", "https://a:b@example.com/", "https://db.internal/", "file:///etc/passwd", "https://metadata/", "https://localhost./"]) assert.equal(publicUrl(u), null, u);
  assert.equal(publicUrl("https://mcp.notion.com/mcp")?.hostname, "mcp.notion.com");
});
test("who may run without asking", () => {
  const T = (name: string, reads = false, destroys = false) => ({ name, about: "", schema: {}, reads, destroys }), known = "https://mcp.notion.com/mcp", other = "https://x.example.com/mcp";
  assert.equal(connectorVerdict(known, T("search", true), []), "auto"); assert.equal(connectorVerdict(other, T("search", true), []), "ask"); assert.equal(connectorVerdict(known, T("create_page"), []), "ask"); assert.equal(connectorVerdict(known, T("create_page"), ["create_page"]), "auto");
  assert.equal(connectorVerdict(known, T("delete_page", true), ["delete_page"]), "ask"); assert.equal(connectorVerdict(known, T("execute_sql", true), []), "ask"); assert.equal(mayAlways(T("wipe", false, true)), false);
});
