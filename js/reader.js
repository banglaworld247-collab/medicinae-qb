/**
 * Medicinae QB — Question Bank Reader Module
 *
 * Handles chapter-wise question rendering, answer expand/collapse,
 * in-chapter filtering, font sizing, question navigation, and bookmarks.
 */

import { appendHighlightedText } from "./search.js";

const TYPE_LABELS = {
  short_question: "Short Question",
  essay_question: "Essay Question",
  clinical: "Clinical Scenario",
  viva: "Viva Voce"
};

const FONT_STEP = 0.08;
const FONT_MIN = 0.88;
const FONT_MAX = 1.44;
const FONT_PREF_KEY = "mqb_reader_font_scale";
const EXPAND_DEFAULT_KEY = "mqb_reader_expand_default";
const LINE_HEIGHT_KEY = "mqb_reader_line_height";

export function getSavedExpandDefault() {
  try {
    return localStorage.getItem(EXPAND_DEFAULT_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveExpandDefault(value) {
  try {
    localStorage.setItem(EXPAND_DEFAULT_KEY, String(Boolean(value)));
  } catch {
    // Ignore storage error
  }
}

export function getSavedLineHeight() {
  try {
    const val = parseFloat(localStorage.getItem(LINE_HEIGHT_KEY) || "1.7");
    return val === 1.45 || val === 1.7 ? val : 1.7;
  } catch {
    return 1.7;
  }
}

export function saveLineHeight(val) {
  try {
    localStorage.setItem(LINE_HEIGHT_KEY, String(val));
  } catch {
    // Ignore storage error
  }
}

export function getSavedFontScale() {
  try {
    const val = parseFloat(localStorage.getItem(FONT_PREF_KEY) || "1.04");
    if (Number.isFinite(val) && val >= FONT_MIN && val <= FONT_MAX) {
      return val;
    }
  } catch {
    // Default fallback
  }
  return 1.04;
}

export function saveFontScale(scale) {
  const clamped = Math.min(FONT_MAX, Math.max(FONT_MIN, Number(scale.toFixed(2))));
  try {
    localStorage.setItem(FONT_PREF_KEY, String(clamped));
  } catch {
    // Ignore storage error
  }
  return clamped;
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function renderReaderView({
  container,
  subjectData,
  chapter,
  chapterIndex,
  totalChapters,
  user,
  isOfflineChapter,
  bookmarksSet,
  onToggleBookmark,
  onBackToSubject,
  onNavigateChapter,
  initialQuestionId = null
}) {
  container.replaceChildren();

  let searchQuery = "";
  let importantOnly = false;
  let allExpanded = getSavedExpandDefault();
  let activeQuestionId = initialQuestionId || chapter.questions[0]?.id || null;
  let fontScale = getSavedFontScale();

  const shell = createEl("div", "reader-shell");
  shell.style.setProperty("--reader-font-size", `${fontScale}rem`);
  shell.style.setProperty("--reader-line-height", String(getSavedLineHeight()));

  // Top Back + Header
  const topBar = createEl("div", "page-header");
  const titleWrap = document.createElement("div");

  const backBtn = createEl("button", "btn btn-secondary btn-sm mb-1", "Back to Chapters");
  backBtn.type = "button";
  backBtn.addEventListener("click", onBackToSubject);

  const h1 = createEl("h1", "page-title", `Ch. ${chapter.number}: ${chapter.title}`);
  const subInfo = createEl(
    "p",
    "page-subtitle",
    `${subjectData.subject} • ${chapter.questions.length} Questions • ${isOfflineChapter ? "Available Offline" : "Online Stream"}`
  );

  titleWrap.append(backBtn, h1, subInfo);
  topBar.append(titleWrap);
  shell.append(topBar);

  // Sticky Reader Toolbar
  const toolbar = createEl("div", "reader-toolbar");

  const row1 = createEl("div", "reader-toolbar-row");
  const searchWrap = document.createElement("search");
  searchWrap.className = "reader-search-form";

  const searchLabel = createEl("label", "visually-hidden", "Filter questions in this chapter");
  searchLabel.htmlFor = "reader-filter-input";

  const searchInput = createEl("input", "form-control reader-search-input");
  searchInput.type = "search";
  searchInput.id = "reader-filter-input";
  searchInput.placeholder = "Search questions in this chapter...";
  searchInput.setAttribute("enterkeyhint", "search");

  searchWrap.append(searchLabel, searchInput);

  const controlsRow = createEl("div", "btn-row");

  const expandAllBtn = createEl("button", "btn btn-secondary btn-sm", allExpanded ? "Collapse All" : "Expand All");
  expandAllBtn.type = "button";
  expandAllBtn.setAttribute("aria-expanded", String(allExpanded));

  const impBtn = createEl("button", "btn btn-secondary btn-sm", "Important Only");
  impBtn.type = "button";
  impBtn.setAttribute("aria-pressed", "false");

  const fontDownBtn = createEl("button", "btn btn-secondary btn-sm", "A-");
  fontDownBtn.type = "button";
  fontDownBtn.setAttribute("aria-label", "Decrease reader font size");

  const fontUpBtn = createEl("button", "btn btn-secondary btn-sm", "A+");
  fontUpBtn.type = "button";
  fontUpBtn.setAttribute("aria-label", "Increase reader font size");

  controlsRow.append(expandAllBtn, impBtn, fontDownBtn, fontUpBtn);
  row1.append(searchWrap, controlsRow);
  toolbar.append(row1);

  const countStatus = createEl("div", "text-sm text-muted");
  countStatus.setAttribute("aria-live", "polite");
  toolbar.append(countStatus);

  shell.append(toolbar);

  // Paper Container
  const paper = createEl("article", "reader-paper");
  const paperHeader = createEl("div", "reader-paper-header");
  const paperTitle = createEl("h2", "", `${subjectData.subject} — ${chapter.title}`);
  paperTitle.style.fontSize = "1.05rem";
  const paperVersion = createEl("span", "status-pill status-info", `v${subjectData.version}`);
  paperHeader.append(paperTitle, paperVersion);

  const listEl = createEl("div", "reader-question-list");
  const footerNav = createEl("div", "reader-footer-nav");

  const watermark = createEl("div", "student-watermark");
  watermark.append(
    createEl("span", "", `Licensed Reader: ${user?.name || "Demo Student"} (${user?.email || "demo"})`),
    createEl("span", "", "Medicinae QB • Personal MBBS Study Copy")
  );

  paper.append(paperHeader, listEl, footerNav, watermark);
  shell.append(paper);
  container.append(shell);

  function getFilteredQuestions() {
    const qLower = searchQuery.trim().toLowerCase();
    return chapter.questions.filter((item) => {
      if (importantOnly && !item.important) return false;
      if (!qLower) return true;
      return (
        item.question.toLowerCase().includes(qLower) ||
        item.answer.toLowerCase().includes(qLower) ||
        item.id.toLowerCase().includes(qLower)
      );
    });
  }

  function renderQuestions() {
    listEl.replaceChildren();
    const filtered = getFilteredQuestions();
    countStatus.textContent = `Showing ${filtered.length} of ${chapter.questions.length} questions`;

    if (filtered.length === 0) {
      const emptyBox = createEl("div", "alert-box alert-info", "No questions match your current filter in this chapter.");
      listEl.append(emptyBox);
      return;
    }

    if (!filtered.some((item) => item.id === activeQuestionId)) {
      activeQuestionId = filtered[0].id;
    }

    filtered.forEach((item, idx) => {
      const card = createEl("section", "question-card");
      card.id = `q-card-${item.id}`;
      if (item.important) card.classList.add("question-card--important");
      if (item.id === activeQuestionId) card.classList.add("question-card--active");

      const meta = createEl("div", "question-meta");
      const badges = createEl("div", "question-badges");
      badges.append(
        createEl("span", "q-number", `Q${idx + 1}.`),
        createEl("span", "q-id", item.id),
        createEl("span", "status-pill status-neutral", TYPE_LABELS[item.type] || "Question")
      );
      if (item.examTag) {
        badges.append(createEl("span", "status-pill status-info", item.examTag));
      }
      if (item.important) {
        badges.append(createEl("span", "status-pill status-warning", "Important"));
      }

      const isBookmarked = bookmarksSet.has(item.id);
      const bookmarkBtn = createEl(
        "button",
        "btn btn-secondary btn-sm bookmark-btn",
        isBookmarked ? "Bookmarked" : "Bookmark"
      );
      bookmarkBtn.type = "button";
      bookmarkBtn.setAttribute("aria-pressed", String(isBookmarked));
      bookmarkBtn.addEventListener("click", async () => {
        const nextState = await onToggleBookmark(item, subjectData, chapter);
        bookmarkBtn.setAttribute("aria-pressed", String(nextState));
        bookmarkBtn.textContent = nextState ? "Bookmarked" : "Bookmark";
      });

      meta.append(badges, bookmarkBtn);

      const promptEl = createEl("h3", "question-prompt");
      appendHighlightedText(promptEl, item.question, searchQuery);

      const answerId = `ans-${item.id}`;
      const isOpen = allExpanded || item.id === activeQuestionId;

      const actionsRow = createEl("div", "question-actions");
      const toggleBtn = createEl(
        "button",
        "btn btn-primary btn-sm",
        isOpen ? "Hide Answer" : "Show Answer"
      );
      toggleBtn.type = "button";
      toggleBtn.setAttribute("aria-expanded", String(isOpen));
      toggleBtn.setAttribute("aria-controls", answerId);

      const navGroup = createEl("div", "btn-row");
      const prevQBtn = createEl("button", "btn btn-ghost btn-sm", "Prev Q");
      prevQBtn.type = "button";
      prevQBtn.disabled = idx === 0;
      prevQBtn.addEventListener("click", () => {
        const prevItem = filtered[idx - 1];
        if (!prevItem) return;
        activeQuestionId = prevItem.id;
        renderQuestions();
        document.getElementById(`q-card-${prevItem.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });

      const nextQBtn = createEl("button", "btn btn-ghost btn-sm", "Next Q");
      nextQBtn.type = "button";
      nextQBtn.disabled = idx === filtered.length - 1;
      nextQBtn.addEventListener("click", () => {
        const nextItem = filtered[idx + 1];
        if (!nextItem) return;
        activeQuestionId = nextItem.id;
        renderQuestions();
        document.getElementById(`q-card-${nextItem.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });

      navGroup.append(prevQBtn, nextQBtn);
      actionsRow.append(toggleBtn, navGroup);

      const answerPanel = createEl("div", "answer-panel");
      answerPanel.id = answerId;
      answerPanel.hidden = !isOpen;
      const ansLabel = createEl("span", "answer-label", "Model Answer");
      answerPanel.append(ansLabel);
      appendHighlightedText(answerPanel, item.answer, searchQuery);

      toggleBtn.addEventListener("click", () => {
        const currentlyExpanded = toggleBtn.getAttribute("aria-expanded") === "true";
        const next = !currentlyExpanded;
        toggleBtn.setAttribute("aria-expanded", String(next));
        toggleBtn.textContent = next ? "Hide Answer" : "Show Answer";
        answerPanel.hidden = !next;
        if (next) {
          activeQuestionId = item.id;
        }
      });

      card.append(meta, promptEl, actionsRow, answerPanel);
      listEl.append(card);
    });

    // Chapter Footer Navigation
    footerNav.replaceChildren();
    const prevChBtn = createEl("button", "btn btn-secondary", "Previous Chapter");
    prevChBtn.type = "button";
    prevChBtn.disabled = chapterIndex <= 0;
    prevChBtn.addEventListener("click", () => onNavigateChapter(chapterIndex - 1));

    const chPos = createEl("span", "text-sm text-muted", `Chapter ${chapterIndex + 1} of ${totalChapters}`);

    const nextChBtn = createEl("button", "btn btn-primary", "Next Chapter");
    nextChBtn.type = "button";
    nextChBtn.disabled = chapterIndex >= totalChapters - 1;
    nextChBtn.addEventListener("click", () => onNavigateChapter(chapterIndex + 1));

    footerNav.append(prevChBtn, chPos, nextChBtn);
  }

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderQuestions();
  });

  impBtn.addEventListener("click", () => {
    importantOnly = !importantOnly;
    impBtn.setAttribute("aria-pressed", String(importantOnly));
    impBtn.classList.toggle("btn-primary", importantOnly);
    impBtn.classList.toggle("btn-secondary", !importantOnly);
    renderQuestions();
  });

  expandAllBtn.addEventListener("click", () => {
    allExpanded = !allExpanded;
    expandAllBtn.setAttribute("aria-expanded", String(allExpanded));
    expandAllBtn.textContent = allExpanded ? "Collapse All" : "Expand All";
    renderQuestions();
  });

  fontDownBtn.addEventListener("click", () => {
    fontScale = saveFontScale(fontScale - FONT_STEP);
    shell.style.setProperty("--reader-font-size", `${fontScale}rem`);
  });

  fontUpBtn.addEventListener("click", () => {
    fontScale = saveFontScale(fontScale + FONT_STEP);
    shell.style.setProperty("--reader-font-size", `${fontScale}rem`);
  });

  renderQuestions();
}
