import { resolve } from "node:path";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const outdir = "landing/site/generated";
await Bun.build({
  entrypoints: ["landing/demo.jsx"],
  outdir,
  minify: true,
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "offline-booking",
      setup(build) {
        build.onResolve({ filter: /^~\/trpc\/react$/ }, () => ({ path: resolve("landing/fixture.js") }));
        build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "stub" }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: 'export default "a"', loader: "js" }));
      },
    },
  ],
});
const from = resolve("src/styles/globals.css");
const css = (await Bun.file(from).text())
  .replace(
    '@import "tailwindcss";',
    '@import "tailwindcss" source(none);\n@source "../components";\n@custom-variant dark (&:where(.dark, .dark *));',
  )
  .replace("@media (prefers-color-scheme: dark)", "@media all")
  .replace("color-scheme: light dark", "color-scheme: dark");
const result = await postcss([tailwind({ optimize: true })]).process(css, { from });
await Bun.write(outdir + "/app.css", result.css);
