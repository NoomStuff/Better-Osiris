export const OSIRIS_BEARER_TOKEN_HELP_URL = "https://youtu.be/MbcI61KIQbI";

/** Why a token couldn't be saved, whether it was pasted or came from another device. */
export type TokenSaveFailure =
   "rejected" | "expired" | "wrong-page" | "wrong-school" | "unclear" | "osiris-down" | "osiris-failed" | "no-connection" | "save-unavailable";

export type OsirisTokenValidationStatus = "ready" | "required" | "checking" | "unavailable" | TokenSaveFailure;

export const TOKEN_DETAILS: Record<OsirisTokenValidationStatus, string> = {
   ready: "Your token is saved.",
   required: "Add a token to see your timetable.",
   checking: "Checking your token.",
   rejected: "This token doesn't work. Copy a new one from the Rooster page.",
   expired: "Your token probably expired. Paste a new one.",
   "wrong-page": "That token doesn't open your timetable. Copy it from a request on the Rooster page.",
   "wrong-school": "Couldn't find your school's OSIRIS.",
   unclear: "OSIRIS is down or your token expired.",
   unavailable: "Your token is saved. Your timetable loads once OSIRIS is back.",
   "osiris-down": "OSIRIS is down or too slow. Try again later.",
   "osiris-failed": "OSIRIS didn't hand over the goods. Try again later.",
   "no-connection": "Couldn't reach Better Osiris. Check your connection and try again.",
   "save-unavailable": "Something broke on our side, not at OSIRIS. Try again in a moment.",
};

export function needsTokenAttention(status: OsirisTokenValidationStatus) {
   return (
      status === "required" ||
      status === "rejected" ||
      status === "expired" ||
      status === "wrong-page" ||
      status === "wrong-school" ||
      status === "osiris-down" ||
      status === "osiris-failed" ||
      status === "no-connection" ||
      status === "save-unavailable"
   );
}

/** Trying the same token again is pointless. */
export function needsOtherToken(status: OsirisTokenValidationStatus) {
   return status === "rejected" || status === "expired" || status === "wrong-page";
}

/** What went wrong when the school can be part of it. An outage at the default school doesn't put that school in doubt. */
export function getSchoolProblem(status: OsirisTokenValidationStatus, name: string, isDefault: boolean) {
   if (status === "rejected") return `This token doesn't work at ${name}. Copy one from the Rooster page, or check your school.`;
   if (status === "wrong-school") return `Couldn't find a timetable at ${name}. Check your school.`;
   if (status === "osiris-down" && !isDefault) return `Couldn't reach OSIRIS at ${name}. Check your school or try again later.`;
   return null;
}
