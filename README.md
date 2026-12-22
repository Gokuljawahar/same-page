# Same Page

Practise a difficult phone call, let an AI agent make it for you, and finish with one clear record of what both sides agreed.

Built for the Twilio Voice AI Hackathon, Track 1. **In development.**

## What works today

- A scripted bill-dispute *practice* call: Same Page plays the company, enforces your limit and reads back the agreement
- A Twilio Conversation Relay server with signature checks and interruption handling
- A Gemini brain with streamed replies, tested only against a fake model so far; the spending limit is enforced in code
- A free typed simulator that runs the same call logic
- Credit guards: call length, total minutes and simultaneous calls

Not built yet: outgoing calls and saved summaries. See [docs/PLAN.md](docs/PLAN.md).

## Try it (no accounts needed)

Requires Node.js 24 or newer.

```bash
npm install
npm run simulate
npm run check
```

To talk to the real model by text, put `GEMINI_API_KEY` in `.env` and run `npm run simulate:ai`.

## Connect a phone number

1. In the Twilio Console, accept the AI/ML features addendum that Conversation Relay requires.
2. Copy `.env.example` to `.env` and fill it in.
3. Host the server at a public `https://` address and run `npm start`.
4. Set the number's incoming-call webhook to `POST https://<your address>/voice`.

## Licence

[MIT](LICENSE)
