# Jules & Nails — Cloudflare Pages setup

The site uses Cloudflare Pages Functions for its API and Neon PostgreSQL for shared bookings. A database constraint prevents duplicate appointments. Jules confirms requests from the studio dashboard; email uses Google Apps Script under Jules’ Gmail account.

## Project layout

- `index.html`, `booking-status.html`, `app.js`, and `styles.css` are the website entry points and shared stylesheet.
- `lib/client/` contains browser features for booking, the owner dashboard, the Nail Lookbook, and the portfolio. `lib/vendor/` contains the checked-in browser bundle built with `npm run build:studio`.
- `functions/api/` contains the Cloudflare Pages API routes. The other modules in `lib/` cover shared scheduling, database access, and email templates.
- `workers/` contains the scheduled reminder Worker, `mailer/` contains the Google Apps Script mailer, and `schema.sql` defines the database tables.

## Connect GitHub and Cloudflare

1. Create a **private** GitHub repository and push this project to its `main` branch. Do not upload `.env` files or credentials.
2. In Cloudflare, open **Workers & Pages → Create application → Pages → Import an existing Git repository** and choose the GitHub repository. Cloudflare automatically deploys future pushes.
3. Use the repository root as the root directory, `exit 0` as the build command, and `.` as the build output directory. `wrangler.toml` configures Pages Functions for this project.

Cloudflare’s [static HTML Pages guide](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/) has the Git import steps.

## Database and booking email

