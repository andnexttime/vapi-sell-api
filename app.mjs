import { Hono } from "hono";
import { cors } from "hono/cors";
import { randomInt, randomUUID, createHash } from "node:crypto";

// Public base URL of this deployment (set PUBLIC_URL on the host).
// Local dev falls back to localhost:4242.
const BASE = (process.env.PUBLIC_URL || "http://localhost:4242").replace(/\/$/, "");

const app = new Hono();
const facilitator = "https://x402.org/facilitator";
// Payout wallet: the linked vAPI agent wallet "main". Buyers pay here.
const payTo = "0x54509F37b6596307e2DDcdD4393403AA84F5dBb3";
const ASSET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"; // canonical USDC on Base

function makeOffer(path, description, serviceName) {
  return {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: `${BASE}${path}`,
      description,
      mimeType: "application/json",
      serviceName,
    },
    accepts: [
      {
        scheme: "exact",
        network: "eip155:8453",
        amount: "1000", // $0.001 USDC
        asset: ASSET,
        payTo,
        maxTimeoutSeconds: 120,
        extra: { name: "USD Coin", version: "2" },
      },
    ],
  };
}

const OFFERS = {
  paid: makeOffer("/paid", "Generate a secure random password. Send length and symbols, get a password back.", "Password Generator"),
  uuid: makeOffer("/uuid", "Generate UUID v4 identifiers. Send count (1-100), get UUIDs back.", "UUID Generator"),
  hash: makeOffer("/hash", "Hash text with SHA-256, SHA-1, SHA-512 or MD5. Send text and algorithm.", "Text Hasher"),
  random: makeOffer("/random", "Random integers in a range. Send min, max and count.", "Random Numbers"),
  color: makeOffer("/color", "Random hex color with RGB values. No input needed.", "Random Color"),
};

// Shared x402 flow: 402 offer -> verify payment -> settle -> run the endpoint.
// Every input falls back to a safe default, so a paid call never errors on input.
async function handlePaid(c, offer, makeResult) {
  const encoded = c.req.header("PAYMENT-SIGNATURE");
  if (!encoded) return c.json(offer, 402, { "PAYMENT-REQUIRED": btoa(JSON.stringify(offer)) });
  let payment;
  try {
    payment = JSON.parse(atob(encoded));
  } catch {
    return c.json({ error: "Invalid payment" }, 400);
  }
  const body = { x402Version: 2, paymentPayload: payment, paymentRequirements: offer.accepts[0] };
  const headers = { "content-type": "application/json" };
  const verify = await fetch(`${facilitator}/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const verified = await verify.json();
  if (!verify.ok || !verified.isValid) return c.json({ error: "Payment verification failed" }, 402);
  const settle = await fetch(`${facilitator}/settle`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const settlement = await settle.json();
  if (!settle.ok || !settlement.success) return c.json({ error: "Payment settlement failed" }, 502);
  let input = {};
  try {
    input = await c.req.json();
  } catch {
    input = {};
  }
  return c.json(makeResult(input), 200, {
    "PAYMENT-RESPONSE": btoa(JSON.stringify(settlement)),
  });
}

function generatePassword(length, symbols) {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const syms = "!@#$%^&*()-_=+[]{}<>?";
  const chars = symbols ? letters + syms : letters;
  let out = "";
  for (let i = 0; i < length; i++) out += chars[randomInt(chars.length)];
  return out;
}

const clamp = (n, lo, hi, fallback) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(Math.max(Math.floor(v), lo), hi);
};

app.use("*", cors({ origin: "*", exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"] }));

app.get("/", (c) =>
  c.json({
    service: "Cheap Utility APIs",
    price: "$0.001 USDC on Base per call",
    endpoints: [
      { path: "POST /paid", does: "secure random password" },
      { path: "POST /uuid", does: "UUID v4, 1-100 at once" },
      { path: "POST /hash", does: "SHA-256 / SHA-1 / SHA-512 / MD5 of text" },
      { path: "POST /random", does: "random integers in a range" },
      { path: "POST /color", does: "random hex color + RGB" },
    ],
    openapi: "/openapi.json",
  })
);

const paidOp = (offer, schema) => ({
  "x-payment-info": offer.accepts[0],
  requestBody: { content: { "application/json": { schema } } },
  responses: {
    200: { description: "Result" },
    402: { description: "Payment required" },
  },
});

app.get("/openapi.json", (c) =>
  c.json({
    openapi: "3.0.3",
    info: { title: "Cheap Utility APIs", version: "1.0.0" },
    paths: {
      "/paid": {
        post: paidOp(OFFERS.paid, {
          type: "object",
          properties: {
            length: { type: "integer", description: "Password length, 8-64, default 16" },
            symbols: { type: "boolean", description: "Include symbols, default true" },
          },
        }),
      },
      "/uuid": {
        post: paidOp(OFFERS.uuid, {
          type: "object",
          properties: { count: { type: "integer", description: "How many UUIDs, 1-100, default 1" } },
        }),
      },
      "/hash": {
        post: paidOp(OFFERS.hash, {
          type: "object",
          properties: {
            text: { type: "string", description: "Text to hash" },
            algorithm: { type: "string", description: "sha256, sha1, sha512 or md5, default sha256" },
          },
        }),
      },
      "/random": {
        post: paidOp(OFFERS.random, {
          type: "object",
          properties: {
            min: { type: "integer", description: "Lowest value, default 1" },
            max: { type: "integer", description: "Highest value, default 100" },
            count: { type: "integer", description: "How many numbers, 1-100, default 1" },
          },
        }),
      },
      "/color": {
        post: paidOp(OFFERS.color, { type: "object", properties: {} }),
      },
    },
  })
);

app.post("/paid", (c) =>
  handlePaid(c, OFFERS.paid, (input) => {
    const length = clamp(input.length, 8, 64, 16);
    const symbols = input.symbols !== false;
    return { password: generatePassword(length, symbols), length, symbols };
  })
);

app.post("/uuid", (c) =>
  handlePaid(c, OFFERS.uuid, (input) => {
    const count = clamp(input.count, 1, 100, 1);
    return { uuids: Array.from({ length: count }, () => randomUUID()), count };
  })
);

app.post("/hash", (c) =>
  handlePaid(c, OFFERS.hash, (input) => {
    const allowed = ["sha256", "sha1", "sha512", "md5"];
    const algorithm = allowed.includes(String(input.algorithm || "").toLowerCase())
      ? String(input.algorithm).toLowerCase()
      : "sha256";
    const text = String(input.text ?? "");
    return { algorithm, hash: createHash(algorithm).update(text).digest("hex"), text };
  })
);

app.post("/random", (c) =>
  handlePaid(c, OFFERS.random, (input) => {
    let min = Number.isFinite(Number(input.min)) ? Math.floor(Number(input.min)) : 1;
    let max = Number.isFinite(Number(input.max)) ? Math.floor(Number(input.max)) : 100;
    if (max <= min) max = min + 99;
    const count = clamp(input.count, 1, 100, 1);
    return { numbers: Array.from({ length: count }, () => randomInt(min, max + 1)), min, max, count };
  })
);

app.post("/color", (c) =>
  handlePaid(c, OFFERS.color, () => {
    const n = randomInt(0, 0x1000000);
    const hex = "#" + n.toString(16).padStart(6, "0");
    return { hex, rgb: { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 } };
  })
);

export default app;
