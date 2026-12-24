import { APP_SHORTCUTS } from "../lib/appShortcuts";
import { getAdjacentGridZoom, GRID_ZOOM_ORDER } from "../lib/appView";
import { ROSTER_BATCH_SIZE } from "../lib/weekPolicy";
import { MAX_WEEK_OFFSET, MIN_WEEK_OFFSET } from "../../shared/weeks";
import type { GridZoom, ViewMode } from "../types/weeks";
import { useKeyboardShortcuts, type KeyboardShortcut } from "./useKeyboardShortcuts";

const FUTURE_WEEK_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

interface AppKeyboardShortcutOptions {
   enabled: boolean;
   viewMode: ViewMode;
   gridZoom: GridZoom;
   weekOffset: number;
   canGoPrevious: boolean;
   canGoNext: boolean;
   isWeekNavigable: (offset: number) => boolean;
   goPreviousWeek: () => void;
   goNextWeek: () => void;
   goCurrentWeek: () => void;
   changeViewMode: (viewMode: ViewMode) => void;
   changeGridZoom: (zoom: GridZoom) => void;
   expandAllAgenda: () => void;
   collapseAllAgenda: () => void;
   openSettings: () => void;
   openWeeksAhead: () => void;
   openShortcuts: () => void;
   goToWeek: (offset: number, transitionDirection?: "previous" | "next") => void;
}

export function useAppKeyboardShortcuts(options: AppKeyboardShortcutOptions) {
   const previousBatchOffset = Math.max(MIN_WEEK_OFFSET, options.weekOffset - ROSTER_BATCH_SIZE);
   const nextBatchOffset = Math.min(MAX_WEEK_OFFSET, options.weekOffset + ROSTER_BATCH_SIZE);
   const zoomTo = (zoom: GridZoom) => ({ activationTargetId: `zoom-${zoom}`, onPress: () => options.changeGridZoom(zoom) });
   const agendaActions = [
      { activationTargetId: "agenda-expand", onPress: options.expandAllAgenda },
      { activationTargetId: "agenda-close", onPress: options.collapseAllAgenda },
   ] as const;
   const isAgenda = options.viewMode === "agenda";
   const toolbarActions = isAgenda ? agendaActions : GRID_ZOOM_ORDER.map(zoomTo);
   const shortcuts: KeyboardShortcut[] = [
      {
         id: "previous-week",
         ...APP_SHORTCUTS.previousWeek,
         activationTargetId: "previous-week",
         disabled: !options.canGoPrevious,
         repeat: true,
         onPress: options.goPreviousWeek,
      },
      {
         id: "next-week",
         ...APP_SHORTCUTS.nextWeek,
         activationTargetId: "next-week",
         disabled: !options.canGoNext,
         repeat: true,
         onPress: options.goNextWeek,
      },
      {
         id: "previous-week-batch",
         key: "ArrowLeft",
         shiftKey: true,
         activationTargetId: "previous-week",
         disabled: previousBatchOffset === options.weekOffset || !options.isWeekNavigable(previousBatchOffset),
         repeat: true,
         onPress: () => options.goToWeek(previousBatchOffset, "previous"),
      },
      {
         id: "next-week-batch",
         key: "ArrowRight",
         shiftKey: true,
         activationTargetId: "next-week",
         disabled: nextBatchOffset === options.weekOffset || !options.isWeekNavigable(nextBatchOffset),
         repeat: true,
         onPress: () => options.goToWeek(nextBatchOffset, "next"),
      },
      {
         id: "current-week-r",
         ...APP_SHORTCUTS.currentWeek,
         activationTargetId: "current-week",
         onPress: options.goCurrentWeek,
      },
      { id: "current-week-0", key: "0", activationTargetId: "current-week", onPress: options.goCurrentWeek },
      {
         id: "agenda-view",
         ...APP_SHORTCUTS.agendaView,
         activationTargetId: "agenda-view",
         onPress: () => options.changeViewMode("agenda"),
      },
      {
         id: "grid-view",
         ...APP_SHORTCUTS.gridView,
         activationTargetId: "grid-view",
         onPress: () => options.changeViewMode("grid"),
      },
      { id: "open-settings", ...APP_SHORTCUTS.settings, activationTargetId: "settings", onPress: options.openSettings },
      { id: "weeks-ahead", ...APP_SHORTCUTS.weeksAhead, activationTargetId: "weeks-ahead", onPress: options.openWeeksAhead },
      { id: "shortcuts", ...APP_SHORTCUTS.shortcuts, onPress: options.openShortcuts },
      {
         id: "previous-toolbar-action",
         ctrlKey: true,
         key: "ArrowLeft",
         ...(isAgenda ? agendaActions[0] : zoomTo(getAdjacentGridZoom(options.gridZoom, -1))),
      },
      {
         id: "next-toolbar-action",
         ctrlKey: true,
         key: "ArrowRight",
         ...(isAgenda ? agendaActions[1] : zoomTo(getAdjacentGridZoom(options.gridZoom, 1))),
      },
      ...FUTURE_WEEK_KEYS.map<KeyboardShortcut>((key) => ({
         id: `future-week-${key}`,
         key,
         disabled: !options.isWeekNavigable(Number(key)),
         onPress: () => options.goToWeek(Number(key)),
      })),
      ...toolbarActions.map((action, index) => ({ id: `toolbar-action-${index + 1}`, ctrlKey: true, key: String(index + 1), ...action })),
   ];

   useKeyboardShortcuts(shortcuts, options.enabled);
}
