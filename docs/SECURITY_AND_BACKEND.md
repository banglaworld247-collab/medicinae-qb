# Medicinae QB — Security, Backend & Admin Architecture

## 1. Current Prototype Status vs. Production Backend

This prototype runs **100% locally** without Supabase credentials so the UI, PWA installation, IndexedDB offline storage, search, and bookmarks can be verified first.

| Capability | Current Stage 5 Prototype | Production Target (Supabase) |
| :--- | :--- | :--- |
| **Student Authentication** | Local Demo Auth (`js/auth.js`) | Supabase Auth (Email/Password + JWT) |
| **Subject Authorization** | Demo access unlocked for testing | `user_access` table + RLS (`has_subject_access`) |
| **Device Registration** | Local UUID generated (`js/crypto-guard.js`) | Synced to `registered_devices` (max 1–2 devices) |
| **Offline Content Storage** | Structured JSON in IndexedDB (`js/database.js`) | Encrypted AES-256-GCM blobs in IndexedDB |
| **Encryption Key Delivery** | Web Crypto API helpers ready (`js/crypto-guard.js`) | Per-user/device key returned by Edge Function after auth |
| **Personalized Watermark** | Displayed in Reader footer (`js/reader.js`) | Includes verified student name, email, and device ID |
| **License Verification** | Stubbed (`js/supabase-client.js`) | Periodic online check for `revoked` & `expires_at` |
| **Payments (bKash/Nagad)** | Placeholder submission UI | Inserts `pending` row into `purchases`; admin verifies TrxID |
| **Admin Dashboard** | Architecture documented below | Separate protected admin app using admin RLS / Edge Functions |

---

## 2. Security Principles & Honest Threat Model

1. **No Hardcoded Secret Keys:** Frontend JS never stores AES secret keys or Supabase `service_role` keys. Only the public `SUPABASE_URL` and `SUPABASE_ANON_KEY` belong in client configuration.
2. **Server-Enforced Authorization:** Row Level Security (`supabase/schema.sql`) ensures students can only query `chapters` and `questions` when an active, non-revoked, non-expired row exists in `user_access`.
3. **Key Delivery Architecture:** When encrypted offline storage is enabled in production:
   - Student logs in and registers their device (`registered_devices`).
   - Client requests a chapter download from a Supabase Edge Function.
   - Edge Function verifies JWT, `user_access`, device limit, and returns encrypted chapter JSON plus a short-lived/device-bound wrapping key.
   - Client decrypts in memory only while rendering in the Reader (`js/reader.js`).
4. **Honest PWA Limitations:** No browser PWA can provide unbreakable DRM. Hiding download buttons or obfuscating JS does not stop a determined user with DevTools or rooted device access from inspecting rendered text. Therefore, Medicinae QB combines **authorized API delivery + AES-GCM encrypted IndexedDB + visible personalized watermarks + periodic license checks + legal/academic terms** as a practical deterrent.

---

## 3. Planned Payment Workflow (bKash & Nagad)

1. Student selects a subject package (Pharmacology, Forensic Medicine, or Bundle).
2. App displays official Medicinae QB bKash / Nagad payment instructions.
3. Student submits Sender Number and `TrxID` -> inserted into `purchases` with `status = 'pending'`.
4. RLS blocks students from setting `status = 'verified'` or inserting into `user_access`.
5. Admin verifies the `TrxID` in the Admin Dashboard -> updates `purchases.status = 'verified'` and inserts/extends `user_access`.
6. Student refreshes Medicinae QB and gains download access.

---

## 4. Planned Admin Dashboard Architecture

A separate admin interface (protected by `profiles.role = 'admin'` and Supabase Edge Functions) will manage:
- **Subjects & Chapters:** Create/update subjects, prices, and chapter ordering.
- **Question Bank JSON Upload:** Validate schema (`id`, `question`, `answer`, `type`, `important`) and upsert into `chapters` / `questions`.
- **Content Versioning:** Bump `subjects.content_version` so student devices prompt for updates when online.
- **Payment & Access Control:** Review `pending` bKash/Nagad `TrxID`s, approve/reject, grant/revoke `user_access`, set `expires_at`, and reset `registered_devices` when a student changes phones.
