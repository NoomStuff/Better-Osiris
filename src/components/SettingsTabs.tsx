import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import "./SettingsTabs.css";

export interface SettingsTab<T extends string> {
   id: T;
   label: string;
   icon: string;
}

interface SettingsTabsProps<T extends string> {
   tabs: readonly SettingsTab<T>[];
   value: T;
   attentionTab: T | null;
   onChange: (value: T) => void;
}

type SettingsTabsStyle = CSSProperties & {
   "--tab-count": number;
   "--tab-index": number;
};

export function SettingsTabs<T extends string>({ tabs, value, attentionTab, onChange }: SettingsTabsProps<T>) {
   const selectedIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.id === value)
   );
   const style: SettingsTabsStyle = { "--tab-count": tabs.length, "--tab-index": selectedIndex };

   const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const nextIndex = getNextTabIndex(event.key, selectedIndex, tabs.length);
      const next = nextIndex === null ? undefined : tabs[nextIndex];
      if (!next) return;

      event.preventDefault();
      event.stopPropagation();
      onChange(next.id);
      event.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${CSS.escape(next.id)}"]`)?.focus();
   };

   return (
      <div className="settings-tabs" role="tablist" aria-label="Settings categories" style={style} onKeyDown={handleKeyDown}>
         {tabs.map((tab) => (
            <button
               key={tab.id}
               id={`settings-tab-${tab.id}`}
               className="pressable settings-tabs__tab"
               type="button"
               role="tab"
               data-tab={tab.id}
               aria-selected={tab.id === value}
               aria-controls={`settings-panel-${tab.id}`}
               tabIndex={tab.id === value ? 0 : -1}
               onClick={() => onChange(tab.id)}
            >
               <i className={tab.icon} aria-hidden="true" />
               <span>{tab.label}</span>
               {tab.id === attentionTab ? <span className="settings-tabs__alert" role="img" aria-label="Needs attention" /> : null}
            </button>
         ))}
      </div>
   );
}

/** Stays mounted while hidden, so a half-typed token survives a look at another tab. */
export function SettingsTabPanel({ id, activeId, children }: { id: string; activeId: string; children: ReactNode }) {
   return (
      <div id={`settings-panel-${id}`} className="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${id}`} hidden={id !== activeId}>
         {children}
      </div>
   );
}

function getNextTabIndex(key: string, currentIndex: number, tabCount: number) {
   if (key === "Home") return 0;
   if (key === "End") return tabCount - 1;
   if (key === "ArrowDown" || key === "ArrowRight") return (currentIndex + 1) % tabCount;
   if (key === "ArrowUp" || key === "ArrowLeft") return (currentIndex - 1 + tabCount) % tabCount;
   return null;
}
