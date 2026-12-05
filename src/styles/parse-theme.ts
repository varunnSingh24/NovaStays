/** Reads the --uns-* custom properties from the theme CSS. */
export function parseTheme(css: string) {
  const root = /:root\s*\{([\s\S]*?)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ""))?.[1] ?? "";
  const colours: Record<string, string> = {};
  const fonts: Record<string, string> = {};
  for (const [, name, value] of root.matchAll(/--uns-([\w-]+)\s*:\s*([^;]+);/g)) {
    const v = value.trim();
    if (name.startsWith("font-")) fonts[camel(name.slice(5))] = v;
    else colours[camel(name)] = v.toLowerCase();
  }
  return { colours, fonts };
}

const camel = (s: string) => s.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

/** The generated module's source. */
export function renderTheme(source: string) {
  const { colours, fonts } = parseTheme(source);
  const obj = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n");
  return `// Generated from src/styles/urban-nova-theme.css by \`npm run theme\`. Do not edit.
// For code that can't read CSS variables (emails, share images, Razorpay, WebGL).
export const theme = {
  colours: {
${obj(colours)}
  },
  fonts: {
${obj(fonts)}
  },
} as const;
`;
}
