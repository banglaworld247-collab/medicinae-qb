/**
 * Medicinae QB — Main Application Controller (Stage 1 Core UI)
 *
 * Manages routing, navigation chrome, subject catalog loading,
 * dashboard, subject chapters, reader, downloads view, purchase placeholder, and settings.
 */

import {
  getCurrentUser,
  loginWithCredentials,
  loginWithDemoAccount,
  registerDemoStudent,
  logoutUser
} from "./auth.js";
import {
  renderReaderView,
  getSavedFontScale,
  saveFontScale,
  getSavedExpandDefault,
  saveExpandDefault,
  getSavedLineHeight,
  saveLineHeight
} from "./reader.js";
import { getStorageStats } from "./database.js";
import {
  initBookmarks,
  getBookmarkIdSet,
  getBookmarksList,
  toggleBookmarkItem,
  removeBookmarkById
} from "./bookmarks.js";
import { searchOfflineQuestions, appendHighlightedText } from "./search.js";
import { getBackendStatusSummary, submitManualPaymentRequest } from "./supabase-client.js";
import { getOrCreateDeviceId, isWebCryptoAvailable } from "./crypto-guard.js";
import {
  downloadChapter,
  downloadSubject,
  removeChapterOffline,
  removeSubjectOffline,
  getOfflineSubjectData,
  getOfflineChapter,
  getSubjectDownloadStatus,
  getAllOfflineOverview,
  formatBytes
} from "./offline.js";

const SUBJECT_CATALOG = [
  {
    id: "pharmacology",
    title: "PHARMACOLOGY",
    subtitle: "3rd Professional MBBS",
    dataUrl: "data/pharmacology.json",
    accentClass: "",
    priceBdt: 350,
    description:
      "General Pharmacology, ANS, CNS, CVS, Autacoids, Respiratory, GIT, Endocrine, Chemotherapy & Miscellaneous."
  },
  {
    id: "forensic",
    title: "FORENSIC MEDICINE",
    subtitle: "3rd Professional MBBS",
    dataUrl: "data/forensic.json",
    accentClass: "subject-card--medical",
    priceBdt: 300,
    description:
      "Identification, Medical Jurisprudence, Thanatology, Mechanical & Firearm Injuries, Asphyxia, Sexual Offences & Toxicology."
  }
];

const SCHEME_KEY = "mqb_color_scheme";

const state = {
  user: getCurrentUser(),
  currentView: "login",
  selectedSubjectId: "pharmacology",
  selectedChapterId: null,
  selectedQuestionId: null,
  subjectCache: new Map(),
  bookmarks: getBookmarkIdSet(),
  deferredInstallPrompt: null,
  isInstalled: window.matchMedia("(display-mode: standalone)").matches || Boolean(window.navigator.standalone),
  swStatus: "serviceWorker" in navigator ? "Registering..." : "Not supported"
};

const els = {
  main: document.getElementById("main-content"),
  desktopNav: document.getElementById("desktop-nav"),
  mobileNav: document.getElementById("mobile-nav"),
  brandHomeLink: document.getElementById("brand-home-link"),
  installBtn: document.getElementById("install-app-btn"),
  connBadge: document.getElementById("connection-badge"),
  connBadgeText: document.getElementById("connection-badge-text"),
  forgotDialog: document.getElementById("forgot-password-dialog"),
  closeForgotBtn: document.getElementById("close-forgot-dialog"),
  forgotForm: document.getElementById("forgot-password-form"),
  forgotFeedback: document.getElementById("forgot-feedback"),
  toast: document.getElementById("toast-region")
};

let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3000);
}

