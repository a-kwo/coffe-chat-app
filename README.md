# Coffee Chat

Find someone to talk shop with. Members describe what they’ve worked on and what they want to learn. Coffee Chat ranks reciprocal matches first, then people who can teach in one direction, with shared curiosity as a smaller signal. Matches update when you save your profile or return to the matches tab and the last refresh was at least a minute ago. You can also refresh on demand.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite and choose **Try the demo**. The demo matches your profile against 18 fictional members using the same rules as the database. Write your own profile or use **Fill in an example**.

Demo profiles stay in the browser tab and clear when you exit the demo or close the tab. Signed-in members see real matches first, followed by clearly labeled example members.

Visitors can use **Browse people** before signing in. Members can publish or remove a separate listing with a nickname, work topics, and interests from **Public listing** on the matches screen. Individual profiles are separate from public listings. The directory shows clearly labeled examples until members opt in.

## Connect Supabase

1. Create a Supabase project and apply the migrations in [supabase/migrations](supabase/migrations) in order. Use the dashboard SQL Editor, or run `supabase db push` from an already linked project.
2. Copy `.env.example` to `.env.local` and set the project URL and browser-safe publishable key from Supabase. Restart Vite.
3. In Authentication, enable Email and use the default email template with its confirmation link. Add the exact URL Vite prints to Authentication → URL Configuration → Redirect URLs. Add your deployed app URL when hosting it.
4. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before opening signup to the public. The built-in sender only delivers to addresses on the Supabase project team.
5. Test in two browser sessions with different email addresses. Open the links in the respective sessions, create profiles with overlapping topics, then refresh the matches.

Email addresses are used for authentication. Matching returns display names, technical interests, and experience. Use a first name or display name and keep contact details out of profile text.

Run `npm run build` to produce a static build in `dist/`. Set the same public environment variables in your host's build settings. Share the hosted app with a group that already has technical interests in common so new members have someone to match with.

## GitHub Pages

The Pages workflow builds the app when changes reach `main`. A repository maintainer must enable GitHub Actions as the publishing source under **Settings → Pages**. Private repositories need a GitHub plan that supports Pages.

To enable live accounts and matches, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as GitHub Actions repository variables. The publishable key is included in the browser build. With both variables empty, Pages serves the demo. Once Pages publishes the app, add its exact URL to Supabase Auth's redirect allowlist.
