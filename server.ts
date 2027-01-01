import compression from "compression";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleUnknownApiRoute } from "./api/_lib/http.js";
import { isProduction, validateServerConfiguration } from "./api/_lib/osirisConfig.js";
import { HTTPS_ONLY_HEADERS, SECURITY_HEADERS } from "./api/_lib/security.js";
import alerts from "./api/alerts/index.js";
import alertsSend from "./api/alerts/send.js";
import rosterConfig from "./api/roster/config.js";
import rosterWeeks from "./api/roster/weeks.js";
import handover from "./api/settings/handover.js";
import osirisToken from "./api/settings/osiris-token.js";

const app = express();
const port = Number(process.env["PORT"]) || 8787;
const distPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");

validateServerConfiguration();
app.disable("x-powered-by");
app.use(compression());
app.use((_req, res, next) => {
   res.set({ ...SECURITY_HEADERS, ...(isProduction() ? HTTPS_ONLY_HEADERS : {}) });
   next();
});

app.all("/api/alerts", alerts);
app.all("/api/alerts/send", alertsSend);
app.all("/api/roster/config", rosterConfig);
app.all("/api/roster/weeks", rosterWeeks);
app.all("/api/settings/handover", handover);
app.all("/api/settings/osiris-token", osirisToken);
app.all("/api/{*path}", handleUnknownApiRoute);

app.use(
   express.static(distPath, {
      setHeaders: (res, assetPath) => {
         const isHashedAsset = assetPath.includes(`${path.sep}assets${path.sep}`);
         if (isHashedAsset) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
         else if (path.basename(assetPath) === "index.html") res.setHeader("Cache-Control", "no-cache");
      },
   })
);

app.get("/{*path}", (_req, res) => {
   res.sendFile("index.html", { root: distPath, headers: { "Cache-Control": "no-cache" } });
});

app.listen(port, () => {
   console.log(`Roster API listening on http://localhost:${port}`);
});
