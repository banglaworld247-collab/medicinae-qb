/**
 * Medicinae QB — Bookmarks Module
 *
 * Persists bookmarked questions in IndexedDB so saved cards survive
 * browser restarts and remain readable offline even across sessions.
 */

import {
  saveBookmarkRecord,
  removeBookmarkRecord,
  getAllBookmarkRecords
} from "./database.js";

const LEGACY_KEY = "mqb_demo_bookmarks";

let cachedRecords = [];
let cachedIds = new Set();

export async function initBookmarks() {
  try {
    const records = await getAllBookmarkRecords();
    cachedRecords = (records || []).sort((a, b) =>
      (b.savedAt || "").localeCompare(a.savedAt || "")
    );
    cachedIds = new Set(cachedRecords.map((r) => r.questionId));
  } catch {
    // Fallback to localStorage IDs if IndexedDB is restricted
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      cachedIds = new Set(raw ? JSON.parse(raw) : []);
    } catch {
      cachedIds = new Set();
    }
  }
  return cachedIds;
}

export function getBookmarkIdSet() {
  return cachedIds;
}

export async function getBookmarksList() {
  try {
    const records = await getAllBookmarkRecords();
    cachedRecords = (records || []).sort((a, b) =>
      (b.savedAt || "").localeCompare(a.savedAt || "")
    );
    cachedIds = new Set(cachedRecords.map((r) => r.questionId));
    return cachedRecords;
  } catch {
    return cachedRecords;
  }
}

export async function toggleBookmarkItem(question, subjectData, chapter) {
  const exists = cachedIds.has(question.id);

  if (exists) {
    cachedIds.delete(question.id);
    cachedRecords = cachedRecords.filter((r) => r.questionId !== question.id);
    try {
      await removeBookmarkRecord(question.id);
      localStorage.setItem(LEGACY_KEY, JSON.stringify([...cachedIds]));
    } catch {
      // Ignore storage error
    }
    return false;
  }

  const record = {
    questionId: question.id,
    subjectId: subjectData.subjectId,
    subjectName: subjectData.subject,
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    question: question.question,
    answer: question.answer,
    type: question.type,
    important: Boolean(question.important),
    examTag: question.examTag || "",
    savedAt: new Date().toISOString()
  };

  cachedIds.add(question.id);
  cachedRecords = [record, ...cachedRecords];

  try {
    await saveBookmarkRecord(record);
    localStorage.setItem(LEGACY_KEY, JSON.stringify([...cachedIds]));
  } catch {
    // Ignore storage error
  }
  return true;
}

export async function removeBookmarkById(questionId) {
  cachedIds.delete(questionId);
  cachedRecords = cachedRecords.filter((r) => r.questionId !== questionId);
  try {
    await removeBookmarkRecord(questionId);
    localStorage.setItem(LEGACY_KEY, JSON.stringify([...cachedIds]));
  } catch {
    // Ignore storage error
  }
}
