import type { ComponentProps } from "react";
import { formatAccess, readAccess } from "../lib/readAccess";
import { getSessionSnapshot } from "../lib/sessionStore";
import { TextField } from "./TextField";

interface TokenFieldProps extends Omit<ComponentProps<typeof TextField>, "type" | "onChange" | "onPaste" | "onSubmit"> {
   onChange: (text: string) => void;
   /** Pasting a token or a whole request needs no button after it. */
   onSubmit: (text: string) => void;
}

export function TokenField({ onChange, onSubmit, ...props }: TokenFieldProps) {
   return (
      <TextField
         {...props}
         type="password"
         autoComplete="off"
         spellCheck={false}
         onChange={(event) => onChange(event.target.value)}
         onPaste={(event) => {
            const text = event.clipboardData.getData("text");
            const reading = readAccess(text, getSessionSnapshot().settings?.ownHosts ?? []);
            if (reading.kind === "none") return;
            event.preventDefault();
            // A failed token stays in the field, without the session cookies and everything else a request holds.
            if (reading.kind === "access") onChange(formatAccess(reading));
            onSubmit(text);
         }}
      />
   );
}
