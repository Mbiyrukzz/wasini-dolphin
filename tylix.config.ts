import { defineConfig } from "@tylix/shared";
import { packages } from "./app/data/packages.js";

export default defineConfig({
  // Pages arrive with their content already in the HTML, for search engines
  // and slow phones.
  ssr: true,
  // app/lang: English is the default, Swahili for browsers set to it or
  // anyone who picks it in the footer.
  i18n: { default: "en", locales: ["en", "sw"] },
  // sitemap.xml and robots.txt, with APP_URL as the address.
  sitemap: { exclude: ["/dashboard", "/staff", "/staff/**", "/login", "/register", "/forgot-password", "/reset-password", "/trip/**"] },
  export: {
    paths: { "packages.$slug": () => packages.map((p) => ({ slug: p.slug })) },
  },
  // Installable app and offline support (@tylix/pwa). Tylix serves the
  // manifest and the service worker; icons and offline.html are in public/.
  // Pages are never cached (they can hold a signed-in user's data): offline
  // visitors get public/offline.html. See the @tylix/pwa README for caching
  // rules, shortcuts and screenshots.
  pwa: {
    name: "Wasini Dolphin One",
    shortName: "Dolphin One",
    themeColor: "#0b5cb8",
    backgroundColor: "#ffffff",
  },
  auth: {
    // Lifetime of an access token, in seconds. Kept short on purpose: the
    // refresh session (rotated on every use, 30 days) keeps people signed
    // in, and ending it (logout, password reset) applies at once.
    tokenExpiresInSeconds: 15 * 60,
    // Refuse passwords found in public data breaches (Have I Been Pwned).
    checkBreachedPasswords: true,
  },
  logging: {
    // LOG_CHANNEL picks the channel; "stack" writes to every channel in
    // LOG_STACK (default console,daily). Daily files are kept in
    // storage/logs for LOG_DAILY_DAYS (14) days. Use them with
    // Log.info(...), Log.channel("name").error(...) from @tylix/core.
    channels: {
      // payments: { driver: "daily", path: "storage/logs/payments.log", level: "warning" },
    },
  },
  queue: {
    // Defaults for every job; a job can set its own tries/backoff/timeout.
    tries: 3,
    backoff: "exponential",
  },
  // Plugins: packages, files, or plugin objects. Files in app/plugins/
  // are loaded too.
  plugins: [],
});
