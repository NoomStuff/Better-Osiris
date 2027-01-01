interface GrabOptions {
   /** The origin of this app, the only place a token is sent to. */
   app: string;
   /** Matches the hosts of schools. */
   hosts: string;
   /** Matches the path of timetable requests. The token of any other request may not open the timetable. */
   timetable: string;
   /** The path of the page that loads the timetable. */
   page: string;
   hash: string;
   ready: string;
   message: string;
}

/**
 * Runs on the OSIRIS page after a press on the bookmark. It is copied as source text, so it can't use anything outside itself.
 * It gets the site to load the timetable and reads the bearer header of that request, then waits for a second press before the
 * token goes anywhere. OSIRIS loads five weeks at once, so an open Rooster page may not load anything for a while.
 */
export function grabToken(options: GrabOptions) {
   const PANEL_ID = "better-osiris-token";
   const previous = document.getElementById(PANEL_ID);
   previous?.dispatchEvent(new Event("close"));
   previous?.remove();

   // Style properties set from script pass a strict style policy; a style tag or attribute would not.
   const add = (parent: HTMLElement, tag: string, text: string, style: Record<string, string>) => {
      const element = document.createElement(tag);
      element.textContent = text;
      Object.assign(element.style, { font: "600 14px/1.4 system-ui, sans-serif", ...style });
      parent.append(element);
      return element;
   };
   const panel = add(document.body, "div", "", {
      position: "fixed",
      bottom: "96px",
      right: "16px",
      zIndex: "2147483647",
      width: "320px",
      maxWidth: "calc(100vw - 32px)",
      boxSizing: "border-box",
      padding: "16px",
      borderRadius: "14px",
      background: "#1b1c24",
      color: "#f2f2f7",
      boxShadow: "0 8px 30px #0006",
      // Clear of headers and tab bars, and what it does cover still takes clicks.
      pointerEvents: "none",
   });
   panel.id = PANEL_ID;
   const text = add(panel, "div", "Getting your token...", { marginBottom: "12px" });
   text.setAttribute("role", "status");
   const buttons = add(panel, "div", "", { display: "flex", gap: "8px" });
   const addButton = (label: string, isPrimary: boolean, onClick: () => void) => {
      const button = add(buttons, "button", label, {
         flex: isPrimary ? "1" : "none",
         padding: "10px 12px",
         border: "0",
         borderRadius: "9px",
         background: isPrimary ? "#9da9ff" : "#33343f",
         color: isPrimary ? "#14151c" : "#f2f2f7",
         cursor: "pointer",
         pointerEvents: "auto",
      });
      button.addEventListener("click", onClick);
   };

   if (location.origin !== `https://${location.hostname}` || !new RegExp(options.hosts).test(location.hostname)) {
      text.textContent = "This isn't OSIRIS. Open your school's OSIRIS, log in and click me there.";
      addButton("Close", false, () => panel.remove());
      return;
   }

   let isFound = false;
   const cleanups: (() => void)[] = [];
   /** Takes back everything done to the page to find a token. */
   const stopLooking = () => {
      for (const cleanup of cleanups.splice(0)) cleanup();
   };
   let stopSending: () => void = () => undefined;
   const close = () => {
      isFound = true;
      stopLooking();
      stopSending();
      panel.remove();
   };
   panel.addEventListener("close", close);

   const send = (token: string) => {
      stopSending();
      const target = window.open(`${options.app}/${options.hash}`);
      if (!target) {
         text.textContent = "Your browser blocked the new tab. Allow it and try again, or copy the token and paste it there.";
         return;
      }
      text.textContent = "Sending...";
      const onMessage = (event: MessageEvent) => {
         if (event.source !== target || event.origin !== options.app || event.data !== options.ready) return;
         target.postMessage({ type: options.message, token }, options.app);
         close();
      };
      const unanswered = setTimeout(() => (text.textContent = "Better Osiris didn't answer. Copy the token and paste it there."), 10_000);
      stopSending = () => {
         window.removeEventListener("message", onMessage);
         clearTimeout(unanswered);
      };
      window.addEventListener("message", onMessage);
   };
   const copy = (token: string) => {
      // The address in front names the school, which the app reads from any copied request.
      void navigator.clipboard.writeText(`${location.origin} ${JSON.stringify(token)}`).then(
         () => (text.textContent = "Copied. Paste it in Better Osiris."),
         () => (text.textContent = "Your browser blocked copying.")
      );
   };

   const inspect = (view: Window, url: string, value: string | null) => {
      if (isFound || !value || !/^Bearer /i.test(value)) return;
      const { origin, pathname } = new URL(url, view.document.baseURI);
      if (origin !== location.origin || !new RegExp(options.timetable, "i").test(pathname)) return;
      isFound = true;
      // The page is in the middle of its request, and cleaning up may take that page away.
      setTimeout(stopLooking);
      text.textContent = "Got it. Send it to Better Osiris?";
      buttons.replaceChildren();
      addButton("Send", true, () => send(value));
      addButton("Copy", false, () => copy(value));
      addButton("Cancel", false, close);
   };
   const listen = (view: Window & typeof globalThis) => {
      const originalFetch = Reflect.get(view, "fetch");
      const xhr = view.XMLHttpRequest.prototype as unknown as Record<"open" | "setRequestHeader", (...args: string[]) => void>;
      const { open, setRequestHeader } = xhr;
      const urls = new WeakMap<XMLHttpRequest, string>();
      xhr.open = function (this: XMLHttpRequest, ...args) {
         urls.set(this, String(args[1]));
         Reflect.apply(open, this, args);
      };
      xhr.setRequestHeader = function (this: XMLHttpRequest, name = "", value = "") {
         Reflect.apply(setRequestHeader, this, [name, value]);
         if (name.toLowerCase() === "authorization") inspect(view, urls.get(this) ?? "", value);
      };
      view.fetch = (input, init) => {
         const request = input instanceof view.Request ? input : { url: input.toString(), headers: undefined };
         inspect(view, request.url, new Headers(init?.headers ?? request.headers).get("authorization"));
         return originalFetch(input, init);
      };
      return () => {
         view.fetch = originalFetch;
         xhr.open = open;
         xhr.setRequestHeader = setRequestHeader;
      };
   };

   const wait = (ms: number, next: () => void) => {
      const timer = setTimeout(() => {
         if (!isFound) next();
      }, ms);
      cleanups.push(() => clearTimeout(timer));
   };
   const isOnTimetable = () => location.pathname.toLowerCase().startsWith(options.page);
   const askUser = () => {
      text.textContent = isOnTimetable()
         ? "Almost. Keep going to the next week until I have it, five times at most."
         : "Almost. Click Rooster. If nothing happens, keep going to the next week.";
   };
   let hasRevisited = false;
   /** Leaves the timetable and comes back within the page that is already open. */
   const revisit = () => {
      if (hasRevisited || isFound) return;
      hasRevisited = true;
      const start = location.href;
      const visit = (address: string) => {
         history.replaceState(history.state, "", address);
         dispatchEvent(new PopStateEvent("popstate", { state: history.state as unknown }));
      };
      const goBack = () => {
         if (location.href !== start) visit(start);
      };
      cleanups.push(goBack);
      if (isOnTimetable()) visit("/home");
      wait(500, () => {
         visit(options.page);
         wait(2_500, () => {
            cleanups.splice(cleanups.indexOf(goBack), 1);
            goBack();
            askUser();
         });
      });
   };
   /** Opens the timetable in a second, invisible copy of the site. */
   const openCopy = () => {
      const frame = add(document.body, "iframe", "", {
         position: "fixed",
         inset: "0",
         width: "100%",
         height: "100%",
         border: "0",
         // A frame that isn't drawn at all may get no animation frames, which the site could be waiting for.
         opacity: "0",
         pointerEvents: "none",
      }) as HTMLIFrameElement;
      frame.inert = true;
      // Without allow-top-navigation, the copy can't send the whole tab elsewhere.
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
      frame.src = options.page;
      let known: unknown;
      // The frame can get a new window while it loads, and again after a detour past a login.
      const look = () => {
         const view = frame.contentDocument && (frame.contentWindow as (Window & typeof globalThis) | null);
         if (!view) {
            // The site refuses to be framed, or wants a login from another site first.
            clearInterval(timer);
            frame.remove();
            revisit();
         } else if (view.XMLHttpRequest.prototype !== known) {
            known = view.XMLHttpRequest.prototype;
            listen(view);
         }
      };
      const timer = setInterval(look);
      look();
      // The empty page makes way for the real one right after this, mostly before any script of the real one runs.
      frame.contentWindow?.addEventListener("pagehide", () => setTimeout(look));
      cleanups.push(() => {
         clearInterval(timer);
         frame.remove();
      });
   };

   cleanups.push(listen(window));
   addButton("Cancel", false, close);
   openCopy();
   // A slow copy stays open, so it can still be the first to succeed.
   wait(5_000, revisit);
}
