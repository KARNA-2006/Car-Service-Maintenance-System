# Car Service and Maintenance System (ApexAuto)

A full-stack MERN (MongoDB, Express.js, React, Node.js) web application designed for a **single garage / automotive service centre** to manage vehicle servicing, repair workflows, customers, mechanics, digital inspections, customer-authorized estimates, invoicing, payments, digital vehicle maintenance passports, loyalty rewards, maintenance insights, and real-time customer support.

---

## Feature Pillars

1. **Service Booking & Workflow Management**
   - Admin-managed service catalog (categories, durations, pricing, active/inactive status).
   - Customer appointment booking with live time-slot capacity checking and conflict prevention.
   - Garage check-in, mechanic assignment, job card creation, and enforced 9-step service workflow:
     `Booked → Confirmed → Checked In → Inspection → Awaiting Customer Approval → In Progress → Quality Check → Completed → Delivered`.
2. **Inspection, Estimate & Customer Authorization**
   - 10-component digital inspection checklist (`Good`, `Needs Attention`, `Critical`, `Not Checked`), observations, and inspection photo uploads.
   - Itemized estimates (services, parts, labor, GST, discounts) generated on the backend.
   - Mandatory customer approval/rejection before repair work proceeds; unapproved additional items cannot be billed.
   - Final quality check checklist before completion and vehicle delivery.
3. **Digital Vehicle Maintenance Passport**
   - Vehicle registry with registration number, make, model, variant, year, fuel type, VIN, and odometer tracking.
   - Chronological vehicle maintenance timeline auto-updated upon service completion, including parts replaced with warranty info, repair notes, and linked invoices.
4. **Loyalty, Rewards & Offers**
   - Automatic loyalty points earned on paid invoices and points redemption at invoicing (with balance and cap validation).
   - Admin-created promotional offers/coupons with date, minimum order, customer, and service eligibility validation.
   - Explicit Admin email campaigns that automatically exclude customers who opted out of marketing emails.
5. **Maintenance & Expense Insights**
   - Customer dashboard with per-vehicle expenditure, monthly spending charts (Recharts), recommended next service dates/odometers, recurring inspection warnings, and active reminders.
   - Admin dashboard with total/paid/pending revenue, monthly revenue chart, popular services, and mechanic workload overview.
   - Scheduled `node-cron` maintenance reminder engine (date & odometer intervals) with duplicate-period prevention and manual trigger support.
6. **Customer Support & Feedback**
   - Support ticket creation, prioritization, status tracking (`Open`, `In Progress`, `Resolved`, `Closed`), and real-time Socket.IO chat persisted in MongoDB.
   - Post-delivery 1–5 star ratings and written reviews (strictly one feedback per completed visit; no feedback request emails).

---

## User Roles (Exactly Four)

| Role | Capabilities |
| :--- | :--- |
| **Admin** | Full garage operations: analytics, customer/mechanic/support management, service catalog, bookings, check-in, mechanic assignment, inspections, estimates, quality checks, invoices, manual Cash/UPI payments, loyalty & offers, campaigns, reminders, support tickets, feedback overview, and garage settings. |
| **Mechanic** | Views only assigned job cards & vehicles; completes digital inspections & uploads photos; logs repair notes, parts, and labor; creates estimates; updates assigned repair progress (`Inspection`, `Awaiting Customer Approval`, `Quality Check`). |
| **Customer** | Registers/logs in & verifies OTP; manages own vehicles & Maintenance Passports; books/reschedules/cancels appointments; approves/rejects estimates; views/downloads PDF invoices & pays via Razorpay (when configured); tracks expenses, insights, reminders & rewards; opens support tickets, chats live, and submits post-service feedback. |
| **Support Agent** | Views support tickets, customer & service context; responds via real-time Socket.IO chat; updates ticket status, priority, and resolution notes; views feedback. |

---

## Technology Stack

- **Frontend:** React 18, Vite, JavaScript, Tailwind CSS, React Router v6, Axios, Recharts, Socket.IO Client, Lucide Icons
- **Backend:** Node.js, Express.js, MongoDB, Mongoose, JWT (`jsonwebtoken`), `bcrypt`, Socket.IO, Nodemailer, `node-cron`, `multer`, `pdfkit`, `helmet`, `express-rate-limit`
- **Payments:** Official `razorpay` Node.js SDK + Razorpay Checkout (plus Admin manual Cash & UPI recording)

---

## Folder Structure

```text
CSMS/
├── .env.example
├── .gitignore
├── README.md
├── client/                  # React + Vite frontend
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── api/client.js
│       ├── components/      # Layout, Modal, StatusBadge, WorkflowTimeline
│       ├── context/         # AuthContext
│       └── pages/           # Role-aware feature pages
└── server/                  # Express + Mongoose backend
    ├── .env                 # Local runtime env (ignored by git)
    ├── package.json
    ├── uploads/inspections/
    └── src/
        ├── app.js
        ├── server.js
        ├── config/          # db.js, env.js
        ├── controllers/     # Route business logic
        ├── middleware/      # auth.js, errorHandler.js, upload.js
        ├── models/          # 17 Mongoose schemas
        ├── routes/          # Modular Express routers
        ├── seed/            # seedData.js
        ├── services/        # emailService, pdfService, razorpayService, reminderService
        ├── socket/          # chatSocket.js
        └── utils/           # codeGenerator.js, workflow.js
```

---

## Prerequisites

- **Node.js** v18+ (verified on v20.18.0)
- **npm** v9+
- **MongoDB** Community Server running locally (e.g., `mongodb://127.0.0.1:27017`) or MongoDB Atlas URI

---

## Installation & Setup

1. **Install backend dependencies:**
   ```bash
   cd server
   npm install
   ```

