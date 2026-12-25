import { expect, test, createRosterBatch, createShiftedRosterBatch, installCachedLastWeek, openSettings, routeWeeks, swipeWeek } from "../support/app";

test("week navigation and reset show the matching roster data", async ({ page }) => {
   await installCachedLastWeek(page);
   await page.goto("/");

   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "Previous week" })).toBeEnabled();
   await expect(page.getByRole("button", { name: "Next week" })).toBeEnabled();
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page.getByRole("button", { name: "Grid view" })).toHaveAttribute("aria-pressed", "true");

   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.locator(".weekbar__label")).toHaveText("Last week");
   await expect(page.getByRole("heading", { name: /Week 24:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_-1_1" })).toBeVisible();

   await page.locator(".weekbar__content").click();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();

   await page.getByRole("button", { name: "Next week" }).click();
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "Previous week" })).toBeEnabled();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();

   await page.keyboard.press("r");
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
});

test("the weeks panel jumps to a week, finds a class in another week and restores focus", async ({ page }) => {
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   const open = page.getByRole("button", { name: "Weeks and search", exact: true });
   const panel = page.getByRole("dialog", { name: "Weeks and search" });

   await open.focus();
   await page.keyboard.press("Enter");
   await expect(panel.getByRole("textbox", { name: "Find a class" })).toBeFocused();
   await expect(panel.locator("[aria-current]")).toContainText("This week");
   await page.keyboard.press("Escape");
   await expect(panel).toHaveCount(0);
   await expect(open).toBeFocused();

   await page.keyboard.press("f");
   await panel.getByRole("button", { name: /In 2 weeks/ }).click();
   await expect(page.locator(".weekbar__label")).toHaveText("In 2 weeks");

   await page.keyboard.press("f");
   await panel.getByRole("textbox", { name: "Find a class" }).fill("source_title_1_1");
   await expect(panel.locator(".weeks-ahead__match")).toHaveCount(1);
   await page.keyboard.press("Enter");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.getByRole("dialog")).toContainText("SOURCE_TITLE_1_1");
});

test("focus rings only show while the keyboard moves focus, and never on a text field", async ({ page }) => {
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   const open = page.getByRole("button", { name: "Weeks and search", exact: true });
   const panel = page.getByRole("dialog", { name: "Weeks and search" });
   const field = panel.getByRole("textbox", { name: "Find a class" });

   await open.click();
   await expect(field).toBeFocused();
   await expect(field).toHaveCSS("outline-style", "none");
   await page.keyboard.press("Escape");
   await expect(panel).toHaveCount(0);
   // Safari doesn't focus a clicked button, so there is nothing to restore focus to there.
   await open.focus();
   await expect(open).toHaveCSS("outline-style", "none");

   await page.keyboard.press("f");
   await expect(field).toBeFocused();
   await page.keyboard.press("ArrowDown");
   await expect(panel.locator(".weeks-ahead__week").first()).toHaveCSS("outline-style", "solid");
   await page.keyboard.press("ArrowUp");
   await expect(field).toHaveCSS("outline-style", "none");
   await page.keyboard.press("Escape");
   await expect(open).toHaveCSS("outline-style", "solid");

   await page.mouse.click(2, 300);
   await expect(page.locator("[data-keyboard-focus]")).toHaveCount(0);
});

test("prefetches the batch after the active batch", async ({ page }) => {
   const requestedOffsets = new Set<number>();
   page.on("request", (request) => {
      if (!request.url().includes("/api/roster/weeks?")) {
         return;
      }

      requestedOffsets.add(Number(new URL(request.url()).searchParams.get("offset")));
   });

   await page.goto("/");

   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await expect.poll(() => [...requestedOffsets].sort((left, right) => left - right)).toEqual([0, 5]);

   await page.keyboard.press("5");
   await expect(page.locator(".weekbar__label")).toHaveText("In 5 weeks");
   await expect.poll(() => [...requestedOffsets].sort((left, right) => left - right)).toEqual([0, 5, 10]);
});

