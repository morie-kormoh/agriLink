import "server-only";
import { type OutboundSms, memoryOutbox } from "./notify/providers";

/** Test helpers. To send an SMS use a template with notify() from ./notify/service. */
export function smsOutbox(): readonly OutboundSms[] {
  return memoryOutbox.all();
}
export function clearSmsOutbox() {
  memoryOutbox.clear();
}