async function toggleBookmark(question, subjectData, chapter) {
  const saved = await toggleBookmarkItem(question, subjectData, chapter);
  state.bookmarks = getBookmarkIdSet();
  showToast(saved ? `Bookmarked ${question.id}.` : `Removed ${question.id} from bookmarks.`);
  return saved;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function updateConnectionIndicator() {
  const online = navigator.onLine;
  els.connBadge.classList.toggle("status-online", online);
  els.connBadge.classList.toggle("status-offline", !online);
  els.connBadgeText.textContent = online ? "Online" : "Offline";
}

function updateNavigationChrome() {
  const loggedIn = Boolean(state.user);
  els.desktopNav.hidden = !loggedIn;
  els.mobileNav.hidden = !loggedIn;

  const activeKey =
    state.currentView === "subject" || state.currentView === "reader"
      ? "dashboard"
      : state.currentView;

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const isCurrent = btn.dataset.nav === activeKey;
    if (isCurrent) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
}

function updateDocumentTitle(pageTitle) {
  document.title = `${pageTitle} | Medicinae QB`;
}

async function loadSubjectData(subjectId) {
  const meta = SUBJECT_CATALOG.find((s) => s.id === subjectId);
  if (!meta) throw new Error("Subject not found.");

  if (navigator.onLine) {
    try {
      const res = await fetch(meta.dataUrl);
      if (res.ok) {
        const data = await res.json();
        state.subjectCache.set(subjectId, data);
        return data;
      }
    } catch {
      // Fall through to IndexedDB offline check
    }
  }

  const offlineData = await getOfflineSubjectData(subjectId);
  if (offlineData) {
    return offlineData;
  }

  if (state.subjectCache.has(subjectId)) {
    return state.subjectCache.get(subjectId);
  }

  throw new Error(
    navigator.onLine
      ? `Unable to load ${meta.title}.`
      : `${meta.title} has not been downloaded for offline reading.`
  );
}

function navigate(view, params = {}) {
  if (!state.user && view !== "login") {
    state.currentView = "login";
    render();
    return;
  }
  state.currentView = view;
  if (params.subjectId) state.selectedSubjectId = params.subjectId;
  if (params.chapterId !== undefined) state.selectedChapterId = params.chapterId;
  if (params.questionId !== undefined) state.selectedQuestionId = params.questionId;
  render();
  els.main.focus({ preventScroll: false });
  window.scrollTo({ top: 0, behavior: "auto" });
}

/* ---------------- VIEW: LOGIN ---------------- */
function renderLoginView() {
  updateDocumentTitle("Sign In");
  els.main.replaceChildren();

  const wrapper = el("section", "auth-wrapper");

  const hero = el("div", "auth-brand-hero");
  const logoImg = el("img");
  logoImg.src = "assets/logo.svg";
  logoImg.alt = "Medicinae QB Emblem";
  logoImg.width = 60;
  logoImg.height = 60;

  const h1 = el("h1", "page-title", "Medicinae QB");
  const tagline = el("p", "page-subtitle", "MBBS Pharmacology & Forensic Medicine Question Bank");
  const modePill = el("span", "status-pill status-info mt-1", "Stage 1 Prototype • Demo Auth Ready");
  hero.append(logoImg, h1, tagline, modePill);

  const card = el("div", "card card-lg");

  const tabBar = el("div", "tab-bar");
  tabBar.setAttribute("role", "tablist");
  const signInTab = el("button", "tab-btn", "Sign In");
  signInTab.type = "button";
  signInTab.setAttribute("role", "tab");
  signInTab.setAttribute("aria-selected", "true");

  const registerTab = el("button", "tab-btn", "Register");
  registerTab.type = "button";
  registerTab.setAttribute("role", "tab");
  registerTab.setAttribute("aria-selected", "false");
  tabBar.append(signInTab, registerTab);

  const errorBox = el("div", "alert-box alert-error");
  errorBox.setAttribute("role", "alert");
  errorBox.hidden = true;

  // Sign In Form
  const loginForm = el("form");
  loginForm.noValidate = true;

  const emailGroup = el("div", "form-group");
  const emailLabel = el("label", "form-label", "Email Address");
  emailLabel.htmlFor = "login-email";
  const emailInput = el("input", "form-control");
  emailInput.type = "email";
  emailInput.id = "login-email";
  emailInput.name = "email";
  emailInput.autocomplete = "username";
  emailInput.spellcheck = false;
  emailInput.required = true;
  emailInput.placeholder = "demo@medicinaeqb.bd";
  emailInput.setAttribute("enterkeyhint", "next");
  emailGroup.append(emailLabel, emailInput);

  const passGroup = el("div", "form-group");
  const passLabel = el("label", "form-label", "Password");
  passLabel.htmlFor = "login-password";
  const passWrap = el("div", "password-field-wrap");
  const passInput = el("input", "form-control");
  passInput.type = "password";
  passInput.id = "login-password";
  passInput.name = "password";
  passInput.autocomplete = "current-password";
  passInput.required = true;
  passInput.placeholder = "Enter password (demo1234)";
  passInput.setAttribute("enterkeyhint", "done");

  const togglePassBtn = el("button", "password-toggle-btn", "Show");
  togglePassBtn.type = "button";
  togglePassBtn.setAttribute("aria-pressed", "false");
  togglePassBtn.setAttribute("aria-label", "Show password");
  togglePassBtn.addEventListener("click", () => {
    const show = passInput.type === "password";
    passInput.type = show ? "text" : "password";
    togglePassBtn.setAttribute("aria-pressed", String(show));
    togglePassBtn.textContent = show ? "Hide" : "Show";
  });

  passWrap.append(passInput, togglePassBtn);
  passGroup.append(passLabel, passWrap);

  const formActions = el("div", "btn-row mb-1");
  const loginBtn = el("button", "btn btn-primary", "Sign In");
  loginBtn.type = "submit";
  loginBtn.style.flex = "1";

  const forgotBtn = el("button", "btn btn-ghost btn-sm", "Forgot password?");
  forgotBtn.type = "button";
  forgotBtn.addEventListener("click", () => {
    els.forgotFeedback.hidden = true;
    els.forgotDialog.showModal();
  });

  formActions.append(loginBtn, forgotBtn);
  loginForm.append(emailGroup, passGroup, formActions);

  // Register Form
  const regForm = el("form");
  regForm.noValidate = true;
  regForm.hidden = true;

  const regNameGroup = el("div", "form-group");
  const regNameLabel = el("label", "form-label", "Full Name");
  regNameLabel.htmlFor = "reg-name";
  const regNameInput = el("input", "form-control");
  regNameInput.id = "reg-name";
  regNameInput.name = "name";
  regNameInput.autocomplete = "name";
  regNameInput.required = true;
  regNameInput.placeholder = "e.g., Nusrat Jahan";
  regNameGroup.append(regNameLabel, regNameInput);

  const regCollegeGroup = el("div", "form-group");
  const regCollegeLabel = el("label", "form-label", "Medical College (Optional)");
  regCollegeLabel.htmlFor = "reg-college";
  const regCollegeInput = el("input", "form-control");
  regCollegeInput.id = "reg-college";
  regCollegeInput.name = "college";
  regCollegeInput.placeholder = "e.g., Chittagong Medical College";
  regCollegeGroup.append(regCollegeLabel, regCollegeInput);

  const regEmailGroup = el("div", "form-group");
  const regEmailLabel = el("label", "form-label", "Email Address");
  regEmailLabel.htmlFor = "reg-email";
  const regEmailInput = el("input", "form-control");
  regEmailInput.type = "email";
  regEmailInput.id = "reg-email";
  regEmailInput.name = "email";
  regEmailInput.autocomplete = "username";
  regEmailInput.spellcheck = false;
  regEmailInput.required = true;
  regEmailInput.placeholder = "student@medical.edu.bd";
  regEmailGroup.append(regEmailLabel, regEmailInput);

  const regPassGroup = el("div", "form-group");
  const regPassLabel = el("label", "form-label", "Create Password");
  regPassLabel.htmlFor = "reg-password";
  const regPassInput = el("input", "form-control");
  regPassInput.type = "password";
  regPassInput.id = "reg-password";
  regPassInput.name = "new_password";
  regPassInput.autocomplete = "new-password";
  regPassInput.minLength = 6;
  regPassInput.required = true;
  regPassInput.placeholder = "Minimum 6 characters";
  const regHint = el("span", "field-hint", "Demo accounts are stored locally on this device only.");
  regPassGroup.append(regPassLabel, regPassInput, regHint);

  const regSubmitBtn = el("button", "btn btn-primary", "Create Demo Account");
  regSubmitBtn.type = "submit";
  regSubmitBtn.style.inlineSize = "100%";
  regForm.append(regNameGroup, regCollegeGroup, regEmailGroup, regPassGroup, regSubmitBtn);

  // Tab Switching
  signInTab.addEventListener("click", () => {
    signInTab.setAttribute("aria-selected", "true");
    registerTab.setAttribute("aria-selected", "false");
    loginForm.hidden = false;
    regForm.hidden = true;
    errorBox.hidden = true;
  });

  registerTab.addEventListener("click", () => {
    registerTab.setAttribute("aria-selected", "true");
    signInTab.setAttribute("aria-selected", "false");
    regForm.hidden = false;
    loginForm.hidden = true;
    errorBox.hidden = true;
  });

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const result = loginWithCredentials(emailInput.value, passInput.value);
    if (!result.ok) {
      errorBox.textContent = result.error;
      errorBox.hidden = false;
      emailInput.focus();
      return;
    }
    state.user = result.user;
    showToast(`Welcome back, ${state.user.name}`);
    navigate("dashboard");
  });

  regForm.addEventListener("submit", (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const result = registerDemoStudent({
      name: regNameInput.value,
      college: regCollegeInput.value,
      email: regEmailInput.value,
      password: regPassInput.value
    });
    if (!result.ok) {
      errorBox.textContent = result.error;
      errorBox.hidden = false;
      return;
    }
    state.user = result.user;
    showToast("Demo student account created.");
    navigate("dashboard");
  });

  const divider = el("div", "divider-text", "Quick Testing");
  const demoBtn = el("button", "btn btn-accent", "Demo Student Login (One-Click)");
  demoBtn.type = "button";
  demoBtn.style.inlineSize = "100%";
  demoBtn.addEventListener("click", () => {
    const res = loginWithDemoAccount();
    state.user = res.user;
    showToast("Signed in with Demo MBBS Account.");
    navigate("dashboard");
  });

  const demoCredNote = el(
    "p",
    "field-hint mt-1",
    "Demo credentials: demo@medicinaeqb.bd / demo1234. Production will use Supabase Authentication."
  );

  card.append(tabBar, errorBox, loginForm, regForm, divider, demoBtn, demoCredNote);
  wrapper.append(hero, card);
  els.main.append(wrapper);
}

