/**
 * Writes src/styles/theme.generated.ts from src/styles/urban-nova-theme.css.
 *
 * The CSS file is the only place colours and fonts are defined. Some places
 * can't read CSS variables: emails, share images and icons (rendered on the
 * server), the Razorpay payment window, the browser's address-bar colour and
 * WebGL scenes. They import the generated file, so they always match.
 *
 *   npm run theme        (also runs automatically before dev and build)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderTheme } from "../src/styles/parse-theme";

const root = join(__dirname, "..");
const css = readFileSync(join(root, "src/styles/urban-nova-theme.css"), "utf8");
const out = join(root, "src/styles/theme.generated.ts");
writeFileSync(out, renderTheme(css));
console.log("Theme written to src/styles/theme.generated.ts");
