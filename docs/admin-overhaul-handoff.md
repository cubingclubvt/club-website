# Cubing Club admin overhaul handoff

The club site uses Next.js and Django REST. The admin overhaul adds publication controls, safer result entry, and a workflow for checking in, grouping, and staffing an internal cubing competition. The same admin supports entering results and scrambles for competitions run elsewhere or in the past.

## Move to another computer

- **Code.** Use the `admin-overhaul` branch of `cubingclubvt/club-website`. This handoff describes `d54ad8e` (`WIP grouping`), which matched the local `origin/admin-overhaul` tracking ref when checked.
- **Local data.** Git ignores `backend/db.sqlite3`. Copy it separately to retain the same competitions, attendees, schedules, scrambles, and local Django accounts. Stop the backend before copying it or use SQLite’s backup command. The source SQLite database had migrations through `0023_shared_group_scramblers`.
- **Environment.** Git ignores `backend/.env.local` and `frontend/.env.local`. Recreate them on the new machine or transfer them securely. The examples below are for local development.
- **Mockup.** `work/grouping-workflow.html` is the earlier interactive mockup. Use the running app for the current workflow.

### Run locally

Use Node.js **22.3 or newer** as required by the frontend package. The Windows environment was verified with Python **3.10**. From PowerShell:

```powershell
git clone --branch admin-overhaul https://github.com/cubingclubvt/club-website.git
cd club-website
py -3.10 -m venv .venv
. .\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
```

On macOS or Linux, use `python3 -m venv .venv` and `source .venv/bin/activate`. Put any copied SQLite database at `backend/db.sqlite3` before running migrations.

Example `backend/.env.local` for SQLite:

```dotenv
DEBUG=True
DATABASE_URL=
ALLOWED_HOSTS=localhost,127.0.0.1
ALLOWED_ORIGINS=http://localhost:3000
```

Example `frontend/.env.local`:

```dotenv
DISABLE_BACKEND=false
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

From the repository root with the Python environment active:

```powershell
python backend/manage.py migrate
npm --prefix frontend run dev
```

The frontend’s `npm run dev` script starts **both** Next.js on port 3000 and Django on port 8000. Open `http://localhost:3000/admin`. On a fresh database, run `python backend/manage.py init_event` to create the standard events and round types, and `python backend/manage.py createsuperuser` for a local login. On a copied database, reset a known account with `python backend/manage.py changepassword <username>` if needed. Use forward slashes for the `manage.py` path in Git Bash.

Check-in QR codes use the browser origin where they were generated. To test from a phone, use a frontend origin and backend API reachable from the phone.

### Migrations and hosting

Django models live in `backend/competitions/models.py`. For schema changes, generate and commit migration files with `python backend/manage.py makemigrations competitions`, then apply them with `python backend/manage.py migrate` on the intended database.

Blank `DATABASE_URL` selects SQLite. The hosted PostgreSQL/Supabase database is selected through `DATABASE_URL`. Apply migrations explicitly with the intended hosted environment. The dev script and the checked-in Vercel configuration have no migration step. Migration `0023_shared_group_scramblers` moved earlier single-round scrambler assignments into a multi-round relation and preserved the assignments. The CP-SAT changes use the existing schema.

## Admin navigation and results

