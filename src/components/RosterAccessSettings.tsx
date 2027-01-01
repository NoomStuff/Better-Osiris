import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { getSchoolName } from "../../shared/school";
import { useOsirisTokenSettings } from "../hooks/useOsirisTokenSettings";
import { useSchoolChoice } from "../hooks/useSchoolChoice";
import { readClipboard } from "../lib/clipboard";
import { clearSessionToken } from "../lib/sessionStore";
import { notifyError, notifySuccess } from "../lib/notyf";
import { getSchoolProblem, needsOtherToken, OSIRIS_BEARER_TOKEN_HELP_URL, TOKEN_DETAILS, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { HandoverPanel } from "./HandoverPanel";
import { SchoolButton, SchoolField } from "./SchoolPicker";
import { SettingsCard, SettingsItem } from "./SettingsCard";
import { TokenField } from "./TokenField";
import "./RosterAccessSettings.css";

interface RosterAccessSettingsProps {
   onTokenDraftChange: () => void;
   onSaveToken: (text: string, school: string | null) => Promise<unknown>;
   successfulTokenValidationKey: number | null;
   tokenValidationStatus: OsirisTokenValidationStatus;
   failedSchool: string | null;
}

export function RosterAccessSettings({
   onTokenDraftChange,
   onSaveToken,
   successfulTokenValidationKey,
   tokenValidationStatus,
   failedSchool,
}: RosterAccessSettingsProps) {
   const { isMutating: isTokenLoading, settings: tokenSettings } = useOsirisTokenSettings();
   const [token, setToken] = useState("");
   const tokenRef = useRef<HTMLInputElement>(null);
   const choice = useSchoolChoice();
   const [isSchoolOpen, setIsSchoolOpen] = useState(false);
   const [isHandoverOpen, setIsHandoverOpen] = useState(false);
   const [isRemoveConfirmOpen, setIsRemoveConfirmOpen] = useState(false);

   const hasCustomToken = tokenSettings?.hasCustomToken === true;
   const isCheckingToken = isTokenLoading || tokenValidationStatus === "checking";
   const canSaveToken = token.trim().length > 0 && !isCheckingToken;
   // The button takes the next token.
   const isDraftRejected = failedSchool !== null && needsOtherToken(tokenValidationStatus);
   const schoolName = failedSchool ?? (choice.school ? getSchoolName(choice.school) : "");
   const detail =
      getSchoolProblem(tokenValidationStatus, schoolName, choice.isDefault) ??
      (choice.isSwitching && tokenValidationStatus === "ready" ? `Paste a token from ${schoolName} to switch schools.` : TOKEN_DETAILS[tokenValidationStatus]);

   useEffect(() => {
      if (successfulTokenValidationKey === null) {
         return;
      }

      const resetTimerId = window.setTimeout(() => {
         setToken("");
         setIsSchoolOpen(false);
      }, 0);
      return () => window.clearTimeout(resetTimerId);
   }, [successfulTokenValidationKey]);

   const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (canSaveToken) await onSaveToken(token, choice.school);
   };

   const changeToken = (text: string) => {
      setToken(text);
      onTokenDraftChange();
   };

   const paste = async () => {
      const text = await readClipboard();
      if (text === null) tokenRef.current?.focus();
      else await onSaveToken(text, choice.school);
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

   const closeHandover = useCallback(() => setIsHandoverOpen(false), []);
   const closeRemoveConfirm = useCallback(() => setIsRemoveConfirmOpen(false), []);
   const confirmClear = useCallback(() => void handleClear(), [handleClear]);

   return (
      <>
         <SettingsCard>
            <SettingsItem
               title="OSIRIS access"
               detail={detail}
               control={
                  <SchoolButton
                     school={choice.school}
                     isOpen={isSchoolOpen}
                     disabled={isCheckingToken}
                     onToggle={() => setIsSchoolOpen((wasOpen) => !wasOpen)}
                  />
               }
            >
               <form className="token-form" onSubmit={(event) => void handleSubmit(event)}>
                  {isSchoolOpen ? <SchoolField choice={choice} disabled={isCheckingToken} canShare onEdit={onTokenDraftChange} /> : null}
                  <label className="token-form__field">
                     <span className="token-form__label">
                        <span>Bearer token</span>
                        <a className="link" href={OSIRIS_BEARER_TOKEN_HELP_URL} target="_blank" rel="noreferrer">
                           How to get one
                        </a>
                     </span>
                     <TokenField
                        ref={tokenRef}
                        value={token}
                        placeholder={hasCustomToken ? "Paste a new token" : "Bearer XXXXXXXXXXXXXXXXXXXXXXXXXXX"}
                        disabled={isCheckingToken}
                        onChange={changeToken}
                        onSubmit={(text) => void onSaveToken(text, choice.school)}
                     />
                  </label>

                  <div className="token-form__actions">
                     {(token.trim() && !isDraftRejected) || isCheckingToken ? (
                        <Button variant="primary" type="submit" disabled={!canSaveToken}>
                           {isCheckingToken ? "Checking..." : "Save"}
                        </Button>
                     ) : (
                        <Button variant="primary" onClick={() => void paste()}>
                           Paste token
                        </Button>
                     )}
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
            {hasCustomToken ? (
               <SettingsItem
                  title="Your other devices"
                  detail="Open your timetable on your phone or another laptop."
                  control={<Button onClick={() => setIsHandoverOpen(true)}>Add a device</Button>}
               />
            ) : null}
         </SettingsCard>
         {isHandoverOpen ? <HandoverPanel onClose={closeHandover} /> : null}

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
