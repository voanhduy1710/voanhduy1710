# Portfolio website

`web/` is the Next.js portfolio site for the profile repo. It has no content of its own: every page is built from
`README.md` (English) and `READMEVN.md` (Vietnamese) in the repo root, plus the logos, preview images and CV PDFs they
reference.

- Dev server: `.\deploy_local.ps1` (or `npm run dev -- -p 3010`), then open `http://localhost:3010`.
- Tests and checks: `npm test`, `npm run lint`, `npx tsc --noEmit`; after `npm run build`, `npm run check:links`.
- The 3D desk in the installed Chrome, against a running production build: `npm run check:desk` and, for pictures, `npm run shots`.

## Scripts

PowerShell scripts, all in `web/`:

| Script | Does |
| --- | --- |
| `deploy_local.ps1` | Starts the dev server on port 3010 (or says it is already running there). |
| `clean_restart.ps1` | Stops the server on port 3010 and starts it again with fresh content. |
| `export_cv.ps1` | Exports the two CV PDFs (see below). |
| `deploy_vercel.ps1` | Builds and deploys to the Vercel project `voanhduy1710`; copies the contact-form, keep-alive and `GITHUB_TOKEN` variables to production. |

## The 3D view

The home page opens in 2D. The "3D" button in the title bar lays a desk at night over it (three.js), whose "2D" button leads back.

- **The address is the only record of the view**: `?view=desk` is the desk, every other address the 2D page (`src/lib/desk/view.ts`).
  Nothing is stored, so a plain address always opens in 2D. The button adds one step to the browser's history: Back closes an
  open stop first, then the desk. `<link rel="canonical">` names the address without `?view=desk`.
- **The 2D page carries only the way there**: `src/components/shell/ViewSwitch.tsx` (the button; home page only, and only
  where WebGL works), `src/components/desk/DeskGate.tsx` (loads and shows the desk, or says why not) and `home-view.css`. The
  desk's code (`DeskHome.tsx`, `DeskScene.tsx`) and its data (`/en/desk.json`, `/vi/desk.json`, built from the READMEs) are fetched
  when the pointer or the focus is on the button, or with the click; the files in `public/desk/` only with the click.
- **Without WebGL**, or when a file does not arrive, the 2D page stays, in the second case with a message. Reduced motion shows a still scene.
- **The left monitor** shows this site's own 2D view in a frame (`LiveEditor.tsx`). In there nothing is saved and
  no desk opens (`src/lib/desk/embed.ts`).
- **Android phones** can lose the exact depth inside a pixel when a frame is interrupted, for instance by a picture sent to the graphics chip half-way
  through it. So changed pictures are sent before a frame starts (`DeskWorld.upload`), and the CV, 0.15 mm above the sheets under it, has a
  depth offset. `--part=phone` draws the desk with that weakness (`scripts/desk-phone-gl.js`); a PC alone does not show it.
- **Pictures**: the light is baked offline by `scripts/desk-scene/` (see the README there); the demo cards come from
  `scripts/desk-thumbs.ts`, the certificates from `scripts/render-cert-thumbs.py`, the icons on the skill lights and the
  painted editor from `scripts/desk-icons.tsx`, the mascot from `scripts/mascot.py`. Licences are in `THIRD_PARTY_NOTICES.md`.
- **The mascot** stands as a doll beside the cup (`DeskWorld.addDoll`, place and size in `src/lib/desk/layout3d.ts`): a flat picture that takes
  no clicks and fades out at every stop but the cup's. On the 2D page it stands in the hero (`.hero-mascot` in `globals.css`, which sizes it
  to the room the text leaves and hides it where there is too little) and on the Name field of the contact form.

`npm run check:desk -- http://localhost:3000 --part=views,page` runs only some parts; all of them take about ten minutes. Nothing is sent: every
request that is not a GET is blocked. Run at most two at once, they need the graphics chip.

## Environment variables

Set them in `web/.env` (gitignored; `.env.example` lists them) and, for production, in the Vercel project (the deploy
script copies them, except the Vercel token).

| Name | Used for |
| --- | --- |
| `VERCEL_ACCESS_TOKEN` | `deploy_vercel.ps1` only. Never committed or printed. |
| `RESEND_API_KEY` | Contact form: sends the email through Resend. Without it the form shows an email fallback. |
| `CONTACT_TO`, `CONTACT_FROM` | Contact form recipient and sender (defaults in `.env.example`). |
| `SUPABASE_SECRET_KEY`, `SUPABASE_URL` | Contact form: saves each message to `public.contact_messages`. Server-only. |
| `CONTACT_TEST_MODE` | Local only: `1` lets you try the contact form without sending. Works only while neither key above is set, and never on Vercel. |
| `CRON_SECRET` | Protects `GET /api/keepalive`; Vercel sends it as a Bearer token. Without it the daily job is refused, and unsent messages stay unsent. |
| `GITHUB_TOKEN` | Optional: lists the Certifications repo during the content sync without the 60 requests/hour limit. |

