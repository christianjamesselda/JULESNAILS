# Jules Nail Studio messaging

## Release

Work through these steps in order. **If Jules Nail Studio already takes bookings, use the existing database path in Step 2.** Keep the current site running until the database and settings are ready.

### 1. Find the right project

1. Open PowerShell. On Jules’s computer, paste this entire block. It selects the inner website folder and adds the local Node.js tools to this terminal. Repeat this block whenever you open a new PowerShell terminal, including for Steps 5 and 6.

```powershell
$project = "$HOME\Downloads\JULESNAILS-main"
Set-Location "$project\JULESNAILS-main"
$env:Path = "$project\node-v22.16.0-win-x64;$env:Path"
node.exe --version
npm.cmd --version
npx.cmd --version
```

2. Check for three version numbers starting with Node.js `v22.16.0`. If you moved the download, change `$project` to the folder containing both `node-v22.16.0-win-x64` and the inner `JULESNAILS-main` folder.
3. In the same terminal, run these commands one at a time. Stop if a command reports an error.

```powershell
npm.cmd ci
npm.cmd run build:studio
npm.cmd run build:nail-3d
```

4. Open Cloudflare → **Workers & Pages**. Find the Pages project serving **julesnails.shop** and the separate **jules-nail-studio-reminders** worker.
5. Check which GitHub repository and production branch Pages uses. Wait until Step 5 to push changes to that branch.

**Checkpoint** Both builds finish without errors and you have identified the live Pages project.

### 2. Prepare Neon

#### Existing booking database

1. Open your Neon project. Select the production branch and database used by the site's `DATABASE_URL`.
2. Create a backup or a separate recovery branch from the current production state. Record its name and creation time. Confirm you can access it before continuing.
3. Open **SQL Editor**. Recheck the selected branch, database and role. Use the private database owner used by Pages and the worker.
4. Run this read-only check.

```sql
SELECT current_database(), current_user,
       to_regclass('public.chat_threads') AS existing_chat;

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'appointments'
  AND column_name IN ('booking_kind', 'duration_minutes');

SELECT pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.appointments'::regclass
  AND conname = 'appointments_status_check';
```

5. Look for both column names and the word `completed` in the status constraint. If either check fails, review the matching updates in [schema.sql](schema.sql) on a test branch before applying them to production.
6. If `existing_chat` shows `chat_threads`, skip the migration and run the verification query in Step 3. The migration is designed to run once.

#### Brand-new, empty database only

1. Select the empty database in Neon's SQL Editor.
2. Open [schema.sql](schema.sql), copy the entire file into the editor and run it.
3. Run the read-only check above. Confirm both columns and the completed status are present.

### 3. Add and verify the chat tables

1. Confirm the selected database and role once more. Check that custom default grants do not give public or browser-facing roles access to new tables.
2. If `existing_chat` was empty, open [chat.sql](chat.sql). Copy everything from `BEGIN;` through `COMMIT;` into the SQL Editor and run it together.
3. If the editor reports an error, stop before deploying. Save the error message and check the selected database and role.
4. Run this verification query.

```sql
SELECT to_regclass('public.chat_threads') AS conversations,
       to_regclass('public.chat_messages') AS messages,
       to_regclass('public.chat_images') AS images,
       to_regclass('public.chat_bookings') AS booking_links;
```

**Checkpoint** All four results show object names. If any result is empty, investigate the migration before proceeding.

### 4. Check Cloudflare settings

1. Open the Pages project → **Settings → Variables and Secrets**. Choose **Production**.
2. Check the settings below. Preserve working values. Store passwords, connection strings and keys as secrets.
3. Open the reminder worker's settings separately. Check the **Both** entries there too. For a new worker, configure the worker before enabling its scheduled jobs.

| Where | Setting | Value |
| --- | --- | --- |
| Both | `DATABASE_URL` | Same pooled Neon connection string |
| Both | `JULIA_EMAIL` | Owner's notification email address |
| Pages only | `ADMIN_PASSWORD` | Existing dashboard password |
| Pages only, optional | `CHAT_DELAY_MINUTES` | Positive whole number, default `5` |

4. Check the existing email provider on **both** services.
   - **Google Apps Script** uses `GOOGLE_MAILER_URL` ending in `/exec` and `GOOGLE_MAILER_KEY`. The older `MAIL_WEBHOOK_URL` and `MAIL_WEBHOOK_KEY` names also work. Leave a working `Code.gs` unchanged.
   - **Cloudflare Email** uses `CF_EMAIL_ACCOUNT_ID`, `CF_EMAIL_API_TOKEN` and `CF_EMAIL_FROM`. A configured Cloudflare token takes precedence over Google.
5. Save the settings. Keep credentials out of GitHub, screenshots and the website folder.

### 5. Publish the website and reminder worker

