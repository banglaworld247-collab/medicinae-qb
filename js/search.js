/**
 * Medicinae QB — Offline Search Module
 *
 * Searches across all downloaded chapters stored in IndexedDB without
 * requiring an internet connection.
 */

import { getAllChapters } from "./database.js";

export async function searchOfflineQuestions(query, options = {}) {
  const cleanQuery = String(query || "").trim().toLowerCase();
  const subjectFilter = options.subjectId || "all";
  const importantOnly = Boolean(options.importantOnly);

  if (!cleanQuery && !importantOnly) {
    return { results: [], searchedChapters: 0 };
  }

  const chapters = await getAllChapters();
  const filteredChapters =
    subjectFilter === "all"
      ? chapters
      : chapters.filter((ch) => ch.subjectId === subjectFilter);

  const results = [];

  for (const ch of filteredChapters) {
    for (const q of ch.questions || []) {
      if (importantOnly && !q.important) continue;

      if (!cleanQuery) {
        results.push({
          score: 1,
          subjectId: ch.subjectId,
          subjectName: ch.subject || ch.subjectId,
          chapterId: ch.id,
          chapterNumber: ch.number,
          chapterTitle: ch.title,
          question: q
        });
        continue;
      }

      const qText = q.question.toLowerCase();
      const aText = q.answer.toLowerCase();
      const idText = q.id.toLowerCase();
      const tagText = (q.examTag || "").toLowerCase();

      let score = 0;
      if (idText === cleanQuery) score += 10;
      else if (idText.includes(cleanQuery)) score += 6;
      if (qText.includes(cleanQuery)) score += 5;
      if (aText.includes(cleanQuery)) score += 2;
      if (tagText.includes(cleanQuery)) score += 1;

      if (score > 0) {
        results.push({
          score,
          subjectId: ch.subjectId,
          subjectName: ch.subject || ch.subjectId,
          chapterId: ch.id,
          chapterNumber: ch.number,
          chapterTitle: ch.title,
          question: q
        });
      }
    }
  }

  results.sort((a, b) => b.score - a.score || a.chapterNumber - b.chapterNumber);
  return {
    results,
    searchedChapters: filteredChapters.length
  };
}

/**
 * Safely appends text with highlighted matches using DOM <mark> nodes (no innerHTML).
 */
export function appendHighlightedText(container, text, query) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) {
    container.append(document.createTextNode(text));
    return;
  }

  const lowerText = text.toLowerCase();
  const lowerQuery = cleanQuery.toLowerCase();
  let cursor = 0;

  while (cursor < text.length) {
    const matchIndex = lowerText.indexOf(lowerQuery, cursor);
    if (matchIndex === -1) {
      container.append(document.createTextNode(text.slice(cursor)));
      break;
    }
    if (matchIndex > cursor) {
      container.append(document.createTextNode(text.slice(cursor, matchIndex)));
    }
    const mark = document.createElement("mark");
    mark.textContent = text.slice(matchIndex, matchIndex + cleanQuery.length);
    container.append(mark);
    cursor = matchIndex + cleanQuery.length;
  }
}