/* ---------------- VIEW: DASHBOARD ---------------- */
async function renderDashboardView() {
  updateDocumentTitle("Student Dashboard");
  els.main.replaceChildren();

  const header = el("div", "page-header");
  const left = document.createElement("div");
  left.append(
    el("h1", "page-title", `Welcome, ${state.user.name}`),
    el("p", "page-subtitle", `${state.user.college} • ${state.user.sessionYear}`)
  );

  const right = el("div", "btn-row");
  const connStatus = el(
    "span",
    `status-pill ${navigator.onLine ? "status-online" : "status-offline"}`,
    navigator.onLine ? "Connected (Online)" : "Offline Mode"
  );
  right.append(connStatus);
  header.append(left, right);

  // Summary Stats (real IndexedDB counts)
  const [storageStats, pharmStatus, forensicStatus] = await Promise.all([
    getStorageStats().catch(() => ({ totalChapters: 0, totalQuestions: 0, totalBytes: 0 })),
    getSubjectDownloadStatus("pharmacology").catch(() => ({ downloadedCount: 0, totalCount: 10, isFullyDownloaded: false, isPartiallyDownloaded: false, totalBytes: 0 })),
    getSubjectDownloadStatus("forensic").catch(() => ({ downloadedCount: 0, totalCount: 10, isFullyDownloaded: false, isPartiallyDownloaded: false, totalBytes: 0 }))
  ]);

  const statusMap = {
    pharmacology: pharmStatus,
    forensic: forensicStatus
  };

  const downloadedSubjectCount =
    (pharmStatus.downloadedCount > 0 ? 1 : 0) + (forensicStatus.downloadedCount > 0 ? 1 : 0);

  const stats = el("section", "stats-grid");
  stats.setAttribute("aria-label", "Study overview");

  const purchasedCount = state.user.purchasedSubjects?.length || 2;
  const stat1 = el("div", "stat-card");
  stat1.append(
    el("div", "stat-label", "Purchased Subjects"),
    el("div", "stat-value", `${purchasedCount} Subjects`),
    el("div", "stat-meta", "Pharmacology & Forensic Medicine")
  );

  const stat2 = el("div", "stat-card");
  stat2.append(
    el("div", "stat-label", "Downloaded Offline"),
    el("div", "stat-value", `${storageStats.totalChapters} / 20 Chapters`),
    el("div", "stat-meta", `${downloadedSubjectCount} of 2 subjects cached locally`)
  );

  const stat3 = el("div", "stat-card");
  stat3.append(
    el("div", "stat-label", "Bookmarks"),
    el("div", "stat-value", `${state.bookmarks.size} Saved`),
    el("div", "stat-meta", "High-yield revision cards")
  );

  const stat4 = el("div", "stat-card");
  stat4.append(
    el("div", "stat-label", "Offline Storage"),
    el("div", "stat-value", formatBytes(storageStats.totalBytes)),
    el("div", "stat-meta", `${storageStats.totalQuestions} questions offline`)
  );

  stats.append(stat1, stat2, stat3, stat4);

  // Prominent Subject Cards
  const sectionHeading = el("h2", "mb-1", "Your Question Banks");
  sectionHeading.style.fontSize = "1.15rem";

  const subjectGrid = el("section", "subject-grid");
  subjectGrid.setAttribute("aria-label", "Subjects");

  SUBJECT_CATALOG.forEach((subj) => {
    const dlStatus = statusMap[subj.id];
    const card = el("article", `subject-card ${subj.accentClass}`);
    const top = document.createElement("div");

    top.append(
      el("div", "subject-eyebrow", subj.subtitle),
      el("h3", "subject-title", subj.title),
      el("p", "subject-desc", subj.description)
    );

    const bottom = document.createElement("div");
    const metaRow = el("div", "subject-meta-row mb-1");
    const statusBadge = dlStatus.isFullyDownloaded
      ? el("span", "status-pill status-online", `Downloaded (${dlStatus.downloadedCount}/${dlStatus.totalCount})`)
      : dlStatus.isPartiallyDownloaded
        ? el("span", "status-pill status-info", `Partial (${dlStatus.downloadedCount}/${dlStatus.totalCount})`)
        : el("span", "status-pill status-warning", "Not Downloaded Yet");

    metaRow.append(
      el("span", "status-pill status-online", "Purchased (Demo)"),
      el("span", "status-pill status-neutral", `${dlStatus.totalCount} Chapters`),
      statusBadge
    );

    const openBtn = el("button", "btn btn-primary", `Open ${subj.title === "PHARMACOLOGY" ? "Pharmacology" : "Forensic Medicine"}`);
    openBtn.type = "button";
    openBtn.style.inlineSize = "100%";
    openBtn.addEventListener("click", () => {
      navigate("subject", { subjectId: subj.id });
    });

    bottom.append(metaRow, openBtn);
    card.append(top, bottom);
    subjectGrid.append(card);
  });

  // Offline Search Across Downloaded Chapters
  const searchCard = el("section", "card mb-2");
  const searchHeading = el("h2", "mb-1", "Offline Question Bank Search");
  searchHeading.style.fontSize = "1.05rem";
  const searchForm = el("form");
  searchForm.noValidate = true;
  const searchEl = document.createElement("search");
  const searchRow = el("div", "btn-row");

  const searchInput = el("input", "form-control");
  searchInput.type = "search";
  searchInput.id = "dashboard-offline-search";
  searchInput.placeholder = "Search downloaded questions (e.g., bioavailability, atropine, rigor mortis)...";
  searchInput.style.flex = "1 1 16rem";
  searchInput.setAttribute("aria-label", "Search downloaded questions offline");

  const subjFilter = el("select", "form-control");
  subjFilter.style.inlineSize = "auto";
  subjFilter.setAttribute("aria-label", "Filter search by subject");
  [
    { value: "all", label: "All Downloaded" },
    { value: "pharmacology", label: "Pharmacology" },
    { value: "forensic", label: "Forensic Medicine" }
  ].forEach((opt) => {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.label;
    subjFilter.append(o);
  });

  const searchBtn = el("button", "btn btn-primary", "Search Offline");
  searchBtn.type = "submit";

  const resultsBox = el("div", "mt-2");
  resultsBox.setAttribute("aria-live", "polite");

  async function runOfflineSearch() {
    const query = searchInput.value.trim();
    resultsBox.replaceChildren();
    if (!query) return;

    const { results, searchedChapters } = await searchOfflineQuestions(query, {
      subjectId: subjFilter.value
    });

    if (searchedChapters === 0) {
      resultsBox.append(
        el(
          "div",
          "alert-box alert-warning",
          "No downloaded chapters found on this device yet. Download Pharmacology or Forensic Medicine chapters to search them offline."
        )
      );
      return;
    }

    if (results.length === 0) {
      resultsBox.append(
        el("div", "alert-box alert-info", `No matches for "${query}" across ${searchedChapters} downloaded chapters.`)
      );
      return;
    }

    resultsBox.append(
      el("p", "text-sm text-muted mb-1", `Found ${results.length} match(es) across ${searchedChapters} downloaded chapter(s):`)
    );
    const list = el("ul", "chapter-list");
    results.slice(0, 15).forEach((item) => {
      const li = el("li", "chapter-item");
      const info = document.createElement("div");
      info.style.flex = "1 1 16rem";

      const metaLine = el("div", "chapter-meta mb-1");
      metaLine.append(
        el("span", "status-pill status-info", item.subjectName),
        el("span", "text-sm", `Ch. ${item.chapterNumber}: ${item.chapterTitle}`),
        el("span", "q-id", item.question.id)
      );
      const qTitle = el("div", "fw-bold");
      appendHighlightedText(qTitle, item.question.question, query);
      info.append(metaLine, qTitle);

      const openQBtn = el("button", "btn btn-primary btn-sm", "Open Question");
      openQBtn.type = "button";
      openQBtn.addEventListener("click", () => {
        navigate("reader", {
          subjectId: item.subjectId,
          chapterId: item.chapterId,
          questionId: item.question.id
        });
      });

      li.append(info, openQBtn);
      list.append(li);
    });
    resultsBox.append(list);
  }

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runOfflineSearch();
  });
  searchInput.addEventListener("input", () => {
    if (!searchInput.value.trim()) {
      resultsBox.replaceChildren();
    }
  });
  subjFilter.addEventListener("change", () => {
    if (searchInput.value.trim()) runOfflineSearch();
  });

  searchRow.append(searchInput, subjFilter, searchBtn);
  searchForm.append(searchRow);
  searchEl.append(searchForm);
  searchCard.append(searchHeading, searchEl, resultsBox);

  // Notice Card
  const infoCard = el("section", "card");
  const infoTitle = el("h2", "", "Offline Reading Status");
  infoTitle.style.fontSize = "1rem";
  const infoText = el(
    "p",
    "text-sm text-muted mt-1",
    storageStats.totalChapters > 0
      ? `You have ${storageStats.totalChapters} chapters (${storageStats.totalQuestions} questions) stored in IndexedDB. They remain readable even in airplane mode.`
      : "Installing the PWA caches only the app shell. Open a subject and download chapters to store them in IndexedDB for airplane-mode study."
  );
  infoCard.append(infoTitle, infoText);

  els.main.append(header, stats, searchCard, sectionHeading, subjectGrid, infoCard);
}

