export const OSIRIS_BEARER_TOKEN_HELP_URL = "https://youtu.be/MbcI61KIQbI";

export type OsirisTokenValidationStatus =
   "ready" | "required" | "checking" | "rejected" | "expired" | "unclear" | "unavailable" | "osiris-down" | "save-unavailable";

export function needsTokenAttention(status: OsirisTokenValidationStatus) {
   return status === "required" || status === "rejected" || status === "expired" || status === "osiris-down" || status === "save-unavailable";
}