test("holding a week arrow keeps advancing through the roster", async ({ page }) => {
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();

   await page.keyboard.down("ArrowRight");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect
      .poll(() => page.evaluate(() => document.getAnimations().map((animation) => (animation instanceof CSSAnimation ? animation.animationName : ""))))
      .toEqual(expect.arrayContaining(["view-enter-from-right"]));
   // The label moves on every repeat, so assert the distance travelled instead of a transient value.
   await expect
      .poll(async () => {
         const weeks = /In (\d+) weeks?/.exec((await page.locator(".weekbar__label").textContent()) ?? "");
         return weeks ? Number(weeks[1]) : 0;
      })
      .toBeGreaterThanOrEqual(3);
   await page.keyboard.up("ArrowRight");
   // The last repeat's enter animation outlives keyup, so wait for the week's own keyframes to
   // finish before reading where the hold stopped. Other page animations linger forever, so only
   // the transition's own animation counts as in-flight.
   await expect
      .poll(() =>
         page.evaluate(
            () =>
               document.getAnimations().filter((animation) => {
                  const name = animation instanceof CSSAnimation ? animation.animationName : "";
                  return name.startsWith("view-enter");
               }).length
         )
      )
      .toBe(0);
   await expect(page.locator(".app-content-frame")).toHaveAttribute("data-week-transition", "settled");

   const releasedWeek = await page.locator(".weekbar__label").textContent();
   await page.waitForTimeout(550);
   await expect(page.locator(".weekbar__label")).toHaveText(releasedWeek ?? "");
});

test("week buttons accept another click before their transition finishes", async ({ page }) => {
   await page.goto("/");

   const nextWeek = page.getByRole("button", { name: "Next week", exact: true });
   for (const label of ["Next week", "In 2 weeks", "In 3 weeks"]) {
      await nextWeek.click();
      await expect(page.locator(".weekbar__label")).toHaveText(label);
   }
   await expect
      .poll(() => page.evaluate(() => document.getAnimations().map((animation) => (animation instanceof CSSAnimation ? animation.animationName : ""))))
      .toEqual(expect.arrayContaining(["view-enter-from-right"]));

   const previousWeek = page.getByRole("button", { name: "Previous week", exact: true });
   for (const label of ["In 2 weeks", "Next week", "This week"]) {
      await previousWeek.click();
      await expect(page.locator(".weekbar__label")).toHaveText(label);
   }
});

test("week swipes stay inside the timetable and leave next-up gestures alone", async ({ page }) => {
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await swipeWeek(page, "next", ".next-up");
   await swipeWeek(page, "next", ".app-toolbar");
   await page.evaluate(() => {
      const target = document.querySelector(".app-content-frame");
      if (!target) throw new Error("Missing timetable");
      const dispatch = (name: string, x: number, y: number, identifier: number) => {
         const event = new Event(name, { bubbles: true });
         Object.defineProperty(event, name === "touchend" ? "changedTouches" : "touches", { value: [{ identifier, target, clientX: x, clientY: y }] });
         target.dispatchEvent(event);
      };
      // A scroll that later drifts sideways must stay a scroll.
      dispatch("touchstart", 320, 300, 1);
      dispatch("touchmove", 310, 350, 1);
      dispatch("touchend", 120, 350, 1);
      // A different finger cannot finish the original gesture.
      dispatch("touchstart", 320, 300, 1);
      dispatch("touchend", 120, 300, 2);
   });
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await swipeWeek(page, "next");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
});

test("a paged phone grid slides through its days before it changes week and keeps them across weeks", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   await page.goto("/");
   const shell = page.locator(".grid-shell");
   const label = page.locator(".weekbar__label");
   const slid = () => shell.evaluate((element) => Math.round(-Number.parseFloat((element as HTMLElement).style.translate || "0")) || 0);
   const dayWidth = () =>
      page
         .locator(".grid-header__day")
         .first()
         .evaluate((element) => Math.round(element.getBoundingClientRect().width));
   const atEnd = () =>
      shell.evaluate((element) => {
         const frame = element.parentElement;
         const offset = -Number.parseFloat((element as HTMLElement).style.translate || "0");
         return frame !== null && Math.abs(offset - ((element as HTMLElement).offsetWidth - frame.offsetWidth)) < 1;
      });
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await expect(shell).toHaveAttribute("data-paged", "true");

   // Today is the second day, so the grid opens with it at the left edge.
   await expect.poll(slid).toBe(await dayWidth());

   // A short drag follows the finger, then settles back on the same day.
   const before = await slid();
   await shell.evaluate((element) => {
      const touch = (clientX: number) => ({ identifier: 1, target: element, clientX, clientY: 300 });
      const fire = (type: string, key: "touches" | "changedTouches", clientX: number) => {
         const event = new Event(type, { bubbles: true, cancelable: true });
         Object.defineProperty(event, key, { value: [touch(clientX)] });
         element.dispatchEvent(event);
      };
      fire("touchstart", "touches", 300);
      fire("touchmove", "touches", 287);
      if (!(element as HTMLElement).style.translate) throw new Error("The grid did not follow the drag");
      fire("touchend", "changedTouches", 287);
   });
   await expect.poll(slid).toBe(before);
   await expect(label).toHaveText("This week");

   await swipeWeek(page, "next", ".grid-shell");
   await expect.poll(atEnd).toBe(true);
   await expect(label).toHaveText("This week");

   // The next week opens on the same days.
   await swipeWeek(page, "next", ".grid-shell");
   await expect(label).toHaveText("Next week");
   await expect.poll(atEnd).toBe(true);

   await swipeWeek(page, "previous", ".grid-shell");
   await expect.poll(slid).toBe(0);
   await expect(label).toHaveText("Next week");
   await swipeWeek(page, "previous", ".grid-shell");
   await expect(label).toHaveText("This week");
   await expect.poll(slid).toBe(0);
});

