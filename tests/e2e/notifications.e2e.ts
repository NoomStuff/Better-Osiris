import { expect, test, createRosterBatch, installFixedClock, mockAppApis, openSettings, routeWeeks } from "../support/app";

test("class change notifications are an explicit saved preference", async ({ page }) => {
   await page.addInitScript(() => {
      Object.defineProperty(window, "Notification", {
         configurable: true,
         value: {
            permission: "granted",
            requestPermission: () => Promise.resolve("granted"),
         },
      });
   });
   await page.goto("/");
   await openSettings(page, "Alerts");

   const toggle = page.getByRole("switch", { name: "Notify me about class changes" });
   await expect(toggle).toHaveAttribute("aria-checked", "false");
   await toggle.click();
   await expect(toggle).toHaveAttribute("aria-checked", "true");
   await expect.poll(() => page.evaluate(() => window.localStorage.getItem("roster-class-notifications"))).toBe("true");

   await toggle.click();
   await expect(toggle).toHaveAttribute("aria-checked", "false");
   await expect.poll(() => page.evaluate(() => window.localStorage.getItem("roster-class-notifications"))).toBe("false");
});

test("notification delivery uses a worker and deduplicates a change across tabs", async ({ page, context }) => {
   const deliveries: string[] = [];
   await context.exposeBinding("recordDelivery", (_source, body: string) => {
      deliveries.push(body);
   });
   await context.addInitScript(() => {
      function MobileNotification() {
         throw new TypeError("Use a service worker");
      }
      Object.defineProperty(MobileNotification, "permission", { value: "granted" });
      Object.defineProperty(window, "Notification", { value: MobileNotification });
      Object.defineProperty(navigator, "serviceWorker", {
         value: {
            register: () => Promise.resolve({}),
            ready: Promise.resolve({
               showNotification: (_title: string, options: { body: string }) =>
                  (window as unknown as { recordDelivery: (body: string) => Promise<void> }).recordDelivery(options.body),
            }),
         },
      });
      localStorage.setItem("roster-class-notifications", "true");
   });
   let changed = false;
   let firstEnded = false;
   const second = await context.newPage();
   await installFixedClock(second);
   await mockAppApis(second);
   for (const tab of [page, second]) {
      await routeWeeks(tab, (offset, limit) => {
         const batch = createRosterBatch(offset, limit);
         const first = batch.weeks[0]?.classes[0];
         if (changed && first) first.room = "NEW_ROOM";
         if (firstEnded && first) {
            first.status = "cancelled";
            const next = batch.weeks[0]?.classes[1];
            if (next) next.room = "LATEST_ROOM";
         }
         return batch;
      });
      await tab.goto("/");
      await expect(tab.locator(".grid-class").first()).toBeVisible();
   }
   changed = true;
   await Promise.all([page, second].map((tab) => tab.evaluate(() => window.dispatchEvent(new Event("online")))));
   for (const tab of [page, second]) await expect(tab.locator(".grid-class.status-changed")).toHaveCount(1);
   await expect.poll(() => deliveries).toEqual(["SOURCE_TITLE_0_1 changed: SOURCE_ROOM → NEW_ROOM"]);
   firstEnded = true;
   for (const tab of [page, second]) {
      await tab.evaluate(() => {
         (Date as DateConstructor & { setTestTime: (iso: string) => void }).setTestTime("2026-06-16T10:30:00+02:00");
      });
   }
   await Promise.all([page, second].map((tab) => tab.evaluate(() => window.dispatchEvent(new Event("online")))));
   for (const tab of [page, second]) await expect(tab.locator(".grid-class.status-cancelled")).toHaveCount(1);
   await expect.poll(() => deliveries).toEqual(["SOURCE_TITLE_0_1 changed: SOURCE_ROOM → NEW_ROOM", "SOURCE_TITLE_0_2 changed: SOURCE_ROOM → LATEST_ROOM"]);
   await second.close();
});

test("reminder number field supports editing, cancellation, bounds and persistence", async ({ page }) => {
   await page.goto("/");
   await openSettings(page, "Alerts");
   const field = page.getByRole("group", { name: "Minutes before class", exact: true });
   await expect(field.getByRole("button", { name: "Minutes before class: 5 min", exact: true })).toBeVisible();
   await field.getByRole("button", { name: "Increase Minutes before class", exact: true }).click();
   await field.getByRole("button", { name: "Minutes before class: 6 min", exact: true }).click();
   await field.getByRole("textbox").fill("99");
   await field.getByRole("textbox").press("Enter");
   await expect(field.getByRole("button", { name: "Minutes before class: 60 min", exact: true })).toBeFocused();
   await expect(field.getByRole("button", { name: "Increase Minutes before class", exact: true })).toBeDisabled();
   await field.getByRole("button", { name: "Minutes before class: 60 min", exact: true }).click();
   await field.getByRole("textbox").fill("12");
   await field.getByRole("textbox").press("Escape");
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
   await expect(field.getByRole("button", { name: "Minutes before class: 60 min", exact: true })).toBeFocused();
   await page.reload();
   await openSettings(page, "Alerts");
   await expect(field.getByRole("button", { name: "Minutes before class: 60 min", exact: true })).toBeVisible();
});

