# FoodLink AI — Food Donation & Surplus Rescue Platform

**FoodLink AI** is a food donation management platform engineered to connect food donors, NGOs (food acceptors), and volunteer couriers to reduce food waste and ensure surplus food reaches people in need.

---

## 🌟 Key Capabilities

The platform is fully implemented with real SQLite persistence, secure authentication, role-based access control, and real-time updates:

1. **Register Surplus Food Donation (Donor)**
   - Food donors can register surplus food with food type, quantity, unit, pickup location address, pickup ready time, best-before expiry, and packaging notes.
   - Server-side validation with required field indicators and positive quantity constraints.
   - Generates unique donation identifier (e.g., `DON-20261013-001`).
   - Automatically publishes donation as `Available` to NGOs.

2. **View Available Food Donations (NGO / Food Acceptor)**
   - NGO coordinators can browse all currently available donations.
   - Dynamic filters by **Food Type** (Cooked Meals, Fresh Produce, Bakery, Packaged), **Location / District**, and **Minimum Quantity**.
   - Clear loading, empty, and filtered states.

3. **Accept Food Donation (NGO / Food Acceptor)**
   - NGO coordinators can inspect complete details and formally accept available donations.
   - Atomically updates donation status from `Available` to `Accepted` and associates the accepting NGO.
   - Automatically generates a corresponding volunteer collection task (`TSK-xxxx`).
   - Concurrency-safe: prevents duplicate acceptance by multiple NGOs.
   - Generates instant notifications to the donor.

4. **Accept Food Collection Task (Volunteer)**
   - Volunteer couriers can view available collection tasks with pickup address, delivery address, food quantity, and required pickup window.
   - Volunteers can accept eligible tasks (assigned exclusively to that volunteer).
   - Progressive collection updates:
     - **Confirm Pickup (`Collected`)**: marks food in transit and notifies donor & NGO.
     - **Confirm Delivery (`Completed`)**: marks food safely delivered to NGO, marks donation as `Completed`, and triggers feedback prompts.

5. **Track Donation Progress (Donor)**
   - Donors can monitor their donations across a visual 5-stage progress timeline:
     `Registered` ➔ `Accepted by NGO` ➔ `Volunteer Assigned` ➔ `Collected` ➔ `Delivered & Completed`.
   - Displays real-time milestone timestamps and assigned volunteer courier details.

6. **Receive Real-Time Donation Updates (All Roles)**
   - Integrated notification engine with persistent database records and live WebSocket push updates.
   - Real-time in-app notification drawer with unread badge counter, timestamps, and mark-as-read controls.
   - Floating real-time toast alerts on live events.

7. **Get Intelligent Donation Matches (NGO / Food Acceptor)**
   - Transparent AI matching and ranking algorithm evaluating available donations against the NGO's requirements:
     - **Location Proximity (30% weight)**: Calculated via Haversine distance.
     - **Food Type Compatibility (30% weight)**: Matches NGO's preferred food categories.
     - **Quantity Suitability (20% weight)**: Compares against NGO min/max intake capacity.
     - **Urgency / Time-Sensitivity (20% weight)**: Prioritizes donations with impending expiration windows.
   - Displays match percentage (e.g. 96%), scoring breakdown progress meters, human-readable match explanation, and one-click acceptance.

8. **Manage User Profile (All Roles)**
   - Users can view and update their profile information (Name, Phone, Organization Name, Address).
   - NGO coordinators can customize their intake criteria (preferred food categories, min/max quantity capacity, delivery distance radius).

9. **Monitor Donation Activities (Administrator)**
   - Administrator monitoring dashboard with platform KPIs (Total donations, diverted kilograms, in-transit deliveries, satisfaction score).
   - **Automated Delay Detection**: Algorithmic detection of activities requiring attention:
     - Unclaimed donations available > 12 hours.
     - Accepted donations waiting for volunteer courier > 6 hours.
     - Assigned tasks pending pickup > 4 hours.
   - Comprehensive data table with status filtering, keyword search, and manual refresh controls.

