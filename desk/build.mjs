// Builds the review Desk into desk/dist. Run: node desk/build.mjs
// Needs react, react-dom, zod, react-icons and esbuild (see package.json). The output is committed because Vercel serves this repo as static files.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
let esbuild
try { esbuild = await import("esbuild") } catch { esbuild = (await import("/opt/npm-tools/node_modules/esbuild/lib/main.js")).default }
const { build } = esbuild
const here = dirname(fileURLToPath(import.meta.url))
const paths = ["/opt/npm-tools/node_modules", ...(process.env.NODE_PATH ? process.env.NODE_PATH.split(":") : [])]
mkdirSync(resolve(here, "dist"), { recursive: true })
await build({
  entryPoints: [resolve(here, "src/index.tsx")],
  outfile: resolve(here, "dist/desk.js"),
  bundle: true, minify: true, format: "iife", target: "es2022", jsx: "automatic",
  nodePaths: paths,
  alias: { "lucide-react": resolve(here, "shim/lucide-react.tsx") },
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "none",
  loader: { ".json": "json" },
  logLevel: "info",
})
const css = ["globals.css", "session.css", "review.css"].map((f) => { try { return readFileSync(resolve(here, "src/app", f), "utf8") } catch { return "" } }).join("\n")
writeFileSync(resolve(here, "dist/desk.css"), css)
console.log("css bytes", css.length)
