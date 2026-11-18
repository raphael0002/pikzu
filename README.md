<div align="center">

<img src="apps/web/public/icon.svg" alt="Pikzu" width="96" height="96" />

# Pikzu

**See it move. Pay safe.**

Pre-loved fashion and sneakers in Nepal — with a real video of every item,
and your money protected until it arrives.

[Google Play](https://play.google.com/store/apps/details?id=com.pikzu.app) · [Web app](https://pikzu.com) · [Support](mailto:support@pikzu.com)

</div>

---

## Why Pikzu

Buying second-hand online shouldn't feel like a gamble. On Pikzu, every listing
comes with a short video filmed in the app, so you see the real item — the fit,
the condition, the details — before you pay. Your payment is held safely until
your order is delivered, and if something goes wrong, you're covered.

## For buyers

- **Real videos, not just photos** — every item is filmed by the seller in the app.
- **Buyer Protection** — your money reaches the seller only after delivery.
  Not as described? Get a refund.
- **Smart search** — search by keyword, hashtag, or even a photo of what you want.
- **Discover nearby** — browse items from sellers close to you on the map.
- **Follow & save** — follow sellers you love and save items for later.
- **Make an offer** — chat with sellers and agree on a price in-app.
- **Track every order** — from payment to your doorstep.

## For sellers

- **List in seconds** — record a clip, add details, and go live.
- **Get paid securely** — payouts once the buyer receives the order.
- **Built-in delivery** — book pickup with trusted couriers, no running around.
- **Verified badge** — complete verification to build trust and sell faster.
- **Promote listings** — boost your items to reach more buyers.

## Pay your way

**eSewa** · **Khalti** · **connectIPS** · **Cash on Delivery**

Delivered across Nepal with **Pathao** and **Nepal Can Move**.

## Safe by design

- Secure sign-in, including **Sign in with Google**
- Payments handled by Nepal's licensed payment providers
- In-app reporting, moderation, and a dedicated help desk
- Formal complaints answered within 15 days, as required by Nepal's E-commerce Act

## Get the app

| Platform | Requirement                                |
| -------- | ------------------------------------------ |
| Android  | Android 8.0 (Oreo) or newer                |
| Web      | Any modern browser — installable as an app |

## Help & support

- Help center: [pikzu.com/help](https://pikzu.com/help)
- Email: [support@pikzu.com](mailto:support@pikzu.com)
- [Privacy Policy](https://pikzu.com/privacy) · [Terms of Service](https://pikzu.com/terms)

---

<details>
<summary><strong>For developers</strong></summary>

<br />

| Path           | What it is                                          |
| -------------- | --------------------------------------------------- |
| `android/`     | Native Android app (Kotlin, Jetpack Compose)        |
| `apps/web/`    | Web app (Next.js)                                   |
| `apps/admin/`  | Admin console (Next.js)                             |
| `apps/api/`    | Backend API (NestJS on Fastify)                     |
| `packages/`    | Shared contracts, database, payments, couriers      |
| `services/ml/` | Self-hosted search models (embeddings, OCR, speech) |
| `infra/`       | Local Postgres, Redis, Meilisearch, MinIO           |

**Requirements:** Node 24+, pnpm 11, Docker, JDK 17, Android SDK.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # likewise for apps/web and apps/admin
pnpm infra:up
pnpm db:migrate && pnpm db:seed
pnpm dev
```

Android: open `android/` in Android Studio, or run `./gradlew installDebug`.

</details>

<div align="center">
<br />
<sub>© 2026 Pikzu. All rights reserved.</sub>
</div>
