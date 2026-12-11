# Turning on the new bot and site features

Everything is in the code. These steps need your Vercel and Firebase accounts (about 10 minutes).

## 1. Vercel → project → Settings → Environment Variables

You already have `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GEMINI_API_KEY`,
`FIREBASE_SERVICE_ACCOUNT`, `GMAIL_USER` and `GMAIL_APP_PASSWORD`. Add one more:

| Name | Value | What it does |
| --- | --- | --- |
| `CRON_SECRET` | any long random text (letters and digits) | only Vercel can start the 8:00 morning job |

Optional: `TELEGRAM_ADMIN_CHAT` (a chat or group id) still works, but you no longer need it.
Signing in to the bot as an admin (step 4) is enough.

## 2. Firebase → Firestore → Rules

Paste the new `firestore.rules` from this repo and press **Publish**
(it adds public read for the view/like counters).

Optional, to keep the database tidy: Firestore → **TTL policies** → collection `seen`, field `exp`.

## 3. Deploy, then refresh the bot's menu

Merge the branch into `main` (Vercel deploys it). The bot updates its menu by itself
on the first message after each deploy. Optional (only if the menu looks old), open once in a browser:

```
https://oltin-rose.vercel.app/api/telegram?setup=<your TELEGRAM_WEBHOOK_SECRET>
```

That re-connects the bot and refreshes the menu (/login, /balance, /listings).

## 4. Sign in to the bot as the admin

In @OltinAssistantBot: `/login` → type the admin email → type the admin password
(the bot deletes the message straight away). The bot then shows the 👑 admin commands:

- every new request (website form, website assistant, bot) arrives in this chat, with 📞 / 📅 / ✅ buttons
  that change the status in the admin panel too
- `/stats`: numbers for today and this week
- `/leads`: requests nobody has called yet
- `/report`: the morning report now (it also comes by itself every day at 8:00)

Any account in the Firestore `admins` collection is an admin in the bot too, the same as on the website.

## What clients get

- `/login` with the website email: a password, or a 6-digit code by email (the same accounts as the website)
- `/balance`: the same balance as the website; top up or pay a listing's plan right in the chat
- `/listings`: their listings, with 👁 views and ❤️ likes
- **Book a viewing**: day and time buttons (the website's slots; taken ones are hidden), then the phone number
- voice messages in Uzbek, Russian or English are understood (Gemini; Groq or OpenAI as a backup)
- 🎬 video tours of every home
- on the morning of a viewing: a reminder; a day or more after looking closely at a home without booking: one friendly follow-up (with a "no reminders" button)

## The weekly email

On Mondays, people with a confirmed email get "Homes worth a look this week" (3 homes, in their language),
at most once a week, with a one-click unsubscribe link. It is sent from your Gmail, which allows about
500 emails a day, so the job sends at most 300 per Monday.

## Checking that it runs

Vercel → project → **Cron Jobs** shows the 8:00 job (`/api/cron`, 03:00 UTC). To run it by hand:
`https://oltin-rose.vercel.app/api/cron?key=<TELEGRAM_WEBHOOK_SECRET>&only=report`
(`only=` can be `report`, `remind`, `follow` or `digest`).
Errors show in Vercel → **Logs**.

## Card payments in the bot (Click or Payme)

Top-ups in the bot use Telegram's own payment form. The card is typed into the payment
provider's secure page inside Telegram; Oltin never sees or stores card numbers. The balance
goes up only after the provider confirms the payment, each payment counts once, and every invoice
is signed so its amount and receiver can't be changed.

1. In Telegram, open **@BotFather** → `/mybots` → **OltinAssistantBot** → **Payments**.
2. Pick **Click** or **Payme** (Uzbekistan).
   - First choose the **test** version (for example "Click Test"). BotFather gives a token with `:TEST:` in it.
   - For real money, connect the **live** version. Click or Payme will ask you for a merchant contract.
3. Vercel → oltin → Settings → Environment Variables → add the token (type **Sensitive**):
   - Click: `TELEGRAM_PAYMENT_TOKEN_CLICK`
   - Payme: `TELEGRAM_PAYMENT_TOKEN_PAYME`

   Add one or both. With both, the client picks "Click" or "Payme" after choosing the amount.
   Then Deployments → ⋯ on the latest → **Redeploy**.

Clients can pick 100 000, 500 000, 1 000 000 or 5 000 000 so'm, or tap **✏️ Other amount** and type any amount from 15 000 to 50 000 000 so'm.

With a test token the bot says "Test mode: no real money is charged", and the website's demo card still works.
With a live token the website's demo card switches off by itself and sends people to the bot for card top-ups.

### Test money (admins only)

Signed in to the bot as an admin (`/login`):

- `/balance + 500000`: adds 500 000 so'm to your own balance
- `/balance + 500000 client@mail.com`: adds it to a client's balance

Each one is recorded in the balance history as a test top-up with who added it.
