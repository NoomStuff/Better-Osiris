import { useId, type ReactNode } from "react";
import "./SettingsCard.css";

export function SettingsCard({ children }: { children: ReactNode }) {
   return <div className="settings-card">{children}</div>;
}

interface SettingsItemProps {
   title: string;
   detail?: string;
   /** Lets a control describe itself by the detail line. */
   detailId?: string;
   control?: ReactNode;
   children?: ReactNode;
}

export function SettingsItem({ title, detail, detailId, control, children }: SettingsItemProps) {
   const titleId = useId();

   return (
      <section className="settings-item" aria-labelledby={titleId}>
         <div className="settings-item__header">
            <div className="settings-item__copy">
               <h3 id={titleId}>{title}</h3>
               {detail ? <p id={detailId}>{detail}</p> : null}
            </div>
            {control}
         </div>
         {children}
      </section>
   );
}
