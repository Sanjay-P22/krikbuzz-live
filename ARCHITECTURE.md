# Architecture
    simulator -> SQLite (save) -> WebSocket hub -> all clients
                              \-> LLM commentary (async)
    client -> REST API -> SQLite / LLM

## Data model
users(id, name, pass, points); balls(seq, game, data); predictions(user_id, seq, pick, correct); chat(id, name, text, at)

## Trade-offs
- One process and SQLite: simple, but cannot scale horizontally. For millions of fans: Postgres, Redis pub/sub and several WebSocket nodes.
- SQLite needs a persistent disk when hosted, or data is lost on redeploy.
- `seq` only increases; clients reconnect with `after=seq`. Replay is capped at 200 balls and only the last two games are kept.
- Predictions target the ball after next, so the outcome cannot be known when picking.
- LLM calls never delay the score. If the LLM fails, moderation falls back to a word filter.