`CONTENT_REF` (set by `deploy_vercel.ps1`) pins only the profile repo's files (READMEs, CV PDFs, `.gitignore`); project
READMEs and certificate PDFs always come from `main` of their own repos (or the branch named in a project's `/tree/<branch>/` link).
A project with a folder in `stored-readmes/` (the booking app) is never fetched: its README lives there and its pictures in
`public/previews/`, so a deployment cannot bring back older pictures and needs no answer from GitHub for it.

## Project README images (sharp)

The content sync (`npm run sync`, run by `prebuild`) converts PNG/JPEG images from project READMEs to WebP (max 1600 px
wide, quality 82) with [`sharp`](https://sharp.pixelplumbing.com/) and serves them as `<original path>.webp`. GIFs are
kept as they are (animation); SVGs are skipped; certificate PDFs are untouched. If sharp cannot convert a file, the
sync keeps the original bytes and prints a warning, so the build never fails for this.

`sharp` is pinned in `devDependencies`. Vercel installs devDependencies for the build, and sharp ships prebuilt
binaries for Linux x64 (installed through npm's optional `@img/sharp-*` packages, so keep optional dependencies on),
so nothing else needs configuring. The converted images are static files in `public/`.

The README page shows small WebP copies of the logos (80 px high) and previews (at most 1600 px wide), which the sync writes to
`public/content/readme-images/`. The originals stay for GitHub.

The sync also fetches `READMEVN.md` from the same folder as each project README (optional: a 404 means English only).
`/vi/projects/<slug>` renders it when present; the line that links to the other language's README is dropped on both pages,
and both languages share the images. A running `npm run dev` picks up a re-sync without a restart (the loaders re-read synced files when they change).

## CV export

`.\export_cv.ps1` builds the site, serves it on port 3011, prints `/en/cv` and `/vi/cv` with a local Chromium browser and
writes `CV_Vo Anh Duy_EN.pdf` and `CV_Vo Anh Duy_VN.pdf` to the profile repo root (or the folder given with `-OutDir`).

## Contact form: email or phone number

A visitor leaves an email, a phone number, or both. The table change for this is `db/2026-12-contact-phone.sql`; it is already
applied to the live database. On a database without it the site works too, but then a phone number is stored inside the message
text, and a message with only a phone number may reach you by email only (details in `src/app/api/contact/route.ts`).

## Limits for the contact form and the chat

| Guard | What it does |
| --- | --- |
| Vercel BotID (`src/lib/botCheck.ts`) | Refuses scripts, only on Vercel. It needs OIDC federation switched on in the project settings (Vercel's default). When it gives no answer, both endpoints refuse with 503 and the visitor sees the email address. |
| Same-site check | Refuses posts that do not come from a page of this site. |
| Limits per visitor and for everybody together | Form: 3 in 10 minutes, 6 a day, 40 a day for all. Chat: 10 a minute, 40 a day, 300 a day for all. Each server instance counts for itself, so the real total can be higher. |
| Time limits | 5 s for BotID, 8 s for email and database, 30 s for a chat answer. |

The counters are only as good as one server instance. Two settings outside the code make the limits firm:

- **Vercel, Firewall, Custom Rules**, one rule: request method equals `POST` and path is any of `/api/contact`, `/api/chat`;
  rate limit, fixed window 10 minutes, 20 requests per IP address, answer 429.
- **Google**: a daily quota and a budget alert for the Gemini key.

## Daily job: unsent messages and keep-alive

`vercel.json` runs a daily cron (03:00 UTC) on `/api/keepalive`. It

- sends messages again whose notification email failed (`email_sent = false` in `public.contact_messages`): of the last 7 days, at
  most 10 per run, never twice. Portfolio v3 saves to the same table, so its messages are covered too. Only the live deployment sends;
- answers and logs how many are still unsent (`{ok, sent, unsent, tooOld, uncertain}`), as an error line (`keepalive:`) while any are.
  `tooOld` are never sent by the job: read them in the table and set `email_sent` to true. `uncertain` may or may not have gone out;
  look at the list of emails in Resend;
- keeps the free Supabase project from being paused for inactivity.

The job marks a row before it sends, so the server's database key needs the right to change rows of that table (Supabase's secret keys have it by
default). Without it nothing is sent and the log says `row not claimed`.

## Default language

The bare `/` is handled by `src/proxy.ts` (the only route it runs on, so every other page stays static). It redirects
(307, not cached) to `/en` or `/vi`: the `lang` cookie set by the EN | VI switch, else Vietnam (`x-vercel-ip-country`),
else a browser whose first language is Vietnamese, else English. Every page also lists both languages as
`<link rel="alternate" hreflang>`; the home page adds `x-default` = `/`.
