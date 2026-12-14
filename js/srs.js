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
      checkpointStats: {}, // cpId -> { attempts, bestPct, lastPct, testedWords: {} }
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
        checkpointStats: parsed.checkpointStats || {},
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
      const idx = ch.lessons.findIndex(l => l.id === lessonId);
      if (idx !== -1) {
        return Object.assign({}, ch.lessons[idx], {
          lessonNumber: idx + 1,
          chapterId: ch.id,
          chapterTitle: ch.title,
          chapterNumber: ch.number
        });
      }
    }
    return null;
  }

  // ---------- Mixed Checkpoints (1/4, 1/2, 3/4, Chapter Final & Global Final) ----------
  function collectWordsFromLessons(ch, lessonsSlice) {
    const out = [];
    lessonsSlice.forEach(l => {
      l.words.forEach(w => {
        out.push(Object.assign({}, w, { chapterId: ch.id, chapterNum: ch.number, lessonId: l.id }));
      });
    });
    return out;
  }

  function getChapterCheckpoints(chapterId) {
    const ch = (window.APP_DATA?.chapters || []).find(c => c.id === chapterId);
    if (!ch || !ch.lessons || ch.lessons.length < 2) return [];
    const n = ch.lessons.length;

    if (n < 4) {
      return [{
        id: `${ch.id}-cp-final`,
        isCheckpoint: true,
        tier: 'chapter_final',
        badge: 'Finał rozdziału',
        title: `Finał Rozdziału ${ch.number} — Pełny test C1/C2`,
        subtitle: `Wszystkie lekcje (1–${n}) · zaawansowany miks`,
        afterLessonIdx: n - 1,
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        questionCount: Math.min(20, collectWordsFromLessons(ch, ch.lessons).length),
        hasTyping: true,
        primaryRatio: 1,
        requiredLessonIds: ch.lessons.map(l => l.id),
        primaryPool: collectWordsFromLessons(ch, ch.lessons),
        secondaryPool: [],
        distractorPool: collectWordsFromLessons(ch, ch.lessons)
      }];
    }

    const q1End = Math.max(1, Math.round(n * 0.25));
    const halfEnd = Math.max(q1End + 1, Math.round(n * 0.5));
    const q3End = Math.min(n - 1, Math.max(halfEnd + 1, Math.ceil(n * 0.75)));
    const allChWords = collectWordsFromLessons(ch, ch.lessons);

    return [
      {
        id: `${ch.id}-cp-q1`,
        isCheckpoint: true,
        tier: 'quarter',
        badge: 'Miks 1/4',
        title: 'Przystanek 1/4 — Miks kontekstowy',
        subtitle: `Lekcje 1–${q1End} · 10 zadań w kontekście (bez polskiego)`,
        afterLessonIdx: q1End - 1,
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        questionCount: 10,
        hasTyping: false,
        primaryRatio: 1,
        requiredLessonIds: ch.lessons.slice(0, q1End).map(l => l.id),
        primaryPool: collectWordsFromLessons(ch, ch.lessons.slice(0, q1End)),
        secondaryPool: [],
        distractorPool: allChWords
      },
      {
        id: `${ch.id}-cp-half`,
        isCheckpoint: true,
        tier: 'half',
        badge: 'Półmetek 1/2',
        title: 'Półmetek — Zaawansowany miks 1. połowy',
        subtitle: `Cała 1. połowa (lekcje 1–${halfEnd}) · 15 zadań z wpisywaniem`,
        afterLessonIdx: halfEnd - 1,
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        questionCount: 15,
        hasTyping: true,
        primaryRatio: 0.6,
        requiredLessonIds: ch.lessons.slice(0, halfEnd).map(l => l.id),
        primaryPool: collectWordsFromLessons(ch, ch.lessons.slice(q1End, halfEnd)),
        secondaryPool: collectWordsFromLessons(ch, ch.lessons.slice(0, q1End)),
        distractorPool: allChWords
      },
      {
        id: `${ch.id}-cp-q3`,
        isCheckpoint: true,
        tier: 'three_quarters',
        badge: 'Miks 3/4',
        title: 'Przystanek 3/4 — Miks z nawrotem do 1. połowy',
        subtitle: `Głównie lekcje ${halfEnd + 1}–${q3End} + utrwalenie 1–${halfEnd} · 10 zadań`,
        afterLessonIdx: q3End - 1,
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        questionCount: 10,
        hasTyping: false,
        primaryRatio: 0.7,
        requiredLessonIds: ch.lessons.slice(0, q3End).map(l => l.id),
        primaryPool: collectWordsFromLessons(ch, ch.lessons.slice(halfEnd, q3End)),
        secondaryPool: collectWordsFromLessons(ch, ch.lessons.slice(0, halfEnd)),
        distractorPool: allChWords
      },
      {
        id: `${ch.id}-cp-final`,
        isCheckpoint: true,
        tier: 'chapter_final',
        badge: 'Finał rozdziału',
        title: `Finał Rozdziału ${ch.number} — Test całościowy C1/C2`,
        subtitle: `Cały rozdział (lekcje 1–${n}) · 20 zaawansowanych zadań`,
        afterLessonIdx: n - 1,
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        questionCount: 20,
        hasTyping: true,
        primaryRatio: 1,
        freshLessonIds: ch.lessons.slice(q3End, n).map(l => l.id),
        requiredLessonIds: ch.lessons.map(l => l.id),
        primaryPool: allChWords,
        secondaryPool: [],
        distractorPool: allChWords
      }
    ];
  }

  function getGlobalCheckpoint() {
    const chapters = window.APP_DATA?.chapters || [];
    if (chapters.length < 2) return null;
    const allWords = getAllWords();
    const allLessonIds = [];
    chapters.forEach(ch => ch.lessons.forEach(l => allLessonIds.push(l.id)));

    return {
      id: 'global-cp-final',
      isCheckpoint: true,
      isGlobal: true,
      tier: 'global_final',
      badge: 'Wielki Finał C1/C2',
      title: 'Wielki Test Przekrojowy — Wszystkie rozdziały',
      subtitle: `Rozdziały 1–${chapters.length} (${allWords.length} wyrażeń w puli) · 25 zadań mistrzowskich`,
      chapterId: 'all',
      chapterNumber: null,
      chapterTitle: `Rozdziały 1–${chapters.length}`,
      questionCount: 25,
      hasTyping: true,
      primaryRatio: 1,
      requiredLessonIds: allLessonIds,
      primaryPool: allWords,
      secondaryPool: [],
      distractorPool: allWords
    };
  }

  function getCheckpointById(cpId) {
    if (cpId === 'global-cp-final') return getGlobalCheckpoint();
    for (const ch of (window.APP_DATA?.chapters || [])) {
      const found = getChapterCheckpoints(ch.id).find(cp => cp.id === cpId);
      if (found) return found;
    }
    return null;
  }

  function getCheckpointRecord(cpId) {
    const rec = (state.checkpointStats && state.checkpointStats[cpId]) || {};
    return {
      completed: state.completedLessons.includes(cpId),
      attempts: rec.attempts || 0,
      bestPct: typeof rec.bestPct === 'number' ? rec.bestPct : null,
      lastPct: typeof rec.lastPct === 'number' ? rec.lastPct : null,
      testedWords: rec.testedWords || {}
    };
  }

  function pickCheckpointWords(cp) {
    const cpRec = getCheckpointRecord(cp.id);
    const testedMap = cpRec.testedWords || {};
    const freshSet = new Set(cp.freshLessonIds || []);

    function scoreWord(w) {
      const rec = getWordRecord(w.id);
      const timesInThisCp = testedMap[w.id] || 0;
      const masteryScore = rec.level === 0 ? 0.5 : rec.level;
      const freshBonus = (cpRec.attempts === 0 && freshSet.has(w.lessonId)) ? -2.2 : 0;
      return (timesInThisCp * 10) + (masteryScore * 1.6) - ((rec.wrongCount || 0) * 1.4) + freshBonus + (Math.random() * 1.4);
    }

    const sortByPriority = pool => pool.slice().sort((a, b) => scoreWord(a) - scoreWord(b));
    const totalTarget = Math.min(cp.questionCount, cp.primaryPool.length + cp.secondaryPool.length);

    let chosen = [];
    if (cp.secondaryPool.length === 0) {
      chosen = sortByPriority(cp.primaryPool).slice(0, totalTarget);
    } else {
      const primaryQuota = Math.min(cp.primaryPool.length, Math.round(totalTarget * cp.primaryRatio));
      const pPicked = sortByPriority(cp.primaryPool).slice(0, primaryQuota);
      const sQuota = Math.min(cp.secondaryPool.length, totalTarget - pPicked.length);
      const sPicked = sortByPriority(cp.secondaryPool).slice(0, sQuota);
      chosen = pPicked.concat(sPicked);

      if (chosen.length < totalTarget) {
        const pickedIds = new Set(chosen.map(w => w.id));
        const remainder = sortByPriority(cp.primaryPool.concat(cp.secondaryPool).filter(w => !pickedIds.has(w.id)));
        chosen = chosen.concat(remainder.slice(0, totalTarget - chosen.length));
      }
    }
    return chosen;
  }

  function completeCheckpoint(cpId, scorePct, testedWordIds) {
    if (!state.completedLessons.includes(cpId)) {
      state.completedLessons.push(cpId);
    }
    state.checkpointStats = state.checkpointStats || {};
    const prev = state.checkpointStats[cpId] || { attempts: 0, bestPct: 0, lastPct: 0, testedWords: {} };
    const testedWords = Object.assign({}, prev.testedWords || {});
    (testedWordIds || []).forEach(wId => {
      testedWords[wId] = (testedWords[wId] || 0) + 1;
    });
    state.checkpointStats[cpId] = {
      attempts: (prev.attempts || 0) + 1,
      bestPct: typeof prev.bestPct === 'number' ? Math.max(prev.bestPct, scorePct) : scorePct,
      lastPct: scorePct,
      testedWords
    };
    state.sessionsCompleted = (state.sessionsCompleted || 0) + 1;
    touchActivity();
    saveState();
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
      const checkpoints = getChapterCheckpoints(ch.id);
      for (let idx = 0; idx < ch.lessons.length; idx++) {
        const lesson = ch.lessons[idx];
        if (!state.completedLessons.includes(lesson.id)) {
          return Object.assign({}, lesson, {
            lessonNumber: idx + 1,
            chapterId: ch.id,
            chapterTitle: ch.title,
            chapterNumber: ch.number
          });
        }
        const cpAfter = checkpoints.find(cp => cp.afterLessonIdx === idx);
        if (cpAfter && !state.completedLessons.includes(cpAfter.id)) {
          return cpAfter;
        }
      }
    }
    const globalCp = getGlobalCheckpoint();
    if (globalCp && !state.completedLessons.includes(globalCp.id)) {
      return globalCp;
    }
    if (globalCp) {
      return Object.assign({}, globalCp, { allCompletedRefresher: true });
    }
    const firstCh = window.APP_DATA?.chapters?.[0];
    if (!firstCh) return null;
    return Object.assign({}, firstCh.lessons[0], {
      lessonNumber: 1,
      chapterId: firstCh.id,
      chapterTitle: firstCh.title,
      chapterNumber: firstCh.number
    });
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
      checkpointStats: newState.checkpointStats || {},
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
    getChapterCheckpoints,
    getGlobalCheckpoint,
    getCheckpointById,
    getCheckpointRecord,
    pickCheckpointWords,
    completeCheckpoint,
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
