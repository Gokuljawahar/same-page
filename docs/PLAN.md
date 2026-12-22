# Plan

Deadline: 26 January 2027, 06:30 IST. The demo must stay available until judging ends (17 February IST).

## Demo story

One person, one wrong bill, one clear result: practise, call, agree, coach.

## Steps

1. [x] Scaffold: call logic, simulator, Conversation Relay server, credit guards
2. [x] AI brain behind the `Brain` interface, with streaming replies; limits stay in `domain/mandate.ts`
3. [ ] First real incoming call; confirm the WebSocket signature format against Twilio
4. [x] Outgoing call: only to a number the user approves, and it says it is an AI first (first real calls worked on 22 December)
5. [ ] Agreement summary and coaching notes, saved after the call
6. [ ] Hosting, judge access and an abuse check on the public number
7. [ ] Demo video (under 3 minutes) and final Devpost text

## Rules we keep

- Test in the simulator first. Real calls are for checking speech, timing and the video.
- The model never decides whether an offer is within the user's limit.
- The agent always says it is an AI, and never impersonates the user.
- Demo calls go only to people who have agreed to take part.

## Credit

US list prices, December 2026: Conversation Relay $0.07/min and incoming local calls $0.0085/min. If both apply, a five-minute call is about $0.39. Number rental, AI use and calls to other countries cost extra.
