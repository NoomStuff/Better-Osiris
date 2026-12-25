import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { createRosterBatch, tokenSettings } from "./app";

const CONTENT_TYPES: Record<string, string> = {
   ".css": "text/css",
   ".html": "text/html; charset=utf-8",
   ".js": "text/javascript",
   ".png": "image/png",
   ".svg": "image/svg+xml",
   ".webmanifest": "application/manifest+json",
   ".woff2": "font/woff2",
};

/** Runs before the app's own code, so each build can be told apart or broken. */
const BUILDS = {
   A: 'document.documentElement.dataset.build = "A";',
   B: 'document.documentElement.dataset.build = "B";',
   C: 'document.documentElement.dataset.build = "C";',
   broken: 'throw new Error("This build cannot start");',
};
export type BuildName = keyof typeof BUILDS;
export type Builds = Record<BuildName, string>;

/** Real production builds of the current source that differ only in their marker. */
export async function createBuilds(): Promise<{ builds: Builds; remove: () => void }> {
   const root = mkdtempSync(path.join(tmpdir(), "better-osiris-builds-"));
   const nodeEnv = process.env["NODE_ENV"];
   // Playwright sets "test", which would ship development code without a service worker.
   process.env["NODE_ENV"] = "production";
   try {
      const builds: Partial<Builds> = {};
      for (const name of Object.keys(BUILDS) as BuildName[]) {
         const outDir = path.join(root, name);
         await build({
            logLevel: "error",
            build: { outDir, emptyOutDir: true },
            plugins: [
               {
                  name: "build-marker",
                  enforce: "pre",
                  transform: (code, id) => (id.replaceAll("\\", "/").endsWith("/src/main.tsx") ? `${BUILDS[name]}\n${code}` : undefined),
               },
            ],
         });
         builds[name] = outDir;
      }
      return { builds: builds as Builds, remove: () => rmSync(root, { recursive: true, force: true }) };
   } finally {
      process.env["NODE_ENV"] = nodeEnv;
   }
}

type Intercept = (url: URL, response: ServerResponse) => boolean;

export interface Deployment {
   origin: string;
   deploy: (name: BuildName) => void;
   /** Answers a request instead of the deployed build by returning true. */
   intercept: (handler: Intercept | null) => void;
   /** Every page, file and API path requested so far. */
   requests: string[];
   close: () => Promise<void>;
}

/** Serves one build at a time under Vercel's rules: an unknown path answers with the app's page and a 200. */
export async function startDeployment(builds: Builds, first: BuildName): Promise<Deployment> {
   let directory = builds[first];
   let handler: Intercept | null = null;
   const requests: string[] = [];
   const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://localhost");
      requests.push(url.pathname);
      if (handler?.(url, response)) return;
      const api = answerApi(url);
      if (api) {
         response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(api));
         return;
      }
      const requested = path.join(directory, url.pathname);
      const file = statSync(requested, { throwIfNoEntry: false })?.isFile() ? requested : path.join(directory, "index.html");
      response
         .writeHead(200, {
            "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
            "Cache-Control": "public, max-age=0, must-revalidate",
         })
         .end(readFileSync(file));
   });
   await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
   const address = server.address();
   if (!address || typeof address === "string") throw new Error("The deployment has no port.");
   return {
      origin: `http://127.0.0.1:${address.port}`,
      deploy: (name) => (directory = builds[name]),
      intercept: (next) => (handler = next),
      requests,
      close: () =>
         new Promise((resolve) => {
            server.close(() => resolve());
            server.closeAllConnections();
         }),
   };
}

function answerApi({ pathname, searchParams }: URL) {
   if (pathname === "/api/roster/config") return { timeZone: "Europe/Amsterdam" };
   if (pathname === "/api/settings/osiris-token") return tokenSettings(true);
   if (pathname === "/api/roster/weeks") return createRosterBatch(Number(searchParams.get("offset")), Number(searchParams.get("limit")));
   return null;
}
