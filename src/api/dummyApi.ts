import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar";
import { getZoneDateFormatter } from "../../shared/timeZone";
import { MAX_WEEK_LIMIT, type Class, type Week, type WeekBatch } from "../../shared/weeks";

type Lesson = readonly [
   weekday: number,
   start: string,
   end: string,
   subject: keyof typeof SUBJECTS,
   change?: Partial<Pick<Class, "room" | "location">> & { status?: "cancelled" },
];

const SUBJECTS = {
   software: ["Software Development", "SD Block 4", "J. de Vries", "B2.14", "Main building"],
   database: ["Database Design", "DB Block 4", "M. Bakker", "B2.11", "Main building"],
   dutch: ["Dutch", "Dutch 3F", "S. Visser", "A1.03", "Main building"],
   english: ["English", "English B2", "L. Smit", "A1.07", "Main building"],
   maths: ["Maths", "Maths 3F", "R. Mulder", "A0.12", "Main building"],
   ux: ["UX Design", "UX Block 4", "F. Yilmaz", "C3.02", "Annex"],
   project: ["Project Lab", "Project Block 4", "J. de Vries", "C1.20", "Annex"],
   citizenship: ["Citizenship", "Citizenship", "K. Jansen", "A1.03", "Main building"],
   mentor: ["Mentor Hour", "Mentoring", "S. Visser", "A2.01", "Main building"],
   guest: ["Guest Lecture", "Project Block 4", "", "Auditorium", "Main building"],
} as const;

const REGULAR_WEEK: readonly Lesson[] = [
   [1, "09:00", "10:30", "software"],
   [1, "10:45", "12:15", "database"],
   [1, "13:00", "14:30", "dutch"],
   [2, "08:30", "10:00", "english"],
   [2, "10:15", "11:45", "software"],
   [2, "12:30", "14:00", "maths"],
   [2, "14:00", "15:30", "ux"],
   [3, "10:00", "11:30", "citizenship", { status: "cancelled" }],
   [3, "12:15", "14:15", "project"],
   [3, "14:30", "16:00", "dutch"],
   [4, "09:00", "12:00", "project"],
   [4, "13:00", "14:30", "database", { room: "C1.05", location: "Annex" }],
   [5, "09:30", "11:00", "mentor"],
   [5, "11:15", "12:45", "software"],
   [5, "13:30", "14:30", "guest"],
];
const QUIET_WEEK = REGULAR_WEEK.filter(([weekday, , , subject]) => weekday !== 5 && subject !== "dutch");
const EVENING_WEEK: readonly Lesson[] = [...QUIET_WEEK, [4, "18:30", "20:30", "ux"]];
const OVERLAP_WEEK: readonly Lesson[] = [...REGULAR_WEEK, [2, "12:30", "14:00", "english"]];
/** The empty week stands in for a vacation. */
const WEEK_CYCLE = [REGULAR_WEEK, OVERLAP_WEEK, QUIET_WEEK, EVENING_WEEK, REGULAR_WEEK, []];

const CONTEXT_ID = "dummy-data";
const SCHOOL = "mborijnland.osiris-student.nl";
const SETTINGS = { hasCustomToken: false, hasBearerToken: true, contextId: CONTEXT_ID, school: SCHOOL, defaultSchool: SCHOOL, ownHosts: [] };

/** Answers every API route with made-up classes around today, in the shape the server sends. */
export function dummyFetch(path: string, method = "GET"): Response {
   const url = new URL(path, "http://dummy");
   if (url.pathname === "/api/roster/config") return Response.json({ timeZone: getTimeZone() });
   if (url.pathname === "/api/roster/weeks") return Response.json(createBatch(Number(url.searchParams.get("offset")), Number(url.searchParams.get("limit"))));
   if (url.pathname === "/api/settings/osiris-token") {
      return Response.json(method === "PUT" ? { ...SETTINGS, verifiedBatch: createBatch(0, MAX_WEEK_LIMIT) } : SETTINGS);
   }
   return Response.json({ error: `No dummy data for ${url.pathname}.` }, { status: 404 });
}

const getTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function createBatch(offset: number, limit: number): WeekBatch {
   const today = getZoneDateFormatter(getTimeZone()).format(new Date());
   const thisMonday = shiftCalendarDate(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
   return {
      contextId: CONTEXT_ID,
      offset,
      limit,
      fetchedAt: Date.now(),
      timeZone: getTimeZone(),
      weeks: Array.from({ length: limit }, (_, index) => createWeek(offset + index, shiftCalendarDate(thisMonday, (offset + index) * 7))),
   };
}

function createWeek(offset: number, start: string): Week {
   const lessons = WEEK_CYCLE[offset % WEEK_CYCLE.length] ?? [];
   return {
      week: { offset, number: isoWeekNumber(start), start, end: shiftCalendarDate(start, 6) },
      classes: lessons.map(([weekday, from, to, key, change], index) => {
         const [title, subject, teacher, room, location] = SUBJECTS[key];
         const date = shiftCalendarDate(start, weekday - 1);
         return {
            id: `dummy-${start}-${index}`,
            title,
            subject,
            teacher,
            room,
            location,
            description: "",
            start: `${date}T${from}:00`,
            end: `${date}T${to}:00`,
            status: "scheduled",
            ...change,
         };
      }),
   };
}
