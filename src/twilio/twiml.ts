import twilio from "twilio";

export function relayTwiml(relayUrl: string, greeting: string): string {
  const response = new twilio.twiml.VoiceResponse();
  response.connect().conversationRelay({ url: relayUrl, welcomeGreeting: greeting });
  return response.toString();
}

/** The other person did not call us, so they must hear the whole AI introduction. */
export function outgoingTwiml(relayUrl: string, greeting: string): string {
  const response = new twilio.twiml.VoiceResponse();
  response
    .connect()
    .conversationRelay({ url: relayUrl, welcomeGreeting: greeting, welcomeGreetingInterruptible: "none" });
  return response.toString();
}

export function hangupTwiml(): string {
  const response = new twilio.twiml.VoiceResponse();
  response.hangup();
  return response.toString();
}

export function busyTwiml(): string {
  const response = new twilio.twiml.VoiceResponse();
  response.reject({ reason: "busy" });
  return response.toString();
}
