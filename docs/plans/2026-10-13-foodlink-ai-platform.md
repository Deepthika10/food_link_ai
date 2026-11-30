# FoodLink AI Platform Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a complete, functional, user-friendly web application named FoodLink AI connecting food donors, NGOs, and volunteers with role-based workflows, real SQLite persistence, intelligent matching, and real-time updates.

**Architecture:** Node.js Express server with native SQLite (`node:sqlite`) relational database, WebSocket (`ws`) real-time messaging, secure role-based authorization, and a high-aesthetic Vanilla HTML5/CSS3/ES6 responsive frontend featuring glassmorphism, dark/light themes, and interactive dashboards.

**Tech Stack:** Node.js (v22), Express, SQLite (`node:sqlite`), WebSocket (`ws`), Vanilla CSS3 (Custom Properties, Glassmorphism, Micro-animations), Vanilla JavaScript (Modular SPA, Hash Routing, Real-time WebSocket client), Node Test Runner (`node:test`).

---

### Task 1: Project Scaffolding & Database Engine Setup

**Files:**
- Create: `server/db.js`
- Create: `server/seed.js`
- Test: `tests/db.test.js`

**Step 1: Write database test suite**
Test table creation, foreign keys, unique constraint for donations (`donation_code`), feedback duplicate prevention (`UNIQUE(user_id, donation_id)`), and seed data verification.

**Step 2: Run test to verify failure**
Run: `node --test tests/db.test.js` (Fails as `server/db.js` is not yet created).

**Step 3: Implement `server/db.js` and `server/seed.js`**
Define SQLite tables: `users`, `ngo_requirements`, `donations`, `collection_tasks`, `notifications`, `feedbacks`. Seed standard demo accounts (donor, ngo, volunteer, admin) and initial realistic sample records.

**Step 4: Run test to verify it passes**
Run: `node --test tests/db.test.js` -> PASS.

---

### Task 2: Authentication, Profile & RBAC Middleware

**Files:**
- Create: `server/auth.js`
- Create: `server/routes/auth.js`
- Test: `tests/auth.test.js`

**Step 1: Write auth & profile test suite**
Test registration, login with hashed passwords, session token verification, role enforcement middleware, and profile update.

**Step 2: Run test to verify failure**
Run: `node --test tests/auth.test.js` (Fails).

