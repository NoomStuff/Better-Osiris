/**
 * Catch-all for unmatched API paths. Without it Vercel's SPA rewrite answers unknown /api/*
 * requests with index.html and status 200, which the client cannot parse as an API error.
 */
export { handleUnknownApiRoute as default } from "./_lib/http.js";
