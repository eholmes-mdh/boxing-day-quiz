# The Boxing Day Quiz

A family quiz night in your browser. The TV shows the questions, everyone answers on their own phone, and you run it all from the quizmaster page.

- `tv.html`: the TV screen (splash with QR code, round titles, questions, reveals with confetti, leaderboard, final podium)
- `play.html`: the phone screen (join with a code, pick your name, answer, type, buzz)
- `host.html`: the quizmaster page (players, questions, running the quiz, marking, scores, stats)

It is a plain static site: no build step. Live data goes through Supabase (free tier is plenty).

## Try it first (demo mode)

With `js/config.js` left empty, everything runs inside one browser and the tabs stay in sync.

1. In this folder run `python3 -m http.server 8000` (any local web server works).
2. Open `http://localhost:8000/host.html`, go to **Questions**, press **Load starter questions** and pick `starter-questions.json`, then add a few players.
3. Open **Open TV screen**, and open `play.html` in two or three more tabs to act as phones.

Demo mode is only for trying it out: real phones need the live setup below.

## Go live (about 15 minutes)

### 1. Supabase

1. Create a free project at supabase.com.
2. **SQL Editor > New query**: paste all of `supabase/schema.sql` and press **Run**.
3. **Authentication > Users > Add user**: create your quizmaster login (email and password, tick *Auto confirm*).
4. **Authentication > Sign In / Providers**: turn **off** *Allow new users to sign up*. This matters: anyone who can sign in can see the answers.
5. **Project Settings > API keys**: copy the **Project URL** and the **anon** (or **publishable**) key into `js/config.js`. These are safe to publish; never put the *service_role* / *secret* key in this site.

### 2. GitHub Pages with your domain

1. Create a repository and upload everything in this folder (keep the folder structure).
2. **Settings > Pages**: *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. For your own domain, enter it under **Custom domain** (for example `quiz.yourdomain.co.uk`), then at your domain provider add a `CNAME` record pointing that name to `<your-github-username>.github.io`. Tick **Enforce HTTPS** once it appears.

## On the night

1. On the laptop connected to the TV, open `host.html` and sign in. Then press **Open TV screen**, click **Start the TV screen** (this lets the TV play music clips) and drag that window to the TV in full screen.
2. Everyone scans the QR code on the TV, or goes to `play.html` and types the code, then taps their name.
3. Back on the quizmaster page, **Run the quiz**: Start the quiz, Open question, Reveal answer, Next question. The timer locks answers automatically.

You can add or edit players at any time, even mid-game.

## The starter questions

The 40 starter questions are in `starter-questions.json`, which is **not** part of the website, so nobody can look up the answers online. Keep it on your computer and load it from **Questions > Load question pack**. `music-rounds.json` adds a Christmas number ones round and a Hum it round the same way. Once loaded, questions live in your Supabase database, where only you can read them.

## Question types and scoring

| Type | Phones | Scoring |
|---|---|---|
| Multiple choice | Tap A to D | Automatic when you reveal |
| Typed answer | Type an answer | You mark each one: full, half or nothing |
| Buzzer | One big button; first buzz answers out loud | You press Correct or Wrong; Wrong passes to the next buzzer |
| Out loud | Nothing to tap | You award points by hand |
| Hum it | The chosen hummer sees the song; everyone else gets a buzzer | You judge the buzzer; the hummer gets half points when someone guesses |

Any question can have a **picture** (shown big on the TV: use it for a family photo round) or a **sound clip** (played by the TV: use it for name-that-tune; there's a Replay button). Add these in **Questions**. Use your own clips; short MP3s work best.

**Player settings:** the gear button next to a player's name on their phone lets them change their nickname, icon and buzzer sound between questions. Real names and photos stay with you on the Players page.

**Buzzer sounds:** each player can pick one of 14 sounds (old car horn, duck quack, cow moo, sleigh bells and more) on their phone, or you can set it on the Players page. A sound can only belong to one player. The TV plays the sound of whoever buzzes first, then a chime or an "uh-oh" when you press Correct or Wrong. Anyone without a sound gets the game show buzzer.

The **plus and minus** buttons next to each score give or take 5 points at any time, and **Undo last score** reverses the most recent change.

**Show stats** (on the Run page, or the button on the Stats tab) puts a stats screen on the TV: awards for fastest finger, sharpest, longest streak and buzzer champion, a points-by-round chart, and the toughest and easiest questions. Each phone shows that player's own numbers.

The **Stats** tab shows points per round, correct answers, average answer time, fastest finger, longest streak and most correct. The final screen on the TV shows the podium and awards.

## Good to know

- Phones never see the answers before you reveal them; the database rules keep the questions private to you.
- Phones don't sign in, so in theory someone could tap as another player. For a family quiz that's fine.
- Everyone needs to be on the internet (Wi-Fi or mobile data).
- **Settings** lets you change the title, the line under it and the join code, copy the TV and phone links, reset scores for a rehearsal, or start a new quiz.
