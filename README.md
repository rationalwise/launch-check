# Launch Check

Paste the address of a web app and get a plain list of what to fix before launch, starting with the serious things.

![A sample report with a red tag that says “Do not launch yet”](docs/report.png)

Apps built quickly, often with an AI builder, tend to go live with the same leftovers: a private key in the page code, Stripe still in test mode, a tab that says “Vite + React + TS”. This finds them in a few seconds and says what to do in words a non-developer can follow.

## Run it

You need Node 22 or newer. There are no accounts or API keys to set up.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and press **Show a sample report**, or check a site of your own.

To check an app that is still on your computer, copy `.env.example` to `.env.local` and set `ALLOW_LOCAL=true`. Leave it off on a public server.

## What it checks

| Fix first | Worth fixing |
| --- | --- |
| Private keys in the page code (Supabase, Stripe, OpenAI, AWS and others) | Links to `localhost` left in the code |
| No https | http visitors not sent to https |
| Hidden from search engines by mistake | Missing browser protection headers |
| Stripe in test mode | Source code open to download |
| Starter template title | No description or share preview |
| Not set up for phones | Broken addresses that answer as if they exist |

It also looks at the server's first answer, the tab icon and the page language.

## How it works

1. `src/lib/collect.ts` opens the page, its own scripts and a few standard files. It only asks for what a visitor's browser could ask for. It doesn't sign in, submit forms or guess at hidden files.
2. `src/lib/checks.ts` turns that into results. Each check is a small function that never touches the network, so it is easy to read, test and add to.
3. `src/app` shows the report. The sample report runs through the same checks as a real one.

Two parts took the most care:

- **Opening addresses that strangers type in.** Without protection, someone could use the server to reach its own private network. `src/lib/safe-fetch.ts` checks the real IP at the moment it connects and again on every redirect, and it limits size and time.
- **Avoiding false alarms on keys.** Supabase's public key and its private `service_role` key look alike, so the check reads the role inside the token. Keys are shortened before they leave the server.

## Tests

```bash
npm test
npm run typecheck
```

The tests cover each kind of private address, the key detection, and a full check against a small real server.

## What it can't tell you

It sees what a visitor sees. It can't tell whether one customer can open another customer's data, whether emails arrive or whether backups work. The report lists those to test by hand. It isn't a security audit, and it only reads the scripts named in the page, not ones loaded later.

The limit of 10 checks a minute is kept in memory, so use a shared store if you run more than one server.

## About

A sample project by Mazedul Islam, built with Next.js, React and TypeScript. The flower shop in the sample report is invented. MIT license.