/* ---------------- VIEW: SUBJECT PAGE ---------------- */
async function renderSubjectView() {
  const meta = SUBJECT_CATALOG.find((s) => s.id === state.selectedSubjectId) || SUBJECT_CATALOG[0];
  updateDocumentTitle(meta.title);
  els.main.replaceChildren();

  const loadingBox = el("div", "card", `Loading ${meta.title} chapters...`);
  els.main.append(loadingBox);

  let subjectData;
  let dlStatus;
  try {
    [subjectData, dlStatus] = await Promise.all([
      loadSubjectData(meta.id),
      getSubjectDownloadStatus(meta.id)
    ]);
  } catch (err) {
    els.main.replaceChildren();
    const errCard = el("div", "card");
    errCard.append(
      el("h1", "page-title", meta.title),
      el(
        "div",
        "alert-box alert-error mt-2",
        navigator.onLine
          ? `Could not load subject data: ${err.message}`
          : `You are offline and ${meta.title} has not been downloaded yet. Connect to the internet to download chapters for offline reading.`
      )
    );
    const backBtn = el("button", "btn btn-secondary", "Back to Dashboard");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => navigate("dashboard"));
    errCard.append(backBtn);
    els.main.append(errCard);
    return;
  }

  els.main.replaceChildren();

  const totalQuestions = subjectData.chapters.reduce(
    (sum, ch) => sum + (ch.questions?.length || ch.questionCount || 0),
    0
  );

  const header = el("div", "page-header");
  const left = document.createElement("div");

  const backBtn = el("button", "btn btn-secondary btn-sm mb-1", "Back to Dashboard");
  backBtn.type = "button";
  backBtn.addEventListener("click", () => navigate("dashboard"));

  left.append(
    backBtn,
    el("h1", "page-title", subjectData.subject),
    el(
      "p",
      "page-subtitle",
      `${subjectData.chapters.length} Chapters • ${totalQuestions} Sample Questions • ${dlStatus.downloadedCount}/${subjectData.chapters.length} Downloaded Offline`
    )
  );

  const progressBox = el("div", "card mb-2");
  progressBox.hidden = true;
  const progressText = el("div", "text-sm fw-bold mb-1", "Downloading...");
  const progressBar = el("progress", "mqb-progress");
  progressBar.max = subjectData.chapters.length;
  progressBar.value = 0;
  progressBox.append(progressText, progressBar);

  const right = el("div", "btn-row");
  const downloadAllBtn = el(
    "button",
    "btn btn-accent",
    dlStatus.isFullyDownloaded ? "Re-download All" : "Download All Chapters"
  );
  downloadAllBtn.type = "button";
  downloadAllBtn.disabled = !navigator.onLine;
  downloadAllBtn.addEventListener("click", async () => {
    downloadAllBtn.disabled = true;
    progressBox.hidden = false;
    try {
      await downloadSubject(meta.id, ({ completed, total, label }) => {
        progressBar.max = total;
        progressBar.value = completed;
        progressText.textContent = label;
      });
      showToast(`${subjectData.subject} saved for offline reading.`);
      renderSubjectView();
    } catch (err) {
      showToast(err.message);
      downloadAllBtn.disabled = !navigator.onLine;
    }
  });
  right.append(downloadAllBtn);

  header.append(left, right);

  const list = el("ul", "chapter-list");
  subjectData.chapters.forEach((chapter) => {
    const isDownloaded = dlStatus.chapterIds.has(chapter.id);
    const qCount = chapter.questions?.length || chapter.questionCount || 0;
    const isUnavailableOffline = !navigator.onLine && !isDownloaded;

    const li = el("li", "chapter-item");

    const mainPart = el("div", "chapter-main");
    const numBadge = el("span", "chapter-num", String(chapter.number).padStart(2, "0"));
    const info = document.createElement("div");
    const title = el("h2", "chapter-title", chapter.title);
    const metaLine = el("div", "chapter-meta");
    metaLine.append(
      el("span", "", `${qCount} questions`),
      isDownloaded
        ? el("span", "status-pill status-online", "Downloaded Offline")
        : el("span", "status-pill status-neutral", navigator.onLine ? "Not Downloaded" : "Offline — Not Saved")
    );
    info.append(title, metaLine);
    mainPart.append(numBadge, info);

    const actions = el("div", "btn-row");

    if (isDownloaded) {
      const rmBtn = el("button", "btn btn-ghost btn-sm", "Remove");
      rmBtn.type = "button";
      rmBtn.setAttribute("aria-label", `Remove offline copy of ${chapter.title}`);
      rmBtn.addEventListener("click", async () => {
        await removeChapterOffline(meta.id, chapter.id);
        showToast(`Removed "${chapter.title}" from offline storage.`);
        renderSubjectView();
      });
      actions.append(rmBtn);
    } else {
      const dlBtn = el("button", "btn btn-secondary btn-sm", "Download");
      dlBtn.type = "button";
      dlBtn.disabled = !navigator.onLine;
      dlBtn.setAttribute("aria-label", `Download ${chapter.title}`);
      dlBtn.addEventListener("click", async () => {
        dlBtn.disabled = true;
        dlBtn.textContent = "Saving...";
        try {
          await downloadChapter(meta.id, chapter.id);
          showToast(`Saved "${chapter.title}" to IndexedDB.`);
          renderSubjectView();
        } catch (err) {
          showToast(err.message);
          dlBtn.disabled = !navigator.onLine;
          dlBtn.textContent = "Download";
        }
      });
      actions.append(dlBtn);
    }

    const openBtn = el("button", "btn btn-primary btn-sm", isUnavailableOffline ? "Offline Only" : "Read");
    openBtn.type = "button";
    openBtn.disabled = isUnavailableOffline;
    openBtn.setAttribute("aria-label", `Open ${chapter.title} in Reader`);
    openBtn.addEventListener("click", () => {
      navigate("reader", {
        subjectId: meta.id,
        chapterId: chapter.id,
        questionId: null
      });
    });

    actions.append(openBtn);
    li.append(mainPart, actions);
    list.append(li);
  });

  els.main.append(header, progressBox, list);
}