test("a phone grid opens on today again once a new day starts", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   const today = page.locator('.grid-header__day[data-today="true"]');
   const expectToday = async (name: string) => {
      await expect(today).toHaveText(name);
      await expect(today).toBeInViewport({ ratio: 0.99 });
   };
   const resumeAt = (iso: string) =>
      page.evaluate((time) => {
         (Date as DateConstructor & { setTestTime: (iso: string) => void }).setTestTime(time);
         document.dispatchEvent(new Event("visibilitychange"));
      }, iso);
   await page.goto("/");
   await expectToday("Tue16");

   await resumeAt("2026-06-19T08:00:00+02:00");
   await expectToday("Fri19");
   await resumeAt("2026-06-22T08:00:00+02:00");
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await expectToday("Mon22");

   // The days of another week stay put, until that week becomes this one.
   await swipeWeek(page, "next", ".grid-shell");
   await swipeWeek(page, "next", ".grid-shell");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.locator("#grid-day-2026-07-03")).toBeInViewport({ ratio: 0.99 });
   await resumeAt("2026-06-23T08:00:00+02:00");
   await expect(page.locator("#grid-day-2026-07-03")).toBeInViewport({ ratio: 0.99 });
   await resumeAt("2026-06-29T08:00:00+02:00");
   await expectToday("Mon29");
});

test("an update that finishes a day later opens the phone grid on the new day", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => {
      window.localStorage.setItem("roster-view-mode", "grid");
      window.localStorage.setItem("roster-time-zone-v1", "Europe/Amsterdam");
      const gridDay = { index: 0, today: localStorage.getItem("saved-on") ?? "2026-06-15" };
      window.sessionStorage.setItem(
         "roster-page-state",
         JSON.stringify({ week: { offset: 0, anchor: "2026-06-15" }, openDays: [], gridDay, gridZoom: "hour" })
      );
      window.localStorage.setItem("saved-on", "2026-06-16");
   });
   const monday = page.locator("#grid-day-2026-06-15");
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await expect(monday).not.toBeInViewport({ ratio: 0.99 });
   await page.reload();
   await expect(monday).toBeInViewport({ ratio: 0.99 });
});

test("an empty week on a phone shows every day and swipes straight to the next week", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => {
         if (week.week.offset === 1) week.classes = [];
      });
      return batch;
   });
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await page.getByRole("button", { name: "Next week" }).click();
   const label = page.locator(".weekbar__label");
   await expect(label).toHaveText("Next week");
   await expect(page.locator(".grid-class")).toHaveCount(0);
   await expect(page.locator(".grid-shell")).not.toHaveAttribute("data-paged");

   await swipeWeek(page, "next", ".grid-shell");
   await expect(label).toHaveText("In 2 weeks");
});

for (const view of ["agenda", "grid"] as const) {
   test(`the next-up card says when classes start again after a break in the ${view}, also offline`, async ({ page }) => {
      await page.setViewportSize({ width: 393, height: 852 });
      await page.addInitScript((mode) => {
         window.localStorage.setItem("roster-view-mode", mode);
         window.localStorage.setItem("test-clock", "2026-12-25T10:00:00+01:00");
      }, view);
      const requested: number[] = [];
      let isOffline = false;
      await routeWeeks(page, (offset, limit) => {
         if (isOffline) return { status: 503, json: { error: "Offline", retryable: true } };
         requested.push(offset);
         // Offset 27 from the fixture week is 21 December. The first class after the break is on Tuesday 5 January.
         const batch = createShiftedRosterBatch(offset, limit, 27);
         batch.weeks.forEach((week) => {
            if (week.week.offset < 2) week.classes = [];
         });
         return batch;
      });
      await page.goto("/");
      const handle = page.locator(".next-up__handle");
      await expect(handle).toHaveText("Back Tue 5 Jan, 09:00");
      await expect.poll(() => requested).toEqual([0, 5]);

      isOffline = true;
      await page.reload();
      await handle.click();
      const card = page.locator(".next-up__card");
      await expect(card).toContainText("SOURCE_ROOM");
      await card.click();
      await expect(page.getByRole("dialog")).toContainText("SOURCE_TITLE_29_1");
      expect(requested).toEqual([0, 5]);
   });
}

