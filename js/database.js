/**
 * Medicinae QB — IndexedDB Database Module
 *
 * Manages local persistence for explicitly downloaded question-bank subjects,
 * chapters, bookmarks, and preferences.
 */

const DB_NAME = "medicinae_qb_db";
const DB_VERSION = 1;

let dbPromise = null;

export function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is not supported in this browser."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains("subjects")) {
        db.createObjectStore("subjects", { keyPath: "subjectId" });
      }

      if (!db.objectStoreNames.contains("chapters")) {
        const chStore = db.createObjectStore("chapters", { keyPath: "id" });
        chStore.createIndex("by_subject", "subjectId", { unique: false });
      }

      if (!db.objectStoreNames.contains("bookmarks")) {
        const bmStore = db.createObjectStore("bookmarks", { keyPath: "questionId" });
        bmStore.createIndex("by_subject", "subjectId", { unique: false });
      }

      if (!db.objectStoreNames.contains("preferences")) {
        db.createObjectStore("preferences", { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open IndexedDB."));
  });

  return dbPromise;
}

function runTx(storeName, mode, operation) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);

        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error || new Error(`IndexedDB transaction failed on ${storeName}`));
        tx.onabort = () => reject(tx.error || new Error(`IndexedDB transaction aborted on ${storeName}`));
      })
  );
}

export function saveSubjectMeta(meta) {
  return runTx("subjects", "readwrite", (store) => store.put(meta));
}

export function getSubjectMeta(subjectId) {
  return runTx("subjects", "readonly", (store) => store.get(subjectId));
}

export function getAllSubjectMetas() {
  return runTx("subjects", "readonly", (store) => store.getAll());
}

export function deleteSubjectMeta(subjectId) {
  return runTx("subjects", "readwrite", (store) => store.delete(subjectId));
}

export function saveChapter(chapterRecord) {
  return runTx("chapters", "readwrite", (store) => store.put(chapterRecord));
}

export function getChapter(chapterId) {
  return runTx("chapters", "readonly", (store) => store.get(chapterId));
}

export function getAllChapters() {
  return runTx("chapters", "readonly", (store) => store.getAll());
}

export async function getChaptersBySubject(subjectId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("chapters", "readonly");
    const idx = tx.objectStore("chapters").index("by_subject");
    const req = idx.getAll(subjectId);
    req.onsuccess = () => {
      const items = (req.result || []).sort((a, b) => a.number - b.number);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export function deleteChapter(chapterId) {
  return runTx("chapters", "readwrite", (store) => store.delete(chapterId));
}

export async function deleteSubjectChapters(subjectId) {
  const chapters = await getChaptersBySubject(subjectId);
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["chapters", "subjects"], "readwrite");
    const chStore = tx.objectStore("chapters");
    chapters.forEach((ch) => chStore.delete(ch.id));
    tx.objectStore("subjects").delete(subjectId);
    tx.oncomplete = () => resolve(chapters.length);
    tx.onerror = () => reject(tx.error);
  });
}

export function saveBookmarkRecord(record) {
  return runTx("bookmarks", "readwrite", (store) => store.put(record));
}

export function removeBookmarkRecord(questionId) {
  return runTx("bookmarks", "readwrite", (store) => store.delete(questionId));
}

export function getAllBookmarkRecords() {
  return runTx("bookmarks", "readonly", (store) => store.getAll());
}

export async function getStorageStats() {
  const chapters = await getAllChapters();
  const totalChapters = chapters.length;
  const totalQuestions = chapters.reduce((sum, ch) => sum + (ch.questions?.length || 0), 0);
  const totalBytes = chapters.reduce((sum, ch) => sum + (ch.sizeBytes || 0), 0);

  let quota = null;
  let usage = null;
  if (navigator.storage && typeof navigator.storage.estimate === "function") {
    try {
      const est = await navigator.storage.estimate();
      quota = est.quota || null;
      usage = est.usage || null;
    } catch {
      // Ignore estimate errors in private browsing
    }
  }

  return {
    totalChapters,
    totalQuestions,
    totalBytes,
    quota,
    usage
  };
}
