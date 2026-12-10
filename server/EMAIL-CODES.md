# Email codes (sign in without a password)

A visitor types their email, gets a 6-digit code, and types it into the padlock.
The code is made, emailed and checked by two small Vercel functions in `api/`.
Until the three secrets below are set, the site says "Email codes are not switched on yet"
and offers the password form instead, so nothing breaks.

## Safety built in
- Only a salted hash of each code is stored (Firestore `otp` collection). Visitors cannot read it.
- A code works for 10 minutes and works once. After 5 wrong tries it is thrown away.
- One new code per email every 45 s, and at most 8 per internet address per hour.
- The admin account cannot use email codes; it keeps its password.

## One-time setup (about 10 minutes)

1. **Gmail app password** (the codes are sent from your Gmail):
   - Turn on 2-Step Verification for the Gmail account: https://myaccount.google.com/security
   - Make an app password: https://myaccount.google.com/apppasswords (name it "Oltin").
     Google shows 16 letters. Copy them. That is `GMAIL_APP_PASSWORD`. It is not your normal password.
   - Gmail sends up to about 500 emails a day for free.

2. **Firebase service-account key** (lets the server sign people in):
   - https://console.firebase.google.com → project **oltin-877da** → ⚙ Project settings → **Service accounts**
     → **Generate new private key**. A `.json` file downloads.
   - Keep this file private. Never put it in the repo (`.gitignore` already blocks the usual file names).

3. **Put the secrets in Vercel**: https://vercel.com → project **oltin** → Settings → **Environment Variables**,
   add for Production (and Preview if you like):

   | Name | Value |
   | --- | --- |
   | `FIREBASE_SERVICE_ACCOUNT` | open the .json file in Notepad, copy all of it, paste |
   | `GMAIL_USER` | your Gmail address |
   | `GMAIL_APP_PASSWORD` | the 16 letters from step 1 |

4. **Redeploy**: Vercel → Deployments → the newest one → ⋯ → **Redeploy** (secrets apply only to new deploys).

5. **Try it**: on the site, Sign in → Continue with email → type your email → Email me a code.
   No email? Look in Spam and mark it "Not spam" once.

If something fails, Vercel → project → **Logs** shows lines starting with `otp-send` or `otp-verify`.
