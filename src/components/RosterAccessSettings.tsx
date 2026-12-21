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
   const hasBearerToken = tokenSettings?.hasBearerToken === true;
   const isCheckingToken = isTokenLoading || tokenValidationStatus === "checking";
   const canSaveToken = token.trim().length > 0 && !isCheckingToken;
   const tokenAccessDetail =
      tokenValidationStatus === "checking"
         ? "Checking whether OSIRIS accepts this token."
         : tokenValidationStatus === "expired"
           ? "OSIRIS rejected your saved token. It likely expired, so paste a fresh one."
           : tokenValidationStatus === "rejected"
             ? "OSIRIS rejected this token. Paste a fresh one and try again."
             : tokenValidationStatus === "save-unavailable"
               ? "The server didn't save your token. Try again with the same one."
               : tokenValidationStatus === "unavailable"
                 ? "OSIRIS is unavailable right now. Your timetable loads once it's back."
                 : hasCustomToken || hasBearerToken
                   ? "Your timetable loads with your saved bearer token."
                   : "Add a bearer token to load your timetable.";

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
         notifyError(requestError, "Couldn't remove your bearer token.");
      }
   }, []);

   const closeRemoveConfirm = useCallback(() => setIsRemoveConfirmOpen(false), []);
   const confirmClear = useCallback(() => void handleClear(), [handleClear]);

   return (
      <>
         <SettingsCard>
            <SettingsItem title="OSIRIS access" detail={tokenAccessDetail}>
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
                        placeholder={hasCustomToken ? "Paste a new token to replace it" : "Bearer XXXXXXXXXXXXXXXXXXXXXXXXXXX"}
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
                        {isCheckingToken ? "Verifying..." : "Save"}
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
