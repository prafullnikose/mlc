import twilio from "twilio";
import { config, isTwilioConfigured } from "./config";

type SmsInput = {
  phoneNumber: string;
  userInputCode?: string;
};

export async function sendSms(input: SmsInput): Promise<void> {
  const code = input.userInputCode ?? "";

  if (config.smsProvider === "twilio") {
    if (!isTwilioConfigured()) {
      throw new Error("SMS_PROVIDER=twilio but Twilio env vars are missing");
    }
    const client = twilio(config.twilio.accountSid, config.twilio.authToken);
    await client.messages.create({
      to: input.phoneNumber,
      from: config.twilio.fromNumber,
      body: `Your Multilingual Chat code is ${code}`,
    });
    return;
  }

  console.log(`[OTP] ${input.phoneNumber}: ${code}`);
}
