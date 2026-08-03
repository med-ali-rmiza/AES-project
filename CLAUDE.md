# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Platform for an industrial-maintenance company (French UI, red/dark industrial theme): a **public marketing site + two private workspaces (entreprise, client)**, backed by a **zero-dependency Node.js server** with real password auth and JSON-file persistence. No package manager, no build step, no test suite, no external/CDN assets at runtime — everything is vendored or inlined.

## Layout (mind the paths)

```
Plateforme/
├── DEMARRER.bat                 launches the server + opens the browser
├── LISEZMOI.txt                 end-user French doc — update it when the layout changes
├── public/                      the web root the server serves
│   ├── *.html                   index, services, apropos, contact, espaces,
│   │                            connexion, espace, client
│   └── assets/
│       ├── css/  (usine.css, site.css, espace.css)
│       ├── js/   (api.js, site.js, espace.js, client.js)
│       ├── img/  (hero photos)
│       └── logos/(vendored brand SVGs)
├── serveur/
│   ├── server.js                HTTP + API + auth (the authority)
│   └── donnees/                 db.json, users.json, rapports/, factures/  (the real database)
└── archive/                     dropped factory-facing prototype, unreferenced by anything
```

Path consequences:
- HTML links assets as `assets/css/…` / `assets/js/…`; brand SVGs at `assets/logos/…`, photos at `assets/img/…`.
- CSS files sit in `assets/css/`, so they reach photos with `url('../img/…')` (one level up).
- `serveur/server.js`: `ROOT = ../public`, `DATA_DIR = ./donnees`. Serving and data live in **different trees** — never assume they're siblings of the pages.
- `connexion.html` is self-contained: **its CSS is inlined**, it loads only `api.js` (no `site.css`/`site.js`). It hosts both login *and* public client self-registration.

## Running

```powershell
node serveur\server.js          # or double-click DEMARRER.bat
```
Then open **http://localhost:8080**. Edit a file and refresh; nothing to compile. `PORT` env var overrides 8080.

Seeded accounts (created on first run in `serveur/donnees/users.json`, scrypt-hashed):

| Email | Password | Role |
|---|---|---|
| `sami@obdtunisia.com` | `sami123` | responsable |
| `admin@obdtunisia.com` | `admin123` | admin |
| `mehdi@obdtunisia.com` / `rania@obdtunisia.com` | `mehdi123` / `rania123` | technicien |
| `nord@client.com`, `sfax@client.com`, `tunis@client.com`, `gabes@client.com` | `client123` | client (one usine each) |

**Reset data**: delete `serveur/donnees/db.json` (reseeds *empty* — the platform starts blank and fills with real requests). Delete `users.json` to reseed the accounts above. New clients/technicians are created live from the responsable's dashboard (`POST /api/utilisateur`) or by client self-signup (`POST /api/inscription`).

⚠️ **Sessions live in an in-memory `Map`** in `server.js` — restarting the server logs everyone out (the `sid` cookie survives but no longer resolves). Expect to re-login after every server edit.

## The domain pipeline (spans server + espace.js + client.js)

This chain is the reason the collections look redundant. Follow it before changing any of them:

```
demande (public form or client account)   → db.messages
   └─ responsable "Accepter et affecter"  → POST /api/demande-affecter  → db.taches   (origine:'demande')
        └─ technicien marks it « terminée » → POST /api/tache
             └─ server AUTO-CREATES an intervention (statut terminée, origine:'tache')
                and sets t.converti = true so it can't double-fire
                  └─ technicien uploads a report → POST /api/rapport → it.rapport
                       └─ aFacturer() = interventions terminée + rapport + !facturee
                            └─ responsable "Rédiger la facture" → db.factures,
                               marks it.facturee / it.factureNum
```

Parallel branch: a `type:'devis'` demand also auto-creates a `db.devis` row (`D-2026-NNN`, next-number scan). An accepted devis converts to a facture (`data-tofac`). The other scheduling branch is `__reponse` → client accepts the slot (`POST /api/accepter`) → `db.rdv`.

Consequence: **the task→intervention conversion happens on the server**, not in the UI. A UI-side write of the same intervention would duplicate it.

## Data-access seam: `assets/js/api.js`

Every page loads `api.js` before its own script. It exposes `API.session/login/logout/charger/enregistrer` plus one helper per action endpoint, and **degrades gracefully**: over `http://` it calls the server; opened as a bare `file://` it falls back to `localStorage`. Preserve that fallback — read paths (`charger`, `equipe`, `clients`, `demandePublique`) fall back silently; write actions throw *"Le serveur n'est pas démarré."*

Consequence for the front-end: **only startup is async**. Each app does `db = await API.charger()` once, then all render/mutate code stays synchronous against the in-memory `db`; `saveDB()` writes localStorage *and* fires `API.enregistrer(db)`.

Startup also normalizes `session.name = session.name || session.nom` (the server returns `nom`) — use `session.name` in front-end code.

## Authorization — enforced on the server, not the UI

`serveur/server.js` is the authority. `GET /api/db` returns a **role-filtered** view:
- **client** → `dbPourClient(usine)`: only their usine's rows; `taches` comes back **empty**.
- **technicien** → `dbPourTechnicien(nom)`: only interventions/rdv/taches assigned to them; `factures`, `devis`, `messages` come back **empty**.
- responsable / admin → everything.

`PUT /api/db` (whole-base write) is **rejected for client and technicien**. Endpoint map:

| Route | Method | Who |
|---|---|---|
| `/api/demande-publique`, `/api/inscription` | POST | **unauthenticated** (contact form, client self-signup) |
| `/api/login`, `/api/logout`, `/api/session` | — | anyone |
| `/api/db` | GET / PUT | all / responsable+admin only |
| `/api/intervention` | POST | not client; technicien force-assigned to themselves + ownership-checked on edit |
| `/api/tache` | POST | ownership-checked for technicien |
| `/api/rapport` | POST | **technicien only** (responsable merely downloads) |
| `/api/demande`, `/api/accepter` | POST | **client only**, scoped to their usine |
| `/api/utilisateur`, `/api/equipe`, `/api/clients`, `/api/demande-affecter`, `/api/facture-fichier` | — | responsable / admin |

⚠️ **Trap**: a filtered role must never `PUT` the whole base — it would erase everyone else's rows. `saveDB()` in `espace.js` skips the PUT when `session.role === 'technicien'`, and `saveForm()` routes technicien intervention writes through `API.intervention`. Keep that invariant for any new filtered role. The UI-side `HIDDEN` map is convenience, never the security boundary.

⚠️ `/api/tache` only ownership-checks the **technicien** branch — any other authenticated role can change any task's state. Tighten it there, in `server.js`, if it matters; don't paper over it in the UI.

⚠️ **Relational-by-name**: rows link to clients/technicians by their **name string** (`usine`, `tech`), not an id. Renaming an account detaches its history — which is why `/api/utilisateur` and `/api/inscription` reject duplicate names *per category* (clients vs. internal staff). Option lists in forms are built live from real accounts (`usinesList()` / `techsList()`), so a new account is immediately selectable. A future SQLite/MySQL migration would touch only `server.js` thanks to the `api.js` seam.

## `assets/js/espace.js` patterns (~1000 lines, the bulk of the app)

- **View router**: `views[name] = {title, sub, render}`; `go(name)` toggles `.view.on` and re-renders. `currentView` + `rerenderCurrent()` after mutations. `clientfiche` / `techfiche` are pseudo-views reached by clicking a card (`data-client` / `data-tech`), with no menu entry.
- **`HIDDEN` is per-role and not just cosmetic**: `technicien` hides the financial + planning views, `responsable` hides `interventions`/`taches` (they consult those *through* the per-technician cards). `go()` redirects any hidden view to `dashboard`, and `initApp()` additionally hides KPI tiles and dashboard panels per role.
- **Schema-driven modal**: `SCHEMAS[entity]` declares fields (a select's `opts` may be a function for live lists); `openForm(entity, id?)` builds it, `saveForm()` upserts. Pseudo-entities reuse the same modal and are branched on in `saveForm()`: `__affecte` (accept a demand → task), `__utilisateur` (create a client/technician account), `__reponse` (propose a slot); `__rdvview` / `__tacheview` are read-only detail popups.
- **Event delegation**: one document `click` listener dispatches on `data-*`, in order — `data-new`, `data-edit`, `data-del`, `data-facfichier`, `data-facturer`, `data-affecter`, `data-etat`, `data-newuser`, `data-tech`, `data-rdv`, `data-client`, `data-rapport`, `data-rep`, `data-msglu`, `data-msgdevis`, `data-tofac`, `data-tfilter`, `data-go`; plus a `change` listener for `input[data-task]`. Add features by emitting the right attribute in a render string, not by attaching new listeners. Order matters — nested-element handlers (`.task`, `data-rdv`) explicitly exclude their own edit/delete buttons.
- `USINES` / `TECHS` / `BILAN_MOIS` at the top are **offline fallbacks and demo figures**, used only when `API.equipe()` / `API.clients()` return empty. Real lists come from the server.
- Dates stored ISO (`YYYY-MM-DD`), formatted only for display (`fmtDate`, `fmtDateLong`, `dayBox`). Money via `eur()` → DT (Tunisian dinar).
- All user data goes through `esc()` before entering a template string.

`client.js` is the same shape, much smaller: client-only views, `data-accept` / `data-autre` / `data-demande`, and it redirects non-clients to `espace.html` (as `espace.js` redirects clients to `client.html`).

## Conventions & gotchas

- **UI language is French** — keep all copy French.
- **Cache-busting is manual.** Every asset link carries `?v=N` (**currently `v=87`** across all pages). After editing any CSS/JS, bump it everywhere or the browser serves stale files:
  ```powershell
  Get-ChildItem public\*.html | ForEach-Object {
    $t=[IO.File]::ReadAllText($_.FullName)
    [IO.File]::WriteAllText($_.FullName, ($t -replace 'assets/(css|js)/(usine|site|espace|client|api)\.(css|js)\?v=\d+','assets/$1/$2.$3?v=NEW'), [Text.UTF8Encoding]::new($false))
  }
  ```
  Write files as **UTF-8 without BOM** — the French accents depend on it.
- **Hero/section photos** in `assets/img/`. CSS references them as *layered* `background-image` lists (`url(specific.jpg), url(hero.jpg), <gradient>`) so a missing file silently falls back. `background-position` is the framing knob. Images pasted into chat cannot be saved by the agent — the user drops them into `assets/img/` under the expected filename.
- **Brand logos** are vendored single-colour simpleicons — trademarks used as illustrative placeholders.
- **Uploads** are sent as base64 JSON (not multipart) and land in `serveur/donnees/rapports/` and `serveur/donnees/factures/`, served back from `/rapports/<file>` and `/factures/<file>` — a special case in the static handler, outside the web root, always as an `attachment` download. Filenames are `<rowId>-<sanitized name>`.
- localStorage keys: `maintlink-db-v1` (offline cache) and `maintlink-session` (display convenience only — the real session is an httpOnly `sid` cookie).
