# ServicePulse

A full MERN stack Service Monitoring & Incident Management Platform.

## Overview

ServicePulse monitors registered websites and APIs, detects service failures automatically, creates incidents, and helps technical teams manage and resolve those incidents.

**Features**
- JWT authentication with role-based access (Admin / Technical)
- Monitor CRUD (add, edit, delete, activate/deactivate services)
- Scheduled monitoring with `node-cron`, recording HTTP status, response time, and timestamps
- Automatic incident creation on failure and auto-resolution on recovery (no duplicate active incidents)
- Incident assignment, investigation notes, status updates, resolution details
- Real dashboard analytics from MongoDB data (no hardcoded stats)
- Public status page with service health and ongoing incidents
- Analytics: uptime, response-time trends, incident history, per-service performance
- SSRF protection: only public HTTP/HTTPS endpoints on ports 80/443 are checked; localhost, private/CGNAT/documentation ranges and IPv4-mapped IPv6 tricks blocked; DNS results are pinned (no re-resolution TOCTOU); hard timeouts enforced
- Rate limiting on login/register and the public report endpoint; no default JWT secret (production refuses to boot without a strong one)

## Tech Stack

| Layer    | Technologies |
|----------|---------------|
| Frontend | React (Vite), Tailwind CSS, React Router, Axios |
| Backend  | Node.js, Express, Mongoose |
| Database | MongoDB |
| Auth     | jsonwebtoken (JWT), bcryptjs |
| Jobs     | node-cron |
| Tests    | Vitest, Supertest, mongodb-memory-server |

## Project Structure

```
ServicePulse/
  client/          React frontend (Vite)
  server/          Express backend
    src/
      config/      db, env
      controllers/ auth, users, monitors, incidents
      middleware/  auth, roles, errorHandler, validate
      models/      User, Monitor, CheckResult, Incident
      routes/      REST API routes
      services/    monitorService (SSRF-safe HTTP checks)
      jobs/        monitoringJob (node-cron scheduler)
      utils/
      app.js
      server.js
  README.md
  .gitignore
```

## Database Models

- **User** — name, email, password hash, role (`admin`|`technical`), timestamps
- **Monitor** — name, URL, interval, `active`, `status` (`UP`|`DOWN`|`UNKNOWN`), `lastCheckedAt`, `lastResponseTimeMs`, `uptime30d`, timestamps; reference `createdBy`
- **CheckResult** — `monitor` ref, `status`, `httpStatus`, `responseTimeMs`, `error`, `checkedAt`, timestamps
- **Incident** — `monitor` ref, `title`, `description`, `severity` (`Low|Medium|High|Critical`), `status` (`Open|In Progress|Resolved`), `assignedTo` (User ref), `source` (`auto|manual|report`), `openedAt`, `resolvedAt`, `resolution`, notes array
- **IncidentNote** logic lives inside Incident (embedded notes array)

## API Documentation

Base URL: `http://localhost:5000/api`

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /auth/register | public* | Register a user (see note) |
| POST | /auth/login | public | Login → JWT |
| POST | /auth/logout | Bearer | Logout |
| GET  | /auth/me | Bearer | Current user |
| GET  | /users | Bearer admin | List users |
| POST | /users | Bearer admin | Create user |
| GET  | /users/:id | Bearer admin | Get user |
| PATCH | /users/:id | Bearer admin | Update user |
| DELETE | /users/:id | Bearer admin | Delete user |
| GET  | /monitors | Bearer | List monitors |
| POST | /monitors | Bearer admin | Create monitor |
| GET  | /monitors/:id | Bearer | Get monitor + history |
| PATCH | /monitors/:id | Bearer admin | Update monitor |
| DELETE | /monitors/:id | Bearer admin | Delete monitor |
| POST | /monitors/:id/check | Bearer admin | Manual check now |
| GET  | /incidents | Bearer | List incidents |
| POST | /incidents | Bearer admin | Manual incident / public report |
| GET  | /incidents/:id | Bearer | Get incident + notes |
| PATCH | /incidents/:id | Bearer | Update incident |
| POST | /incidents/:id/assign | Bearer admin | Assign technician |
| POST | /incidents/:id/notes | Bearer | Add investigation note |
| GET  | /analytics/dashboard?days=30 | Bearer | Dashboard summary (live aggregates) |
| GET  | /analytics/services/:id?days=30 | Bearer | Per-service uptime, averages, daily buckets |
| GET  | /public/status | public | Monitored services, ongoing incidents, recent updates |
| POST | /public/report | public (rate-limited) | Visitor problem report → Open incident |

