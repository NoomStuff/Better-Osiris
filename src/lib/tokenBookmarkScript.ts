interface GrabOptions {
   /** The origin of this app, the only place a token is sent to. */
   app: string;
   /** Matches the hosts of schools. */
   hosts: string;
   /** Matches the path of timetable requests. The token of any other request may not open the timetable. */
   timetable: string;
   hash: string;
   ready: string;
   message: string;
}

/**
 * Runs on the OSIRIS page after a press on the bookmark. It is copied as source text, so it can't use anything outside itself.
 * It reads the bearer header of the page's next timetable request, then waits for a second press before the token goes anywhere.
 */
export function grabToken(options: GrabOptions) {
   const PANEL_ID = "better-osiris-token";
   document.getElementById(PANEL_ID)?.remove();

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
   // On the Rooster page already, clicking Rooster may load nothing.
   const instruction = /\/rooster\b/i.test(location.pathname + location.hash) ? "Now go to another week." : "Now click Rooster.";
   const text = add(panel, "div", instruction, { marginBottom: "12px" });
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

   const originalFetch = Reflect.get(window, "fetch");
   const xhr = XMLHttpRequest.prototype as unknown as Record<"open" | "setRequestHeader", (...args: string[]) => void>;
   const { open, setRequestHeader } = xhr;
   const urls = new WeakMap<XMLHttpRequest, string>();
   let isListening = true;
   const stopListening = () => {
      if (!isListening) return;
      isListening = false;
      window.fetch = originalFetch;
      xhr.open = open;
      xhr.setRequestHeader = setRequestHeader;
   };
   let stopSending: () => void = () => undefined;
   const close = () => {
      stopListening();
      stopSending();
      panel.remove();
   };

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

   const inspect = (url: string, name: string, value: string | null) => {
      if (!isListening || name.toLowerCase() !== "authorization" || !value || !/^Bearer /i.test(value)) return;
      const { origin, pathname } = new URL(url, location.href);
      if (origin !== location.origin || !new RegExp(options.timetable, "i").test(pathname)) return;
      stopListening();
      text.textContent = "Got it. Send it to Better Osiris?";
      buttons.replaceChildren();
      addButton("Send", true, () => send(value));
      addButton("Copy", false, () => copy(value));
      addButton("Cancel", false, close);
   };
   xhr.open = function (this: XMLHttpRequest, ...args) {
      urls.set(this, String(args[1]));
      Reflect.apply(open, this, args);
   };
   xhr.setRequestHeader = function (this: XMLHttpRequest, name = "", value = "") {
      Reflect.apply(setRequestHeader, this, [name, value]);
      inspect(urls.get(this) ?? "", name, value);
   };
   window.fetch = (input, init) => {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      inspect(input instanceof Request ? input.url : input.toString(), "authorization", headers.get("authorization"));
      return originalFetch(input, init);
   };
   addButton("Cancel", false, close);
}
