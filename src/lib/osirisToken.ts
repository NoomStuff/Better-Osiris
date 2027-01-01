export const OSIRIS_BEARER_TOKEN_HELP_URL = "https://youtu.be/MbcI61KIQbI";

export type OsirisTokenValidationStatus =
   "ready" | "required" | "checking" | "rejected" | "expired" | "wrong-school" | "unclear" | "unavailable" | "osiris-down" | "save-unavailable";

export function needsTokenAttention(status: OsirisTokenValidationStatus) {
   return (
      status === "required" ||
      status === "rejected" ||
      status === "expired" ||
      status === "wrong-school" ||
      status === "osiris-down" ||
      status === "save-unavailable"
   );
}

/** What went wrong when the school can be part of it. An outage at the default school doesn't put that school in doubt. */
export function getSchoolProblem(status: OsirisTokenValidationStatus, name: string, isDefault: boolean) {
   if (status === "rejected") return `This token doesn't work at ${name}. Paste a new one or check your school.`;
   if (status === "wrong-school") return `Couldn't find a timetable at ${name}. Check your school.`;
   if (status === "osiris-down" && !isDefault) return `Couldn't reach OSIRIS at ${name}. Check your school or try again later.`;
   return null;
}
