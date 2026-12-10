# ReliefLink Backend API (Phase 1 – In-Memory Store)

RESTful Node.js and Express.js backend for the **ReliefLink** disaster-relief coordination platform.

> **Important – Temporary Storage (Phase 1)**  
> This phase uses an **in-memory data store** (`src/models/store.js`). All created/modified data (registered users, reports, assistance requests, volunteer updates, assignments, donations, notifications, inventory, and audit logs) **resets whenever the backend server restarts**.  
> Database operations are isolated in `src/services/` with Mongoose-ready schema blueprints in `src/models/` for seamless Phase 2 migration to **MongoDB Atlas + Mongoose**.

---

## Tech Stack

- **Node.js** & **Express.js** (JavaScript)
- **JWT** (`jsonwebtoken`) authentication
- **bcrypt** password hashing (never stores or returns plain-text passwords)
- **dotenv** environment configuration
- **cors** cross-origin support

---

## Folder Structure

```text
backend/
├── src/
│   ├── config/
│   │   ├── env.js
│   │   └── roles.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── userController.js
│   │   ├── reportController.js
│   │   ├── requestController.js
│   │   ├── volunteerController.js
│   │   ├── assignmentController.js
│   │   ├── donationController.js
│   │   ├── notificationController.js
│   │   └── operationsController.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── roleMiddleware.js
│   │   ├── validateMiddleware.js
│   │   └── errorMiddleware.js
│   ├── models/
│   │   ├── store.js
│   │   ├── User.model.js
│   │   ├── DisasterReport.model.js
│   │   ├── AssistanceRequest.model.js
│   │   ├── VolunteerProfile.model.js
│   │   ├── Assignment.model.js
│   │   ├── Donation.model.js
│   │   ├── Notification.model.js
│   │   └── Operations.model.js
│   ├── routes/
│   │   ├── index.js
│   │   ├── authRoutes.js
│   │   ├── userRoutes.js
│   │   ├── reportRoutes.js
│   │   ├── requestRoutes.js
│   │   ├── volunteerRoutes.js
│   │   ├── assignmentRoutes.js
│   │   ├── donationRoutes.js
│   │   ├── notificationRoutes.js
│   │   └── operationsRoutes.js
│   ├── services/
│   │   ├── authService.js
│   │   ├── userService.js
│   │   ├── reportService.js
│   │   ├── requestService.js
│   │   ├── volunteerService.js
│   │   ├── assignmentService.js
│   │   ├── donationService.js
│   │   ├── notificationService.js
│   │   └── operationsService.js
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── asyncHandler.js
│   │   ├── idGenerator.js
│   │   └── jwt.js
│   ├── app.js
│   └── server.js
├── tests/
│   └── api.test.js
├── .env.example
├── package.json
└── README.md
```

---

## Setup & Running

```bash
cd backend
cp .env.example .env
npm install
npm run dev       # Development with auto-reload (node --watch)
# or
npm start         # Standard run
```

Run the API integration tests:

```bash
npm test
```

---

## Seeded Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Victim | `priya.sharma@demo.com` | `demo123` |
| Volunteer | `arjun.kumar@demo.com` | `demo123` |
| Authority | `collector@district.gov.in` | `admin123` |
| Donor | `helpinghand@example.com` | `demo123` |

*(Authority accounts are pre-provisioned and cannot be self-registered publicly.)*

---

## API Endpoints (`/api`)

### Health
- `GET /api/health` — API health and phase status

### Authentication & Users
- `POST /api/auth/register` / `POST /api/users/register` — Register (`victim`, `volunteer`, `donor`)
- `POST /api/auth/login` / `POST /api/users/login` — Authenticate and receive JWT
- `GET /api/auth/me` — Verify JWT and get current user (Protected)
- `GET /api/users/profile` — Get profile (Protected)
- `PUT /api/users/profile` — Update profile (Protected)

### Disaster Reports
- `POST /api/reports` — Create disaster report (`victim`, `authority`)
- `GET /api/reports` — List reports (scoped for `victim`, full for `volunteer`/`authority`)
- `GET /api/reports/:id` — Get single report
- `PUT /PATCH /api/reports/:id` — Update or verify/triage report
- `POST /api/reports/:id/notes` — Add authority log note (`authority`)
- `DELETE /api/reports/:id` — Delete report (`authority`)

### Assistance Requests
- `POST /api/requests` — Create assistance request (`victim`, `authority`)
- `GET /api/requests` — List assistance requests
- `GET /api/requests/:id` — Get request details
- `GET /api/requests/:id/track` — Track progress percentage and timeline
- `PATCH /api/requests/:id/status` — Update request status & quantities (`authority`, `volunteer`)

### Volunteers
- `POST /api/volunteers` — Register/update volunteer profile (`volunteer`, `authority`)
- `GET /api/volunteers` — List volunteer profiles (`volunteer` own / `authority` all)
- `GET /api/volunteers/:id` — Get volunteer profile
- `PATCH /api/volunteers/:id/availability` — Update availability (`volunteer` own / `authority`)
- `PATCH /api/volunteers/:id/verify` — Verify volunteer credentials (`authority`)
- `GET /api/volunteers/:id/assignments` — View volunteer's assigned tasks

### Assignments
- `POST /api/assignments` — Assign volunteer to incident/request (`authority`)
- `GET /api/assignments` — List assignments (`volunteer` own / `authority` all)
- `GET /api/assignments/:id` — View assignment details
- `PATCH /api/assignments/:id/status` — Update status, progress notes, and delivered units (`volunteer` own / `authority`)

### Donations
- `POST /api/donations` — Create monetary or material donation (`donor`, `authority`)
- `GET /api/donations` — View donation history (`donor` own / `authority` all)
- `GET /api/donations/:id` — View single donation
- `GET /api/donations/:id/track` — Track donation lifecycle steps
- `PATCH /api/donations/:id/status` — Inspect/approve/reject donation (`authority`)

### Notifications
- `POST /api/notifications` — Create notification (`authority`)
- `GET /api/notifications` — Retrieve notifications for current user/role
- `PATCH /api/notifications/:id/read` — Mark notification as read
- `PATCH /api/notifications/read-all` — Mark all notifications as read

### Portal Operations
- `GET /api/operations/bootstrap` — Role-scoped initial portal state
- `GET /api/inventory`, `POST /api/inventory`, `POST /api/inventory/:id/allocate` (`authority`)
- `GET /api/distributions`, `PATCH /api/distributions/:id/deliver` (`authority`)
- `GET /api/facilities`, `GET /api/ngos` (Authenticated)
- `GET /api/announcements`, `POST /api/announcements`, `DELETE /api/announcements/:id`
- `GET /api/audit-logs` (`authority`)

---

## Phase 2 Migration Plan (MongoDB Atlas + Mongoose)

1. Install `mongoose` and add `MONGODB_URI` in `.env` + `src/config/db.js`.
2. Convert `schemaDefinition` objects in `src/models/*.model.js` into `mongoose.model(...)` schemas.
3. Replace `store.*` array operations inside `src/services/*.js` with async Mongoose queries (`find`, `findOne`, `create`, `findOneAndUpdate`, `deleteOne`).
4. Controllers, routes, and validation middleware remain unchanged.