**Step 3: Implement auth logic and routes**
Implement `createSessionToken`, `verifyToken`, `hashPassword`, `verifyPassword`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/profile` (GET & PUT), and `/api/auth/seed-switch` for instant test role switching.

**Step 4: Run test to verify it passes**
Run: `node --test tests/auth.test.js` -> PASS.

---

### Task 3: Donation Management & Tracking

**Files:**
- Create: `server/routes/donations.js`
- Test: `tests/donations.test.js`

**Step 1: Write donations test suite**
- Donor registers donations with validation, unique IDs, and Available status.
- NGOs view available donations with food type, location, and quantity filtering.
- NGOs accept available donations, create collection tasks, and duplicate acceptance is rejected.
- Donors view donation history and step-by-step tracking lifecycle.

**Step 2: Run test to verify failure**
Run: `node --test tests/donations.test.js` (Fails).

**Step 3: Implement `server/routes/donations.js`**
Endpoints: `POST /api/donations`, `GET /api/donations/available`, `GET /api/donations/my`, `GET /api/donations/:id`, `POST /api/donations/:id/accept`.

**Step 4: Run test to verify it passes**
Run: `node --test tests/donations.test.js` -> PASS.

---

### Task 4: Volunteer Collection Tasks & Progress Flow

**Files:**
- Create: `server/routes/tasks.js`
- Test: `tests/tasks.test.js`

**Step 1: Write volunteer tasks test suite**
- View available collection tasks with pickup/delivery location, food quantity, and pickup time.
- Accept task: assigns volunteer, prevents duplicate volunteer assignment, notifies donor & NGO.
- Progress updates: Volunteer updates status to 'Collected', then 'Delivered' (which completes the donation).

**Step 2: Run test to verify failure**
Run: `node --test tests/tasks.test.js` (Fails).

**Step 3: Implement `server/routes/tasks.js`**
Endpoints: `GET /api/tasks/available`, `GET /api/tasks/my`, `POST /api/tasks/:id/accept`, `POST /api/tasks/:id/status`.

**Step 4: Run test to verify it passes**
Run: `node --test tests/tasks.test.js` -> PASS.

---

### Task 5: Notifications & Real-Time WebSocket Hub

**Files:**
- Create: `server/ws.js`
- Create: `server/routes/notifications.js`
- Test: `tests/notifications.test.js`

**Step 1: Write notifications test suite**
Verify notification creation on donation acceptance, task assignment, collection, delivery, and completion. Verify recipient isolation, unread counters, and mark-as-read endpoints.

**Step 2: Run test to verify failure**
Run: `node --test tests/notifications.test.js` (Fails).

**Step 3: Implement `server/ws.js` and notification routing**
WebSocket server tracking connected client user IDs, broadcasting and targeted push messaging, and REST fallback endpoints (`GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`).

**Step 4: Run test to verify it passes**
Run: `node --test tests/notifications.test.js` -> PASS.

---

### Task 6: Intelligent Donation Matching Algorithm

**Files:**
- Create: `server/routes/recommendations.js`
- Test: `tests/recommendations.test.js`

**Step 1: Write recommendation engine test suite**
Verify scoring formula across Location (30%), Food Type (30%), Quantity Suitability (20%), and Urgency/Expiry (20%). Verify unavailable donations are excluded and match reasoning explanation is generated.

**Step 2: Run test to verify failure**
Run: `node --test tests/recommendations.test.js` (Fails).

**Step 3: Implement `server/routes/recommendations.js`**
Endpoint `GET /api/recommendations` calculating Haversine distance, compatibility scores, sorting high to low, generating human-readable match explanations.

**Step 4: Run test to verify it passes**
Run: `node --test tests/recommendations.test.js` -> PASS.

---

### Task 7: Admin Monitoring Dashboard, Delay Detection, and Feedback System

**Files:**
- Create: `server/routes/admin.js`
- Create: `server/routes/feedback.js`
- Test: `tests/admin_feedback.test.js`

**Step 1: Write admin & feedback test suite**
- Admin metrics, all donations list, status filters, delayed donation identification, and admin role checks.
- Feedback submission, completion prerequisite checks, and duplicate prevention.

**Step 2: Run test to verify failure**
Run: `node --test tests/admin_feedback.test.js` (Fails).

**Step 3: Implement `server/routes/admin.js` and `server/routes/feedback.js`**
Endpoints: `GET /api/admin/dashboard`, `POST /api/feedback`, `GET /api/feedback/donation/:id`.

**Step 4: Run test to verify it passes**
Run: `node --test tests/admin_feedback.test.js` -> PASS.

---

### Task 8: Complete Express Server Integration

**Files:**
- Create: `server/app.js`
- Create: `server/index.js`
- Test: `tests/e2e_api.test.js`

**Step 1: Write end-to-end API integration test**
Simulate complete lifecycle: Donor registers -> NGO gets recommendation & accepts -> Volunteer accepts task & completes delivery -> Both submit feedback -> Admin verifies dashboard.

**Step 2: Implement server app entry point**
Bind Express, static file serving, CORS, JSON parsers, WebSocket server, error handlers, and graceful shutdown.

**Step 3: Run end-to-end test**
Run: `node --test tests/e2e_api.test.js` -> PASS.

---

### Task 9: Premium UI Design System & Frontend Application

**Files:**
- Create: `public/index.html`
- Create: `public/css/variables.css`
- Create: `public/css/style.css`
- Create: `public/css/components.css`
- Create: `public/js/api.js`
- Create: `public/js/ws.js`
- Create: `public/js/app.js`

**Features:**
- Header with FoodLink AI branding, quick role switcher dropdown, real-time notification bell with counter drawer, theme toggle (dark/emerald glassmorphic mode).
- Role-specific dynamic navigation:
  - Donor: Dashboard, Add Donation, My Donations & Tracking, Profile.
  - NGO: Dashboard, Available Donations, Smart Recommendations, Accepted Donations, Profile.
  - Volunteer: Dashboard, Available Tasks, My Tasks & Updates, Profile.
  - Admin: Monitoring Dashboard, All Donations, Needs Attention, System Stats, Profile.
- Interactive modals for donation acceptance, feedback rating, task progress updates, and profile edits.
- Live toast notifications and real-time updates via WebSocket.

---

### Task 10: Browser Verification, End-to-End Walkthrough & Documentation

**Files:**
- Run dev server on port 3000
- Run browser subagent / verification for full workflow across all 4 roles.
- Create: `README.md` with complete documentation, architecture diagrams, API specs, and setup instructions.
