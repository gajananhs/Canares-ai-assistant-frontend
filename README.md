# CanaresAI Assistant — Frontend

React Native (Expo) client for the [CanaresAI backend](https://canares-ai-assistant-backend.onrender.com).
One codebase ships to **iOS, Android and the web**; the web export is what
Render hosts.

---

## Stack

| Concern | Choice |
|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19 |
| Navigation | `expo-router` (file-based, typed routes) |
| Web runtime | `react-native-web`, exported as static per-route HTML |
| Language | TypeScript, `strict` |
| Token storage | `expo-secure-store` on native, `AsyncStorage`/localStorage on web |
| Styling | Canares design system — navy `#0B1B33` / blue `#2F6FED` (`src/theme.ts`) |

## Layout

```
app/                     expo-router routes
  _layout.tsx            auth provider + root stack
  index.tsx              session gate → tabs or login
  (auth)/login.tsx       sign in
  (auth)/register.tsx    sign up
  (tabs)/index.tsx       dashboard — backend health, upcoming reminders, plan
  (tabs)/calls.tsx       call log, VIP contacts, AI call simulator
  (tabs)/reminders.tsx   natural-language reminders (/reminders/parse)
  (tabs)/documents.tsx   upload, analyze, delete documents
  (tabs)/settings.tsx    account, subscription, connection, sign out
src/
  api/client.ts          fetch wrapper: envelope unwrap, auth header, refresh-on-401
  api/endpoints.ts       one function per backend endpoint, grouped by module
  api/types.ts           types mirrored from the backend models
  auth/AuthContext.tsx   session restore, sign in/up/out
  components/ui.tsx      Card, Field, Button, Pill, Empty, Loading…
  lib/storage.ts         platform-aware secure storage
  lib/recurrence.ts      RRULE parser + occurrence expansion
  lib/useApi.ts          fetch-on-mount + pull-to-refresh hook
scripts/
  postexport.mjs         mirrors each exported route to <route>/index.html
```

## Backend contract

Everything goes through `https://<backend>/api/v1`. Responses are unwrapped
from the backend's `{ success, data, requestId }` envelope by `src/api/client.ts`;
failures surface as `ApiError` with the backend's own `code` and `message`.

Auth is a JWT bearer access token plus a refresh token. On a `401` the client
refreshes once (serialised, so parallel requests trigger a single round-trip)
and replays the request; if the refresh fails the session is cleared and the
app returns to the login screen.

Wired modules: `auth`, `users`, `reminders`, `calls`, `call-settings`,
`documents`, `document-chats`, `ocr`, `calendar`, `notifications`,
`subscriptions`, `health`.

### Recurring entries

The backend syncs Google Calendar with `singleEvents=false`, so a repeating
event arrives as a single master row carrying its iCal `RRULE` rather than as
expanded instances. Reminders carry a simpler `daily | weekly | monthly` rule.
`src/lib/recurrence.ts` projects both into real occurrences across a rolling
window (1 day back, 120 days forward) so the timeline shows every date.

Supported: `FREQ` of DAILY/WEEKLY/MONTHLY/YEARLY, `INTERVAL`, `COUNT`,
`UNTIL`, `BYDAY` (ordinal prefixes such as `2TH` contribute the weekday only),
and per-series exception dates. A rule it cannot parse degrades to the single
stored date rather than disappearing. Occurrences are capped at 200 per series.

Projected repeats are badged and carry no Done/Delete control, because those
act on the whole series — the backend has no per-occurrence operation.

## Configuration

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | Backend origin, no trailing slash. Defaults to the Render backend. |

`EXPO_PUBLIC_*` values are inlined at **build** time, so changing it on Render
requires a redeploy, not just a restart.

```bash
cp .env.example .env     # then edit if you point at a local backend
```

## Running locally

```bash
npm install
npm start          # Expo dev server — press w / i / a
npm run web        # web only
npm run typecheck  # tsc --noEmit
```

## Deploying to Render

The repo ships a Blueprint. In the Render dashboard: **New → Blueprint**,
point it at this repo, and it creates a free static site with:

- Build: `npm ci && npm run build:web`
- Publish directory: `dist`
- Long-lived cache headers on `/_expo/static/*` (hashed filenames)

Deep links need no host configuration: the export runs in `static` mode and
`scripts/postexport.mjs` mirrors every route to `<route>/index.html`, so
`/reminders` is a real file on disk. The `/*` → `/index.html` rewrite in
`render.yaml` is kept only as a fallback for unmatched paths.

Set `EXPO_PUBLIC_API_BASE_URL` in the service's environment if the backend
moves off `canares-ai-assistant-backend.onrender.com`.

### CORS

The backend rejects unknown origins. After the first deploy, add the Render
frontend URL to the backend's `CORS_ALLOWED_ORIGINS` (or `APP_URL`) and
redeploy the backend — otherwise every request fails with `403 Origin not
allowed by CORS policy`.

## Mobile builds

Render hosts the web target only. For the stores:

```bash
npx eas build --platform android
npx eas build --platform ios
```
