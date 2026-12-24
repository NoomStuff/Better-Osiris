/** The keys and tooltip label of every shortcut that a visible control also shows. */
export const APP_SHORTCUTS = {
   previousWeek: { key: "ArrowLeft", label: "Left" },
   nextWeek: { key: "ArrowRight", label: "Right" },
   currentWeek: { key: "r", label: "R / 0" },
   agendaView: { key: "a", label: "A" },
   gridView: { key: "g", label: "G" },
   settings: { key: "i", label: "I" },
   weeksAhead: { key: "f", label: "F" },
   shortcuts: { key: "?", shiftKey: true, label: "?" },
} as const;