test("the next-up card promises nothing when no class is loaded", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => (week.classes = []));
      return batch;
   });
   await page.goto("/");
   await expect(page.locator(".roster-overlay-state h3")).toBeVisible();
   await expect(page.locator(".next-up")).toHaveCount(0);
});

test("the grid keeps its scroll position when the week changes", async ({ page }) => {
   await page.setViewportSize({ width: 1000, height: 400 });
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   const scrolledTo = await page.evaluate(() => {
      window.scrollTo(0, 200);
      return window.scrollY;
   });
   expect(scrolledTo).toBeGreaterThan(0);

   // A real click would first scroll the toolbar button into view.
   await page.getByRole("button", { name: "Next week" }).dispatchEvent("click");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolledTo);
});

test("a phone grid can squish every day on screen instead of sliding through them", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   await page.goto("/");
   const shell = page.locator(".grid-shell");
   await expect(shell).toHaveAttribute("data-paged", "true");

   await openSettings(page, "Timetable");
   const days = page.getByRole("radiogroup", { name: "Days on a phone" });
   await expect(days.getByRole("radio", { name: "Slide" })).toBeChecked();
   await days.getByRole("radio", { name: "Squish" }).click();
   await page.keyboard.press("Escape");
   await expect(page.getByRole("dialog")).toHaveCount(0);

   await expect(shell).not.toHaveAttribute("data-paged");
   expect(await shell.evaluate((element) => element.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
   await swipeWeek(page, "next", ".grid-shell");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
});

test("shift and an arrow moves by one roster batch", async ({ page }) => {
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();

   await page.keyboard.press("Shift+ArrowRight");
   await expect(page.locator(".weekbar__label")).toHaveText("In 5 weeks");

   await page.keyboard.press("Shift+ArrowLeft");
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

test("previous week is disabled when no locally cached last week is available", async ({ page }) => {
   await page.goto("/");

   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page.getByRole("button", { name: "Previous week" })).toBeDisabled();
});

test("next week and future shortcuts are disabled when a preloaded future week is unavailable", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => {
      if (offset >= 5) {
         return { status: 502, json: { error: "OSIRIS request failed with 502." } };
      }

      return createRosterBatch(offset, limit);
   });

   await page.goto("/");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();

   await page.keyboard.press("4");
   await expect(page.locator(".weekbar__label")).toHaveText("In 4 weeks");
   await expect(page.getByRole("heading", { name: /Week 29:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_4_1" })).toBeVisible();
   await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();

   await page.keyboard.press("ArrowRight");
   await expect(page.locator(".weekbar__label")).toHaveText("In 4 weeks");

   await page.keyboard.press("5");
   await expect(page.locator(".weekbar__label")).toHaveText("In 4 weeks");
});

test("week swipe navigation is disabled while an overlay is open", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();

   await swipeWeek(page, "next");

   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

test("startup and reset choose the upcoming roster and exclude uncached omitted weeks", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => createShiftedRosterBatch(offset, limit, 1));
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await expect(page.locator(".weekbar__content")).toHaveAttribute("data-week-position", "current");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.getByRole("button", { name: "Previous week" })).toBeDisabled();
   await page.keyboard.press("ArrowLeft");
   await swipeWeek(page, "previous");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   for (const key of ["r", "0"]) {
      await page.keyboard.press("5");
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_5_1" })).toBeVisible();
      await expect(page.locator(".weekbar__content")).toHaveAttribute("data-week-position", "future");
      await page.keyboard.press(key);
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   }
   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await page.locator(".weekbar__content").click();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await expect(page.getByRole("heading", { name: "Week missing" })).toHaveCount(0);
});

test("hidden weekend days open next week while the saved current week stays browsable", async ({ page }) => {
   await page.addInitScript(() => localStorage.setItem("test-clock", "2026-06-21T12:00:00+02:00"));
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await expect(page.locator(".weekbar__content")).toHaveAttribute("data-week-position", "current");
   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page.locator(".weekbar__content")).toHaveAttribute("data-week-position", "past");
   await page.keyboard.press("r");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await page.reload();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
});

