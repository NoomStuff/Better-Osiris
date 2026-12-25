import { useEffect, useLayoutEffect, useRef } from "react";
import { startAppUpdates } from "../lib/appUpdates";
import { savePageState, type PageState } from "../lib/pageState";

interface UpdatingPage {
   /** An open sheet, a half-typed token: anything a reload would take away. */
   isBusy: boolean;
   getPageState: () => PageState;
}

export function useAppUpdates(page: UpdatingPage) {
   const latest = useRef(page);
   useLayoutEffect(() => {
      latest.current = page;
   });
   useEffect(() => startAppUpdates({ isBusy: () => latest.current.isBusy, save: () => savePageState(latest.current.getPageState()) }), []);
}