/* ---------------- VIEW: QUESTION BANK READER ---------------- */
async function renderReaderPage() {
  const meta = SUBJECT_CATALOG.find((s) => s.id === state.selectedSubjectId) || SUBJECT_CATALOG[0];
  els.main.replaceChildren();

  let offlineChapter = null;
  if (state.selectedChapterId) {
    try {
      offlineChapter = await getOfflineChapter(state.selectedChapterId);
    } catch {
      offlineChapter = null;
    }
  }

  let subjectData;
  try {
    subjectData = await loadSubjectData(meta.id);
  } catch {
    const errCard = el("div", "card");
    errCard.append(
      el("h1", "page-title", meta.title),
      el(
        "div",
        "alert-box alert-error mt-2",
        "This content is not available offline. Please connect to the internet and download the chapter first."
      )
    );
    const backBtn = el("button", "btn btn-secondary", "Back to Dashboard");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => navigate("dashboard"));
    errCard.append(backBtn);
    els.main.append(errCard);
    return;
  }

  const chapterIndex = Math.max(
    0,
    subjectData.chapters.findIndex((c) => c.id === state.selectedChapterId)
  );
  const candidateChapter = subjectData.chapters[chapterIndex] || subjectData.chapters[0];
  const activeOffline = offlineChapter || (await getOfflineChapter(candidateChapter.id).catch(() => null));
  const chapter = activeOffline || candidateChapter;

  if (!chapter || chapter.isMissingOffline || !chapter.questions?.length) {
    const errCard = el("div", "card");
    errCard.append(
      el("h1", "page-title", chapter?.title || meta.title),
      el(
        "div",
        "alert-box alert-warning mt-2",
        "This chapter has not been downloaded to your device yet. Connect to the internet and click Download on the Subject page to read it offline."
      )
    );
    const backBtn = el("button", "btn btn-secondary", "Back to Chapters");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => navigate("subject", { subjectId: meta.id }));
    errCard.append(backBtn);
    els.main.append(errCard);
    return;
  }

  updateDocumentTitle(`${chapter.title} — ${subjectData.subject}`);

  renderReaderView({
    container: els.main,
    subjectData,
    chapter,
    chapterIndex,
    totalChapters: subjectData.chapters.length,
    user: state.user,
    isOfflineChapter: Boolean(activeOffline),
    bookmarksSet: state.bookmarks,
    initialQuestionId: state.selectedQuestionId,
    onToggleBookmark: (q, sData, ch) => toggleBookmark(q, sData, ch),
    onBackToSubject: () => navigate("subject", { subjectId: meta.id }),
    onNavigateChapter: (nextIdx) => {
      const target = subjectData.chapters[nextIdx];
      if (!target) return;
      navigate("reader", { subjectId: meta.id, chapterId: target.id, questionId: null });
    }
  });
}

/* ---------------- VIEW: MY DOWNLOADS ---------------- */
async function renderDownloadsView() {
  updateDocumentTitle("My Downloads");
  els.main.replaceChildren();

  const header = el("div", "page-header");
  header.append(
    el("h1", "page-title", "My Downloads"),
    el("span", "status-pill status-online", "IndexedDB Offline Storage")
  );

  const overview = await getAllOfflineOverview().catch(() => ({
    bySubject: new Map(),
    stats: { totalChapters: 0, totalQuestions: 0, totalBytes: 0, quota: null, usage: null }
  }));
  const { bySubject, stats } = overview;

  const summaryCard = el("section", "card mb-2");
  summaryCard.append(
    el("h2", "", "Offline Storage Usage"),
    el(
      "p",
      "text-sm text-muted mt-1",
      `Stored locally: ${stats.totalChapters} of 20 chapters (${stats.totalQuestions} questions • ${formatBytes(stats.totalBytes)}).${
        stats.quota ? ` Browser origin quota: ${formatBytes(stats.quota)}.` : ""
      }`
    )
  );

  const progressWrap = el("div", "progress-wrap");
  const progressLabel = el(
    "label",
    "text-sm fw-bold",
    `Offline Chapters Saved: ${stats.totalChapters} / 20`
  );
  progressLabel.htmlFor = "storage-progress";
  const progressBar = el("progress", "mqb-progress");
  progressBar.id = "storage-progress";
  progressBar.max = 20;
  progressBar.value = stats.totalChapters;
  progressWrap.append(progressLabel, progressBar);
  summaryCard.append(progressWrap);

  const activeProgressCard = el("div", "card mb-2");
  activeProgressCard.hidden = true;
  const activeLabel = el("div", "text-sm fw-bold mb-1", "Preparing download...");
  const activeBar = el("progress", "mqb-progress");
  activeProgressCard.append(activeLabel, activeBar);

  // Quick Subject Download Controls
  const quickCard = el("section", "card mb-2");
  quickCard.append(el("h2", "mb-1", "Download Full Subjects"));
  const quickBtns = el("div", "btn-row");
  SUBJECT_CATALOG.forEach((subj) => {
    const chaptersSaved = bySubject.get(subj.id)?.length || 0;
    const dlBtn = el(
      "button",
      "btn btn-accent btn-sm",
      chaptersSaved >= 10 ? `Update ${subj.title}` : `Download ${subj.title}`
    );
    dlBtn.type = "button";
    dlBtn.disabled = !navigator.onLine;
    dlBtn.addEventListener("click", async () => {
      activeProgressCard.hidden = false;
      dlBtn.disabled = true;
      try {
        await downloadSubject(subj.id, ({ completed, total, label }) => {
          activeBar.max = total;
          activeBar.value = completed;
          activeLabel.textContent = label;
        });
        showToast(`${subj.title} downloaded for offline reading.`);
        renderDownloadsView();
      } catch (err) {
        showToast(err.message);
        dlBtn.disabled = !navigator.onLine;
      }
    });
    quickBtns.append(dlBtn);
  });
  quickCard.append(quickBtns);

  els.main.append(header, summaryCard, activeProgressCard, quickCard);

  if (stats.totalChapters === 0) {
    const emptyCard = el("section", "card");
    emptyCard.append(
      el("h2", "", "No Downloaded Chapters Yet"),
      el(
        "p",
        "text-sm text-muted mt-1 mb-2",
        "Download a subject above or open individual chapters from Pharmacology / Forensic Medicine."
      )
    );
    const goDashBtn = el("button", "btn btn-primary", "Browse Subjects");
    goDashBtn.type = "button";
    goDashBtn.addEventListener("click", () => navigate("dashboard"));
    emptyCard.append(goDashBtn);
    els.main.append(emptyCard);
    return;
  }

  // Render downloaded subjects and their chapters
  SUBJECT_CATALOG.forEach((subj) => {
    const chapters = bySubject.get(subj.id) || [];
    if (chapters.length === 0) return;

    const subjSection = el("section", "card mb-2");
    const subjHead = el("div", "page-header");
    const subjBytes = chapters.reduce((s, c) => s + (c.sizeBytes || 0), 0);
    const left = document.createElement("div");
    left.append(
      el("h2", "", subj.title),
      el("p", "text-sm text-muted", `${chapters.length} chapters • ${formatBytes(subjBytes)}`)
    );

    const rmAllBtn = el("button", "btn btn-danger btn-sm", "Remove Subject");
    rmAllBtn.type = "button";
    rmAllBtn.addEventListener("click", async () => {
      await removeSubjectOffline(subj.id);
      showToast(`Removed all offline chapters for ${subj.title}.`);
      renderDownloadsView();
    });
    subjHead.append(left, rmAllBtn);

    const list = el("ul", "chapter-list");
    chapters.forEach((ch) => {
      const li = el("li", "chapter-item");
      const info = document.createElement("div");
      info.append(
        el("div", "fw-bold", `Ch. ${ch.number}: ${ch.title}`),
        el("div", "text-sm text-muted", `${ch.questions.length} questions • ${formatBytes(ch.sizeBytes)}`)
      );
      const btns = el("div", "btn-row");
      const readBtn = el("button", "btn btn-primary btn-sm", "Read Offline");
      readBtn.type = "button";
      readBtn.addEventListener("click", () => {
        navigate("reader", { subjectId: subj.id, chapterId: ch.id, questionId: null });
      });
      const delBtn = el("button", "btn btn-ghost btn-sm", "Remove");
      delBtn.type = "button";
      delBtn.addEventListener("click", async () => {
        await removeChapterOffline(subj.id, ch.id);
        showToast(`Removed "${ch.title}".`);
        renderDownloadsView();
      });
      btns.append(readBtn, delBtn);
      li.append(info, btns);
      list.append(li);
    });

    subjSection.append(subjHead, list);
    els.main.append(subjSection);
  });
}