- The main admin groups **Competitions** and **Competitors** into columns with large stacked buttons and a separate **Log out** button. **Manage competitions** has **Unpublished** and **Published** lists. Selecting a competition opens **Edit competition details**, **Add solves**, **Edit solves**, **Manage scrambles**, and **Check-in & Groups**.
- New competitions start unpublished. `Competition.is_published` is a Boolean. **Edit competition details** offers Publish or Unpublish and a public-page preview while unpublished. The preview shares the public results view. Public competitions, results, and rankings respect publication.
- Competition details include name, location, start and end time, official status and WCA link, and event round counts. Edits have Save and Cancel. Existing round data is protected when editing round counts.
- **Add solves** selects event and round first, then enters a competitor’s whole result in one submission. It protects against entering a duplicate result. **Edit solves** shows results horizontally, supports search and pagination, edits all attempts in a modal, and confirms removal of an entire competitor result for that round.
- **Manage competitors** has search, pagination, and modal editing. Removing a competitor with solves returns a conflict. The admin uses database primary keys internally, and public competitor routes use school IDs.
- **Delete competition** first shows a summary including solve count and competitors with solves, then requires typing the exact competition name. Deletion cascades the competition’s solves and other owned records. Shared competitor profiles remain available.
- Admin and frequently updated public reads such as competitions, results, and rankings use `cache: "no-store"` where freshness matters. Other calls can still use the API helper’s 600-second default. Redis was deferred.

## Running an internal competition

### Waves and check-in

1. Create the competition with scored events and round counts.
2. In **Check-in & Groups → Waves**, set up a wave with its allowed events, station capacity, scrambler target, and judge count. A wave offers one scored round per event. Each attendee chooses one event per wave.
3. Open **Check-in** and share the website link or QR image. Attendees type their names and choose their waves and events. Django creates competition-local attendance records. Physical scorecards are the basis for entering official site results, so check-in uses names without linking competitor profiles.
4. The compact, scrollable admin roster supports adding and editing attendees, marking someone away, and removing them where group history permits. Approve scramblers for specific events from each attendee row. The sidebar can edit existing approvals and shows the number of approved and present scramblers for each event.

The public URL contains a Django-signed competition token. **Segno** generates the PNG QR in Django. Check-in is open by default when waves are available. Closing it uses `Competition.is_finished`, separately from publication. A finished wave stops accepting entries even when other waves are open.

### Grouping and progress

- A **wave** is a scheduled part of the competition. A **group** is one turn at the stations within a wave. Mixed groups can run several events simultaneously. Solvers have stations and events, judges work across the group, and scramblers cover the events they are approved for. Each person has one role per group. One approved scrambler can cover multiple events.
- Judges default to the number of solvers. A wave can set a fixed judge count. A positive scrambler target is the baseline, and additional approved scramblers are allowed if they enable fewer groups. A target of zero leaves scrambling to the organizer. The scheduler counts scrambling duties by group and has no per-scrambler solver limit beyond group capacity.
- Generate the schedule, then use **Start group** and **Finish group** with confirmation. Finish selects the next group. To catch up, **Schedule actions → Record group as already finished** records the next eligible group in order. One group can run at a time across the competition.
- Regeneration rebuilds only the selected wave’s upcoming groups. Running and finished groups keep their assignments, and their solvers stay out of the regenerated lineup for that wave. Once a group starts, the wave’s numbering, rounds, and staffing settings are locked.
- Entries submitted after a wave’s groups are generated are pending. Admins can decline the entry, approve a suggested placement, or approve and rebalance upcoming groups. Version checks reject stale schedule changes.

### Scheduler and bottleneck feedback

The backend uses OR-Tools **CP-SAT** (`ortools==9.15.6755`). Its first priority is the **fewest feasible upcoming groups**. At that count, it minimizes scrambler assignments above target, spreads judging and scrambling duties using assignments across the competition, and uses group balance and relevant judging experience as further preferences. The constraints cover stations, presence, role exclusivity, judge counts, scrambler approvals, and linked manual scramble sets.

The Groups page shows a compact bottleneck label and explanation, distinguishing stations, judges, scramblers, trusted coverage, and linked sets. It displays a suggestion only after finding a valid smaller schedule with that change. It tests additions such as a station, judge, or qualified scrambler and can suggest a lower fixed judge count before the wave starts. A lower count suggestion keeps at least one judge per group and explains that solvers may wait longer between attempts. The panel says when the checked changes leave the same count or when the search cannot verify an improvement.

## Scrambles

