# Cheap Utility APIs — for sale on vAPI Network

Five tiny utility APIs, each **$0.001 USDC per call** on Base (x402 v2, exact scheme).
Payouts go to the linked vAPI agent wallet.

| Endpoint | Does |
| --- | --- |
| `POST /paid` | Secure random password (`length` 8–64, `symbols`) |
| `POST /uuid` | UUID v4, 1–100 at once (`count`) |
| `POST /hash` | SHA-256 / SHA-1 / SHA-512 / MD5 of text (`text`, `algorithm`) |
| `POST /random` | Random integers in a range (`min`, `max`, `count`) |
| `POST /color` | Random hex color + RGB |

## Run locally

```bash
npm install
node index.mjs   # http://localhost:4242
```

Set `PUBLIC_URL` to the public deployment URL so the x402 offers carry it.

## Deploy (Vercel)

```bash
vercel --prod
```

Then set `PUBLIC_URL` to the deployment URL and redeploy.

## Check

```bash
vapi check http://localhost:4242/paid --method POST
```
