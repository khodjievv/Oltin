# Owner sign-in, Pro / Pro+ and payments

The site has sign-in (Google, Apple, Facebook, Microsoft, phone), an SMS code to confirm the phone,
the Pro / Pro+ plans, the listing form with photos and the Payme / Click buttons.
Until the steps below are done it runs as a **demo**: it says so in the sign-in window,
the code is shown on screen instead of sent by SMS, and listings stay in that browser only.

## 1. Firebase (sign-in, listings, photos)

1. Create a project at https://console.firebase.google.com and add a **Web app**.
2. Paste its config into `ACCOUNT.firebase` in `src/data.js` (these values are public by design).
3. **Authentication → Sign-in method**: turn on Google, Apple, Facebook, Microsoft and Phone.
   - Apple needs an Apple Developer account (Services ID + key); Facebook and Microsoft need an app id + secret from them.
   - Phone: add your site's domain under **Authorized domains**.
4. **Firestore** and **Storage**: create both, then publish `firestore.rules` and `storage.rules` from this repo
   (`firebase deploy --only firestore:rules,storage` or paste them in the console).
5. Plan: Storage and SMS beyond the small free amount need the pay-as-you-go **Blaze** plan.
   SMS to Uzbekistan is billed per message.

## 2. Payme and Click

1. Sign a merchant contract with Payme (business.payme.uz) and Click (merchant.click.uz).
2. Put the public ids in `ACCOUNT.payme` / `ACCOUNT.click` in `src/data.js`.
   In the Payme cabinet name the account field `order_id`; Click receives the listing id as `transaction_param`.
3. **Still to build:** the payment callback server. Payme (Merchant API: CheckPerformTransaction,
   CreateTransaction, PerformTransaction, CancelTransaction, CheckTransaction) and Click (Prepare / Complete)
   call your server; when a payment completes it must set the listing's `status: "live"` and
   `expires: <now + 30 days, in ms>` with the Firebase Admin SDK. The browser can never do this:
   `firestore.rules` blocks it.
   Keep the Payme key, Click secret and Firebase service account only in the server's secrets,
   never in `src/data.js`.

Prices and photo limits per plan are in `ACCOUNT.plans` in `src/data.js`.