2. **Install frontend dependencies:**
   ```bash
   cd client
   npm install
   ```

3. **Environment Configuration:**
   - Review `.env.example` at the project root.
   - Configure `server/.env` (a local development `server/.env` is already present with `PORT=5000`, `MONGODB_URI=mongodb://127.0.0.1:27017/csms_garage`, and a development `JWT_SECRET`).
   - **Important:** Do not commit `.env` files to version control.

4. **Ensure MongoDB is running:**
   - Start your local MongoDB service (`net start MongoDB` on Windows or `mongod --dbpath <your-data-dir>`).

5. **Seed Demo Data (Repeatable):**
   ```bash
   cd server
   npm run seed
   ```

---

## Running the Application

Open two terminals:

1. **Start Backend (`server/`):**
   ```bash
   cd server
   npm run dev
   ```
   Backend runs on `http://localhost:5000`.

2. **Start Frontend (`client/`):**
   ```bash
   cd client
   npm run dev
   ```
   Frontend runs on `http://localhost:5173` (Vite proxies `/api`, `/uploads`, and `/socket.io` to `http://localhost:5000`).

---

## Demo Accounts (Seeded)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@apexauto.local` | `Admin@123` |
| **Mechanic** | `mechanic@apexauto.local` | `Mechanic@123` |
| **Customer** | `customer@apexauto.local` | `Customer@123` |
| **Support Agent** | `support@apexauto.local` | `Support@123` |

Additional seeded accounts:
- Mechanic 2: `priya.mech@apexauto.local` / `Mechanic@123`
- Customer 2 (marketing opted out): `neha.cust@apexauto.local` / `Customer@123`

---

## Configuring Razorpay (Test Mode) Later

The application starts cleanly without Razorpay credentials and displays online checkout as disabled while Cash and UPI manual payment recording remain active.

To enable Razorpay online checkout:
1. Create a Razorpay account and switch to **Test Mode** in the Razorpay Dashboard.
2. Generate Test API keys (`Key ID` starting with `rzp_test_...` and `Key Secret`).
3. Add them to `server/.env`:
   ```env
   RAZORPAY_KEY_ID=rzp_test_your_key_id
   RAZORPAY_KEY_SECRET=your_key_secret
   ```
4. Restart the backend server. Orders are created server-side via `POST /api/payments/razorpay/order` and verified via HMAC-SHA256 signature verification at `POST /api/payments/razorpay/verify`.

---

## Configuring Email (Nodemailer SMTP) & Email Policy

The application starts cleanly without SMTP credentials (skipping email delivery gracefully without crashing).

### Strict Four-Category Email Policy
This system strictly restricts automated/manual emails to **four categories only**:
1. **OTP / Authentication Emails** (registration & verification with SHA-256 hashed OTP, expiry, cooldown, and attempt limits)
2. **Invoice Emails** (issued on invoice generation with PDF attachment, plus Admin resend with duplicate guard)
3. **Promotional Offer Emails** (triggered explicitly by Admin campaigns; excludes `marketingOptOut: true` customers)
4. **Maintenance Reminder Emails** (scheduled `node-cron` job or manual Admin trigger; deduplicated per vehicle/interval/period)

No emails are sent for bookings, status transitions, inspections, estimate decisions, payments, tickets, chat, or feedback.

### How to Enable SMTP Later
Add your SMTP credentials (e.g., Mailtrap, Gmail App Password, or Brevo/SendGrid SMTP) to `server/.env`:
```env
SMTP_HOST=sandbox.smtp.mailtrap.io
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_smtp_username
SMTP_PASS=your_smtp_password
EMAIL_FROM="ApexAuto Service Centre <no-reply@apexauto.local>"
```
Restart the backend server, then verify by sending an OTP from Customer Profile or triggering a Maintenance Reminder check from the Admin Insights page.

---

## API Overview

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/send-otp`, `POST /api/auth/verify-otp`, `GET /api/auth/me`
- `GET/POST/PUT/DELETE /api/services`
- `GET/POST/PUT /api/vehicles`, `GET /api/vehicles/:id/passport`, `POST /api/vehicles/:id/passport/records`
- `GET /api/bookings/slots`, `GET/POST /api/bookings`, `PATCH /api/bookings/:id/{confirm,reschedule,cancel}`, `POST /api/bookings/:id/check-in`
- `GET /api/job-cards`, `GET /api/job-cards/:id`, `PATCH /api/job-cards/:id/{assign-mechanic,work,status}`, `POST /api/job-cards/:id/quality-check`
- `GET/PUT /api/inspections/job-card/:jobCardId`, `POST /api/inspections/job-card/:jobCardId/images`
- `GET/POST /api/estimates`, `PATCH /api/estimates/:id/decide`
- `GET/POST /api/invoices`, `GET /api/invoices/:id/pdf`, `POST /api/invoices/:id/resend-email`
- `GET /api/payments`, `POST /api/payments/manual`, `POST /api/payments/razorpay/{order,verify,failed}`
- `GET /api/loyalty/summary`, `GET/POST/PUT/DELETE /api/loyalty/offers`, `POST /api/loyalty/offers/:id/campaign`
- `GET /api/insights/{admin,customer,reminders}`, `POST /api/insights/reminders/trigger`
- `GET/POST /api/support/tickets`, `GET/PATCH /api/support/tickets/:id`, `POST /api/support/tickets/:id/messages`
- `GET/POST /api/feedback`
- `GET/PUT /api/settings`

---

## Known Limitations

- Live Razorpay checkout and SMTP email delivery require valid external test/SMTP credentials in `server/.env` (unconfigured integrations are safely disabled with clear UI notices).
- Inspection photo uploads are stored locally on the server under `server/uploads/inspections/` rather than external cloud object storage.
