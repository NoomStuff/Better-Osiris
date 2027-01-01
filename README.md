# Better Osiris

A faster, cleaner, actually useful timetable for schools using OSIRIS Student.

Made because I got so absolutely sick of the official one. Like do you have to lose my session every 5 minutes? Or log me out randomly? Or take ages to load because I need to be redirected through a million different pages?

Anyway, this is heavily vibe coded, but I vibe code with class, so every detail is meticulously refined. I don't think anyone except me and some friends will find a use for this, but hey, it's here now.

> Note: This is an unofficial client and is not affiliated with OSIRIS. Make sure your use complies with your institution's policies.

---

## Features

- Agenda and Grid views that look good on any device
- Clean and speedy week navigation with minimal load times, well designed keyboard shortcuts and swipe gestures
- Lesson details, detailed cancellation & change information, and the ability to be notified when a change happens
- Lots of pretty themes to choose from and a good amount of preference settings to display the roster how you desire
- Skim quickly with current time/class progress displays, readability aiding icon use, break indicators
- Many neat touches that just make it _feel right_

---

## How it works

The app reads your timetable with your own bearer token from the official OSIRIS Student site. On a laptop you drag a bookmark to your bookmarks bar, click it in OSIRIS, and it sends the token over. You can also [find the token yourself](https://youtu.be/MbcI61KIQbI) and paste it, or paste a whole request from the network tab, copied as cURL or fetch. Take it from the Rooster page, because tokens from other pages may not open your timetable. All of these name your school too, except a bare token.

Every school on `<school>.osiris-student.nl` works. Pick yours on the start screen, or open a link like `/?school=mborijnland`. Settings has a button to copy that link for a friend. It holds the school and never a token.

The bookmark only runs on the OSIRIS site of a supported school. It reads the token from the next timetable request that site makes, and nothing leaves the page until you press Send or Copy. The app only takes a token from such a site, and asks before it replaces a saved one.

The paste field and submission handle your token in frontend JavaScript. The server then stores it with your school in an encrypted HttpOnly cookie, so frontend JavaScript cannot read the saved credential back. Requests to OSIRIS happen server-side, and a token only goes to the school it was saved with.

To use your timetable on another device of your own, open Settings, go to Access and choose Add a device. Scan the QR code or open the link there. It holds your token and school, encrypted by the server, which swaps it for that device's own cookie. It works for 5 minutes, for everyone who has it, because separate server instances can't remember that it was used. On an iPhone, adding the page to your home screen afterwards takes the login along (iOS 17.2 and later).

With `QSTASH_TOKEN` set, "Class starts" alerts also arrive when the app is closed. The server plans a wake-up per class at [QStash](https://upstash.com/docs/qstash) and sends a push at that time. The service worker then asks the server for the class with its own cookie and shows the current room. QStash only gets times and a sealed push address, never a token, school, class or room. On an iPhone this needs the app on the home screen.

---

## Running locally

You need [Bun](https://bun.sh/) and access to an OSIRIS Student environment.

1. Clone the repository and install its dependencies:

   ```sh
   git clone https://github.com/NoomStuff/Better-Osiris.git
   cd Better-Osiris
   bun install
   ```

2. Copy `.env.example` to `.env` and update the values for your school. The development command automatically replaces the public `COOKIE_SECRET` placeholder with a secure local value.

3. Start the app:

   ```sh
   bun run dev
   ```

The frontend runs at `http://localhost:5173` and proxies API requests to the local server on port `8787`.

To self-host instead, set the environment variables, run `bun run build`, then `bun run start`.

Production builds save the public app files for offline launch after the first successful visit. Downloaded weeks remain available through the existing account cache. A warning shows the saved timetable's fetch time when updates fail or the browser goes offline. Normal browsing has no freshness label.

Host over HTTPS, except for local development. The saved app opens first and downloads a new build in the background. The page switches to it while untouched or hidden. A build that does not start within 3 seconds is dropped for the previous one. The service worker never caches API responses. Removing a token clears that account's saved timetable.

Keep `COOKIE_SECRET` stable across restarts and identical across instances serving the same site. Rotating it makes existing token cookies unreadable, so users must enter their tokens again. It also ends the alerts of closed apps until each device opens the app again with a token. Store the secret in your hosting provider's environment settings. The cookie lasts up to one year, but OSIRIS can reject the token earlier.

The upstream cache and rate limits belong to each server process. Separate serverless instances do not share request deduplication or rate-limit counters. Multiple instances need a shared rate limiter if the deployment requires one global limit. Keep authenticated API responses out of reverse-proxy and CDN caches. Set `TRUST_PROXY` only when a trusted proxy supplies the forwarded address.

---

## Configuration

| Variable                    | Description                                                                                                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COOKIE_SECRET`*            | Long random value used to encrypt bearer tokens in browser cookies and in links to other devices.                                                                            |
| `OSIRIS_ROSTER_URL`*        | Full weekly roster endpoint of the default school, such as `https://mborijnland.osiris-student.nl/student/osiris/student/rooster/per_week`. Other schools use the same path. |
| `OSIRIS_EXTRA_HOSTS`        | Hosts of schools that run OSIRIS Student on their own domain, separated by commas, such as `osiris.example.nl`. Only list hosts you trust with a token.                      |
| `BEARER_TOKEN`              | Shared fallback token. Leave this unset on a public deployment so every user supplies their own token.                                                                       |
| `ALLOW_SHARED_BEARER_TOKEN` | Must be `true` to acknowledge use of `BEARER_TOKEN` in production.                                                                                                           |
| `ROSTER_TIME_ZONE`          | IANA time zone for roster dates and times. Defaults to `Europe/Amsterdam`.                                                                                                   |
| `QSTASH_TOKEN`              | Lets "Class starts" alerts reach a closed app. From the QStash tab of the Upstash console. Without it, alerts need an open app.                                              |
| `QSTASH_URL`                | QStash region the token belongs to. Defaults to the EU, `https://qstash-eu-central-1.upstash.io`.                                                                            |
| `TRUST_PROXY`               | Set to `true` only behind a trusted reverse proxy. Uses the last forwarded address for rate limiting. Vercel enables this automatically.                                     |

---

## Commands

| Command                   | Description                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `bun run dev`             | Start the frontend and API in watch mode                                              |
| `bun run build`           | Type-check and build the production app                                               |
| `bun run start`           | Serve the built app                                                                   |
| `bun run format`          | Format code                                                                           |
| `bun run verify`          | Check formatting, lint, unit and Chromium browser tests, build, then production smoke |
| `bun run test:e2e:compat` | Run Firefox and WebKit browser tests                                                  |