/* ---------------- VIEW: PURCHASE / PAYMENT PLACEHOLDER ---------------- */
function renderPurchaseView() {
  updateDocumentTitle("Unlock Subjects");
  els.main.replaceChildren();

  const header = el("div", "page-header");
  const left = document.createElement("div");
  left.append(
    el("h1", "page-title", "Unlock MBBS Subjects"),
    el("p", "page-subtitle", "Manual bKash / Nagad Payment Submission (Future Production Workflow)")
  );
  header.append(left);

  const notice = el(
    "div",
    "alert-box alert-info",
    "Demo Prototype Notice: Both Pharmacology and Forensic Medicine are unlocked in Demo Mode for testing. Below is the planned manual payment verification workflow for Bangladesh students."
  );

  const card = el("section", "card card-lg");
  const form = el("form");
  form.noValidate = true;

  const subjGroup = el("div", "form-group");
  const subjLabel = el("label", "form-label", "Select Subject Package");
  subjLabel.htmlFor = "purchase-subject";
  const subjSelect = el("select", "form-control");
  subjSelect.id = "purchase-subject";
  subjSelect.name = "subject";
  [
    { value: "pharmacology", text: "Pharmacology Question Bank — 350 BDT" },
    { value: "forensic", text: "Forensic Medicine Question Bank — 300 BDT" },
    { value: "bundle", text: "3rd Prof Bundle (Pharmacology + Forensic) — 550 BDT" }
  ].forEach((opt) => {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.text;
    subjSelect.append(o);
  });
  subjGroup.append(subjLabel, subjSelect);

  const methodGroup = el("div", "form-group");
  const methodLabel = el("label", "form-label", "Mobile Banking Method");
  methodLabel.htmlFor = "purchase-method";
  const methodSelect = el("select", "form-control");
  methodSelect.id = "purchase-method";
  methodSelect.name = "method";
  ["bKash (Send Money / Payment)", "Nagad (Send Money / Payment)"].forEach((label) => {
    const o = document.createElement("option");
    o.value = label;
    o.textContent = label;
    methodSelect.append(o);
  });
  methodGroup.append(methodLabel, methodSelect);

  const instructions = el(
    "div",
    "alert-box alert-warning",
    "Instructions: Send the package fee to the official Medicinae QB merchant number (shown on live checkout), then submit your Transaction ID (TrxID). An admin verifies the TrxID before granting account access."
  );

  const trxGroup = el("div", "form-group");
  const trxLabel = el("label", "form-label", "Transaction ID (TrxID)");
  trxLabel.htmlFor = "purchase-trx";
  const trxInput = el("input", "form-control");
  trxInput.id = "purchase-trx";
  trxInput.name = "trx_id";
  trxInput.required = true;
  trxInput.placeholder = "e.g., 9K4M7X2P1Q";
  trxGroup.append(trxLabel, trxInput);

  const resultBox = el("div", "alert-box alert-info");
  resultBox.hidden = true;

  const submitBtn = el("button", "btn btn-primary", "Submit for Admin Verification");
  submitBtn.type = "submit";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const trx = trxInput.value.trim();
    if (trx.length < 6) {
      resultBox.className = "alert-box alert-error";
      resultBox.textContent = "Please enter a valid Transaction ID (minimum 6 characters).";
      resultBox.hidden = false;
      return;
    }
    try {
      const res = await submitManualPaymentRequest({
        subjectId: subjSelect.value,
        method: methodSelect.value,
        trxId: trx
      });
      resultBox.className = "alert-box alert-info";
      resultBox.textContent = `${res.message} Access is never granted automatically on the client.`;
      resultBox.hidden = false;
    } catch (err) {
      resultBox.className = "alert-box alert-error";
      resultBox.textContent = err.message;
      resultBox.hidden = false;
    }
  });

  form.append(subjGroup, methodGroup, instructions, trxGroup, resultBox, submitBtn);
  card.append(form);

  els.main.append(header, notice, card);
}

