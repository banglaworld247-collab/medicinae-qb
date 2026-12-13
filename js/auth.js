/**
 * Medicinae QB — Authentication Module (Demo Mode)
 *
 * Clearly separates Demo Mode local authentication from the future
 * Supabase Auth integration planned in js/supabase-client.js.
 */

const SESSION_KEY = "mqb_demo_session";
const USERS_KEY = "mqb_demo_users";

export const DEMO_ACCOUNT = {
  id: "demo-mbbs-001",
  name: "Dr. Arafat Rahman",
  email: "demo@medicinaeqb.bd",
  college: "Dhaka Medical College (Demo)",
  sessionYear: "2022-23 (3rd Prof MBBS)",
  purchasedSubjects: ["pharmacology", "forensic"],
  authMode: "demo"
};

function readStoredUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredUsers(users) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }
}

export function getCurrentUser() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(user) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // Fallback handled in memory by app state
  }
}

export function loginWithDemoAccount() {
  const sessionUser = { ...DEMO_ACCOUNT, loggedInAt: new Date().toISOString() };
  saveSession(sessionUser);
  return { ok: true, user: sessionUser };
}

export function loginWithCredentials(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanPassword = String(password || "");

  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (cleanPassword.length < 4) {
    return { ok: false, error: "Password must be at least 4 characters long." };
  }

  if (normalizedEmail === DEMO_ACCOUNT.email && cleanPassword === "demo1234") {
    return loginWithDemoAccount();
  }

  const users = readStoredUsers();
  const found = users.find((u) => u.email === normalizedEmail);
  if (!found) {
    return {
      ok: false,
      error: "No account found for this email in Demo Mode. Use Demo Student Login or register a new demo account."
    };
  }
  if (found.password !== cleanPassword) {
    return { ok: false, error: "Incorrect password. Please try again or use Demo Student Login." };
  }

  const sessionUser = {
    id: found.id,
    name: found.name,
    email: found.email,
    college: found.college,
    sessionYear: found.sessionYear,
    purchasedSubjects: found.purchasedSubjects,
    authMode: "demo",
    loggedInAt: new Date().toISOString()
  };
  saveSession(sessionUser);
  return { ok: true, user: sessionUser };
}

export function registerDemoStudent({ name, email, college, password }) {
  const cleanName = String(name || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanCollege = String(college || "").trim() || "Bangladesh Medical College (Demo)";
  const cleanPassword = String(password || "");

  if (cleanName.length < 2) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (cleanPassword.length < 6) {
    return { ok: false, error: "Choose a password with at least 6 characters." };
  }

  const users = readStoredUsers();
  if (
    normalizedEmail === DEMO_ACCOUNT.email ||
    users.some((u) => u.email === normalizedEmail)
  ) {
    return { ok: false, error: "An account with this email already exists. Please sign in instead." };
  }

  const newUser = {
    id: `demo-${Date.now()}`,
    name: cleanName,
    email: normalizedEmail,
    college: cleanCollege,
    sessionYear: "MBBS Student (Demo)",
    password: cleanPassword,
    purchasedSubjects: ["pharmacology", "forensic"]
  };
  users.push(newUser);
  saveStoredUsers(users);

  const sessionUser = {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    college: newUser.college,
    sessionYear: newUser.sessionYear,
    purchasedSubjects: newUser.purchasedSubjects,
    authMode: "demo",
    loggedInAt: new Date().toISOString()
  };
  saveSession(sessionUser);
  return { ok: true, user: sessionUser };
}

export function logoutUser() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage error
  }
}
