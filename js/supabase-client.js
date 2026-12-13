/**
 * Medicinae QB — Supabase Integration-Ready Client Stub
 *
 * Runs cleanly without credentials in Demo Mode.
 * When moving to production, supply your public Supabase Project URL and
 * public Anon Key via runtime configuration (NEVER expose a service_role key).
 */

export const SUPABASE_CONFIG = {
  url: "", // e.g., "https://your-project-ref.supabase.co"
  anonKey: "" // Public anon key only; RLS protects all tables
};

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

export function getBackendStatusSummary() {
  if (!isSupabaseConfigured()) {
    return {
      connected: false,
      mode: "Demo Mode (Local Prototype)",
      details: "Supabase URL/Anon key not configured; running with local demo auth & sample JSON."
    };
  }
  return {
    connected: true,
    mode: "Supabase Production",
    details: `Configured for ${SUPABASE_CONFIG.url}`
  };
}

/**
 * Planned Production Auth & License Methods
 * -----------------------------------------
 * 1. signInWithSupabase(email, password) -> POST /auth/v1/token?grant_type=password
 * 2. registerDevice(userId, deviceId, label) -> upsert into registered_devices
 * 3. verifyUserAccess(userId, subjectId) -> select from user_access where expires_at > now() and not revoked
 * 4. submitManualPayment({ subjectId, method, trxId, senderPhone }) -> insert into purchases (status='pending')
 * 5. requestDecryptionKey({ subjectId, chapterId, deviceId, accessToken }) -> Edge Function /functions/v1/issue-content-key
 */
export async function verifyLicenseOnline({ userId, subjectId, deviceId }) {
  if (!isSupabaseConfigured()) {
    return {
      ok: true,
      mode: "demo",
      authorized: true,
      contentVersion: "2026.1.0",
      expiresAt: null,
      note: "Demo license check (offline-tolerant prototype)."
    };
  }

  // Production implementation will query Supabase REST/Edge Function with the user's JWT:
  // - Confirm active row in `user_access` for (userId, subjectId)
  // - Confirm `deviceId` is within allowed device limit in `registered_devices`
  // - Return latest `content_version` and `expires_at`
  throw new Error(`Supabase license endpoint not wired yet for ${userId}/${subjectId}/${deviceId}.`);
}

export async function submitManualPaymentRequest({ subjectId, method, trxId }) {
  if (!isSupabaseConfigured()) {
    return {
      ok: true,
      mode: "demo",
      status: "pending_admin_verification",
      message: `Recorded TrxID ${trxId} (${method}) for ${subjectId}. Admin verification is required in production.`
    };
  }

  // Production implementation:
  // Insert row into `purchases` table with status = 'pending'.
  // RLS enforces that students CANNOT insert or update `status = 'verified'`.
  throw new Error("Configure Supabase URL and Anon Key before submitting live payments.");
}