1. Push the updated project files and lockfile to the production branch identified in Step 1. Exclude local secrets and `node_modules`.
2. In Pages → **Deployments**, wait for the production deployment to succeed. If the code was already deployed before you saved the settings, redeploy it.
3. Open [Jules Nail Studio](https://julesnails.shop) and check that **Chat with Jules** appears in the booking section.
4. From the same PowerShell folder, sign in to Cloudflare if needed. Check the account before running the deploy command.

```powershell
npx.cmd wrangler login
npx.cmd wrangler whoami
```

5. Deploy the reminder worker using its own configuration.

```powershell
npx.cmd wrangler deploy --config wrangler.reminders.toml
```

6. Open the worker's scheduled triggers. Confirm both schedules are present.

| Schedule | Purpose |
| --- | --- |
| `*/30 * * * *` | Appointment reminders every 30 minutes |
| `* * * * *` | Unread email checks and cleanup every minute |

**Checkpoint** The Pages deployment succeeded, both schedules are listed and the worker logs show no database or email configuration errors.

### 6. Optional browser notifications

Skip this section if you only need in-app alerts and email.

1. If you already have VAPID keys, reuse them. Otherwise, run this once in a private terminal.

```powershell
npx.cmd web-push generate-vapid-keys
```

2. In Pages production settings, save the public value as `VAPID_PUBLIC_KEY` and the private value as a secret named `VAPID_PRIVATE_KEY`. Keep the private key confidential.
3. Check that `JULIA_EMAIL` is set, then redeploy Pages.
4. Open a conversation on the HTTPS site. Select **ⓘ → Enable browser alerts** and allow notifications. Repeat on each supported device. Turn on sound separately if desired.

### 7. Test before announcing the feature

Use two mailboxes you control and separate browser profiles. A live test booking reserves a real slot. Choose an agreed test time and release it afterward.

- [ ] As the client, open **Chat with Jules**, enter a name and email, and open the verification email within 15 minutes.
- [ ] Send a photo and caption. As the owner, open **Messages**, check the unread count and reply.
- [ ] Return to the client chat. Check the reply, quote it and refresh the page. Confirm the history remains.
- [ ] Book with the same email. Open the chat link in the booking email and confirm the original conversation and appointment card appear.
- [ ] Open **Message Client** from the owner appointment record. Confirm it opens the same conversation.
- [ ] Leave several messages unread for the configured delay plus one worker check. Expect one grouped email. Read the chat, then check that promptly read messages do not generate another email. Failed deliveries retry after ten minutes.
- [ ] If push is enabled, put the browser in the background and send another message from the other profile.
- [ ] On a phone, test the camera, photo picker, keyboard and minimize button.
- [ ] Verify the second mailbox in a separate client profile. Confirm it cannot see the first client's conversation or photos.
- [ ] Release the test appointment, then check Neon storage and Cloudflare request usage.

For a staging deployment, use a separate database and change the production links in `lib/chat-mail.js`, `lib/booking-link.js`, `lib/booking-email.js` and `functions/api/bookings.js` before testing.

## How it works

* The existing booking system has no client login, phone or service field. The verified mailbox is the client identity. Shared mailboxes share history. Each normalized address has one thread. The chat_bookings view joins all its past and future appointments, including completed appointments. Use the same email when booking. The card shows booking kind, date, time and status. Booking IDs alone never authorize chat. An expired session requires fresh verification.
* The private verification link is single-use for 15 minutes. A secure HttpOnly cookie lasts 30 days. Signing out in client details revokes all chat sessions, pending links and push subscriptions for that mailbox. The dashboard retains the site's existing owner sign-in. Only owners can read private notes or edit replies, the welcome and starters. To change or remove a quick reply, edit or delete its line under Messages → Chat settings.
* Active chats poll for changes every 2.2 seconds after the previous response, with slower checks when minimized or hidden. No socket service is needed. The latest 30 messages load first. Read receipts advance when the focused chat is at the bottom. Sending a message never edits a booking. Saving a reference explicitly replaces the appointment photo after confirmation. The original message stays in the thread. Chat references are excluded from the booking-status photo response.
* CHAT_MAX_IMAGES and CHAT_MAX_MB can lower the defaults of 5 images and 10 MB per original on Pages. Browsers convert JPEG, PNG and WebP to JPEG up to 2200 pixels, with separate 300-pixel thumbnails. The API checks normalized JPEG structure, dimensions and size. The original never reaches the server. Images live in Neon as private data URLs. Fetching them requires a matching authenticated participant and a five-minute signed endpoint. Plan for database use and backups, especially for a high volume of photos.
* Archiving hides a thread from the default inbox. A new message brings it back. There is no existing automatic chat retention period. Sent messages and attachments remain until authorized database deletion. Deleting an appointment removes the association, leaving the thread available. To erase an entire thread, remove related uploads, messages, keys, then the thread in one authorized database transaction. Check separately for copied appointment references and backups.
