# Context English

A lightweight, local English-practice workspace for Mandarin-speaking learners. It combines short practice plans, spaced-repetition phrase cards, a progress view, and weekly cheat sheets. This public demo uses fictional seed data and a scripted coach; it does not evaluate answers or claim AI-generated feedback.

## Run locally

Requires Node.js 22 or later. No dependencies, service accounts, or API keys are needed.

```sh
npm start
```

Open <http://127.0.0.1:4317>. Start a practice prompt, review a phrase, then generate a cheat sheet. The learning interface is in Simplified Chinese. The demo listens only on localhost; it is not intended as an Internet-facing service.

## Tests

```sh
npm run check
npm test
```

The state is saved locally to `data/state.json` on first use. The repo includes only a fictional starter profile. This edition removes the original Codex integration and browser speech recognition; it does not launch an agent or send learning data to any external service.

## About

This is a standalone portfolio edition of a personal English-learning tool, not an official OpenAI product.
