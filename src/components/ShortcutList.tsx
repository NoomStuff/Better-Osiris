import { usePanelClose } from "../hooks/usePanelClose";
import { APP_SHORTCUTS } from "../lib/appShortcuts";
import { OverlayPanel } from "./OverlayPanel";
import "./ShortcutList.css";

const SHORTCUT_GROUPS: readonly { title: string; shortcuts: readonly (readonly [action: string, keys: string])[] }[] = [
   {
      title: "Weeks",
      shortcuts: [
         ["Previous or next week", `${APP_SHORTCUTS.previousWeek.label} / ${APP_SHORTCUTS.nextWeek.label}`],
         ["Five weeks at a time", "Shift + Left / Right"],
         ["That many weeks ahead", "1 - 9"],
         ["Back to the default week", APP_SHORTCUTS.currentWeek.label],
         ["Weeks and search", APP_SHORTCUTS.weeksAhead.label],
      ],
   },
   {
      title: "View",
      shortcuts: [
         ["Agenda", APP_SHORTCUTS.agendaView.label],
         ["Grid", APP_SHORTCUTS.gridView.label],
         ["Expand or collapse the agenda", "Ctrl + 1 / 2"],
         ["Zoom the grid", "Ctrl + 1 / 2 / 3"],
      ],
   },
   {
      title: "App",
      shortcuts: [
         ["Settings", APP_SHORTCUTS.settings.label],
         ["This list", APP_SHORTCUTS.shortcuts.label],
         ["Close a panel", "Esc"],
      ],
   },
];

export function ShortcutList({ onClose }: { onClose: () => void }) {
   const { isClosing, close } = usePanelClose(true, onClose);
   return (
      <OverlayPanel
         className="shortcut-list"
         closeLabel="Close shortcuts"
         showCloseButton
         dockWhenWide
         labelledBy="shortcuts-title"
         isClosing={isClosing}
         onClose={close}
      >
         <header className="overlay-panel__header">
            <h2 id="shortcuts-title">Keyboard shortcuts</h2>
         </header>
         <div className="shortcut-list__groups">
            {SHORTCUT_GROUPS.map((group) => (
               <section key={group.title}>
                  <h3>{group.title}</h3>
                  <dl>
                     {group.shortcuts.map(([action, keys]) => (
                        <div key={action}>
                           <dt>{action}</dt>
                           <dd>
                              {keys
                                 .split(/( \/ | \+ | - )/)
                                 .map((part, index) => (index % 2 ? <span key={index}>{part.trim()}</span> : <kbd key={index}>{part}</kbd>))}
                           </dd>
                        </div>
                     ))}
                  </dl>
               </section>
            ))}
         </div>
      </OverlayPanel>
   );
}
