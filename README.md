# 🌍 Traveler

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Next.js](https://img.shields.io/badge/Next.js-14-black)](https://nextjs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-38B2AC)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28)](https://firebase.google.com/)

**Traveler** is a low-cost, open-source travel planning web app designed for budget travelers. It helps you discover free activities, cheap food, public transport, walking routes, and safety tips—all on a simple, high-performance 2D map.

> *"Plan your next adventure without the premium price tag. Built for travelers, by travelers."*

---

## ✨ Key Features

-   📍 **Smart Map Discovery**: Interactive 2D Leaflet map powered by OpenStreetMap (zero paid map APIs).
-   🗺️ **Live City Generation**: Type any city to generate a live map from OpenStreetMap data — free activities, cheap food, transit, and a starter itinerary, no AI required.
-   🚶 **Optimized Walking Routes**: Routes follow real streets using OSRM, complete with distance, time, and difficulty metrics.
-   💸 **Budget Focus**: Dedicated filters for free activities, water refill points, markets, and hostel areas.
-   ⚠️ **Safety First**: Real-time crowd-sourced safety and scam warnings for every city.
-   📝 **Community Driven**: Submit new places and help verify community contributions through the admin dashboard.
-   💰 **Budget Tracker**: Set a trip or per-day budget and the itinerary rebuilds to fit it, with an explainable summary ("3 free sights + 1 cheap meal, est. €8–14 / day"). Mark stops done, log what you actually spent, and watch a live meter of planned vs spent vs remaining with an activities / food / transport breakdown. Every cost is an estimated **range**, never a quoted price.
-   💾 **Save, Share & Export**: Save trips to your account, publish a read-only share link, or export a day-by-day PDF that works with no signal.

---

## 📸 Screenshots

| 🏠 Landing Page | 🗺️ City Map View |
| :---: | :---: |
| ![Landing Page](./screenshots/01-landing-page.png) | ![City Map View](./screenshots/02-city-map-view.png) |
| **🔍 Place Details** | **🚶 Walking Routes** |
| ![Place Details](./screenshots/03-place-details-popup.png) | ![Walking Routes](./screenshots/04-walking-routes-panel.png) |
| **📋 Trip Templates** | **➕ Community Submissions** |
| ![Trip Templates](./screenshots/05-budget-trip-templates.png) | ![Submissions](./screenshots/06-submit-new-place.png) |

---

## 🚀 Quick Start

### 1. Clone & Install
```bash
git clone https://github.com/Osamariyad2003/travler.git
cd traveler
npm install
```

### 2. Environment Setup
Copy the example environment file and fill in your credentials:
```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_FIREBASE_*` | Yes* | Database & Authentication |
| `UNSPLASH_ACCESS_KEY` | No | Destination photography |
| `PEXELS_API_KEY` | No | Hero background videos |

*\*App falls back to mock data if Firebase is not configured.*

---

## 💰 The budget tracker

Stops carry a numeric cost **estimate range** in EUR, derived from the
OpenStreetMap category plus the existing free-text cost tier (`lib/budget.ts`).
Transport between consecutive stops is estimated from the distance: short hops
are free because you walk them, longer ones get one local fare, and genuinely
long ones get two. You can add an optional daily food allowance on top.

Setting a budget runs a deterministic greedy pass (`lib/budget-plan.ts`) that
picks and orders the stops with the best appeal-per-euro, discounted by how far
apart they are, until the day's ceiling is reached. Same stops plus the same
budget always produce the same plan, so a saved or shared trip reproduces
exactly — and every day carries a plain-English reason for what it chose.

**Costs are always presented as estimates and as ranges.** There is no pricing
feed behind this, only OpenStreetMap categories, so a single figure would be
dishonest. Currency conversion uses **static rates bundled into the app**
(`lib/currency.ts`), labelled as approximate everywhere they appear — no paid
FX API, and no network call to display a number.

---

## 🔓 Free vs Pro

Gating runs through a single `isPro` check (`lib/pro.ts`).

| | Free | Pro |
| :--- | :---: | :---: |
| Budget tracker (all of it) | ✅ | ✅ |
| Saved trips | 3 | Unlimited |
| Offline PDF export | — | ✅ |
| Public share links | — | ✅ |

**No payments are wired up.** `startProCheckout()` in `lib/pro.ts` is the
marked integration point for Stripe Checkout — replace its body with a call to
a route that creates a Checkout Session, and have the webhook write the plan
onto the user's Firestore profile. Until then, the upgrade modal carries a
**demo toggle** that unlocks Pro locally (stored in your browser only) so the
premium features are fully demonstrable. Setting `NEXT_PUBLIC_PRO_DEMO=true`
makes an entire deploy behave as Pro.

> Saving and sharing need Firebase Auth plus the updated rules —
> run `npm run deploy:rules` after pulling, or saves will be rejected.

### 3. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to see the result.

## ☁️ Deploy (Vercel)

For a production-ready deployment flow tailored to this repo, see [DEPLOY-VERCEL.md](./DEPLOY-VERCEL.md).

---

## 🏗️ Project Structure

```text
src/
├── app/          # Next.js App Router (Pages & API)
├── components/   # UI & Map Components
├── lib/          # Utilities, Types & Firebase Logic
├── styles/       # Global CSS & Tailwind
└── scripts/      # Data seeding and maintenance tasks
```

---

## 🤝 Contributing

We welcome contributions from the community! Whether you're fixing a bug, adding a feature, or improving documentation:

1.  **Fork** the repository.
2.  **Create** a feature branch (`git checkout -b feature/amazing-feature`).
3.  **Commit** your changes (`git commit -m 'Add amazing feature'`).
4.  **Push** to the branch (`git push origin feature/amazing-feature`).
5.  **Open** a Pull Request.

Please ensure you run `npm run lint` and `npm run type-check` before submitting.

---

## 🛡️ Privacy & Security

-   **Zero Tracking**: No third-party analytics or tracking scripts.
-   **Local First**: User location is optional and never stored on our servers.
-   **Secure Auth**: Powered by Firebase's industry-standard security.

---

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.

---

## 🗺️ Roadmap

- [ ] Save favorite places per user
- [ ] Offline city guides (PDF export)
- [ ] Service worker for full offline map support
- [ ] Multilingual support (i18n)
- [ ] Community voting on routes

---

Developed with ❤️ for the global travel community.
