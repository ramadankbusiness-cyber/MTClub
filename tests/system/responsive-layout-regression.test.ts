import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

describe("responsive layout regression guards", () => {
  it("does not use overflow-x: clip on html", () => {
    expect(css).not.toMatch(/html\s*\{[^}]*overflow-x:\s*clip/);
  });

  it("does not hide horizontal overflow globally on body (fix overflow at source)", () => {
    expect(css).not.toMatch(/body\s*\{[^}]*overflow-x:\s*(clip|hidden|auto|scroll)/);
  });

  it("uses flow-based desktop nav (not absolute centering)", () => {
    const navBlock = css.match(/\.main-nav\s*\{[^}]*\}/)?.[0] ?? "";
    expect(navBlock).not.toContain("position: absolute");
    expect(navBlock).toContain("min-width: 0");
  });

  it("keeps mobile nav as absolute dropdown at mobile breakpoint", () => {
    expect(css).toMatch(/@media \(max-width: 1024px\)[\s\S]*?\.main-nav\s*\{[^}]*position:\s*absolute/);
  });

  it("keeps intentional table horizontal scrolling", () => {
    expect(css).toMatch(/\.fr-table-wrap\s*\{[^}]*overflow:\s*auto/);
    expect(css).toMatch(/\.permissions-table-wrap\s*\{[^}]*overflow-x:\s*auto/);
  });
});