*Registration: the first user (seeded admin) must be created via seed script or directly in the DB. After that, only an admin can create additional users. If no users exist, `/auth/register` is open (bootstrap mode).

## Installation

Prerequisites: Node 18+, MongoDB running locally (or a MongoDB Atlas URI).

```bash
# 1. Install dependencies (from repo root)
npm install --workspaces --include-workspace-root
# or: cd server && npm install  +  cd ../client && npm install
```

## Environment

Copy the examples and fill in your own values. **Never commit real secrets.**

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

**server/.env**
```
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/servicepulse
JWT_SECRET=change_this_secret_to_something_long_and_random
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:5173
CLIENT_URL=http://localhost:5173
MONITOR_INTERVAL_MS=60000
```

**client/.env**
```
VITE_API_URL=http://localhost:5000/api
```

## Run

```bash
# Frontend + backend (from repo root)
npm run dev

# or separately
cd server && npm run dev     # API on http://localhost:5000
cd client && npm run dev     # UI on http://localhost:5173
```

Seed the first admin (after configuring `server/.env`):
```bash
cd server && npm run seed:admin
```

## Testing

```bash
cd server && npm test        # 100 backend tests
cd client && node --test test/analyticsCharts.test.js  # 3 chart tests
cd client && npm run build   # production build check
```

Coverage highlights: auth/bootstrap + login failures, monitor CRUD and SSRF blocks (localhost, private/CGNAT/doc ranges, IPv4-mapped IPv6 hex, non-standard ports), automatic incident lifecycle (DOWN → one incident, no duplicates, auto-resolve on recovery), assignment/notes/scoping, analytics math from seeded checks, public status/report (no private fields leaked), and the 401/403 authorization matrix. One deliberate non-goal: a real socket check against localhost — the SSRF layer correctly blocks it; the UP/DOWN logic is covered via a mocked transport.

## Screenshots

### 1. Login Page
![Login](screenshots/login.png)

### 2. Admin Dashboard
![Dashboard](screenshots/dashboard.png)

### 3. Services Management
![Services](screenshots/services.png)

### 4. Team Management
![Team](screenshots/team.png)

### 5. Incident Management
![Incidents](screenshots/incidents.png)

### 6. Analytics Dashboard
![Analytics](screenshots/analytics.png)

### 7. Public Status Page
![Public Status](screenshots/public-status.png)


## Known Limitations

- Monitoring targets public HTTP/HTTPS endpoints on ports 80/443 only (set `MONITOR_ALLOW_CUSTOM_PORTS=true` to monitor non-standard ports); localhost/private IPs and SSRF patterns are blocked by design.
- Default check interval is 60s; very short intervals increase load and are not recommended for the assessment environment.
- In-memory cron scheduler and rate limiter (single-instance); for horizontal scaling, use a job queue (e.g. BullMQ + Redis) and a shared rate-limit store.
- JWTs are stateless (7-day default) — logout/password change does not revoke outstanding tokens before expiry.
- Public reports are deduplicated only by rate limiting, not content matching; review the queue for duplicates.

## CodeZero AI-Assisted Development Activities

Built with CodeZero (Code-Zero agent) inside VS Code. The assistant planned and implemented the application in phases:

1. Inspected the empty workspace and the existing React + Vite template in `client/`.
2. Wrote a 10-phase implementation plan and submitted it for human approval.
3. After approval, implemented each phase one task at a time: backend setup, MongoDB models, authentication & authorization, monitor management & scheduler, incident management & auto-detection, React frontend layout, all 10 pages with API integration, analytics & public status, Vitest/Supertest tests, and this README.
4. Verified the build (`npm run build`) and backend tests (`npm test`), fixing failures rather than reporting them.

No real credentials were generated or committed; all secrets live in local `.env` files.
