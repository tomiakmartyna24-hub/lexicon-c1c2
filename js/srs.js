// Spaced Repetition (SRS) & Progress State Manager
(function () {
  const STORAGE_KEY = 'lexicon_c1c2_progress_v1';
  const DAY_MS = 24 * 60 * 60 * 1000;

  function defaultState() {
    return {
      version: 1,
      updatedAt: Date.now(),
      streakDays: 0,
      lastStudyDate: null,
      sessionsCompleted: 0,
      completedLessons: [],
      words: {} // wordId -> { level: 0..3, nextReview, seenCount, correctCount, wrongCount, ownSentence }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed, {
        words: parsed.words || {},
        completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : []
      });
    } catch (e) {
      console.warn('Could not load saved state:', e);
      return defaultState();
    }
  }

  let state = loadState();

  function saveState(skipAutoSync) {
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save state:', e);
    }
    if (!skipAutoSync && window.SyncManager && window.SyncManager.isConnected()) {
      window.SyncManager.scheduleAutoPush(state);
    }
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function touchActivity() {
    const today = todayStr();
    if (state.lastStudyDate === today) return;

    if (state.lastStudyDate) {
      const prev = new Date(state.lastStudyDate + 'T00:00:00');
      const now = new Date(today + 'T00:00:00');
      const diffDays = Math.round((now - prev) / DAY_MS);
      if (diffDays === 1) {
        state.streakDays = (state.streakDays || 0) + 1;
      } else if (diffDays > 1) {
        state.streakDays = 1;
      }
    } else {
      state.streakDays = 1;
    }
    state.lastStudyDate = today;
  }

  function getWordRecord(wordId) {
    return state.words[wordId] || {
      level: 0, // 0=nowe, 1=w trakcie, 2=utrwalane, 3=opanowane
      nextReview: 0,
      seenCount: 0,
      correctCount: 0,
      wrongCount: 0,
      ownSentence: ''
    };
  }

  function getAllWords() {
    const list = [];
    (window.APP_DATA?.chapters || []).forEach(ch => {
      ch.lessons.forEach(lesson => {
        lesson.words.forEach(w => {
          list.push(Object.assign({}, w, { chapterId: ch.id, chapterNum: ch.number, lessonId: lesson.id }));
        });
      });
    });
    return list;
  }

  function getWordById(wordId) {
    return getAllWords().find(w => w.id === wordId) || null;
  }

  function getStoryById(storyId) {
    for (const ch of (window.APP_DATA?.chapters || [])) {
      const found = (ch.stories || []).find(s => s.id === storyId);
      if (found) return Object.assign({}, found, { chapterId: ch.id, chapterTitle: ch.title });
    }
    return null;
  }

  function getLessonById(lessonId) {
    for (const ch of (window.APP_DATA?.chapters || [])) {
      const found = ch.lessons.find(l => l.id === lessonId);
      if (found) return Object.assign({}, found, { chapterId: ch.id, chapterTitle: ch.title, chapterNumber: ch.number });
    }
    return null;
  }

  function markLearned(wordId) {
    const rec = getWordRecord(wordId);
    rec.seenCount = (rec.seenCount || 0) + 1;
    if (rec.level === 0) {
      rec.level = 1;
      rec.nextReview = Date.now() + 12 * 60 * 60 * 1000; // 12h
    }
    state.words[wordId] = rec;
    touchActivity();
    saveState();
  }

  function recordReview(wordId, quality) {
    // quality: 'again' | 'hard' | 'good'
    const rec = getWordRecord(wordId);
    rec.seenCount = (rec.seenCount || 0) + 1;
    const now = Date.now();

    if (quality === 'again') {
      rec.wrongCount = (rec.wrongCount || 0) + 1;
      rec.level = 1;
      rec.nextReview = now + 10 * 60 * 1000; // 10 min
    } else if (quality === 'hard') {
      rec.correctCount = (rec.correctCount || 0) + 1;
      rec.level = Math.max(1, Math.min(2, rec.level));
      rec.nextReview = now + 1 * DAY_MS; // 1 dzień
    } else {
      rec.correctCount = (rec.correctCount || 0) + 1;
      rec.level = Math.min(3, (rec.level || 0) + 1);
      if (rec.level === 1) rec.nextReview = now + 1 * DAY_MS;
      else if (rec.level === 2) rec.nextReview = now + 3 * DAY_MS;
      else rec.nextReview = now + 10 * DAY_MS;
    }

    state.words[wordId] = rec;
    touchActivity();
    saveState();
  }

  function setWordLevel(wordId, level) {
    const rec = getWordRecord(wordId);
    rec.level = level;
    const now = Date.now();
    if (level === 0) rec.nextReview = 0;
    else if (level === 1) rec.nextReview = now + 12 * 60 * 60 * 1000;
    else if (level === 2) rec.nextReview = now + 3 * DAY_MS;
    else rec.nextReview = now + 10 * DAY_MS;
    state.words[wordId] = rec;
    touchActivity();
    saveState();
  }

  function saveOwnSentence(wordId, text) {
    const rec = getWordRecord(wordId);
    rec.ownSentence = (text || '').trim();
    state.words[wordId] = rec;
    saveState();
  }

  function completeLesson(lessonId) {
    if (!state.completedLessons.includes(lessonId)) {
      state.completedLessons.push(lessonId);
    }
    state.sessionsCompleted = (state.sessionsCompleted || 0) + 1;
    touchActivity();
    saveState();
  }

  function completeSession() {
    state.sessionsCompleted = (state.sessionsCompleted || 0) + 1;
    touchActivity();
    saveState();
  }

  function getDueWords() {
    const now = Date.now();
    return getAllWords().filter(w => {
      const rec = getWordRecord(w.id);
      return rec.level > 0 && rec.nextReview <= now;
    });
  }

  function getLearnedWords() {
    return getAllWords().filter(w => getWordRecord(w.id).level > 0);
  }

  function getNextRecommendedLesson() {
    for (const ch of (window.APP_DATA?.chapters || [])) {
      for (const lesson of ch.lessons) {
        if (!state.completedLessons.includes(lesson.id)) {
          return Object.assign({}, lesson, { chapterId: ch.id, chapterTitle: ch.title, chapterNumber: ch.number });
        }
      }
    }
    // All completed — return first lesson of chapter 1 for refresher
    const firstCh = window.APP_DATA?.chapters?.[0];
    if (!firstCh) return null;
    return Object.assign({}, firstCh.lessons[0], { chapterId: firstCh.id, chapterTitle: firstCh.title, chapterNumber: firstCh.number });
  }

  function getChapterStats(chapterId) {
    const ch = (window.APP_DATA?.chapters || []).find(c => c.id === chapterId);
    if (!ch) return { total: 0, learned: 0, mastered: 0, percent: 0 };
    let total = 0, learned = 0, mastered = 0;
    ch.lessons.forEach(l => {
      l.words.forEach(w => {
        total++;
        const lv = getWordRecord(w.id).level;
        if (lv > 0) learned++;
        if (lv >= 3) mastered++;
      });
    });
    return {
      total,
      learned,
      mastered,
      percent: total ? Math.round((learned / total) * 100) : 0
    };
  }

  function getGlobalStats() {
    const all = getAllWords();
    let learned = 0, mastered = 0, due = 0;
    const now = Date.now();
    all.forEach(w => {
      const rec = getWordRecord(w.id);
      if (rec.level > 0) {
        learned++;
        if (rec.nextReview <= now) due++;
      }
      if (rec.level >= 3) mastered++;
    });
    return {
      total: all.length,
      learned,
      mastered,
      due,
      streakDays: state.streakDays || 0,
      sessionsCompleted: state.sessionsCompleted || 0
    };
  }

  function getState() {
    return state;
  }

  function replaceState(newState, skipAutoSync) {
    state = Object.assign(defaultState(), newState, {
      words: newState.words || {},
      completedLessons: Array.isArray(newState.completedLessons) ? newState.completedLessons : []
    });
    saveState(skipAutoSync);
  }

  window.SRS = {
    getState,
    replaceState,
    getWordRecord,
    getAllWords,
    getWordById,
    getStoryById,
    getLessonById,
    markLearned,
    recordReview,
    setWordLevel,
    saveOwnSentence,
    completeLesson,
    completeSession,
    getDueWords,
    getLearnedWords,
    getNextRecommendedLesson,
    getChapterStats,
    getGlobalStats
  };
})();
