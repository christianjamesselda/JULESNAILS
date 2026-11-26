# Jules & Nails — Cloudflare Pages setup

The site uses Cloudflare Pages Functions for its API and Neon PostgreSQL for shared bookings. A database constraint prevents duplicate appointments. Julia confirms requests from the studio dashboard; email uses Google Apps Script under Julia’s Gmail account.

## Connect GitHub and Cloudflare

1. Create a **private** GitHub repository and push this project to its `main` branch. Do not upload `.env` files or credentials.
2. In Cloudflare, open **Workers & Pages → Create application → Pages → Import an existing Git repository** and choose the GitHub repository. Cloudflare automatically deploys future pushes.
3. Use the repository root as the root directory, `exit 0` as the build command, and `.` as the build output directory. `wrangler.toml` configures Pages Functions for this project.

Cloudflare’s [static HTML Pages guide](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/) has the Git import steps.

## Database and booking email

1. Create a Neon PostgreSQL database and run `schema.sql` once in Neon’s SQL Editor. Copy its pooled connection string.
2. Create a Google Apps Script project from `mailer/Code.gs` while signed in to Julia’s Gmail account. Add a Script Property named `MAIL_WEBHOOK_KEY` with a long random value. Deploy it as a Web app that executes as Julia and allows anyone to access it; approve email sending and copy its `/exec` URL. Google documents [web app deployment](https://developers.google.com/apps-script/guides/web).
3. In the Cloudflare Pages project, open **Settings → Variables and Secrets** and add `DATABASE_URL`, `ADMIN_PASSWORD`, `GOOGLE_MAILER_URL`, `GOOGLE_MAILER_KEY` (the same value as the Apps Script key), and `JULIA_EMAIL=diegajuliamay@gmail.com`.
4. Redeploy after adding environment variables.

Customers don’t need accounts. Julia opens **Julia’s studio** and enters the private admin password. Pending requests reserve their slot until Julia confirms, declines, or cancels them. Appointment times use Philippine time. Keep passwords and service keys private; enter them in the provider dashboards, not in chat.

## Hostinger domain

Add the purchased domain to Cloudflare, update its nameservers in Hostinger to the nameservers Cloudflare provides, then add the domain in the Pages project’s **Custom domains** settings. Do this after the Pages project has its first successful deploy.
