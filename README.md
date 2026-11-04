# MIA COIN — Multi-User Full-Stack Web3 Tap-to-Earn Game

A complete, responsive, zero-dependency **Multi-User Tap-to-Earn Web Game** featuring persistent JSON database storage (`data/db.json`), Role-Based Access Control (RBAC), Google Sign-In UI, real user referral links, an in-game Virtual Booster Store & Promo Code system, live Global Leaderboard, and a full Admin Control Center.

## Quick Start

```powershell
cd C:\Users\Nizami1\.gemini\antigravity\scratch\mia-coin
npm start
```

The server binds to `0.0.0.0:3000` and prints both your **Local** (`http://localhost:3000`) and **Wi-Fi Network** (`http://192.168.x.x:3000`) URLs so multiple devices on the same Wi-Fi can register, share referral links, and compete live on the leaderboard.

## Core Architecture
- **4-Language Instant i18n (`EN | ES | IT | TR`)**: 230 translated keys across all player modals, game tabs, toasts, and the Admin Dashboard.
- **3D Coin Tilt & Particle Physics**: Coordinate-driven 3D perspective tilt, multi-touch tapping, shockwave ripples, gravity-bouncing golden sparks, 5x Zero-Gravity Overdrive, and synthesized Web Audio sound effects.
- **Authentication, Google Sign-In & RBAC**: Standard Username/Email + Password auth, interactive Google Account Selector, and role-based Admin Control Center (`admin` role).
- **Real Referral Tracking**: Personal `?ref=USERNAME` invite URLs crediting `+5,000 MIA` virtual coins upon registration plus `10%` passive virtual bonus.
- **Virtual Booster Shop & Promo Codes**: Spend virtual MIA coins on upgrades and prestige packages, and create/redeem virtual promo codes (starter code: `MIAWELCOME`).
