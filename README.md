# FormForge

A form builder: describe a form and let AI draft it, edit it by drag and drop,
publish it at a public link, then review and export the responses.

**Status: prototype, kept as a reference.** It is no longer being developed as a
product. The main loop is built, but you need your own accounts for every
service below and there is no hosted version.

## What works

- AI drafts of a form from a description, and a drag-and-drop editor.
- Conditional fields, themes, a response limit and a closing date.
- Published forms at `/f/<slug>`. Editing a published form does not change it
  until you publish again.
- Response list, simple analytics, CSV export and email notifications.
- Paid plans through Stripe checkout and billing portal.

## Limits

- Only the number of forms (3 on Free) is enforced per plan. The other plan
  limits in `src/server/billing/stripe.ts` are listed but not checked.
- File upload needs a signed-in user, so visitors cannot use file fields.
- Team collaboration and API access are design experiments, not features.
- Rate limits are kept in memory, so they reset on restart and are not shared
  between servers.

## Set up

Needs Node.js 22, pnpm 10 and a PostgreSQL database on
[Neon](https://neon.tech) (the app uses Neon's driver).

1. Install the packages.

   ```bash
   pnpm install
   ```

2. Create a file named `.env.local` in the project folder with every variable
   below. The app will not start without the public ones, and submitting a form
   fails until all of them are set.

   | Service | Variables |
   | --- | --- |
   | App | `NEXT_PUBLIC_APP_URL` (`http://localhost:3000` for development) |
   | Neon | `DATABASE_URL` |
   | Clerk (sign-in) | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |
   | OpenAI (drafts) | `OPENAI_API_KEY` |
   | Cloudflare Turnstile (spam check) | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
   | Resend (email) | `RESEND_API_KEY` |
   | Stripe (plans) | `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
   | AWS S3 (uploads) | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `AWS_REGION` |

3. Create the tables. The database command does not read `.env.local`, so pass
   the address in the shell.

   ```bash
   DATABASE_URL='postgresql://...' pnpm db:push
   ```

4. Start the app and open <http://localhost:3000>.

   ```bash
   pnpm dev
   ```

### Stripe

Plans are found by lookup key, so create two monthly prices in Stripe with the
lookup keys `formforge.pro.monthly` and `formforge.business.monthly`.

Send these events to `/api/webhooks/stripe`: `checkout.session.completed`,
`customer.subscription.updated` and `customer.subscription.deleted`.

## Develop

```bash
pnpm lint
pnpm test
pnpm build
```

Built with Next.js, tRPC, Drizzle ORM and Tailwind CSS. Server code is in
`src/server/`, the public form in `src/app/f/`, and the database tables in
`src/server/db/schema.ts`.

## Reusing this project

If you start over from this code, build one loop first: describe a form, review
the draft, publish it, collect responses, export them. Leave billing, teams, API
keys and webhooks until that loop has users.
