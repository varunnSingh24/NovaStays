import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTheme, renderTheme } from "@/styles/parse-theme";

const css = readFileSync(join(process.cwd(), "src/styles/urban-nova-theme.css"), "utf8");

describe("theme", () => {
  it("theme.generated.ts matches urban-nova-theme.css (run `npm run theme`)", () => {
    expect(readFileSync(join(process.cwd(), "src/styles/theme.generated.ts"), "utf8")).toBe(renderTheme(css));
  });

  it("defines every colour role and font the site uses", () => {
    const { colours, fonts } = parseTheme(css);
    expect(Object.keys(colours).sort()).toEqual(["accent", "accentDeep", "base", "baseLine", "baseRaised", "danger", "muted", "ok", "text", "textLine", "textSoft"]);
    expect(Object.keys(fonts).sort()).toEqual(["body", "display", "label"]);
  });

  it("no hex colours or font families anywhere else in the stylesheets", () => {
    for (const f of ["src/app/globals.css", "src/styles/tokens.css"]) {
      const s = readFileSync(join(process.cwd(), f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(s, f).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(s, f).not.toMatch(/font-family:(?!\s*var\()/);
    }
  });
});