10. **Submit Donation Feedback (Donor, NGO, Volunteer)**
    - Interactive 5-star rating system with written feedback comments for completed activities.
    - Duplicate submission prevention enforced at database constraint level.
    - Feedback verification ensures feedback can only be submitted once the donation is completed.

---

## 🔐 Dedicated Portals & Demo Credentials

To switch between roles, click **"Sign Out"** in the top navigation bar or profile section. You will be taken to the **Portal Selection Screen** where you can select the portal for your role and sign in with demo credentials or create a new account:

| Role | Portal | Demo Username / Email | Demo Password | Persona & Organization |
| :--- | :--- | :--- | :--- | :--- |
| **Food Donor** | 🍴 Food Donor Portal | `donor@foodlink.org` | `Donor123!` | Marcus Vance (*Green Garden Bistro*) |
| **NGO Acceptor** | 🤝 Food Acceptor Portal | `ngo@foodlink.org` | `Ngo123!` | Elena Rostova (*Hope Harbor Food Bank*) |
| **Volunteer** | 🚴 Volunteer Courier Portal | `volunteer@foodlink.org` | `Volunteer123!` | Alex Rivera (*Community Courier*) |
| **Administrator**| 🛡️ Admin Governance Portal| `admin@foodlink.org` | `Admin123!` | Chief System Admin (*Platform Oversight*) |

*Each portal also includes a one-click **"⚡ Auto-Fill & Instant Sign In"** button for quick demonstration.*

---

## 🏗️ Architecture & Technology Stack

- **Backend**: Node.js (v22) + Express 5 REST API
- **Persistence**: Relational SQLite database (`node:sqlite`) with ACID transactions, foreign keys, unique constraints, and indices. Database file stored at `data/foodlink.db`.
- **Real-Time Layer**: WebSocket server (`ws`) on `/ws` with authentication, client targeting, and reactive broadcasts.
- **Frontend**: Pure Vanilla HTML5, CSS3, and JavaScript (ES6+):
  - Glassmorphic UI with CSS Custom Properties and dark/light mode toggle.
  - Google Fonts Outfit & Inter.
  - Component-driven modular SPA architecture with zero bloated framework dependencies.
- **Testing**: Node.js built-in test runner (`node:test`) covering 45 automated unit, integration, and E2E test cases.

---

## 🚀 How to Run the Application

### 1. Install Dependencies
```bash
npm install
```

Before starting the server, copy `.env.example` to `.env` and replace `JWT_SECRET` with a long, random value.

### 2. Start the Server
```bash
npm start
```
The server will start on port 3000:
- Web Application: **http://localhost:3000**
- Real-Time WebSocket: **ws://localhost:3000/ws**

### 3. Run Automated Tests
```bash
npm test
```
Executes the automated test suites covering authentication, donation lifecycle, matching, notifications, administration, feedback, and volunteer delivery.

## PostgreSQL Database Setup

The project includes a PostgreSQL schema and Docker Compose database for SQL development. The database is exposed on host port `55432` because port `5432` is already in use on this machine.

Start PostgreSQL and apply the schema:

```bash
npm run db:up
npm run db:verify
```

Local connection details:

```text
Database: foodlink
User: foodlink
Password: foodlink_dev_password
Host: localhost
Port: 55432
URL: postgresql://foodlink:foodlink_dev_password@localhost:55432/foodlink
```

The schema is stored in `database/schema.sql` and creates users, donations, NGO requirements, acceptances, collection tasks, status history, notifications, and feedback tables with foreign keys, checks, unique constraints, and indexes.

Stop the database with `npm run db:down`. To remove the database volume and recreate it from the schema, use `npm run db:reset`.

The current application runtime and test suite still use the existing SQLite adapter in `server/db.js`; the PostgreSQL database is provisioned and schema-verified as the migration target. The application adapter must be migrated before setting `DB_CLIENT=postgres` for runtime traffic.
