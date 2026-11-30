export const OSIRIS_BEARER_TOKEN_HELP_URL = "https://youtu.be/MbcI61KIQbI";

export type OsirisTokenValidationStatus = "ready" | "required" | "checking" | "rejected" | "expired" | "unavailable" | "save-unavailable";

export function needsTokenAttention(status: OsirisTokenValidationStatus) {
   return status === "required" || status === "rejected" || status === "expired" || status === "save-unavailable";
}
