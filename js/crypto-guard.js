/**
 * Medicinae QB — Web Crypto & Security Architecture Module
 *
 * SECURITY PRINCIPLES:
 * 1. Never hardcode secret encryption keys in frontend JavaScript.
 * 2. In production, per-user/per-chapter AES-GCM keys are delivered over HTTPS
 *    by an authenticated Supabase Edge Function ONLY after verifying purchase access,
 *    expiration, and registered device limits.
 * 3. Browser/PWA storage does not provide unbreakable DRM; encrypted IndexedDB +
 *    personalized watermarks deter casual redistribution while preserving offline speed.
 */

const DEVICE_ID_KEY = "mqb_device_id";

export function isWebCryptoAvailable() {
  return Boolean(window.crypto && window.crypto.subtle);
}

/**
 * Generates or retrieves a persistent pseudo-random device identifier
 * used for device registration against `registered_devices` in Supabase.
 */
export function getOrCreateDeviceId() {
  try {
    let existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;

    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      existing = window.crypto.randomUUID();
    } else {
      existing = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    localStorage.setItem(DEVICE_ID_KEY, existing);
    return existing;
  } catch {
    return "dev-ephemeral";
  }
}

/**
 * Imports a server-delivered 256-bit raw key (Base64) into Web Crypto API.
 * The key is NEVER embedded in frontend source code.
 */
export async function importAesKeyFromBase64(base64Key) {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is unavailable in this browser context.");
  }
  const binary = atob(base64Key);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return window.crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Encrypts a chapter JSON object using AES-256-GCM before storing in IndexedDB.
 */
export async function encryptChapterPayload(chapterObj, cryptoKey) {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is unavailable.");
  }
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(chapterObj));
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    encoded
  );
  return {
    iv: Array.from(iv),
    ciphertext: Array.from(new Uint8Array(cipherBuffer)),
    algorithm: "AES-GCM-256"
  };
}

/**
 * Decrypts an AES-256-GCM encrypted chapter payload from IndexedDB in memory.
 */
export async function decryptChapterPayload(encryptedRecord, cryptoKey) {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is unavailable.");
  }
  const iv = new Uint8Array(encryptedRecord.iv);
  const ciphertext = new Uint8Array(encryptedRecord.ciphertext);
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    ciphertext
  );
  const jsonText = new TextDecoder().decode(plainBuffer);
  return JSON.parse(jsonText);
}

export function formatStudentWatermark(user, deviceId) {
  const shortDev = String(deviceId || "").slice(0, 8) || "local";
  return `${user?.name || "Student"} • ${user?.email || "demo"} • Device ${shortDev}`;
}
