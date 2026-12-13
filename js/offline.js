/**
 * Medicinae QB — Offline Content Manager
 *
 * Explicitly downloads purchased subject/chapter JSON data into IndexedDB,
 * tracks download progress, and serves offline content cleanly.
 */

import {
  saveSubjectMeta,
  getSubjectMeta,
  saveChapter,
  getChapter,
  getAllChapters,
  getChaptersBySubject,
  deleteChapter,
  deleteSubjectChapters,
  deleteSubjectMeta,
  getStorageStats
} from "./database.js";

const DATA_URLS = {
  pharmacology: "data/pharmacology.json",
  forensic: "data/forensic.json"
};

function estimateByteSize(obj) {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return JSON.stringify(obj).length;
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function fetchSubjectFromNetwork(subjectId) {
  const url = DATA_URLS[subjectId];
  if (!url) throw new Error(`Unknown subject: ${subjectId}`);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Network error (${response.status}) while downloading ${subjectId}.`);
  }
  return response.json();
}

function buildSubjectMetaRecord(subjectData) {
  return {
    subjectId: subjectData.subjectId,
    subject: subjectData.subject,
    code: subjectData.code,
    version: subjectData.version,
    description: subjectData.description,
    chapterOrder: subjectData.chapters.map((ch) => ({
      id: ch.id,
      number: ch.number,
      title: ch.title,
      questionCount: ch.questions.length
    })),
    updatedAt: new Date().toISOString()
  };
}

function buildChapterRecord(subjectData, chapter) {
  const payload = {
    id: chapter.id,
    subjectId: subjectData.subjectId,
    subject: subjectData.subject,
    version: subjectData.version,
    number: chapter.number,
    title: chapter.title,
    questions: chapter.questions,
    downloadedAt: new Date().toISOString()
  };
  payload.sizeBytes = estimateByteSize(payload);
  return payload;
}

export async function downloadChapter(subjectId, chapterId, onProgress) {
  if (!navigator.onLine) {
    throw new Error("You are currently offline. Connect to the internet to download this chapter.");
  }
  if (onProgress) onProgress({ completed: 0, total: 1, label: "Fetching chapter..." });
  const subjectData = await fetchSubjectFromNetwork(subjectId);
  const chapter = subjectData.chapters.find((c) => c.id === chapterId);
  if (!chapter) throw new Error("Chapter not found.");

  await saveSubjectMeta(buildSubjectMetaRecord(subjectData));
  const record = buildChapterRecord(subjectData, chapter);
  await saveChapter(record);

  if (onProgress) onProgress({ completed: 1, total: 1, label: `Saved ${chapter.title}` });
  return record;
}

export async function downloadSubject(subjectId, onProgress) {
  if (!navigator.onLine) {
    throw new Error("You are currently offline. Connect to the internet to download this subject.");
  }
  const subjectData = await fetchSubjectFromNetwork(subjectId);
  await saveSubjectMeta(buildSubjectMetaRecord(subjectData));

  const total = subjectData.chapters.length;
  for (let i = 0; i < total; i += 1) {
    const ch = subjectData.chapters[i];
    if (onProgress) {
      onProgress({
        completed: i,
        total,
        label: `Saving Ch. ${ch.number}: ${ch.title}...`
      });
    }
    const record = buildChapterRecord(subjectData, ch);
    await saveChapter(record);
  }

  if (onProgress) {
    onProgress({
      completed: total,
      total,
      label: `${subjectData.subject} downloaded (${total}/${total} chapters)`
    });
  }
  return total;
}

export async function removeChapterOffline(subjectId, chapterId) {
  await deleteChapter(chapterId);
  const remaining = await getChaptersBySubject(subjectId);
  if (remaining.length === 0) {
    await deleteSubjectMeta(subjectId);
  }
}

export async function removeSubjectOffline(subjectId) {
  return deleteSubjectChapters(subjectId);
}

export async function getOfflineSubjectData(subjectId) {
  const [meta, downloadedChapters] = await Promise.all([
    getSubjectMeta(subjectId),
    getChaptersBySubject(subjectId)
  ]);

  if (!meta && downloadedChapters.length === 0) {
    return null;
  }

  const downloadedMap = new Map(downloadedChapters.map((ch) => [ch.id, ch]));
  const chapterList = meta?.chapterOrder
    ? meta.chapterOrder.map((entry) => {
        const local = downloadedMap.get(entry.id);
        return local
          ? local
          : {
              id: entry.id,
              number: entry.number,
              title: entry.title,
              questions: [],
              questionCount: entry.questionCount,
              isMissingOffline: true
            };
      })
    : downloadedChapters;

  return {
    subjectId,
    subject: meta?.subject || downloadedChapters[0]?.subject || subjectId,
    code: meta?.code || "",
    version: meta?.version || downloadedChapters[0]?.version || "1.0",
    description: meta?.description || "",
    chapters: chapterList
  };
}

export async function getOfflineChapter(chapterId) {
  return getChapter(chapterId);
}

export async function getSubjectDownloadStatus(subjectId, totalChaptersKnown = 10) {
  const [meta, chapters] = await Promise.all([
    getSubjectMeta(subjectId),
    getChaptersBySubject(subjectId)
  ]);

  const totalCount = meta?.chapterOrder?.length || totalChaptersKnown;
  const downloadedCount = chapters.length;
  const totalBytes = chapters.reduce((sum, ch) => sum + (ch.sizeBytes || 0), 0);

  return {
    downloadedCount,
    totalCount,
    isFullyDownloaded: downloadedCount > 0 && downloadedCount >= totalCount,
    isPartiallyDownloaded: downloadedCount > 0 && downloadedCount < totalCount,
    totalBytes,
    chapterIds: new Set(chapters.map((c) => c.id)),
    chapters
  };
}

export async function getAllOfflineOverview() {
  const [allChapters, stats] = await Promise.all([
    getAllChapters(),
    getStorageStats()
  ]);

  const bySubject = new Map();
  allChapters.forEach((ch) => {
    if (!bySubject.has(ch.subjectId)) {
      bySubject.set(ch.subjectId, []);
    }
    bySubject.get(ch.subjectId).push(ch);
  });

  bySubject.forEach((list) => list.sort((a, b) => a.number - b.number));

  return {
    bySubject,
    stats
  };
}
