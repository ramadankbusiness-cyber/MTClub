import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function read(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("admin form responses polish", () => {
  it("has localized form status labels in en/ar admin.forms", () => {
    const en = JSON.parse(read("messages/en.json"));
    const ar = JSON.parse(read("messages/ar.json"));
    for (const key of ["published", "draft", "closed", "archived"]) {
      expect(typeof en.site.admin.forms[key]).toBe("string");
      expect(en.site.admin.forms[key].length).toBeGreaterThan(0);
      expect(typeof ar.site.admin.forms[key]).toBe("string");
      expect(ar.site.admin.forms[key].length).toBeGreaterThan(0);
    }
  });

  it("uses a deeper active tab treatment (not pale light-blue gradient)", () => {
    const css = read("app/globals.css");
    expect(css).toContain(".fr-tab.is-active");
    expect(css).toContain("#0E7490");
    expect(css).not.toContain(".fr-tab.is-active{color:#082f49;background:linear-gradient(135deg,#22D3EE,#06B6D4);box-shadow:0 8px 20px rgba(6,182,212,.18)}");
  });
});
