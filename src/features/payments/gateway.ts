import "server-only";
import { env } from "@/lib/env";
import { Razorpay } from "./razorpay";

let instance: Razorpay | undefined;

export function gateway(): Razorpay {
  if (instance) return instance;
  const cfg = env("razorpay");
  instance = new Razorpay({ keyId: cfg.RAZORPAY_KEY_ID, keySecret: cfg.RAZORPAY_KEY_SECRET, webhookSecret: cfg.RAZORPAY_WEBHOOK_SECRET, apiBase: cfg.RAZORPAY_API_BASE });
  return instance;
}

/** For tests only. */
export function __setGateway(g: Razorpay | undefined) {
  instance = g;
}

/** Razorpay's script by default; the local stand-in's in development. */
export const checkoutScriptUrl = () => process.env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL || "https://checkout.razorpay.com/v1/checkout.js";