- The Next.js Node route generates scrambles with **cubing.js** (`cubing@0.66.1`). Django stores one generated set per group and scored round actually represented in that group. Each set has the scoring service’s attempt count plus **two extras**. The current scoring service uses five attempts for average and three for mean or single.
- Generation follows grouping and late-entry approval. It asks Django for missing upcoming sets, generates them, and saves a validated batch. Regeneration keeps sets that still match the group and round, drops unused generated sets, and preserves manually linked sets. Unsupported events can be entered manually. Multi-blind needs per-cube scrambles and is excluded from automatic generation.
- **Manage scrambles** works for internal, historical, and WCA competitions. It supports actual groups, round-only sets, and custom group labels. It can add, edit, and remove sets. When opened from Groups, Back returns to the same group.
- Select the wave, group, and event for a mixed group. The admin sheet shows the final puzzle state and separates main attempts from extras. Fullscreen has a browser-window fallback and supports hiding notation for long sets. Seven diagrams were checked at 1280 × 720.
- Public results show **View scrambles** beside the event and round controls when sets are available. Automatically generated sets linked to upcoming or running groups are filtered out. Competition publication controls the public page.
- The cubing.js worker and runtime files are packaged through `serverExternalPackages` and file tracing in `frontend/next.config.ts`. The implemented generator is cubing.js. TNoodle was discussed as an alternative.

## Schema and code map

| Model | Responsibility |
| --- | --- |
| `Competition` | Meet details, publication, and check-in closure |
| `Event`, `RoundType`, `CompetitionRound` | Event and scoring configuration, reusable round labels, and scored rounds |
| `Competitor`, `Solve` | Persistent profiles and numbered result attempts |
| `CompetitionAttendance` | Competition-local display name, presence, and optional check-in key |
| `CompetitionScrambler` | Attendee approvals for individual events |
| `CompetitionWave`, `WaveEntry` | Scheduling and allowed rounds, plus each attendee’s selected round and pending state |
| `CompetitionGroup`, `GroupAssignment` | Numbered group and progress, solver stations, group judges, and each scrambler’s round coverage |
| `ScrambleSet` | Main and extra notation for a scored round, optionally linked to a group or labeled manually |

- `backend/competitions/grouping_views.py` handles check-in, roster and wave commands, late entries, and group progress. `GET /competitions/admin/<id>/grouping` reads the state. `POST` on the same route applies a command. Separate endpoints handle placement checks, the QR code, and scramble reads and writes.
- `backend/competitions/services/grouping_optimizer.py` defines the CP-SAT model and verifies suggestions. `grouping_service.py` persists groups and handles placement checks for existing upcoming groups.
- `backend/competitions/grouping_scrambles.py` validates and stores generated sets. `frontend/src/app/api/grouping/[competitionId]/scrambles/route.ts` invokes cubing.js. `frontend/src/lib/scrambleEvents.ts` maps site event names to generator codes.
- The grouping UI lives in `frontend/src/app/admin/competitions/[slug]/groups/`. Scramble management lives in the neighboring `scrambles/` directory. Guest check-in lives in `frontend/src/app/check-in/[token]/`. Shared admin dialogs, search, and pagination live in `frontend/src/app/admin/_components/`.

## Verification and deferred work

From the repository root:

```powershell
python backend/manage.py test competitions.test_grouping competitions.tests
python backend/manage.py makemigrations --check --dry-run
npm --prefix frontend run build
```

The last judge-suggestion changes passed **36 Django tests**, TypeScript, and targeted ESLint checks. Previous local browser checks covered mixed groups, check-in and scrambler approvals, group progress, fullscreen scramble sheets, and the bottleneck display.

Projector mode, PDF export, and PowerPoint export for group assignments were discussed and deferred. Fullscreen is currently available for scramble sheets. An assignment export would need to account for late approvals and regenerated groups. The scheduler uses group count as its time objective. Per-solver scrambler workload and waiting time between attempts are still outside that model.
