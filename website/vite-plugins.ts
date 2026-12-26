/** Two small steps that only run for the real site, not while developing. */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type { Plugin } from "vite";

/**
 * What the browser lets the page do. The important line is connect-src: the page can only reach
 * the site it came from, so student data cannot be sent anywhere even if a bug tried to.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "connect-src 'self'",
  "img-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    // GitHub Pages cannot send headers, so the policy goes in the page itself.
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
        injectTo: "head-prepend",
      },
    ],
  };
}

/** Writes service-worker.js with a list of the site's files and a version made from them. */
export function serviceWorker(): Plugin {
  let folder = "";
  return {
    name: "service-worker",
    apply: "build",
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
      const version = createHash("sha256");
      for (const file of files)
        version.update(file.slice(folder.length)).update(readFileSync(file));
      const names = files.map((file) => relative(folder, file).split(sep).join("/"));
      const script = readFileSync(new URL("service-worker.js", import.meta.url), "utf8")
        .replace('"__FILES__"', JSON.stringify(names))
        .replace("__VERSION__", version.digest("hex").slice(0, 12));
      writeFileSync(join(folder, "service-worker.js"), script);
    },
  };
}
