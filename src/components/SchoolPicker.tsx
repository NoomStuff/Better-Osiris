import { useEffect, useId, useRef } from "react";
import { getSchoolName, readHost } from "../../shared/school";
import type { SchoolChoice } from "../hooks/useSchoolChoice";
import { getSchoolLink } from "../hooks/useSchoolLink";
import { notifyError, notifySuccess } from "../lib/notyf";
import { Button } from "./Button";
import { TextField } from "./TextField";
import "./SchoolPicker.css";

interface SchoolButtonProps {
   school: string | null;
   isOpen: boolean;
   disabled: boolean;
   onToggle: () => void;
}

export function SchoolButton({ school, isOpen, disabled, onToggle }: SchoolButtonProps) {
   const name = school ? getSchoolName(school) : "Pick your school";
   return (
      <Button className="school-button" size="compact" aria-label={`School: ${name}`} aria-expanded={isOpen} disabled={disabled} onClick={onToggle}>
         <i className="fa-solid fa-school" aria-hidden="true" />
         <span>{name}</span>
      </Button>
   );
}

function getHint({ school, text }: SchoolChoice) {
   if (school) return school;
   const host = readHost(text);
   return host ? `${host} isn't supported.` : "Type what comes before .osiris-student.nl, or paste any OSIRIS link.";
}

interface SchoolFieldProps {
   choice: SchoolChoice;
   disabled: boolean;
   canShare: boolean;
   onEdit: () => void;
}

export function SchoolField({ choice, disabled, canShare, onEdit }: SchoolFieldProps) {
   const inputRef = useRef<HTMLInputElement>(null);
   const inputId = useId();
   const hintId = useId();
   const { school, text, change } = choice;
   useEffect(() => inputRef.current?.select(), []);

   const copyLink = async () => {
      if (!school) return;
      try {
         await navigator.clipboard.writeText(getSchoolLink(school));
         notifySuccess("Link copied.");
      } catch (error) {
         notifyError(null, "Couldn't copy the link.", true, error);
      }
   };

   return (
      <div className="school-field">
         <div className="token-form__label">
            <label htmlFor={inputId}>School</label>
            {canShare && school ? (
               <button type="button" className="link" onClick={() => void copyLink()}>
                  Copy link for a friend
               </button>
            ) : null}
         </div>
         <TextField
            ref={inputRef}
            id={inputId}
            value={text}
            placeholder="mborijnland"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={disabled}
            aria-describedby={hintId}
            aria-invalid={school === null}
            onChange={(event) => {
               change(event.target.value);
               onEdit();
            }}
         />
         <p id={hintId} role="status">
            {getHint(choice)}
         </p>
      </div>
   );
}