/* ---------------- VIEW: SETTINGS ---------------- */
async function renderSettingsView() {
  updateDocumentTitle("Settings");
  els.main.replaceChildren();

  const header = el("div", "page-header");
  header.append(el("h1", "page-title", "Settings & Preferences"));

  const stack = el("div", "settings-stack");

  // Profile Card
  const profileCard = el("section", "card");
  profileCard.append(el("h2", "mb-1", "Student Profile"));
  const pRow1 = el("div", "setting-row");
  pRow1.append(el("span", "text-muted", "Name"), el("strong", "", state.user.name));
  const pRow2 = el("div", "setting-row");
  pRow2.append(el("span", "text-muted", "Email"), el("span", "", state.user.email));
  const pRow3 = el("div", "setting-row");
  pRow3.append(el("span", "text-muted", "College"), el("span", "", state.user.college));
  const pRow4 = el("div", "setting-row");
  pRow4.append(
    el("span", "text-muted", "Authentication Mode"),
    el("span", "status-pill status-info", "Demo Mode (Local)")
  );
  profileCard.append(pRow1, pRow2, pRow3, pRow4);

  // Reading Preferences Card
  const prefCard = el("section", "card");
  prefCard.append(el("h2", "mb-1", "Reading Preferences"));

  // Theme / Light-Dark Mode
  const themeRow = el("div", "setting-row");
  const themeLabel = document.createElement("div");
  themeLabel.append(
    el("div", "fw-bold", "Reading Theme"),
    el("div", "text-sm text-muted", "Switch between System, Light, or Dark reading mode")
  );

  const themeGroup = el("div", "segmented-group");
  const currentScheme = localStorage.getItem(SCHEME_KEY) || "system";
  [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" }
  ].forEach((opt) => {
    const btn = el("button", "segmented-btn", opt.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(currentScheme === opt.id));
    btn.addEventListener("click", () => {
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (opt.id === "system") {
        localStorage.removeItem(SCHEME_KEY);
        meta.content = "light dark";
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem(SCHEME_KEY, opt.id);
        meta.content = opt.id;
        document.documentElement.dataset.theme = opt.id;
      }
      themeGroup.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", "true");
      showToast(`Theme set to ${opt.label}`);
    });
    themeGroup.append(btn);
  });
  themeRow.append(themeLabel, themeGroup);

  // Font Size
  const fontRow = el("div", "setting-row");
  const fontLabel = document.createElement("div");
  fontLabel.append(
    el("div", "fw-bold", "Reader Font Size"),
    el("div", "text-sm text-muted", "Adjust default text size for question reading")
  );
  const fontGroup = el("div", "segmented-group");
  const currentScale = getSavedFontScale();
  [
    { label: "Small", scale: 0.92 },
    { label: "Medium", scale: 1.04 },
    { label: "Large", scale: 1.18 },
    { label: "XL", scale: 1.32 }
  ].forEach((opt) => {
    const btn = el("button", "segmented-btn", opt.label);
    btn.type = "button";
    const isClose = Math.abs(currentScale - opt.scale) < 0.05;
    btn.setAttribute("aria-pressed", String(isClose));
    btn.addEventListener("click", () => {
      saveFontScale(opt.scale);
      fontGroup.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", "true");
      showToast(`Reader font size set to ${opt.label}`);
    });
    fontGroup.append(btn);
  });
  fontRow.append(fontLabel, fontGroup);

  // Default Answer State
  const expandRow = el("div", "setting-row");
  const expandLabel = document.createElement("div");
  expandLabel.append(
    el("div", "fw-bold", "Default Answer State"),
    el("div", "text-sm text-muted", "Choose whether answers start collapsed (self-test) or expanded")
  );
  const expandGroup = el("div", "segmented-group");
  const currentExpand = getSavedExpandDefault();
  [
    { label: "Collapsed", val: false },
    { label: "Expanded", val: true }
  ].forEach((opt) => {
    const btn = el("button", "segmented-btn", opt.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(currentExpand === opt.val));
    btn.addEventListener("click", () => {
      saveExpandDefault(opt.val);
      expandGroup.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", "true");
      showToast(`Answers will start ${opt.label.toLowerCase()}.`);
    });
    expandGroup.append(btn);
  });
  expandRow.append(expandLabel, expandGroup);

  // Line Spacing
  const spacingRow = el("div", "setting-row");
  const spacingLabel = document.createElement("div");
  spacingLabel.append(
    el("div", "fw-bold", "Reader Line Spacing"),
    el("div", "text-sm text-muted", "Choose compact or comfortable line height")
  );
  const spacingGroup = el("div", "segmented-group");
  const currentLH = getSavedLineHeight();
  [
    { label: "Compact", val: 1.45 },
    { label: "Comfortable", val: 1.7 }
  ].forEach((opt) => {
    const btn = el("button", "segmented-btn", opt.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(currentLH === opt.val));
    btn.addEventListener("click", () => {
      saveLineHeight(opt.val);
      spacingGroup.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", "true");
      showToast(`Line spacing set to ${opt.label}`);
    });
    spacingGroup.append(btn);
  });
  spacingRow.append(spacingLabel, spacingGroup);

  prefCard.append(themeRow, fontRow, expandRow, spacingRow);

  // Storage & Account Card
  const stats = await getStorageStats().catch(() => ({ totalChapters: 0, totalQuestions: 0, totalBytes: 0 }));
  const accountCard = el("section", "card");
  accountCard.append(el("h2", "mb-1", "Offline Storage & Session"));
  const storageRow = el("div", "setting-row");
  storageRow.append(
    el("span", "text-muted", "Offline Question Bank Storage"),
    el("span", "text-sm fw-bold", `${stats.totalChapters} chapters (${formatBytes(stats.totalBytes)})`)
  );
  const swRow = el("div", "setting-row");
  swRow.append(
    el("span", "text-muted", "PWA Application Shell (Service Worker)"),
    el("span", "status-pill status-info", state.swStatus)
  );
  const installRow = el("div", "setting-row");
  const installAction = state.isInstalled
    ? el("span", "status-pill status-online", "Installed as App")
    : state.deferredInstallPrompt
      ? (() => {
          const btn = el("button", "btn btn-accent btn-sm", "Install Medicinae QB");
          btn.type = "button";
          btn.addEventListener("click", triggerPwaInstall);
          return btn;
        })()
      : el("span", "text-sm text-muted", "Use browser menu: Add to Home Screen / Install");
  installRow.append(el("span", "text-muted", "Install on Device"), installAction);
  const logoutRow = el("div", "setting-row");
  logoutRow.append(
    el("span", "text-muted", "Sign out of Medicinae QB"),
    (() => {
      const btn = el("button", "btn btn-danger btn-sm", "Logout");
      btn.type = "button";
      btn.addEventListener("click", () => {
        logoutUser();
        state.user = null;
        showToast("Signed out.");
        navigate("login");
      });
      return btn;
    })()
  );
  accountCard.append(storageRow, swRow, installRow, logoutRow);

  // Security & Backend Readiness Card (Stage 5)
  const backendStatus = getBackendStatusSummary();
  const deviceId = getOrCreateDeviceId();
  const securityCard = el("section", "card");
  securityCard.append(el("h2", "mb-1", "Security & Backend Architecture"));

  const bRow = el("div", "setting-row");
  bRow.append(
    el("span", "text-muted", "Backend Connection"),
    el("span", `status-pill ${backendStatus.connected ? "status-online" : "status-warning"}`, backendStatus.mode)
  );
  const dRow = el("div", "setting-row");
  dRow.append(
    el("span", "text-muted", "Registered Device ID"),
    el("span", "q-id", deviceId.slice(0, 13))
  );
  const cRow = el("div", "setting-row");
  cRow.append(
    el("span", "text-muted", "Web Crypto API (AES-GCM)"),
    el("span", "status-pill status-info", isWebCryptoAvailable() ? "Ready (Key Delivery Pending)" : "Unavailable")
  );
  const secNote = el(
    "p",
    "text-sm text-muted mt-1",
    "Demo authentication is separated from production Supabase Auth. No encryption keys or service-role secrets are embedded in client code; see docs/SECURITY_AND_BACKEND.md."
  );
  securityCard.append(bRow, dRow, cRow, secNote);

  stack.append(profileCard, prefCard, accountCard, securityCard);
  els.main.append(header, stack);
}

