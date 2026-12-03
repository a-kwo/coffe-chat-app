# Coffee Chat

Find someone to talk shop with. Members describe what they’ve worked on and what they want to learn. Coffee Chat ranks matches by shared technical terms, giving more weight to topics one person can teach the other.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite and choose **Try the demo**. The demo matches your profile against 18 fictional members using the same rules as the database. Write your own profile or use **Fill in an example**.

Up to two members who want to learn something you know will already have asked to chat. Share your number with one of them and both numbers appear. Most other members share back a few seconds after you do, and a few never reply. Every phone number is fictional.

Demo data stays in the browser tab. It survives a reload and clears when you exit the demo or close the tab. Once Supabase is connected, the sign-in screen still offers the demo.

Signed-in members see their real matches first, then the same fictional members under **Example members**, so the page is never empty while the group is small. Introductions with example members stay in the member's browser and are never sent to Supabase.

## Connect Supabase

1. Create a Supabase project. In its SQL Editor, run [the initial migration](supabase/migrations/20261203000000_coffee_chat.sql) once. If you already use a linked Supabase CLI project, you can apply the migration with `supabase db push`.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project's Connect panel. Use the browser-safe publishable key.
3. In Authentication, enable Phone and configure an SMS provider. [Supabase phone sign-in setup](https://supabase.com/docs/guides/auth/phone-login) covers providers, rate limits, and CAPTCHA. For development, configure two [test phone numbers and OTPs](https://supabase.com/docs/guides/auth/testing-auth-flows).
4. Restart Vite. Sign in as the two test users in separate browser sessions, create profiles with overlapping topics, and refresh the matches. Share from one account, verify both numbers are still hidden, then share from the other and refresh. Withdrawing sharing hides both numbers on the next refresh.

Profile text is visible to signed-in members who match. Use a first name or display name and keep contact details out of profile text. Each match has its own consent, and the database reveals verified numbers only while both people are sharing. Withdrawing sharing cannot recall a number someone already saw.

Run `npm run build` to produce a static build in `dist/`. Set the same public environment variables in your host's build settings. Share the hosted app with a group that already has technical interests in common so new members have someone to match with.