test("previous-week cache remains reachable across an omitted uncached current week", async ({ page }) => {
   await installCachedLastWeek(page);
   const offsets: number[] = [];
   await routeWeeks(page, (offset, limit) => {
      offsets.push(offset);
      return createShiftedRosterBatch(offset, limit, 1);
   });
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_-1_1" })).toBeVisible();
   await expect(page.locator(".weekbar__label")).toHaveText("Last week");
   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   expect(offsets.every((offset) => offset >= 0)).toBe(true);
});

test("a visible weekend keeps an empty vacation week open on startup and reset", async ({ page }) => {
   await page.addInitScript(() => {
      localStorage.setItem("test-clock", "2026-06-21T12:00:00+02:00");
      localStorage.setItem("roster-shown-weekdays", "1,2,3,4,5,6,7");
   });
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => {
         if (week.week.offset < 7) week.classes = [];
      });
      return batch;
   });
   await page.goto("/");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await expect(page.locator(".grid-header__day")).toHaveCount(7);
   await page.keyboard.press("3");
   await expect(page.locator(".weekbar__label")).toHaveText("In 3 weeks");
   await page.keyboard.press("r");
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

for (const target of [0, 2])
   test(`choosing week ${target} during startup prevents later automatic selection`, async ({ page }) => {
      let releaseRequest: (() => void) | undefined;
      const gate = new Promise<void>((resolve) => {
         releaseRequest = resolve;
      });
      await routeWeeks(page, async (offset, limit) => {
         await gate;
         return createShiftedRosterBatch(offset, limit, 1);
      });
      await page.goto("/");
      await expect(page.locator(".weekbar__label")).toHaveText("This week");
      if (target === 0) await page.locator(".weekbar__content").click();
      else await page.keyboard.press(String(target));
      releaseRequest?.();
      if (target === 0) {
         await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
         await expect(page.locator(".weekbar__label")).toHaveText("Next week");
      } else {
         await expect(page.getByRole("button", { name: "SOURCE_TITLE_2_1" })).toBeVisible();
         await expect(page.locator(".weekbar__label")).toHaveText("In 2 weeks");
      }
   });

for (const view of ["grid", "agenda"] as const)
   test(`advancing the OSIRIS source preserves visible today in ${view}`, async ({ page }) => {
      await page.addInitScript((mode) => localStorage.setItem("roster-view-mode", mode), view);
      let shift = 0;
      await routeWeeks(page, (offset, limit) => createShiftedRosterBatch(offset, limit, shift));
      await page.goto("/");
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      shift = 1;
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect
         .poll(() =>
            page.evaluate(() => {
               const cache = JSON.parse(localStorage.getItem("roster-weeks-v3") ?? "{}") as { weeks?: { data: { week: { start: string; offset: number } } }[] };
               return cache.weeks?.find((week) => week.data.week.start === "2026-06-22")?.data.week.offset;
            })
         )
         .toBe(0);
      await expect(page.locator(".weekbar__label")).toHaveText("This week");
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      await expect(page.getByText(/Showing your saved timetable/)).toHaveCount(0);
      if (view === "grid") await expect(page.locator(".grid-now-line")).toBeVisible();
      else await expect(page.locator('.day-group[data-today="true"] .day-group__header')).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(".status-cancelled")).toHaveCount(0);
      await page.getByRole("button", { name: "Next week", exact: true }).click();
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
      await page.getByRole("button", { name: "Previous week" }).click();
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      await page.reload();
      await expect(page.locator(".weekbar__label")).toHaveText("This week");
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      await expect(page.getByText(/Showing your saved timetable/)).toHaveCount(0);
   });

test("a weekend source week becomes this week on Monday", async ({ page }) => {
   await page.addInitScript(() => {
      localStorage.setItem("test-clock", localStorage.getItem("test-clock") ?? "2026-06-21T23:55:00+02:00");
      localStorage.setItem("roster-shown-weekdays", "1,2,3,4,5,6,7");
   });
   await routeWeeks(page, (offset, limit) => createShiftedRosterBatch(offset, limit, 1));
   await page.goto("/");
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await page.evaluate(() => localStorage.setItem("test-clock", "2026-06-22T00:05:00+02:00"));
   await page.reload();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   await expect(page.locator(".status-changed, .status-cancelled")).toHaveCount(0);
});

