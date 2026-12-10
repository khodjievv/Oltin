# Oltin request inbox (Telegram)

The site's viewing and call-back forms send each request here; this Worker forwards it to your Telegram.

## One-time setup (about 10 minutes)

1. **Make a bot.** In Telegram, open @BotFather, send `/newbot`, follow the steps and copy the token it gives you.
2. **Find your chat id.** Send any message to your new bot, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy `chat.id`.
   For a group: add the bot to the group, write in the group, and use the (negative) id shown there.
3. **Deploy the Worker** (free Cloudflare account):
   ```
   cd server
   npx wrangler login
   npx wrangler secret put BOT_TOKEN
   npx wrangler secret put CHAT_ID
   npx wrangler deploy
   ```
   Put your site's address in `ALLOWED_ORIGIN` in `wrangler.toml` before deploying.
4. **Connect the site.** Copy the Worker URL that `deploy` prints
   (like `https://oltin-inbox.<you>.workers.dev`) into `inbox` in `src/data.js`, then rebuild the site.

The token stays in Cloudflare's secrets. Never put it in `src/data.js`, which every visitor can read.