/* ---------------- VIEW: BOOKMARKS ---------------- */
async function renderBookmarksView() {
  updateDocumentTitle("Bookmarks");
  els.main.replaceChildren();

  const records = await getBookmarksList();
  state.bookmarks = getBookmarkIdSet();

  const header = el("div", "page-header");
  const left = document.createElement("div");
  left.append(
    el("h1", "page-title", "Bookmarked Questions"),
    el("p", "page-subtitle", `${records.length} saved card(s) persisted in IndexedDB for offline revision`)
  );
  header.append(left);
  els.main.append(header);

  if (records.length === 0) {
    const empty = el("section", "card");
    empty.append(
      el("h2", "", "No Bookmarks Yet"),
      el(
        "p",
        "text-sm text-muted mt-1 mb-2",
        "Tap the Bookmark button on any question inside the Reader to save it for quick pre-exam revision."
      )
    );
    const goBtn = el("button", "btn btn-primary", "Go to Dashboard");
    goBtn.type = "button";
    goBtn.addEventListener("click", () => navigate("dashboard"));
    empty.append(goBtn);
    els.main.append(empty);
    return;
  }

  const list = el("div", "reader-question-list");
  records.forEach((rec) => {
    const card = el("article", "question-card");
    if (rec.important) card.classList.add("question-card--important");

    const meta = el("div", "question-meta");
    const badges = el("div", "question-badges");
    badges.append(
      el("span", "q-id", rec.questionId),
      el("span", "status-pill status-info", rec.subjectName),
      el("span", "status-pill status-neutral", `Ch. ${rec.chapterNumber}: ${rec.chapterTitle}`)
    );
    if (rec.important) {
      badges.append(el("span", "status-pill status-warning", "Important"));
    }

    const rmBtn = el("button", "btn btn-ghost btn-sm", "Remove");
    rmBtn.type = "button";
    rmBtn.addEventListener("click", async () => {
      await removeBookmarkById(rec.questionId);
      state.bookmarks = getBookmarkIdSet();
      showToast(`Removed bookmark ${rec.questionId}.`);
      renderBookmarksView();
    });
    meta.append(badges, rmBtn);

    const prompt = el("h2", "question-prompt", rec.question);

    const ansId = `bm-ans-${rec.questionId}`;
    const ansPanel = el("div", "answer-panel");
    ansPanel.id = ansId;
    ansPanel.hidden = true;
    ansPanel.append(el("span", "answer-label", "Model Answer"), document.createTextNode(rec.answer));

    const actions = el("div", "btn-row");
    const toggleAnsBtn = el("button", "btn btn-secondary btn-sm", "Show Answer");
    toggleAnsBtn.type = "button";
    toggleAnsBtn.setAttribute("aria-expanded", "false");
    toggleAnsBtn.setAttribute("aria-controls", ansId);
    toggleAnsBtn.addEventListener("click", () => {
      const open = toggleAnsBtn.getAttribute("aria-expanded") === "true";
      toggleAnsBtn.setAttribute("aria-expanded", String(!open));
      toggleAnsBtn.textContent = open ? "Show Answer" : "Hide Answer";
      ansPanel.hidden = open;
    });

    const openReaderBtn = el("button", "btn btn-primary btn-sm", "Open in Reader");
    openReaderBtn.type = "button";
    openReaderBtn.addEventListener("click", () => {
      navigate("reader", {
        subjectId: rec.subjectId,
        chapterId: rec.chapterId,
        questionId: rec.questionId
      });
    });

    actions.append(toggleAnsBtn, openReaderBtn);
    card.append(meta, prompt, actions, ansPanel);
    list.append(card);
  });

  els.main.append(list);
}

/* ---------------- RENDER DISPATCHER ---------------- */
function render() {
  updateNavigationChrome();
  updateConnectionIndicator();

  if (!state.user) {
    state.currentView = "login";
    renderLoginView();
    return;
  }

  switch (state.currentView) {
    case "dashboard":
      renderDashboardView();
      break;
    case "bookmarks":
      renderBookmarksView();
      break;
    case "subject":
      renderSubjectView();
      break;
    case "reader":
      renderReaderPage();
      break;
    case "downloads":
      renderDownloadsView();
      break;
    case "purchase":
      renderPurchaseView();
      break;
    case "settings":
      renderSettingsView();
      break;
    default:
      renderDashboardView();
  }
}

/* ---------------- GLOBAL LISTENERS ---------------- */
document.querySelectorAll("[data-nav]").forEach((btn) => {
  btn.addEventListener("click", () => {
    navigate(btn.dataset.nav);
  });
});

els.brandHomeLink.addEventListener("click", (event) => {
  event.preventDefault();
  navigate(state.user ? "dashboard" : "login");
});

els.closeForgotBtn.addEventListener("click", () => {
  els.forgotDialog.close();
});

els.forgotForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = document.getElementById("reset-email").value.trim();
  if (!email || !email.includes("@")) {
    els.forgotFeedback.className = "alert-box alert-error";
    els.forgotFeedback.textContent = "Please enter a valid email address.";
    els.forgotFeedback.hidden = false;
    return;
  }
  els.forgotFeedback.className = "alert-box alert-info";
  els.forgotFeedback.textContent = `Demo Mode: Password reset simulation logged for ${email}. Use Demo Student Login to access immediately.`;
  els.forgotFeedback.hidden = false;
});

window.addEventListener("online", () => {
  updateConnectionIndicator();
  showToast("Connection restored (Online).");
});

window.addEventListener("offline", () => {
  updateConnectionIndicator();
  showToast("You are now offline.");
});

async function triggerPwaInstall() {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  const choice = await state.deferredInstallPrompt.userChoice;
  if (choice?.outcome === "accepted") {
    showToast("Installing Medicinae QB...");
  }
  state.deferredInstallPrompt = null;
  els.installBtn.hidden = true;
}

els.installBtn.addEventListener("click", triggerPwaInstall);

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.deferredInstallPrompt = event;
  if (!state.isInstalled) {
    els.installBtn.hidden = false;
  }
});

window.addEventListener("appinstalled", () => {
  state.isInstalled = true;
  state.deferredInstallPrompt = null;
  els.installBtn.hidden = true;
  showToast("Medicinae QB installed on your device.");
  if (state.currentView === "settings") render();
});

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    state.swStatus = "Not supported in this browser";
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register("./service-worker.js", {
      scope: "./"
    });
    state.swStatus = registration.active
      ? "Active (App Shell Cached)"
      : "Registered (App Shell Ready)";
    if (state.currentView === "settings") render();
  } catch (err) {
    state.swStatus = `Registration failed: ${err.message}`;
  }
}

registerServiceWorker();

// Initial boot
(async function boot() {
  state.bookmarks = await initBookmarks();
  if (state.user) {
    state.currentView = "dashboard";
  }
  render();
})();
