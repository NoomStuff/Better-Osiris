import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { useOsirisTokenSettings } from "../hooks/useOsirisTokenSettings";
import { clearSessionToken } from "../lib/sessionStore";
import { notifyError, notifySuccess } from "../lib/notyf";
import { OSIRIS_BEARER_TOKEN_HELP_URL, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { SettingsCard, SettingsItem } from "./SettingsCard";
import { TextField } from "./TextField";
import "./RosterAccessSettings.css";

const TOKEN_DETAILS: Record<OsirisTokenValidationStatus, string> = {
   ready: "Your token is saved.",
   required: "Add a token to see your timetable.",
   checking: "Checking your token.",
   rejected: "This token doesn't work. Paste a new one.",
   expired: "Your token probably expired. Paste a new one.",
   unclear: "OSIRIS is down or your token expired.",
   unavailable: "Your token is saved. Your timetable loads once OSIRIS is back.",
   "osiris-down": "OSIRIS is down, so your token wasn't saved. Try again later.",
   "save-unavailable": "Couldn't save your token. Try again in a moment.",
};

interface RosterAccessSettingsProps {
   onTokenDraftChange: () => void;
   onSaveToken: (token: string) => Promise<void>;
   successfulTokenValidationKey: number | null;
   tokenValidationStatus: OsirisTokenValidationStatus;
}

export function RosterAccessSettings({ onTokenDraftChange, onSaveToken, successfulTokenValidationKey, tokenValidationStatus }: RosterAccessSettingsProps) {
   const { isMutating: isTokenLoading, settings: tokenSettings } = useOsirisTokenSettings();
   const [token, setToken] = useState("");
   const [isRemoveConfirmOpen, setIsRemoveConfirmOpen] = useState(false);

   const hasCustomToken = tokenSettings?.hasCustomToken === true;
   const isCheckingToken = isTokenLoading || tokenValidationStatus === "checking";
   const canSaveToken = token.trim().length > 0 && !isCheckingToken;
   useEffect(() => {
      if (successfulTokenValidationKey === null) {
         return;
      }

      const resetTimerId = window.setTimeout(() => setToken(""), 0);
      return () => window.clearTimeout(resetTimerId);
   }, [successfulTokenValidationKey]);

   const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (canSaveToken) await onSaveToken(token.trim());
   };

   const handleClear = useCallback(async () => {
      try {
         await clearSessionToken();
         setIsRemoveConfirmOpen(false);
         notifySuccess("Bearer token removed.");
      } catch (requestError) {
         notifyError("Couldn't remove your bearer token.", undefined, true, requestError);
      }
   }, []);

   const closeRemoveConfirm = useCallback(() => setIsRemoveConfirmOpen(false), []);
   const confirmClear = useCallback(() => void handleClear(), [handleClear]);

   return (
      <>
         <SettingsCard>
            <SettingsItem title="OSIRIS access" detail={TOKEN_DETAILS[tokenValidationStatus]}>
               <form className="token-form" onSubmit={(event) => void handleSubmit(event)}>
                  <label className="token-form__field">
                     <span className="token-form__label">
                        <span>Bearer token</span>
                        <a className="link" href={OSIRIS_BEARER_TOKEN_HELP_URL} target="_blank" rel="noreferrer">
                           How to get one
                        </a>
                     </span>
                     <TextField
                        type="password"
                        value={token}
                        placeholder={hasCustomToken ? "Paste a new token" : "Bearer XXXXXXXXXXXXXXXXXXXXXXXXXXX"}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={isCheckingToken}
                        onChange={(event) => {
                           setToken(event.target.value);
                           onTokenDraftChange();
                        }}
                     />
                  </label>

                  <div className="token-form__actions">
                     <Button variant="primary" type="submit" disabled={!canSaveToken}>
                        {isCheckingToken ? "Checking..." : "Save"}
                     </Button>
                     <Button
                        variant="danger"
                        disabled={isCheckingToken || !hasCustomToken}
                        onClick={(event) => {
                           event.currentTarget.focus({ preventScroll: true });
                           setIsRemoveConfirmOpen(true);
                        }}
                     >
                        Remove
                     </Button>
                  </div>
               </form>
            </SettingsItem>
         </SettingsCard>

         <ConfirmDialog
            isOpen={isRemoveConfirmOpen}
            title="Remove bearer token?"
            detail="Your timetable stays hidden until you add a new one."
            confirmLabel="Remove token"
            variant="danger"
            isConfirming={isTokenLoading}
            onCancel={closeRemoveConfirm}
            onConfirm={confirmClear}
         />
      </>
   );
}