test("a page left open keeps showing the same week when the calendar week changes", async ({ page }) => {
   await page.addInitScript(() => localStorage.setItem("test-clock", "2026-06-21T23:55:00+02:00"));
   const resumeAt = (iso: string) =>
      page.evaluate((time) => {
         (Date as DateConstructor & { setTestTime: (iso: string) => void }).setTestTime(time);
         document.dispatchEvent(new Event("visibilitychange"));
      }, iso);
   const label = page.locator(".weekbar__label");
   await page.goto("/");
   await expect(label).toHaveText("Next week");
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();

   await resumeAt("2026-06-22T08:00:00+02:00");
   await expect(label).toHaveText("This week");
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();

   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.getByRole("heading", { name: /Week 28:/ })).toBeVisible();
   await resumeAt("2026-06-29T08:00:00+02:00");
   await expect(label).toHaveText("Next week");
   await expect(page.getByRole("heading", { name: /Week 28:/ })).toBeVisible();
});

test("reset can return to today's classes if a later response restores that week", async ({ page }) => {
   let shift = 1;
   await routeWeeks(page, (offset, limit) => createShiftedRosterBatch(offset, limit, shift));
   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
   shift = 0;
   const response = page.waitForResponse((response) => response.url().includes("/api/roster/weeks?offset=0&"));
   await page.evaluate(() => window.dispatchEvent(new Event("online")));
   await response;
   await expect(page.getByRole("button", { name: "Previous week" })).toBeEnabled();
   await expect(page.locator(".weekbar__label")).toHaveText("Next week");
   await page.keyboard.press("r");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page.locator(".grid-now-line")).toBeVisible();
});

for (const mode of ["smart", "single"] as const)
   test(`Saturday navigation applies ${mode} folding to the cached calendar week`, async ({ page }) => {
      await page.addInitScript((foldingMode) => {
         localStorage.setItem("roster-view-mode", "agenda");
         localStorage.setItem("roster-agenda-folding", foldingMode);
      }, mode);
      let shift = 0;
      await routeWeeks(page, (offset, limit) => createShiftedRosterBatch(offset, limit, shift));
      await page.goto("/");
      await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      shift = 1;
      await page.evaluate(() => localStorage.setItem("test-clock", "2026-06-20T12:00:00+02:00"));
      await page.reload();
      await expect(page.locator(".weekbar__label")).toHaveText("Next week");
      if (mode === "single") {
         await expect(page.locator('.day-group__header[aria-expanded="true"]')).toHaveCount(1);
         await expect(page.getByRole("button", { name: "SOURCE_TITLE_1_1" })).toBeVisible();
      }
      await page.getByRole("button", { name: "Previous week" }).click();
      await expect(page.locator(".weekbar__label")).toHaveText("This week");
      if (mode === "single") await expect(page.locator('.day-group__header[aria-expanded="true"]')).toHaveCount(0);
      else await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
      await expect(page.getByText(/Showing your saved timetable/)).toHaveCount(0);
   });

test("returning to a week restores its reading position", async ({ page }) => {
   await page.setViewportSize({ width: 375, height: 400 });
   await page.addInitScript(() => {
      localStorage.setItem("roster-view-mode", "agenda");
   });
   await page.goto("/");
   await expect(page.locator(".day-group").first()).toBeVisible();

   await page.getByRole("button", { name: "Next week" }).click();
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();
   await expect.poll(() => page.evaluate(() => window.scrollY), "a fresh week starts at the top").toBe(0);

   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   const scrolledTo = await page.evaluate(() => {
      window.scrollTo(0, 400);
      return window.scrollY;
   });
   expect(scrolledTo).toBeGreaterThan(0);

   // A real click would first scroll the toolbar button into view.
   await page.getByRole("button", { name: "Next week" }).dispatchEvent("click");
   await expect(page.getByRole("heading", { name: /Week 26:/ })).toBeVisible();
   await page.getByRole("button", { name: "Previous week" }).click();
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolledTo);
});

test("week navigation is announced to screen readers", async ({ page }) => {
   await page.goto("/");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();

   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.getByRole("status")).toHaveText("Next week, Week 26: 22 Jun - 28 Jun");

   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.getByRole("status")).toHaveText("In 2 weeks, Week 27: 29 Jun - 5 Jul");
});