test("constructor reminders deliver once independently of change alerts when worker delivery is unavailable", async ({ page }) => {
   await page.addInitScript(() => {
      localStorage.setItem("test-clock", "2026-06-16T10:55:00+02:00");
      localStorage.setItem("roster-class-reminders", "true");
      class MockNotification {
         readonly title: string;
         readonly tag: string;
         readonly data: unknown;
         close() {
            /* Nothing is displayed by this test double. */
         }
         static permission = "granted";
         constructor(title: string, options: NotificationOptions) {
            this.title = title;
            this.tag = options.tag ?? "";
            this.data = options.data as unknown;
            const messages = JSON.parse(localStorage.getItem("test-reminder-messages") ?? "[]") as string[];
            messages.push(options.body ?? "");
            localStorage.setItem("test-reminder-messages", JSON.stringify(messages));
         }
      }
      Object.defineProperty(window, "Notification", { configurable: true, value: MockNotification });
      Object.defineProperty(navigator, "serviceWorker", {
         configurable: true,
         value: {
            register: () => Promise.reject(new Error("Worker notifications unavailable")),
            getRegistration: () => Promise.resolve(undefined),
         },
      });
   });
   await page.goto("/");
   const messages = () => page.evaluate(() => JSON.parse(localStorage.getItem("test-reminder-messages") ?? "[]") as string[]);
   await expect.poll(messages).toEqual(["SOURCE_TITLE_0_2 is starting in 5 minutes in room SOURCE_ROOM"]);
   await page.getByRole("button", { name: "Next week" }).click();
   await openSettings(page, "Alerts");
   await expect(page.getByRole("switch", { name: "Notify me before class starts" })).toHaveAttribute("aria-checked", "true");
   await expect(page.getByRole("switch", { name: "Notify me about class changes" })).toHaveAttribute("aria-checked", "false");
   await page.reload();
   await expect(page.locator(".grid-shell")).toBeVisible();
   await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
   await expect.poll(messages).toHaveLength(1);
});

test("worker reminders replace earlier reminders, expire on resume and clear when disabled", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      for (const week of batch.weeks) {
         const first = week.classes[0];
         if (first) first.end = first.end.replace("10:30", "11:00");
      }
      return batch;
   });
   await page.addInitScript(() => {
      localStorage.setItem("test-clock", "2026-06-16T08:55:00+02:00");
      localStorage.setItem("roster-class-reminders", "true");
      Object.defineProperty(window, "Notification", { value: { permission: "granted" } });
      const active: { tag: string; data: unknown; close: () => void }[] = [];
      const registration = {
         showNotification: (_title: string, options: NotificationOptions) => {
            const notification = {
               tag: options.tag ?? "",
               data: options.data as unknown,
               close: () => {
                  const index = active.indexOf(notification);
                  if (index !== -1) active.splice(index, 1);
                  localStorage.setItem("test-active-notifications", String(active.length));
               },
            };
            localStorage.setItem("test-latest-reminder", options.body ?? "");
            active.push(notification);
            localStorage.setItem("test-active-notifications", String(active.length));
            return Promise.resolve();
         },
         getNotifications: () => Promise.resolve([...active]),
      };
      Object.defineProperty(navigator, "serviceWorker", {
         value: {
            register: () => Promise.resolve(registration),
            ready: Promise.resolve(registration),
            getRegistration: () => Promise.resolve(registration),
         },
      });
   });
   await page.goto("/");
   const count = () => page.evaluate(() => localStorage.getItem("test-active-notifications"));
   await expect.poll(count).toBe("1");
   await expect.poll(() => page.evaluate(() => localStorage.getItem("test-latest-reminder"))).toContain("SOURCE_TITLE_0_1");
   await page.evaluate(() => {
      Date.now = () => Date.parse("2026-06-16T10:55:00+02:00");
      document.dispatchEvent(new Event("visibilitychange"));
   });
   await expect.poll(() => page.evaluate(() => localStorage.getItem("test-latest-reminder"))).toContain("SOURCE_TITLE_0_2");
   await expect.poll(count).toBe("1");
   await page.evaluate(() => {
      Date.now = () => Date.parse("2026-06-16T18:00:00+02:00");
      document.dispatchEvent(new Event("visibilitychange"));
   });
   await expect.poll(count).toBe("0");
   await page.evaluate(() => {
      localStorage.removeItem("roster-notification-deliveries-v1");
      Date.now = () => Date.parse("2026-06-16T10:55:00+02:00");
      document.dispatchEvent(new Event("visibilitychange"));
   });
   await expect.poll(count).toBe("1");
   await openSettings(page, "Alerts");
   await page.getByRole("switch", { name: "Notify me before class starts" }).click();
   await expect.poll(count).toBe("0");
});

test("the alerts tab is hidden where notifications are unavailable", async ({ page }) => {
   await page.addInitScript(() => {
      delete (window as { Notification?: unknown }).Notification;
   });
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();
   await expect(page.getByRole("tab", { name: "Timetable" })).toBeVisible();
   await expect(page.getByRole("tab", { name: "Alerts" })).toHaveCount(0);
});