1. Create a Neon PostgreSQL database and run `schema.sql` once in Neon’s SQL Editor. Copy its pooled connection string.
2. Create a Google Apps Script project from `mailer/Code.gs` while signed in to Jules’ Gmail account. Add a Script Property named `MAIL_WEBHOOK_KEY` with a long random value. Deploy it as a Web app that executes as Jules and allows anyone to access it; approve email sending and copy its `/exec` URL. Google documents [web app deployment](https://developers.google.com/apps-script/guides/web).
3. In the Cloudflare Pages project, open **Settings → Variables and Secrets** and add `DATABASE_URL`, `ADMIN_PASSWORD`, `GOOGLE_MAILER_URL`, `GOOGLE_MAILER_KEY` (the same value as the Apps Script key), and `JULIA_EMAIL=diegajuliamay@gmail.com`.
4. Redeploy after adding environment variables. The booking API also accepts `MAIL_WEBHOOK_URL` and `MAIL_WEBHOOK_KEY` as fallback Cloudflare variable names.

Customers don’t need accounts. Jules opens **Owner** and enters the private admin password. Pending requests reserve their slot until Jules confirms, declines, or cancels them. Scheduling uses the `Asia/Manila` timezone. Keep passwords and service keys private; enter them in the provider dashboards, not in chat.

## Switch booking email to Cloudflare Email Sending

1. In Cloudflare, enable **Email Sending** and onboard a sending domain, such as `mail.julesnails.shop`. Complete the DNS setup shown by Cloudflare. Sending to customers’ email addresses requires **Workers Paid**. See [Cloudflare Email Sending setup](https://developers.cloudflare.com/email-service/get-started/send-emails/).
2. Create a Cloudflare API token limited to this account with **Email Sending: Edit** permission.
3. In the Pages project’s **Production** variables and secrets, set `CF_EMAIL_ACCOUNT_ID` to the account ID, `CF_EMAIL_FROM` to an address on the onboarded sending domain (such as `bookings@mail.julesnails.shop`), and `CF_EMAIL_API_TOKEN` as an encrypted secret. Set the token last, then redeploy Pages. A configured token switches all booking emails to Cloudflare. Before the token is configured, the API continues to use the existing Google mailer.
4. Submit a booking using a test inbox and verify the receipt and Jules’ alert. Select **Confirm & email** on the test booking, or **Resend confirmation** on an existing confirmed booking. Check **Email Sending → Activity** for the send status.

## Verify Google Apps Script booking email

In Jules’ Apps Script editor, run `authorizeMailer` and grant the requested permission. The execution log shows the remaining daily email quota. For an existing deployment, go to **Deploy → Manage deployments → Edit**, select **New version**, then deploy so the existing `/exec` URL serves the updated script. Set **Execute as** to Jules and **Who has access** to **Anyone** so Cloudflare can call the script without signing in.

Confirm the Cloudflare Pages **Production** settings contain the deployed `/exec` URL and that the configured mailer key matches the Apps Script `MAIL_WEBHOOK_KEY`. Redeploy Pages. Submit a booking with a test inbox, verify the request receipt and Jules’ notification, then choose **Confirm & email** and verify the separate confirmation arrives. If a message fails, check Apps Script **Executions** and Cloudflare Pages Functions logs for the error code.

## Customer change requests

The `booking_changes` table is created on the first change request if the database user can create tables. Otherwise run its `CREATE TABLE IF NOT EXISTS booking_changes` statement from `schema.sql` in Neon. Jules reviews requests under **Owner → Booking requests**. A requested time is reserved only after approval.

## Customer cancellations

Clients can cancel pending or confirmed appointments from their private booking link at least 2 days (48 hours) before the scheduled start time. A cancellation releases the reservation immediately. The site sends the client a confirmation email and emails Jules the reason. The owner dashboard shows a cancellation notice and a **Cancelled by clients** filter with the reasons. If the database role cannot update the schema on the first cancellation, run the `customer_cancellation_reason` column migration from `schema.sql`.

## Enable automatic appointment reminders

In Neon, run the `CREATE TABLE IF NOT EXISTS booking_reminders` statement from `schema.sql`. Then deploy the separate scheduled Worker with `npx wrangler deploy --config wrangler.reminders.toml`. Set `DATABASE_URL` and the same mailer variables used in Pages in the Worker's settings. For Google Apps Script, use `GOOGLE_MAILER_URL` and `GOOGLE_MAILER_KEY` or their existing `MAIL_WEBHOOK_*` equivalents. For Cloudflare Email Sending, use `CF_EMAIL_ACCOUNT_ID`, `CF_EMAIL_FROM` and `CF_EMAIL_API_TOKEN`. Keep credentials in Cloudflare secrets.

The Worker checks every 30 minutes for confirmed appointments starting within the next 24 hours. Each booking gets one automatic delivery attempt, and the Worker records verified sends. A record with an empty `sent_at` means delivery was unverified. Check the existing mailer logs before sending a manual reminder. See [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) for schedule verification.

## Hostinger domain

Add the purchased domain to Cloudflare, update its nameservers in Hostinger to the nameservers Cloudflare provides, then add the domain in the Pages project’s **Custom domains** settings. Do this after the Pages project has its first successful deploy.

## Enable partial-day availability blocks

The first time Jules saves a partial-day block, the booking API adds the database column if it is missing. If the database role cannot alter the table, run this statement in the Neon SQL Editor for the database used by Cloudflare Pages Production. New databases get the column from `schema.sql`.

```sql
ALTER TABLE jules_settings
  ADD COLUMN IF NOT EXISTS time_blocks jsonb NOT NULL DEFAULT '[]'::jsonb;
```

In Jules’ **Availability** page, choose a date and a start and end time, then select **Block availability**. A time block hides every three-hour appointment that would overlap it. Leave both times blank to block the full day.

## Nail Art Portfolio

In Jules’ dashboard, open **Portfolio**, select one or more photos, add titles or descriptions if desired, and click **Upload photos**. Uploads are stored in Neon as web-sized JPEGs. Newly uploaded photos are hidden until you choose **Publish**. Use **Move up** and **Move down** to change their order.

The first upload creates the `nail_portfolio` table on existing sites. If the database role cannot create the table, run the `CREATE TABLE IF NOT EXISTS nail_portfolio` statement from `schema.sql` in the Neon SQL Editor for the production database.

## Manual bookings and urgent requests

Use **Owner → Booking requests → Add manual booking** to enter an after-hours appointment or record a completed visit. The form accepts an AM/PM start time and a duration in minutes. It sends the corresponding confirmation or completion email. Urgent customer requests appear first under **Needs review** and reserve their preferred time once confirmed.

The API adds two scheduling columns and replaces the active-slot index when the database role has schema permissions. If manual or urgent booking reports a setup error, run the **Manual and urgent appointments** block from `schema.sql` in Neon.

## Appointment completion and Love Notes Wall

In **Owner → Booking requests → Confirmed**, use **Mark completed & email** after the appointment has started. The first completion initializes the feedback table when the database role owns the appointments table. If the role lacks schema permissions, run the **Completion and Love Notes Wall** block from `schema.sql` in the production Neon SQL Editor.

The **Completed** filter shows verified email delivery, the latest send time, and any feedback. Use **Resend completion email** if needed. Resends use the original private link and are limited to one attempt every two minutes. **Love Notes & reviews** lets the owner publish or hide any submitted review. For private feedback, get permission from the client to share the rating, note, signature and any photo first. Confirming publication records that permission and publishes the review. Hiding a review keeps the permission on file.

Open **Love Notes & reviews** in the owner menu. **Create shared link** gives you one URL to send to any number of clients. **Replace shared link** makes the old URL inactive and keeps the notes already submitted. Clients must check the sharing permission box before submitting a Love Note. Photos are optional. Jules decides which notes to publish. The first link initializes the tables when the database role can create them. If that permission is unavailable, run the **Love Note invitations and the reusable link** block in `schema.sql`.

**Delete shared link** disables the shared URL. Previously issued personal invitations can be disabled with **Delete invite link**. Submitted notes stay on file when a link is deleted. **Delete review** removes that note, its rating, and any attached photo from Review Management and the public wall. The related booking and its email history stay on file.

## Nail Lookbook

Open **Owner → Nail Lookbook** to edit the starter price collections or add more. Use **Add Photos** to upload a batch or copy selected designs from the Nail Art Portfolio. Set a cover from **View Designs**. Only published collections and published designs appear on the customer site. Lookbook prices are reference prices and do not change the booking form or the customer's request.

The manager initializes the Lookbook tables and the three starter collections on first use. If your database role cannot create tables, run the **Nail Lookbook** block in `schema.sql` in Neon. The starter collections become visible with photos as the owner adds and publishes their examples.

## Browser design libraries

The site serves Lucide, Motion, and Embla Carousel from the checked-in browser bundle in `lib/vendor/studio.js`. If you change the library versions or icon exports, run `npm ci` and `npm run build:studio` before committing the bundle. Cloudflare Pages can serve it with the existing build settings.
