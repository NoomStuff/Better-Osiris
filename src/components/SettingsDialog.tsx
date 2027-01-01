import { useState, useCallback, useMemo } from "react";
import { useHorizontalSwipe, type SwipeDirection, type SwipeHandlers } from "../hooks/useHorizontalSwipe";
import { springBack } from "../lib/motion";
import { isBrowserBesideHomeScreen } from "../lib/device";
import { getAlertPermission } from "../lib/notificationDelivery";
import { needsTokenAttention, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import type { IsoWeekday } from "../lib/date";
import type { GridHourRange } from "../lib/gridHours";
import { useOverlayScrollbar } from "../hooks/useOverlayScrollbar";
import { usePanelClose } from "../hooks/usePanelClose";
import { DevToolsSettings } from "./DevToolsSettings";
import { NotificationSettings } from "./NotificationSettings";
import { OverlayPanel } from "./OverlayPanel";
import { RosterAccessSettings } from "./RosterAccessSettings";
import { SettingsTabPanel, SettingsTabs, type SettingsTab } from "./SettingsTabs";
import { ThemePicker } from "./ThemePicker";
import { TimetableSettings } from "./TimetableSettings";
import type { ThemeMode } from "../styles/themes/registry";
import "./SettingsDialog.css";

interface SettingsDialogProps {
   isOpen: boolean;
   isSmartDaysReady: boolean;
   onClose: () => void;
   onOpenShortcuts: () => void;
   /** Cleared when the draft token changed or the dialog closed, so a failed save is not misreported. */
   onTokenDraftChange: () => void;
   onSaveToken: (text: string, school: string | null) => Promise<unknown>;
   smartGridHours: GridHourRange;
   smartWeekdays: IsoWeekday[];
   successfulTokenValidationKey: number | null;
   tokenValidationStatus: OsirisTokenValidationStatus;
   failedSchool: string | null;
}

type SettingsTabId = "timetable" | "theme" | "alerts" | "access" | "dev";

const HAS_ALERTS = getAlertPermission() !== "unsupported" || isBrowserBesideHomeScreen();

const SETTINGS_TABS: readonly SettingsTab<SettingsTabId>[] = [
   { id: "timetable", label: "Timetable", icon: "fa-solid fa-calendar-days" },
   { id: "theme", label: "Theme", icon: "fa-solid fa-palette" },
   ...(HAS_ALERTS ? [{ id: "alerts", label: "Alerts", icon: "fa-solid fa-bell" } as const] : []),
   { id: "access", label: "Access", icon: "fa-solid fa-key" },
   ...(import.meta.env.VITE_DEV_TOOLS ? [{ id: "dev", label: "Dev", icon: "fa-solid fa-flask" } as const] : []),
];

export function SettingsDialog({
   isOpen,
   isSmartDaysReady,
   onClose,
   onOpenShortcuts,
   onTokenDraftChange,
   onSaveToken,
   smartGridHours,
   smartWeekdays,
   successfulTokenValidationKey,
   tokenValidationStatus,
   failedSchool,
}: SettingsDialogProps) {
   const needsToken = needsTokenAttention(tokenValidationStatus);
   const { activeTab, direction, selectTab } = useSettingsTab(isOpen, needsToken);
   const attachScrollbar = useOverlayScrollbar();
   const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null);
   const changeTab = useCallback(
      (tab: SettingsTabId) => {
         contentNode?.scrollTo({ top: 0 });
         selectTab(tab);
      },
      [contentNode, selectTab]
   );
   const contentRef = useCallback(
      (element: HTMLDivElement | null) => {
         setContentNode(element);
         attachScrollbar(element);
      },
      [attachScrollbar]
   );
   const [themePickerMode, setThemePickerMode] = useState<ThemeMode | null>(null);
   const { isClosing, close: closeSettings } = usePanelClose(isOpen, () => {
      onTokenDraftChange();
      onClose();
   });
   const tabSwipe = useMemo<SwipeHandlers>(() => {
      const index = SETTINGS_TABS.findIndex((tab) => tab.id === activeTab);
      const neighbour = (direction: SwipeDirection) => SETTINGS_TABS[index + (direction === "next" ? 1 : -1)];
      const follow = (content: HTMLElement, offset: number) => {
         content.style.translate = offset ? `${offset}px 0` : "";
      };
      return {
         drag: (deltaX, content) => follow(content, deltaX * (neighbour(deltaX < 0 ? "next" : "previous") ? 0.35 : 0.12)),
         release: (direction, _velocity, content) => {
            const from = content.style.translate;
            follow(content, 0);
            const tab = direction ? neighbour(direction) : undefined;
            if (tab) {
               changeTab(tab.id);
               return true;
            }
            if (from) springBack(content, from);
            return false;
         },
      };
   }, [activeTab, changeTab]);
   const swipeRegion = useMemo(() => ({ current: contentNode }), [contentNode]);
   useHorizontalSwipe(swipeRegion, isOpen && !isClosing, tabSwipe);

   if (!isOpen && !isClosing) {
      return null;
   }

   return (
      <OverlayPanel
         className="settings-dialog"
         closeLabel="Close settings"
         showCloseButton
         labelledBy="settings-title"
         placement="bottom"
         dockWhenWide
         isClosing={isClosing}
         closeOnSwipeDown
         swipeIgnoreSelector=".settings-dialog__content"
         onClose={closeSettings}
      >
         <header className="overlay-panel__header">
            <h2 id="settings-title">Settings</h2>
         </header>

         <div className="settings-dialog__body">
            <SettingsTabs tabs={SETTINGS_TABS} value={activeTab} attentionTab={needsToken ? "access" : null} onChange={changeTab} />

            <div ref={contentRef} className="settings-dialog__content" data-direction={direction}>
               <SettingsTabPanel id="timetable" activeId={activeTab}>
                  <TimetableSettings
                     onOpenShortcuts={onOpenShortcuts}
                     isSmartDaysReady={isSmartDaysReady}
                     smartGridHours={smartGridHours}
                     smartWeekdays={smartWeekdays}
                  />
               </SettingsTabPanel>

               <SettingsTabPanel id="theme" activeId={activeTab}>
                  <ThemePicker mode={themePickerMode} onModeChange={setThemePickerMode} />
               </SettingsTabPanel>

               {HAS_ALERTS ? (
                  <SettingsTabPanel id="alerts" activeId={activeTab}>
                     <NotificationSettings />
                  </SettingsTabPanel>
               ) : null}

               <SettingsTabPanel id="access" activeId={activeTab}>
                  <RosterAccessSettings
                     onTokenDraftChange={onTokenDraftChange}
                     onSaveToken={onSaveToken}
                     successfulTokenValidationKey={successfulTokenValidationKey}
                     tokenValidationStatus={tokenValidationStatus}
                     failedSchool={failedSchool}
                  />
               </SettingsTabPanel>

               {import.meta.env.VITE_DEV_TOOLS ? (
                  <SettingsTabPanel id="dev" activeId={activeTab}>
                     <DevToolsSettings />
                  </SettingsTabPanel>
               ) : null}
            </div>
         </div>
      </OverlayPanel>
   );
}

function useSettingsTab(isOpen: boolean, needsToken: boolean) {
   const [pickedTab, setPickedTab] = useState<SettingsTabId>("timetable");
   const [visitTab, setVisitTab] = useState<SettingsTabId | null>(null);
   const [direction, setDirection] = useState<"forward" | "back">();
   const [wasOpen, setWasOpen] = useState(false);
   // Decided once per opening, so a token failing mid-visit does not move the user. The detour to Access
   // does not replace their remembered tab.
   if (wasOpen !== isOpen) {
      setWasOpen(isOpen);
      if (isOpen) {
         setVisitTab(needsToken ? "access" : null);
         setDirection(undefined);
      }
   }
   const activeTab = visitTab ?? pickedTab;

   const selectTab = (tab: SettingsTabId) => {
      if (tab === activeTab) return;
      const indexOf = (id: SettingsTabId) => SETTINGS_TABS.findIndex((candidate) => candidate.id === id);
      setDirection(indexOf(tab) > indexOf(activeTab) ? "forward" : "back");
      setPickedTab(tab);
      setVisitTab(null);
   };

   return { activeTab, direction, selectTab };
}
