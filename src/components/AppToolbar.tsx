import { memo } from "react";
import { APP_SHORTCUT_LABELS } from "../lib/appShortcuts";
import type { GridZoom, ViewMode } from "../types/weeks";
import { IconButton } from "./IconButton";
import { ActionButtons, ActionSelector, type ActionOption } from "./ActionGroup";
import "./AppToolbar.css";

interface AppToolbarProps {
   viewMode: ViewMode;
   gridZoom: GridZoom;
   isRefreshing?: boolean;
   onChangeView: (view: ViewMode) => void;
   onChangeGridZoom: (zoom: GridZoom) => void;
   onExpandAllAgenda: () => void;
   onCollapseAllAgenda: () => void;
   onOpenSettings: () => void;
   onOpenWeeksAhead: () => void;
   canOpenWeeksAhead: boolean;
}

const zoomOptions: ActionOption<GridZoom>[] = [
   { id: "hour", label: "1h", tooltip: "Use 1 hour grid rows", shortcut: "Ctrl + 1", activationId: "zoom-hour" },
   { id: "half", label: "30m", tooltip: "Use 30 minute grid rows", shortcut: "Ctrl + 2", activationId: "zoom-half" },
   { id: "quarter", label: "15m", tooltip: "Use 15 minute grid rows", shortcut: "Ctrl + 3", activationId: "zoom-quarter" },
];

const SCHOOL_NAME = import.meta.env.VITE_SCHOOL_NAME.trim();

export const AppToolbar = memo(function AppToolbar({
   viewMode,
   gridZoom,
   isRefreshing = false,
   onChangeView,
   onChangeGridZoom,
   onExpandAllAgenda,
   onCollapseAllAgenda,
   onOpenSettings,
   onOpenWeeksAhead,
   canOpenWeeksAhead,
}: AppToolbarProps) {
   return (
      <header className="app-toolbar">
         <div className="app-toolbar__identity">
            {SCHOOL_NAME ? <p className="app-toolbar__school">{SCHOOL_NAME}</p> : null}
            <h1>Better Osiris</h1>
            {isRefreshing ? <span className="spinner" aria-label="Refreshing your timetable" role="status" /> : null}
         </div>

         <div className="app-toolbar__actions">
            {viewMode === "grid" ? (
               <ActionSelector label="Timeline zoom" options={zoomOptions} value={gridZoom} onChange={onChangeGridZoom} key="view-grid" />
            ) : (
               <ActionButtons
                  label="Agenda sections"
                  actions={[
                     {
                        id: "expand",
                        label: "Expand",
                        tooltip: "Expand all agenda days",
                        shortcut: "Ctrl + Left / Ctrl + 1",
                        activationId: "agenda-expand",
                        onPress: onExpandAllAgenda,
                     },
                     {
                        id: "collapse",
                        label: "Collapse",
                        tooltip: "Collapse all agenda days",
                        shortcut: "Ctrl + Right / Ctrl + 2",
                        activationId: "agenda-close",
                        onPress: onCollapseAllAgenda,
                     },
                  ]}
                  key="view-agenda"
               />
            )}

            <span className="app-toolbar__divider" aria-hidden="true" />

            <div className="view-toggle" role="group" aria-label="View mode">
               <IconButton
                  icon="fa-solid fa-list"
                  label="Agenda view"
                  shortcut={APP_SHORTCUT_LABELS.agendaView}
                  tooltipPlacement="bottom"
                  activationId="agenda-view"
                  selected={viewMode === "agenda"}
                  onClick={() => onChangeView("agenda")}
                  aria-pressed={viewMode === "agenda"}
               />
               <IconButton
                  icon="fa-solid fa-table-cells-large"
                  label="Grid view"
                  shortcut={APP_SHORTCUT_LABELS.gridView}
                  tooltipPlacement="bottom"
                  activationId="grid-view"
                  selected={viewMode === "grid"}
                  onClick={() => onChangeView("grid")}
                  aria-pressed={viewMode === "grid"}
               />
            </div>

            <span className="app-toolbar__divider" aria-hidden="true" />

            <IconButton
               icon="fa-regular fa-calendar"
               label="Weeks and search"
               shortcut={APP_SHORTCUT_LABELS.weeksAhead}
               activationId="weeks-ahead"
               tooltipPlacement="bottom"
               onClick={onOpenWeeksAhead}
               disabled={!canOpenWeeksAhead}
            />

            <IconButton
               icon="fa-solid fa-gear"
               label="Open settings"
               shortcut={APP_SHORTCUT_LABELS.settings}
               activationId="settings"
               tooltipPlacement="bottom"
               hoverEffect="rotate"
               onClick={onOpenSettings}
            />
         </div>
      </header>
   );
});
