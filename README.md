# Krikbuzz Live
## Setup (Node 22.13+)
    npm install
    cp .env.example .env      # optional: add GROQ_API_KEY
    node --env-file=.env src/server.js
Without .env, use `npm start`. Open http://localhost:3000. Check with `npm test` in a second terminal.

Test logins: `demo1` / `demo1234`, `demo2` / `demo1234`

## Feature status
Done: live score, scorecard tabs, ball feed, reconnect catch-up, saved login, predictions, leaderboard, moderated chat, Ask the match, LLM commentary (needs key), installable web app.
Limits: simplified cricket (one innings, no extras); Ask without a key only returns the score.
Not verified: endpoint and tool names against the official brief.

## AI usage log
- Claude generated the first version of the code and docs.
- (Add what you checked, changed and fixed.)
