/**
 * External gateway catalog for the admin Integrations tab — SMS and payment
 * providers the platform can embed, plus a fully custom option. Each preset
 * declares the credential fields its API expects; values are stored encrypted
 * in the vault (see lib/crypto) and only ever shown masked.
 */

export type GatewayField = { name: string; label: string; placeholder: string; secret?: boolean };

export type GatewayPreset = {
  id: string;
  label: string;
  blurb: string;
  fields: GatewayField[];
  /** Custom gateways point at the user's own endpoint. */
  needsBaseUrl?: boolean;
};

const SMS_FIELD = (name: string, label: string, placeholder: string, secret = false): GatewayField => ({ name, label, placeholder, secret });

export const GATEWAY_PRESETS: Record<"sms" | "payment", GatewayPreset[]> = {
  sms: [
    {
      id: "twilio",
      label: "Twilio",
      blurb: "Global SMS/WhatsApp programmable messaging.",
      fields: [
        SMS_FIELD("accountSid", "Account SID", "AC…"),
        SMS_FIELD("apiKey", "Auth token", "Paste your Twilio auth token", true),
        SMS_FIELD("fromNumber", "Sender number", "+15550001234"),
      ],
    },
    {
      id: "vonage",
      label: "Vonage (Nexmo)",
      blurb: "International SMS with sender IDs.",
      fields: [
        SMS_FIELD("apiKey", "API key", "Paste your Vonage API key", true),
        SMS_FIELD("apiSecret", "API secret", "Paste your Vonage API secret", true),
        SMS_FIELD("fromNumber", "Sender number / name", "ShopFlow"),
      ],
    },
    {
      id: "africastalking",
      label: "Africa's Talking",
      blurb: "SMS across African networks.",
      fields: [
        SMS_FIELD("apiKey", "API key", "Paste your Africa's Talking API key", true),
        SMS_FIELD("username", "Username", "Your app username"),
        SMS_FIELD("senderId", "Sender ID", "SHOPFLOW"),
      ],
    },
    {
      id: "termii",
      label: "Termii",
      blurb: "African SMS + verification delivery.",
      fields: [
        SMS_FIELD("apiKey", "API key", "Paste your Termii API key", true),
        SMS_FIELD("senderId", "Sender ID", "ShopFlow"),
      ],
    },
    {
      id: "messagebird",
      label: "MessageBird",
      blurb: "Global messaging platform.",
      fields: [
        SMS_FIELD("apiKey", "Access (live) key", "Paste your MessageBird live key", true),
        SMS_FIELD("fromNumber", "Originator", "ShopFlow or +1555…"),
      ],
    },
    {
      id: "custom",
      label: "Custom SMS gateway",
      blurb: "Your own SMS endpoint (HTTP API).",
      needsBaseUrl: true,
      fields: [
        SMS_FIELD("apiKey", "API key", "Paste the gateway's API key", true),
        SMS_FIELD("apiSecret", "API secret (if used)", "Optional second credential", true),
      ],
    },
  ],
  payment: [
    {
      id: "stripe",
      label: "Stripe",
      blurb: "Cards, wallets and bank debits worldwide.",
      fields: [
        SMS_FIELD("secretKey", "Secret key", "sk_live_… / sk_test_…", true),
        SMS_FIELD("publishableKey", "Publishable key", "pk_live_… / pk_test_…"),
        SMS_FIELD("webhookSecret", "Webhook signing secret", "whsec_…", true),
      ],
    },
    {
      id: "paystack",
      label: "Paystack",
      blurb: "Cards + bank payments for African markets.",
      fields: [
        SMS_FIELD("secretKey", "Secret key", "sk_…", true),
        SMS_FIELD("publicKey", "Public key", "pk_…"),
      ],
    },
    {
      id: "flutterwave",
      label: "Flutterwave",
      blurb: "Pan-African collections and payouts.",
      fields: [
        SMS_FIELD("secretKey", "Secret key", "FLWSECK-…", true),
        SMS_FIELD("publicKey", "Public key", "FLWPUBK-…"),
        SMS_FIELD("encryptionKey", "Encryption key", "FLWSECK_TEST…", true),
      ],
    },
    {
      id: "paypal",
      label: "PayPal",
      blurb: "PayPal checkout and payouts.",
      fields: [
        SMS_FIELD("clientId", "Client ID", "Paste your PayPal client ID"),
        SMS_FIELD("clientSecret", "Client secret", "Paste your PayPal client secret", true),
      ],
    },
    {
      id: "razorpay",
      label: "Razorpay",
      blurb: "Cards, UPI and netbanking for India.",
      fields: [
        SMS_FIELD("keyId", "Key ID", "rzp_live_…"),
        SMS_FIELD("keySecret", "Key secret", "Paste your Razorpay key secret", true),
      ],
    },
    {
      id: "custom",
      label: "Custom payment gateway",
      blurb: "Your own payment endpoint (HTTP API).",
      needsBaseUrl: true,
      fields: [
        SMS_FIELD("apiKey", "API key", "Paste the gateway's API key", true),
        SMS_FIELD("apiSecret", "API secret (if used)", "Optional second credential", true),
      ],
    },
  ],
};

export function gatewayPreset(kind: "sms" | "payment", id: string): GatewayPreset | null {
  return GATEWAY_PRESETS[kind]?.find((p) => p.id === id) ?? null;
}

/**
 * The payment gateways a SHOP can connect with its own keys — shown in the
 * owner's Payments page as "ways customers can pay" rows (description on the
 * left, toggle on the right). These are the providers the system can run
 * end-to-end (hosted checkout + verification); more are on the way.
 */
export const SHOP_PAYMENT_GATEWAYS: GatewayPreset[] = [
  {
    id: "paystack",
    label: "Paystack",
    blurb: "Cards, bank transfer and mobile money across Africa — the quick pick for Ghana & Nigeria.",
    fields: GATEWAY_PRESETS.payment.find((p) => p.id === "paystack")!.fields,
  },
  {
    id: "stripe",
    label: "Stripe",
    blurb: "Cards and wallets worldwide — best for international customers and non-African currencies.",
    fields: GATEWAY_PRESETS.payment.find((p) => p.id === "stripe")!.fields,
  },
  {
    id: "flutterwave",
    label: "Flutterwave",
    blurb: "Pan-African collections — cards, USSD and mobile money in 30+ countries.",
    fields: GATEWAY_PRESETS.payment.find((p) => p.id === "flutterwave")!.fields,
  },
];

/** Every field name a given provider expects (used to validate + mask). */
export function gatewayFields(kind: "sms" | "payment", id: string): GatewayField[] {
  return gatewayPreset(kind, id)?.fields ?? GATEWAY_PRESETS[kind][GATEWAY_PRESETS[kind].length - 1].fields;
}
