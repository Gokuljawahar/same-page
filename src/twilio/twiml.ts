import twilio from "twilio";

export function relayTwiml(relayUrl: string, greeting: string): string {
  const response = new twilio.twiml.VoiceResponse();
  response.connect().conversationRelay({ url: relayUrl, welcomeGreeting: greeting });
  return response.toString();
}

export function busyTwiml(): string {
  const response = new twilio.twiml.VoiceResponse();
  response.reject({ reason: "busy" });
  return response.toString();
}
