import { useCallback, useState, type CSSProperties } from "react";
import { usePreferences } from "../hooks/preferences";
import { iconMotion } from "../lib/iconMotion";
import { THEMES_BY_MODE, type ThemeMode } from "../styles/themes/registry";
import { ActionSelector, type ActionOption } from "./ActionGroup";
import { SettingsCard, SettingsItem } from "./SettingsCard";
import "./ThemePicker.css";

const THEME_MODE_OPTIONS: readonly ActionOption<ThemeMode>[] = [
   { id: "dark", label: "Dark", tooltip: "Browse dark themes" },
   { id: "light", label: "Light", tooltip: "Browse light themes" },
];

interface ThemePickerProps {
   mode: ThemeMode | null;
   onModeChange: (mode: ThemeMode) => void;
}

export function ThemePicker({ mode, onModeChange }: ThemePickerProps) {
   const { theme, setTheme } = usePreferences();
   const themeMode = mode ?? (THEMES_BY_MODE.light.some((option) => option.id === theme) ? "light" : "dark");
   const [animateThemePicker, setAnimateThemePicker] = useState(false);
   const visibleThemes = THEMES_BY_MODE[themeMode];

   const changeThemeMode = useCallback(
      (nextMode: ThemeMode) => {
         if (nextMode === themeMode) {
            return;
         }

         setAnimateThemePicker(true);
         onModeChange(nextMode);
      },
      [onModeChange, themeMode]
   );

   return (
      <SettingsCard>
         <SettingsItem title="Theme" control={<ActionSelector label="Theme modes" options={THEME_MODE_OPTIONS} value={themeMode} onChange={changeThemeMode} />}>
            <div
               key={themeMode}
               className={`theme-picker${animateThemePicker ? " theme-picker--animate" : ""}`}
               role="group"
               aria-label="Color theme"
               onAnimationEnd={(event) => {
                  // Done once the last tile lands. Left on, showing this tab again would replay the entrance.
                  if (event.target === event.currentTarget.lastElementChild) setAnimateThemePicker(false);
               }}
            >
               {visibleThemes.map((themeOption, index) => {
                  const isActive = theme === themeOption.id;

                  return (
                     <button
                        {...iconMotion}
                        type="button"
                        key={themeOption.id}
                        className="theme-picker__option"
                        title={themeOption.label}
                        aria-pressed={isActive}
                        data-active={isActive}
                        data-theme-motion={themeOption.motion}
                        style={{ "--theme-index": index } as CSSProperties}
                        onClick={() => setTheme(themeOption.id)}
                     >
                        <span className="theme-picker__surface">
                           <span className="theme-picker__swatch" data-theme={themeOption.id}>
                              <i className={themeOption.icon} aria-hidden="true" />
                           </span>
                           <span className="theme-picker__label">{themeOption.label}</span>
                        </span>
                     </button>
                  );
               })}
            </div>
         </SettingsItem>
      </SettingsCard>
   );
}
