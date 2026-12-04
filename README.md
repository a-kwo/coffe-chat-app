# Boba Chats

Find someone to talk shop with. Members describe what they’ve worked on and what they want to learn. Boba Chats ranks reciprocal matches first, then people who can teach in one direction, with shared curiosity as a smaller signal. Matches update when you save your profile or return to the matches tab and the last refresh was at least a minute ago. You can also refresh on demand.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite and create an account with a username and password.

Visitors can use **Browse people** before signing in. Signed-in members can open it from the header to browse beyond their matches. Members can publish or remove a separate listing with a nickname, work topics, and interests from **Public listing** on the matches screen. Individual profiles are separate from public listings. The directory shows opted-in member listings and clearly labeled fictional examples. Example matches are labeled and support practice scheduling with simulated times. Practice selections stay in memory in the current tab.

Use **Request chat** on a member’s directory card to reach out without a match. The other person can accept or decline under **Chat requests**. Accepted requests unlock the same availability grid as a match. Any example card also offers **Try a chat**, which opens its practice grid.

Select **Find a time** on a match to share 30-minute options for the next seven days. The grid uses your local time zone. When both people save their selections, the grid highlights the overlap.

## Connect Supabase

1. Create a Supabase project and apply the migrations in [supabase/migrations](supabase/migrations) in order. Use the dashboard SQL Editor, or run `supabase db push` from an already linked project.
2. Copy `.env.example` to `.env.local` and set the project URL and browser-safe publishable key from Supabase. Restart Vite.
3. Deploy the username registration function with `supabase functions deploy register-username` from a linked project. The signup handler is public, validates input, and applies a database-backed quota. Its Supabase service key stays in the function's environment.
4. Test in two browser sessions with separate usernames. Create profiles with overlapping topics, then refresh the matches.

Supabase manages password hashing and sessions. Usernames use a non-deliverable internal identifier. The app never collects an email address during signup. Username password resets are unavailable. Use a first name or nickname in your profile and leave contact details out.

Run `npm run build` to produce a static build in `dist/`. Set the same public environment variables in your host's build settings. Share the hosted app with a group that already has technical interests in common so new members have someone to match with.

## GitHub Pages

The Pages workflow builds the app when changes reach `main`. A repository maintainer must enable GitHub Actions as the publishing source under **Settings → Pages**. Private repositories need a GitHub plan that supports Pages.

To enable live accounts and matches, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as GitHub Actions repository variables. The publishable key is included in the browser build. Both variables are required for sign-in and browsing.
