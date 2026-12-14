// Lexicon C1/C2 — Main Application & Learning-from-0 Engine
(function () {
  const root = document.getElementById('app-root');
  const toastEl = document.getElementById('toast');

  let currentView = 'dashboard';
  let activeSession = null; // { mode: 'lesson'|'review', ... }
  let activeStoryId = null;
  let storyClozeMode = false;
  let revealedBlanks = new Set();
  let glossaryFilter = { query: '', chapter: 'all', status: 'all' };
  let activeModalWordId = null;
  let toastTimer = null;

  // ---------- Helpers ----------
  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function speak(text) {
    if (!('speechSynthesis' in window)) {
      showToast('Twoja przeglądarka nie obsługuje syntezatora mowy.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/sth/g, 'something').replace(/sb/g, 'somebody'));
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(v => v.lang === 'en-GB' && /Google|Samantha|Daniel|Martha|Arthur/i.test(v.name)) ||
      voices.find(v => v.lang === 'en-GB') ||
      voices.find(v => v.lang.startsWith('en'));
    if (preferred) utter.voice = preferred;
    utter.lang = preferred ? preferred.lang : 'en-GB';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  }

  function statusLabel(level) {
    if (level >= 3) return { text: 'Opanowane', cls: 'mastered' };
    if (level === 2) return { text: 'Utrwalane', cls: 'learning' };
    if (level === 1) return { text: 'W trakcie', cls: 'learning' };
    return { text: 'Nowe', cls: '' };
  }

  function audioIconSvg(size) {
    const s = size || 15;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem('lexicon_theme_v1') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('lexicon_theme_v1', next);
  }

  // ---------- Navigation ----------
  function setActiveTab(viewName) {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
  }

  function navigate(viewName) {
    window.speechSynthesis?.cancel();
    activeSession = null;
    currentView = viewName;
    setActiveTab(viewName);
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ---------- Render Dispatcher ----------
  function render() {
    if (activeSession) {
      if (activeSession.mode === 'lesson') return renderLessonSession();
      if (activeSession.mode === 'checkpoint') return renderCheckpointSession();
      if (activeSession.mode === 'review') return renderReviewSession();
    }
    if (currentView === 'dashboard') return renderDashboard();
    if (currentView === 'chapters') return renderChapters();
    if (currentView === 'stories') return renderStories();
    if (currentView === 'glossary') return renderGlossary();
  }

  // =========================================================
  // VIEW 1: DASHBOARD (START)
  // =========================================================
  function renderDashboard() {
    const stats = window.SRS.getGlobalStats();
    const nextLesson = window.SRS.getNextRecommendedLesson();
    const dueWords = window.SRS.getDueWords();
    const learnedWords = window.SRS.getLearnedWords();

    const greeting = stats.learned === 0
      ? 'Zacznij spokojnie, od zera.'
      : stats.due > 0
        ? `Masz ${stats.due} ${stats.due === 1 ? 'wyrażenie' : stats.due < 5 ? 'wyrażenia' : 'wyrażeń'} do szybkiej powtórki.`
        : 'Wszystkie powtórki na dziś zrobione. Możesz poznać kolejną porcję.';

    const reviewCardDesc = learnedWords.length === 0
      ? 'Odblokuje się po poznaniu pierwszej mikro-lekcji (nigdy nie pytamy o słówka, których jeszcze nie znasz).'
      : dueWords.length > 0
        ? `${dueWords.length} gotowych do powtórki · idealne na 3-minutową przerwę w pracy.`
        : `Brak zaległości · możesz zrobić lekki 5-słówkowy przegląd poznanych wyrażeń.`;

    const isNextCp = Boolean(nextLesson && nextLesson.isCheckpoint);
    const nextEyebrow = !nextLesson
      ? 'Następny krok'
      : isNextCp
        ? `${esc(nextLesson.badge)} · ~${nextLesson.hasTyping ? '6–8' : '4–5'} min`
        : 'Następny krok · ~4 min';
    const nextDesc = !nextLesson
      ? 'Świetna robota — wracaj do powtórek i czytania.'
      : isNextCp
        ? (nextLesson.isGlobal
            ? esc(nextLesson.subtitle)
            : `Rozdział ${nextLesson.chapterNumber}: ${esc(nextLesson.chapterTitle)} · ${esc(nextLesson.subtitle)}`)
        : `Rozdział ${nextLesson.chapterNumber}: ${esc(nextLesson.chapterTitle)} · ${nextLesson.words.length} wyrażeń od zera`;
    const nextBtnLabel = isNextCp
      ? (nextLesson.allCompletedRefresher ? 'Zagraj nowy zestaw finałowy →' : 'Rozpocznij lekcję mieszaną →')
      : (stats.learned === 0 ? 'Zacznij pierwszą mikro-lekcję →' : 'Rozpocznij mikro-lekcję →');

    root.innerHTML = `
      <section class="hero-greeting">
        <h1>${greeting}</h1>
        <p class="hero-sub">Krótkie sesje po 5–6 wyrażeń, a co 1/4, na półmetku i na koniec — zaawansowane lekcje mieszane.</p>
      </section>

      <section class="action-grid">
        <div class="card hero-card hero-card-accent">
          <div>
            <span class="eyebrow">${nextEyebrow}</span>
            <h2>${nextLesson ? esc(nextLesson.title) : 'Wszystkie lekcje ukończone'}</h2>
            <p class="muted-sm">${nextDesc}</p>
          </div>
          <div>
            <button class="btn btn-accent" id="dash-start-lesson">
              ${nextBtnLabel}
            </button>
          </div>
        </div>

        <div class="card hero-card">
          <div>
            <span class="eyebrow" style="color: var(--text-muted);">3 minuty w pracy</span>
            <h2>Szybka powtórka</h2>
            <p class="muted-sm">${reviewCardDesc}</p>
          </div>
          <div>
            <button class="btn btn-secondary" id="dash-start-review" ${learnedWords.length === 0 ? 'disabled' : ''}>
              ${dueWords.length > 0 ? `Powtórz (${Math.min(8, dueWords.length)})` : 'Lekki przegląd (6)'}
            </button>
          </div>
        </div>
      </section>

      <section class="stats-strip">
        <div class="stat-box">
          <div class="stat-value">${stats.learned}<span class="muted-sm"> / ${stats.total}</span></div>
          <div class="stat-label">Poznane wyrażenia</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.mastered}</div>
          <div class="stat-label">Opanowane (C1/C2)</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.due}</div>
          <div class="stat-label">Do powtórki dziś</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.streakDays}</div>
          <div class="stat-label">Dni z rzędu</div>
        </div>
      </section>

      <div class="section-header">
        <h3 class="section-title">Twoje rozdziały</h3>
        <button class="btn btn-ghost btn-sm" id="dash-all-chapters">Wszystkie lekcje →</button>
      </div>

      <div class="lesson-list">
        ${window.APP_DATA.chapters.map(ch => {
          const cs = window.SRS.getChapterStats(ch.id);
          return `
            <div class="card" style="cursor:pointer;" data-open-chapter="${ch.id}">
              <div class="chapter-header-card" style="margin-bottom: 10px;">
                <div>
                  <h3>Rozdział ${ch.number}: ${esc(ch.title)}</h3>
                  <p class="muted-sm">${esc(ch.subtitle)}</p>
                </div>
                <span class="badge-mini ${cs.percent === 100 ? 'mastered' : ''}">${cs.learned} / ${cs.total} poznanych</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${cs.percent}%"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    document.getElementById('dash-start-lesson')?.addEventListener('click', () => {
      if (!nextLesson) return;
      if (nextLesson.isCheckpoint) startCheckpoint(nextLesson.id);
      else startLesson(nextLesson.id, 'discover');
    });
    document.getElementById('dash-start-review')?.addEventListener('click', () => {
      startQuickReview();
    });
    document.getElementById('dash-all-chapters')?.addEventListener('click', () => navigate('chapters'));
    root.querySelectorAll('[data-open-chapter]').forEach(el => {
      el.addEventListener('click', () => navigate('chapters'));
    });
  }

  // =========================================================
  // VIEW 2: CHAPTERS, MICRO-LESSONS & MIXED CHECKPOINTS
  // =========================================================
  function renderChapters() {
    const state = window.SRS.getState();
    const globalCp = window.SRS.getGlobalCheckpoint();

    function renderCheckpointCard(cp) {
      const cpRec = window.SRS.getCheckpointRecord(cp.id);
      const doneReq = cp.requiredLessonIds.filter(id => state.completedLessons.includes(id)).length;
      const isMajor = cp.tier === 'half' || cp.tier === 'chapter_final';
      const iconChar = cpRec.completed ? '✓' : (isMajor ? '★' : '◆');
      const scoreText = cpRec.bestPct !== null ? ` · najlepszy wynik: ${cpRec.bestPct}%` : '';

      return `
        <div class="checkpoint-row ${isMajor ? 'checkpoint-major' : ''}">
          <div class="lesson-meta">
            <div class="checkpoint-icon ${cpRec.completed ? 'done' : ''}">${iconChar}</div>
            <div>
              <div class="checkpoint-badges">
                <span class="pill-checkpoint">${esc(cp.badge)}</span>
                <span class="pill-tier">${cp.hasTyping ? 'Kontekst + wpisywanie C1/C2' : 'Kontekst C1/C2 · bez polskiego'}</span>
              </div>
              <div class="lesson-title">${esc(cp.title)}</div>
              <div class="lesson-sub">${esc(cp.subtitle)} · przerobione lekcje: ${doneReq}/${cp.requiredLessonIds.length}${scoreText}</div>
            </div>
          </div>
          <div class="lesson-actions">
            <button class="btn ${isMajor ? 'btn-accent' : 'btn-primary'} btn-sm" data-start-cp="${cp.id}">
              ${cpRec.completed ? 'Nowy zestaw →' : 'Rozpocznij →'}
            </button>
          </div>
        </div>
      `;
    }

    let globalCardHtml = '';
    if (globalCp) {
      const gRec = window.SRS.getCheckpointRecord(globalCp.id);
      const doneAll = globalCp.requiredLessonIds.filter(id => state.completedLessons.includes(id)).length;
      const gScore = gRec.bestPct !== null ? ` · najlepszy wynik: ${gRec.bestPct}%` : '';
      globalCardHtml = `
        <section class="chapter-block">
          <div class="global-final-card">
            <div>
              <div class="checkpoint-badges" style="margin-bottom:6px;">
                <span class="pill-checkpoint">${esc(globalCp.badge)}</span>
                <span class="pill-tier">Wszystkie rozdziały · Aktywne C1/C2</span>
              </div>
              <h2 style="margin-bottom:4px;">${esc(globalCp.title)}</h2>
              <p class="muted-sm">${esc(globalCp.subtitle)} · przerobione lekcje: ${doneAll}/${globalCp.requiredLessonIds.length}${gScore}</p>
            </div>
            <div class="lesson-actions">
              <button class="btn btn-accent" data-start-cp="${globalCp.id}">
                ${gRec.completed ? 'Nowy zestaw finałowy →' : 'Rozpocznij Wielki Test →'}
              </button>
            </div>
          </div>
        </section>
      `;
    }

    root.innerHTML = `
      <div style="margin-bottom: 24px;">
        <h1>Rozdziały i mikro-lekcje</h1>
        <p class="hero-sub">Każda mikro-lekcja to 5–6 wyrażeń od zera. Co 1/4 materiału, na półmetku i na koniec czekają zaawansowane lekcje mieszane.</p>
      </div>

      ${window.APP_DATA.chapters.map(ch => {
        const cs = window.SRS.getChapterStats(ch.id);
        const checkpoints = window.SRS.getChapterCheckpoints(ch.id);
        return `
          <section class="chapter-block">
            <div class="chapter-header-card">
              <div>
                <h2 lang="en" translate="no">Rozdział ${ch.number}: ${esc(ch.title)}</h2>
                <p class="muted-sm">${esc(ch.description)}</p>
              </div>
              <span class="badge-mini ${cs.percent === 100 ? 'mastered' : ''}">${cs.learned}/${cs.total} (${cs.percent}%)</span>
            </div>
            <div class="progress-track" style="margin-bottom: 14px;">
              <div class="progress-fill" style="width:${cs.percent}%"></div>
            </div>

            <div class="lesson-list">
              ${ch.lessons.map((lesson, idx) => {
                const isDone = state.completedLessons.includes(lesson.id);
                const learnedCount = lesson.words.filter(w => window.SRS.getWordRecord(w.id).level > 0).length;
                const cpAfter = checkpoints.find(c => c.afterLessonIdx === idx);
                return `
                  <div class="lesson-row">
                    <div class="lesson-meta">
                      <div class="lesson-num ${isDone ? 'done' : ''}">${isDone ? '✓' : idx + 1}</div>
                      <div>
                        <div class="lesson-title">${esc(lesson.title)}</div>
                        <div class="lesson-sub">${esc(lesson.subtitle)} · poznano ${learnedCount}/${lesson.words.length}</div>
                      </div>
                    </div>
                    <div class="lesson-actions">
                      <button class="btn btn-secondary btn-sm" data-lesson-discover="${lesson.id}">
                        ${learnedCount === 0 ? 'Poznaj od 0' : 'Karty'}
                      </button>
                      <button class="btn btn-primary btn-sm" data-lesson-practice="${lesson.id}">
                        Ćwicz
                      </button>
                    </div>
                  </div>
                  ${cpAfter ? renderCheckpointCard(cpAfter) : ''}
                `;
              }).join('')}
            </div>
          </section>
        `;
      }).join('')}

      ${globalCardHtml}
    `;

    root.querySelectorAll('[data-lesson-discover]').forEach(btn => {
      btn.addEventListener('click', () => startLesson(btn.dataset.lessonDiscover, 'discover'));
    });
    root.querySelectorAll('[data-lesson-practice]').forEach(btn => {
      btn.addEventListener('click', () => startLesson(btn.dataset.lessonPractice, 'practice'));
    });
    root.querySelectorAll('[data-start-cp]').forEach(btn => {
      btn.addEventListener('click', () => startCheckpoint(btn.dataset.startCp));
    });
  }

  // =========================================================
  // LESSON SESSION (STEP 1: DISCOVER FROM 0 -> STEP 2: PRACTICE -> STEP 3: SUMMARY)
  // =========================================================
  function startLesson(lessonId, startPhase) {
    const lesson = window.SRS.getLessonById(lessonId);
    if (!lesson) return;
    const chapter = window.APP_DATA.chapters.find(c => c.id === lesson.chapterId);
    const chapterWords = [];
    chapter.lessons.forEach(l => l.words.forEach(w => chapterWords.push(w)));

    activeSession = {
      mode: 'lesson',
      lesson,
      chapterWords,
      phase: startPhase || 'discover', // 'discover' | 'quiz_pl' | 'match' | 'quiz_ctx' | 'done'
      cardIdx: 0,
      queue: [],
      qIdx: 0,
      answered: false,
      lastCorrect: false,
      chosenIdx: null,
      matchState: null
    };

    if (activeSession.phase === 'practice') {
      // Make sure words are at least marked learned if user jumps straight to practice
      lesson.words.forEach(w => window.SRS.markLearned(w.id));
      initQuizPhase('quiz_pl');
    }

    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function initQuizPhase(phaseName) {
    const s = activeSession;
    s.phase = phaseName;
    s.answered = false;
    s.chosenIdx = null;
    s.qIdx = 0;

    if (phaseName === 'quiz_pl') {
      // Gentle first recognition: EN term -> pick PL meaning
      s.queue = shuffle(s.lesson.words).map(word => {
        const distractors = shuffle(s.chapterWords.filter(w => w.id !== word.id)).slice(0, 3);
        const options = shuffle([word, ...distractors]).map(w => ({
          label: w.pl,
          isCorrect: w.id === word.id
        }));
        return { type: 'en_to_pl', word, options };
      });
    } else if (phaseName === 'match') {
      const subset = s.lesson.words.slice(0, 6);
      s.matchState = {
        left: shuffle(subset.map(w => ({ id: w.id, text: w.term }))),
        right: shuffle(subset.map(w => ({ id: w.id, text: w.pl }))),
        selectedLeft: null,
        selectedRight: null,
        matchedIds: new Set(),
        wrongPair: null
      };
    } else if (phaseName === 'quiz_ctx') {
      // Active C1/C2 context: B1 upgrade OR situation -> pick EN expression
      s.queue = shuffle(s.lesson.words).map((word, idx) => {
        const distractors = shuffle(s.chapterWords.filter(w => w.id !== word.id)).slice(0, 3);
        const options = shuffle([word, ...distractors]).map(w => ({
          label: w.term,
          isCorrect: w.id === word.id
        }));
        const useUpgrade = idx % 2 === 0;
        return {
          type: useUpgrade ? 'b1_upgrade' : 'situation',
          word,
          prompt: useUpgrade ? word.b1Phrase : word.situation,
          options
        };
      });
    }
  }

  function renderLessonSession() {
    const s = activeSession;
    const phaseOrder = ['discover', 'quiz_pl', 'match', 'quiz_ctx'];
    const curStepIdx = phaseOrder.indexOf(s.phase);

    // During exercises (steps 2-4), never show the descriptive Polish lesson title so it doesn't spoil answers
    const headerTitle = s.phase === 'discover'
      ? `Rozdział ${s.lesson.chapterNumber} · Lekcja ${s.lesson.lessonNumber}: ${esc(s.lesson.title)}`
      : `Rozdział ${s.lesson.chapterNumber} · Lekcja ${s.lesson.lessonNumber}`;

    const stepBar = s.phase === 'done' ? '' : `
      <div class="session-header">
        <button class="btn btn-ghost btn-sm" id="sess-exit">← Wróć</button>
        <span class="muted-sm">${headerTitle}</span>
        <span class="muted-sm">${s.lesson.words.length} wyrażeń</span>
      </div>
      <div class="session-steps">
        <div class="step-pill ${curStepIdx === 0 ? 'active' : curStepIdx > 0 ? 'completed' : ''}">1. Poznaj od 0</div>
        <div class="step-pill ${curStepIdx === 1 ? 'active' : curStepIdx > 1 ? 'completed' : ''}">2. Znaczenie</div>
        <div class="step-pill ${curStepIdx === 2 ? 'active' : curStepIdx > 2 ? 'completed' : ''}">3. Pary</div>
        <div class="step-pill ${curStepIdx === 3 ? 'active' : ''}">4. Kontekst C1/C2</div>
      </div>
    `;

    if (s.phase === 'discover') {
      const word = s.lesson.words[s.cardIdx];
      const total = s.lesson.words.length;
      root.innerHTML = `
        ${stepBar}
        <div class="card discover-card">
          <div class="discover-top">
            <span class="pill-register" lang="en" translate="no">${esc(word.register)}</span>
            <span class="muted-sm">Wyrażenie ${s.cardIdx + 1} z ${total}</span>
          </div>

          <div class="discover-term-row">
            <h2 class="discover-term" lang="en" translate="no">${esc(word.term)}</h2>
            <button class="icon-btn" id="btn-speak-term" title="Odsłuchaj wymowę">
              ${audioIconSvg(16)} <span>Wymowa</span>
            </button>
          </div>

          <p class="discover-pl">${esc(word.pl)}</p>
          <p class="discover-en" lang="en" translate="no">${esc(word.en)}</p>

          <div class="example-block">
            <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start;">
              <p class="example-en" lang="en" translate="no">„${esc(word.exampleEn)}”</p>
              <button class="icon-btn subtle" id="btn-speak-ex" title="Odsłuchaj zdanie">${audioIconSvg(14)}</button>
            </div>
            <p class="example-pl">${esc(word.examplePl)}</p>
          </div>

          <p class="usage-note"><strong>Jak używać:</strong> ${esc(word.note)}</p>

          <div class="discover-footer">
            <button class="btn btn-ghost" id="btn-prev-card" ${s.cardIdx === 0 ? 'disabled' : ''}>← Poprzednie</button>
            <button class="btn btn-primary" id="btn-next-card">
              ${s.cardIdx === total - 1 ? 'Przejdź do ćwiczeń →' : 'Rozumiem, dalej →'}
            </button>
          </div>
        </div>
      `;

      document.getElementById('sess-exit').addEventListener('click', () => navigate('chapters'));
      document.getElementById('btn-speak-term').addEventListener('click', () => speak(word.term));
      document.getElementById('btn-speak-ex').addEventListener('click', () => speak(word.exampleEn));
      document.getElementById('btn-prev-card').addEventListener('click', () => {
        if (s.cardIdx > 0) { s.cardIdx--; renderLessonSession(); }
      });
      document.getElementById('btn-next-card').addEventListener('click', () => {
        window.SRS.markLearned(word.id);
        if (s.cardIdx < total - 1) {
          s.cardIdx++;
          renderLessonSession();
        } else {
          initQuizPhase('quiz_pl');
          renderLessonSession();
        }
      });
      return;
    }

    if (s.phase === 'quiz_pl' || s.phase === 'quiz_ctx') {
      const item = s.queue[s.qIdx];
      const progressPct = Math.round((s.qIdx / s.queue.length) * 100);
      const typeLabel = item.type === 'en_to_pl'
        ? 'Co oznacza to wyrażenie?'
        : item.type === 'b1_upgrade'
          ? 'Zamień prostsze zdanie na poziom C1/C2'
          : 'Jakie wyrażenie pasuje do tej sytuacji?';

      const promptHtml = item.type === 'en_to_pl'
        ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px;">
             <p class="quiz-prompt" lang="en" translate="no" style="margin:0; font-size:22px;">${esc(item.word.term)}</p>
             <button class="icon-btn" id="quiz-speak" title="Wymowa">${audioIconSvg(15)}</button>
           </div>`
        : `<p class="quiz-prompt quiz-prompt-serif" lang="en" translate="no">„${esc(item.prompt)}”</p>`;

      const optsLangAttr = item.type === 'en_to_pl' ? '' : 'lang="en" translate="no"';

      root.innerHTML = `
        ${stepBar}
        <div class="progress-track" style="max-width:660px; margin: 0 auto 14px;">
          <div class="progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="card quiz-card">
          <div class="quiz-type-label">${typeLabel} · ${s.qIdx + 1}/${s.queue.length}</div>
          ${promptHtml}

          <div class="options-list">
            ${item.options.map((opt, i) => {
              let cls = 'option-btn';
              if (s.answered) {
                if (opt.isCorrect) cls += ' correct';
                else if (i === s.chosenIdx) cls += ' wrong';
              }
              return `
                <button class="${cls}" data-opt-idx="${i}" ${s.answered ? 'disabled' : ''}>
                  <span class="option-key">${i + 1}</span>
                  <span ${optsLangAttr}>${esc(opt.label)}</span>
                </button>
              `;
            }).join('')}
          </div>

          ${s.answered ? `
            <div class="feedback-banner ${s.lastCorrect ? 'ok' : 'err'}">
              <div>
                <strong>${s.lastCorrect ? 'Świetnie!' : 'Spokojnie — wróci na końcu rundy.'}</strong>
                <div style="margin-top:3px; opacity:0.9;">
                  <em>${esc(item.word.term)}</em> — ${esc(item.word.pl)}
                </div>
              </div>
              <button class="btn btn-primary btn-sm" id="btn-quiz-next">Dalej →</button>
            </div>
          ` : ''}
        </div>
      `;

      document.getElementById('sess-exit').addEventListener('click', () => navigate('chapters'));
      document.getElementById('quiz-speak')?.addEventListener('click', () => speak(item.word.term));

      root.querySelectorAll('[data-opt-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.optIdx);
          const opt = item.options[idx];
          s.answered = true;
          s.chosenIdx = idx;
          s.lastCorrect = opt.isCorrect;
          if (opt.isCorrect) {
            window.SRS.recordReview(item.word.id, 'good');
          } else {
            window.SRS.recordReview(item.word.id, 'again');
            // Gently re-queue once if not already re-queued
            if (!item.requeued) {
              s.queue.push(Object.assign({}, item, { requeued: true, options: shuffle(item.options) }));
            }
          }
          renderLessonSession();
        });
      });

      document.getElementById('btn-quiz-next')?.addEventListener('click', () => {
        s.answered = false;
        s.chosenIdx = null;
        if (s.qIdx < s.queue.length - 1) {
          s.qIdx++;
        } else if (s.phase === 'quiz_pl') {
          initQuizPhase('match');
        } else {
          window.SRS.completeLesson(s.lesson.id);
          s.phase = 'done';
        }
        renderLessonSession();
      });
      return;
    }

    if (s.phase === 'match') {
      const m = s.matchState;
      const allMatched = m.matchedIds.size === m.left.length;

      root.innerHTML = `
        ${stepBar}
        <div class="card quiz-card">
          <div class="quiz-type-label">Połącz angielskie wyrażenie z polskim znaczeniem</div>
          <p class="muted-sm" style="margin-bottom:16px;">Kliknij parę po lewej i po prawej stronie.</p>

          <div class="match-grid">
            <div class="match-col">
              ${m.left.map(item => {
                const isMatched = m.matchedIds.has(item.id);
                const isSel = m.selectedLeft === item.id;
                const isWrong = m.wrongPair && m.wrongPair[0] === item.id;
                return `<button class="match-tile ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isWrong ? 'shake' : ''}" lang="en" translate="no" data-match-left="${item.id}" ${isMatched ? 'disabled' : ''}>${esc(item.text)}</button>`;
              }).join('')}
            </div>
            <div class="match-col">
              ${m.right.map(item => {
                const isMatched = m.matchedIds.has(item.id);
                const isSel = m.selectedRight === item.id;
                const isWrong = m.wrongPair && m.wrongPair[1] === item.id;
                return `<button class="match-tile ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isWrong ? 'shake' : ''}" data-match-right="${item.id}" ${isMatched ? 'disabled' : ''}>${esc(item.text)}</button>`;
              }).join('')}
            </div>
          </div>

          ${allMatched ? `
            <div class="feedback-banner ok" style="margin-top:18px;">
              <strong>Wszystkie pary połączone!</strong>
              <button class="btn btn-primary btn-sm" id="btn-match-next">Ostatni krok: kontekst C1/C2 →</button>
            </div>
          ` : ''}
        </div>
      `;

      document.getElementById('sess-exit').addEventListener('click', () => navigate('chapters'));

      function tryPair() {
        if (!m.selectedLeft || !m.selectedRight) return;
        if (m.selectedLeft === m.selectedRight) {
          m.matchedIds.add(m.selectedLeft);
          m.selectedLeft = null;
          m.selectedRight = null;
          m.wrongPair = null;
          renderLessonSession();
        } else {
          m.wrongPair = [m.selectedLeft, m.selectedRight];
          renderLessonSession();
          setTimeout(() => {
            m.wrongPair = null;
            m.selectedLeft = null;
            m.selectedRight = null;
            renderLessonSession();
          }, 420);
        }
      }

      root.querySelectorAll('[data-match-left]').forEach(btn => {
        btn.addEventListener('click', () => {
          m.selectedLeft = btn.dataset.matchLeft;
          m.wrongPair = null;
          if (m.selectedRight) tryPair();
          else renderLessonSession();
        });
      });

      root.querySelectorAll('[data-match-right]').forEach(btn => {
        btn.addEventListener('click', () => {
          m.selectedRight = btn.dataset.matchRight;
          m.wrongPair = null;
          if (m.selectedLeft) tryPair();
          else renderLessonSession();
        });
      });

      document.getElementById('btn-match-next')?.addEventListener('click', () => {
        initQuizPhase('quiz_ctx');
        renderLessonSession();
      });
      return;
    }

    if (s.phase === 'done') {
      const story = window.SRS.getStoryById(s.lesson.storyId);
      const nextLesson = window.SRS.getNextRecommendedLesson();
      const isNextCp = Boolean(nextLesson && nextLesson.isCheckpoint);
      root.innerHTML = `
        <div class="card summary-card">
          <div class="summary-icon">✓</div>
          <h2>Mikro-lekcja ukończona</h2>
          <p class="muted" style="margin: 8px 0 22px;">
            Poznałaś i przećwiczyłaś <strong>${s.lesson.words.length} wyrażeń</strong> z lekcji „${esc(s.lesson.title)}”.
            System sam przypomni Ci je w odpowiednim momencie.
          </p>
          <div style="display:flex; flex-direction:column; gap:8px; max-width:340px; margin:0 auto;">
            ${isNextCp ? `<button class="btn btn-accent" id="sum-next-cp">Przystanek mieszany: ${esc(nextLesson.badge)} →</button>` : ''}
            ${story ? `<button class="btn ${isNextCp ? 'btn-secondary' : 'btn-accent'}" id="sum-open-story">Zobacz te wyrażenia w historii →</button>` : ''}
            ${nextLesson && !isNextCp && nextLesson.id !== s.lesson.id ? `<button class="btn btn-primary" id="sum-next-lesson">Kolejna mikro-lekcja: ${esc(nextLesson.title)}</button>` : ''}
            <button class="btn btn-ghost" id="sum-home">Wróć do Startu</button>
          </div>
        </div>
      `;

      document.getElementById('sum-next-cp')?.addEventListener('click', () => {
        startCheckpoint(nextLesson.id);
      });
      document.getElementById('sum-open-story')?.addEventListener('click', () => {
        activeSession = null;
        activeStoryId = story.id;
        storyClozeMode = false;
        revealedBlanks.clear();
        currentView = 'stories';
        setActiveTab('stories');
        render();
      });
      document.getElementById('sum-next-lesson')?.addEventListener('click', () => {
        startLesson(nextLesson.id, 'discover');
      });
      document.getElementById('sum-home')?.addEventListener('click', () => navigate('dashboard'));
    }
  }

  // =========================================================
  // MIXED CHECKPOINT SESSION (1/4, 1/2, 3/4, CHAPTER FINAL & GLOBAL FINAL)
  // =========================================================
  function normEn(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[-–—]/g, ' ')
      .replace(/\bcan't\b/g, 'cannot')
      .replace(/\bwon't\b/g, 'will not')
      .replace(/\bdon't\b/g, 'do not')
      .replace(/\bdoesn't\b/g, 'does not')
      .replace(/\bdidn't\b/g, 'did not')
      .replace(/\bisn't\b/g, 'is not')
      .replace(/\baren't\b/g, 'are not')
      .replace(/\bwasn't\b/g, 'was not')
      .replace(/\bweren't\b/g, 'were not')
      .replace(/\bhaven't\b/g, 'have not')
      .replace(/\bhasn't\b/g, 'has not')
      .replace(/\bhadn't\b/g, 'had not')
      .replace(/\byou'll\b/g, 'you will')
      .replace(/\bi'll\b/g, 'i will')
      .replace(/\bi'm\b/g, 'i am')
      .replace(/\byou're\b/g, 'you are')
      .replace(/\bhe's\b/g, 'he is')
      .replace(/\bshe's\b/g, 'she is')
      .replace(/\bit's\b/g, 'it is')
      .replace(/\bthat's\b/g, 'that is')
      .replace(/\blet's\b/g, 'let us')
      .replace(/\binstill(ed|ing|s)?\b/g, 'instil$1')
      .replace(/\blearnt\b/g, 'learned')
      .replace(/\bhem(med|ming|s)? and haw(ed|ing|s)?\b/g, 'hum$1 and haw$2')
      .replace(/[.!?,;:"„”()]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: m + 1 }, (_, i) => i);
    for (let j = 1; j <= n; j++) {
      let prev = dp[0];
      dp[0] = j;
      for (let i = 1; i <= m; i++) {
        const tmp = dp[i];
        dp[i] = a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[i], dp[i - 1]);
        prev = tmp;
      }
    }
    return dp[m];
  }

  function buildLetterHintHtml(clozeAnswer) {
    const tokens = String(clozeAnswer || '').trim().split(/\s+/);
    return tokens.map(tok => {
      if (tok === '...') return `<span style="opacity:0.6; margin-right:8px;">…</span>`;
      const chars = Array.from(tok);
      const masked = chars.map((ch, idx) => {
        if (idx === 0) return ch;
        if (ch === "'" || ch === '-') return ch;
        return '_';
      }).join('');
      return `<span style="margin-right:9px;">${esc(masked)}</span>`;
    }).join('');
  }

  function formatClozeSentenceHtml(word, filled) {
    const parts = word.clozeSentence.split('___');
    if (parts.length === 2) {
      const mid = filled
        ? `<strong style="color:var(--accent);">${esc(word.clozeAnswer)}</strong>`
        : `<span class="cloze-gap">_____</span>`;
      return `${esc(parts[0])}${mid}${esc(parts[1])}`;
    }
    if (parts.length === 3) {
      const ansParts = word.clozeAnswer.split('...').map(x => x.trim());
      const g1 = filled
        ? `<strong style="color:var(--accent);">${esc(ansParts[0] || '')}</strong>`
        : `<span class="cloze-gap">[1] ___</span>`;
      const g2 = filled
        ? `<strong style="color:var(--accent);">${esc(ansParts[1] || '')}</strong>`
        : `<span class="cloze-gap">[2] ___</span>`;
      return `${esc(parts[0])}${g1}${esc(parts[1])}${g2}${esc(parts[2])}`;
    }
    return esc(word.clozeSentence);
  }

  function filledClozePlainText(word) {
    const parts = word.clozeSentence.split('___');
    if (parts.length === 2) return parts[0] + word.clozeAnswer + parts[1];
    if (parts.length === 3) {
      const ansParts = word.clozeAnswer.split('...').map(x => x.trim());
      return parts[0] + (ansParts[0] || '') + parts[1] + (ansParts[1] || '') + parts[2];
    }
    return word.exampleEn;
  }

  function evaluateTypedCloze(raw1, raw2, word) {
    const isSplit = word.clozeAnswer.includes('...');
    const accepted = new Set();

    if (isSplit) {
      const [a1, a2] = word.clozeAnswer.split('...').map(x => normEn(x));
      const sentParts = word.clozeSentence.split('___');
      const midNorm = normEn(sentParts[1] || '');
      accepted.add(`${a1} ... ${a2}`);
      accepted.add(`${a1} ${a2}`);
      if (midNorm) accepted.add(`${a1} ${midNorm} ${a2}`);

      const u1 = normEn(raw1);
      const u2 = normEn(raw2);
      const userCandidates = u2 ? [`${u1} ... ${u2}`, `${u1} ${u2}`] : [u1.replace(/\.\.\./g, ' ').replace(/\s+/g, ' ').trim()];

      for (const uc of userCandidates) {
        if (!uc) continue;
        if (accepted.has(uc)) return { status: 'exact' };
        for (const acc of accepted) {
          if (acc.length >= 7 && levenshtein(uc, acc) === 1) return { status: 'typo_ok' };
        }
      }

      const baseNorm = normEn(word.term.replace(/\(.*?\)/g, '').replace(/\b(sb's|one's|sb|sth)\b/g, ''));
      const combinedSimple = (u1 + ' ' + u2).trim();
      if (combinedSimple && combinedSimple === baseNorm && !accepted.has(baseNorm)) {
        return { status: 'base_nudge' };
      }
      return { status: 'wrong' };
    }

    const ansNorm = normEn(word.clozeAnswer);
    accepted.add(ansNorm);
    // Optional emphatic "right" (e.g. took the words [right] out of my mouth)
    if (/\bright\b/.test(ansNorm)) {
      accepted.add(ansNorm.replace(/\bright\s+/g, '').trim());
    }
    // Optional leading "the " or "a " when term starts with article
    if (/^(the|a)\s+/i.test(word.term) && !/^(the|a)\s+/.test(ansNorm)) {
      const art = word.term.split(/\s+/)[0].toLowerCase();
      accepted.add(`${art} ${ansNorm}`);
    }
    // Flexible 1st-person possessive when sentence has no explicit "I/me"
    if (/\bmy\b/.test(ansNorm) && !/\b(i|me|i'm|i'll)\b/i.test(word.clozeSentence)) {
      accepted.add(ansNorm.replace(/\bmy\b/g, 'our'));
    }
    if (ansNorm === 'meet halfway') {
      accepted.add('meet each other halfway');
      accepted.add('meet me halfway');
      accepted.add('meet you halfway');
    }

    const userNorm = normEn(raw1);
    if (!userNorm) return { status: 'empty' };
    if (accepted.has(userNorm)) return { status: 'exact' };

    for (const acc of accepted) {
      if (acc.length >= 7 && levenshtein(userNorm, acc) === 1) {
        return { status: 'typo_ok' };
      }
    }

    // Check if user recalled the base dictionary expression but didn't inflect it to match the sentence
    const rawBase = normEn(word.term.replace(/\(.*?\)/g, '').replace(/\b(sb's|one's|sb|sth)\b/g, ''));
    const fullTermNorm = normEn(word.term);
    if ((userNorm === rawBase || userNorm === fullTermNorm) && !accepted.has(userNorm)) {
      return { status: 'base_nudge' };
    }

    return { status: 'wrong' };
  }

  function pickDistractors(word, pool, count) {
    const sameChapter = pool.filter(w => w.id !== word.id && w.chapterId === word.chapterId);
    const otherChapter = pool.filter(w => w.id !== word.id && w.chapterId !== word.chapterId);
    const ordered = shuffle(sameChapter).concat(shuffle(otherChapter));
    const unique = [];
    const seen = new Set([word.id]);
    for (const w of ordered) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        unique.push(w);
        if (unique.length >= count) break;
      }
    }
    return unique;
  }

  function buildCheckpointQuestion(word, qType, distractorPool) {
    if (qType === 'cloze_type') {
      const bankDistractors = pickDistractors(word, distractorPool, 3);
      const wordBank = shuffle([word, ...bankDistractors]).map(w => ({
        label: w.clozeAnswer,
        isCorrect: w.id === word.id
      }));
      return {
        type: 'cloze_type',
        word,
        wordBank
      };
    }

    const distractors = pickDistractors(word, distractorPool, 5);
    if (qType === 'cloze_choice') {
      const options = shuffle([word, ...distractors]).map(w => ({
        label: w.clozeAnswer,
        isCorrect: w.id === word.id
      }));
      return { type: 'cloze_choice', word, options };
    }

    if (qType === 'def_to_term') {
      const options = shuffle([word, ...distractors]).map(w => ({
        label: w.term,
        isCorrect: w.id === word.id
      }));
      return { type: 'def_to_term', word, options };
    }

    // 'upgrade_6' (B1 upgrade or situation -> 6 options)
    const useB1 = Math.random() < 0.55;
    const options = shuffle([word, ...distractors]).map(w => ({
      label: w.term,
      isCorrect: w.id === word.id
    }));
    return {
      type: 'upgrade_6',
      subType: useB1 ? 'b1' : 'situation',
      prompt: useB1 ? word.b1Phrase : word.situation,
      word,
      options
    };
  }

  function startCheckpoint(cpId) {
    const cp = window.SRS.getCheckpointById(cpId);
    if (!cp) return;

    const selectedWords = shuffle(window.SRS.pickCheckpointWords(cp));
    const total = selectedWords.length;
    const queue = [];

    if (!cp.hasTyping) {
      // 1/4 & 3/4 checkpoints: 100% English contextual recognition & inflection (6 choices)
      const types = ['def_to_term', 'upgrade_6', 'cloze_choice'];
      selectedWords.forEach((w, i) => {
        const t = i < Math.floor(total * 0.6)
          ? (i % 2 === 0 ? 'def_to_term' : 'upgrade_6')
          : 'cloze_choice';
        queue.push(buildCheckpointQuestion(w, types.includes(t) ? t : 'cloze_choice', cp.distractorPool));
      });
    } else {
      // 1/2, Chapter Final & Global Final: Wave 1 = 6-option EN context/cloze, Wave 2 (~40%) = Active Cloze Typing
      const typingCount = Math.max(4, Math.round(total * 0.4));
      const choiceCount = total - typingCount;
      selectedWords.forEach((w, i) => {
        if (i < choiceCount) {
          const cycle = ['def_to_term', 'upgrade_6', 'cloze_choice'];
          queue.push(buildCheckpointQuestion(w, cycle[i % cycle.length], cp.distractorPool));
        } else {
          queue.push(buildCheckpointQuestion(w, 'cloze_type', cp.distractorPool));
        }
      });
    }

    activeSession = {
      mode: 'checkpoint',
      cp,
      initialCount: total,
      testedWordIds: selectedWords.map(w => w.id),
      firstTryCorrect: 0,
      queue,
      qIdx: 0,
      answered: false,
      lastCorrect: false,
      lastNote: '',
      chosenIdx: null,
      hintLevel: 0, // 0 = none, 1 = letter mask, 2 = clickable word bank
      nudgeMsg: '',
      typed1: '',
      typed2: '',
      done: false,
      finalPct: 0
    };

    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCheckpointSession() {
    const s = activeSession;
    const cp = s.cp;

    if (s.done) {
      const nextItem = window.SRS.getNextRecommendedLesson();
      const showNext = nextItem && nextItem.id !== cp.id;
      root.innerHTML = `
        <div class="card summary-card">
          <div class="score-ring">Wynik pierwszego podejścia: ${s.finalPct}%</div>
          <h2>${esc(cp.title)} — ukończony!</h2>
          <p class="muted" style="margin: 8px 0 22px;">
            Przećwiczyłaś <strong>${s.initialCount} wyrażeń</strong> w zaawansowanym kontekście C1/C2${cp.hasTyping ? ' wraz z samodzielnym wpisywaniem form' : ''}.
            Każde kolejne uruchomienie dobierze świeży zestaw z priorytetem mniej utrwalonych zwrotów.
          </p>
          <div style="display:flex; flex-direction:column; gap:8px; max-width:340px; margin:0 auto;">
            ${showNext ? `
              <button class="btn btn-accent" id="cp-sum-next">
                ${nextItem.isCheckpoint ? `Następny przystanek: ${esc(nextItem.badge)} →` : `Dalej: Lekcja ${nextItem.lessonNumber} (${esc(nextItem.title)}) →`}
              </button>
            ` : ''}
            <button class="btn btn-primary" id="cp-sum-replay">Zagraj ponownie (nowy zestaw) →</button>
            <button class="btn btn-ghost" id="cp-sum-chapters">Wróć do listy rozdziałów</button>
          </div>
        </div>
      `;

      document.getElementById('cp-sum-next')?.addEventListener('click', () => {
        if (nextItem.isCheckpoint) startCheckpoint(nextItem.id);
        else startLesson(nextItem.id, 'discover');
      });
      document.getElementById('cp-sum-replay')?.addEventListener('click', () => startCheckpoint(cp.id));
      document.getElementById('cp-sum-chapters')?.addEventListener('click', () => navigate('chapters'));
      return;
    }

    const item = s.queue[s.qIdx];
    const progressPct = Math.round((s.qIdx / s.queue.length) * 100);
    const headerScope = cp.isGlobal
      ? `${esc(cp.badge)} · Wszystkie rozdziały`
      : `Rozdział ${cp.chapterNumber} · ${esc(cp.badge)}`;

    let typeLabel = '';
    if (item.type === 'def_to_term') typeLabel = 'Dopasuj wyrażenie C1/C2 do definicji';
    else if (item.type === 'upgrade_6') {
      typeLabel = item.subType === 'b1'
        ? 'Podnieś zdanie z B1 na poziom C1/C2'
        : 'Dobierz wyrażenie C1/C2 do sytuacji';
    } else if (item.type === 'cloze_choice') {
      typeLabel = 'Uzupełnij lukę właściwą formą gramatyczną';
    } else if (item.type === 'cloze_type') {
      typeLabel = 'Aktywne C1/C2 · Wpisz brakujące wyrażenie we właściwej formie';
    }

    let bodyHtml = '';

    if (item.type === 'def_to_term' || item.type === 'upgrade_6' || item.type === 'cloze_choice') {
      let promptBlock = '';
      if (item.type === 'def_to_term') {
        promptBlock = `
          <div style="margin-bottom:6px;"><span class="pill-register" lang="en" translate="no">${esc(item.word.register)}</span></div>
          <p class="quiz-prompt quiz-prompt-serif" lang="en" translate="no">${esc(item.word.en)}</p>
        `;
      } else if (item.type === 'upgrade_6') {
        promptBlock = `<p class="quiz-prompt quiz-prompt-serif" lang="en" translate="no">„${esc(item.prompt)}”</p>`;
      } else {
        promptBlock = `
          <div class="cloze-sentence-box" lang="en" translate="no">${formatClozeSentenceHtml(item.word, s.answered)}</div>
          <p class="meaning-cue" lang="en" translate="no"><strong>Meaning:</strong> ${esc(item.word.en)}</p>
        `;
      }

      bodyHtml = `
        ${promptBlock}
        <div class="options-list options-grid-6">
          ${item.options.map((opt, i) => {
            let cls = 'option-btn';
            if (s.answered) {
              if (opt.isCorrect) cls += ' correct';
              else if (i === s.chosenIdx) cls += ' wrong';
            }
            return `
              <button class="${cls}" data-cp-opt="${i}" ${s.answered ? 'disabled' : ''}>
                <span class="option-key">${i + 1}</span>
                <span lang="en" translate="no">${esc(opt.label)}</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    } else if (item.type === 'cloze_type') {
      const isSplit = item.word.clozeAnswer.includes('...');
      const sentParts = item.word.clozeSentence.split('___');
      const midText = isSplit ? (sentParts[1] || '').trim() : '';

      const inputControls = s.answered ? '' : `
        <form id="cp-type-form" class="cloze-input-row" autocomplete="off">
          ${isSplit ? `
            <div class="cloze-split-inputs">
              <input class="cloze-input" id="cp-in-1" lang="en" translate="no" type="text" placeholder="Część 1..." value="${esc(s.typed1)}" spellcheck="false" />
              <span class="cloze-mid-text" lang="en" translate="no">${esc(midText)}</span>
              <input class="cloze-input" id="cp-in-2" lang="en" translate="no" type="text" placeholder="Część 2..." value="${esc(s.typed2)}" spellcheck="false" />
            </div>
          ` : `
            <input class="cloze-input" id="cp-in-1" lang="en" translate="no" type="text" placeholder="Wpisz wyrażenie po angielsku (w odpowiedniej formie)..." value="${esc(s.typed1)}" spellcheck="false" />
          `}
          <button type="submit" class="btn btn-primary">Sprawdź</button>
        </form>

        ${s.nudgeMsg ? `<div class="nudge-banner">${esc(s.nudgeMsg)}</div>` : ''}

        <div class="hint-bar">
          <div>
            ${s.hintLevel >= 1 ? `<div class="hint-pattern" lang="en" translate="no">${buildLetterHintHtml(item.word.clozeAnswer)}</div>` : ''}
          </div>
          <div>
            ${s.hintLevel === 0 ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-cp-hint">Podpowiedź (pierwsze litery)</button>` : ''}
            ${s.hintLevel === 1 ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-cp-hint">Pokaż bank wyrażeń</button>` : ''}
          </div>
        </div>

        ${s.hintLevel >= 2 ? `
          <div class="word-bank">
            ${item.wordBank.map((wb, idx) => `
              <button type="button" class="chip-btn" lang="en" translate="no" data-cp-bank="${idx}">${esc(wb.label)}</button>
            `).join('')}
          </div>
        ` : ''}
      `;

      bodyHtml = `
        <div style="margin-bottom:8px;">
          <span class="pill-register" lang="en" translate="no">${esc(item.word.register)}</span>
        </div>
        <p class="meaning-cue" lang="en" translate="no"><strong>Meaning:</strong> ${esc(item.word.en)}</p>
        <div class="cloze-sentence-box" lang="en" translate="no">${formatClozeSentenceHtml(item.word, s.answered)}</div>
        ${inputControls}
      `;
    }

    root.innerHTML = `
      <div class="session-header">
        <button class="btn btn-ghost btn-sm" id="cp-exit">← Zakończ</button>
        <span class="muted-sm">${headerScope}</span>
        <span class="muted-sm">${s.qIdx + 1} / ${s.queue.length}</span>
      </div>
      <div class="progress-track" style="max-width:660px; margin: 0 auto 14px;">
        <div class="progress-fill" style="width:${progressPct}%"></div>
      </div>

      <div class="card quiz-card">
        <div class="quiz-type-label">${typeLabel}</div>
        ${bodyHtml}

        ${s.answered ? `
          <div class="feedback-banner ${s.lastCorrect ? 'ok' : 'err'}">
            <div>
              <strong>${s.lastCorrect ? (s.lastNote || 'Świetnie!') : 'Wróci jeszcze na końcu tej sesji.'}</strong>
              <div style="margin-top:3px; opacity:0.92;">
                <em lang="en" translate="no">${esc(item.word.term)}</em> (w zdaniu: <strong lang="en" translate="no">${esc(item.word.clozeAnswer)}</strong>) — ${esc(item.word.pl)}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              <button class="icon-btn" id="cp-speak-ans" title="Odsłuchaj zdanie">${audioIconSvg(14)}</button>
              <button class="btn btn-primary btn-sm" id="btn-cp-next">Dalej →</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    document.getElementById('cp-exit').addEventListener('click', () => navigate('chapters'));
    document.getElementById('cp-speak-ans')?.addEventListener('click', () => {
      speak(filledClozePlainText(item.word));
    });

    function recordCheckpointAnswer(isCorrect, qualityOverride, noteText) {
      s.answered = true;
      s.lastCorrect = isCorrect;
      s.lastNote = noteText || '';
      s.nudgeMsg = '';
      if (isCorrect) {
        if (!item.requeued) s.firstTryCorrect++;
        window.SRS.recordReview(item.word.id, qualityOverride || 'good');
      } else {
        window.SRS.recordReview(item.word.id, 'again');
        if (!item.requeued) {
          const clone = Object.assign({}, item, { requeued: true });
          if (clone.options) clone.options = shuffle(clone.options);
          if (clone.wordBank) clone.wordBank = shuffle(clone.wordBank);
          s.queue.push(clone);
        }
      }
      renderCheckpointSession();
    }

    root.querySelectorAll('[data-cp-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cpOpt);
        const opt = item.options[idx];
        s.chosenIdx = idx;
        recordCheckpointAnswer(opt.isCorrect);
      });
    });

    const typeForm = document.getElementById('cp-type-form');
    if (typeForm) {
      const in1 = document.getElementById('cp-in-1');
      const in2 = document.getElementById('cp-in-2');
      in1?.focus();

      typeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        s.typed1 = in1 ? in1.value : '';
        s.typed2 = in2 ? in2.value : '';
        const res = evaluateTypedCloze(s.typed1, s.typed2, item.word);
        if (res.status === 'empty') return;
        if (res.status === 'base_nudge' && !item.nudgedOnce) {
          item.nudgedOnce = true;
          s.nudgeMsg = 'Dobre wyrażenie! Dopasuj jeszcze jego formę gramatyczną (np. czas, końcówkę -ing/-ed lub zaimek) do zdania powyżej.';
          renderCheckpointSession();
          return;
        }
        if (res.status === 'exact') {
          recordCheckpointAnswer(true, s.hintLevel === 0 ? 'good' : 'hard', 'Znakomicie!');
        } else if (res.status === 'typo_ok') {
          recordCheckpointAnswer(true, s.hintLevel === 0 ? 'good' : 'hard', `Zaliczone! (drobna literówka — dokładny zapis: „${item.word.clozeAnswer}”)`);
        } else {
          recordCheckpointAnswer(false);
        }
      });
    }

    document.getElementById('btn-cp-hint')?.addEventListener('click', () => {
      const in1 = document.getElementById('cp-in-1');
      const in2 = document.getElementById('cp-in-2');
      if (in1) s.typed1 = in1.value;
      if (in2) s.typed2 = in2.value;
      s.hintLevel = Math.min(2, s.hintLevel + 1);
      renderCheckpointSession();
    });

    root.querySelectorAll('[data-cp-bank]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cpBank);
        const chosen = item.wordBank[idx];
        recordCheckpointAnswer(chosen.isCorrect, 'hard', chosen.isCorrect ? 'Dobrze (z banku wyrażeń)!' : '');
      });
    });

    document.getElementById('btn-cp-next')?.addEventListener('click', () => {
      s.answered = false;
      s.chosenIdx = null;
      s.hintLevel = 0;
      s.nudgeMsg = '';
      s.lastNote = '';
      s.typed1 = '';
      s.typed2 = '';
      if (s.qIdx < s.queue.length - 1) {
        s.qIdx++;
      } else {
        const pct = s.initialCount ? Math.round((s.firstTryCorrect / s.initialCount) * 100) : 100;
        s.finalPct = pct;
        window.SRS.completeCheckpoint(cp.id, pct, s.testedWordIds);
        s.done = true;
      }
      renderCheckpointSession();
    });
  }

  // =========================================================
  // QUICK 3-MINUTE WORK REVIEW (SRS FLASHCARDS — ONLY LEARNED WORDS)
  // =========================================================
  function startQuickReview() {
    let pool = window.SRS.getDueWords();
    if (pool.length === 0) {
      // Pick up to 6 learned words sorted by lowest level
      pool = window.SRS.getLearnedWords().sort((a, b) => {
        return window.SRS.getWordRecord(a.id).level - window.SRS.getWordRecord(b.id).level;
      });
    }
    const queue = shuffle(pool).slice(0, 8);
    if (queue.length === 0) {
      showToast('Najpierw poznaj pierwszą mikro-lekcję!');
      return;
    }

    activeSession = {
      mode: 'review',
      queue,
      idx: 0,
      revealed: false,
      done: false
    };
    render();
  }

  function renderReviewSession() {
    const s = activeSession;
    if (s.done) {
      root.innerHTML = `
        <div class="card summary-card">
          <div class="summary-icon">✓</div>
          <h2>Szybka powtórka zaliczona</h2>
          <p class="muted" style="margin: 8px 0 22px;">
            Przejrzałaś ${s.queue.length} wyrażeń. Wystarczy kilka minut dziennie, żeby słownictwo C1/C2 weszło na stałe.
          </p>
          <div style="display:flex; justify-content:center; gap:8px;">
            <button class="btn btn-primary" id="rev-home">Wróć do Startu</button>
          </div>
        </div>
      `;
      document.getElementById('rev-home').addEventListener('click', () => navigate('dashboard'));
      return;
    }

    const word = s.queue[s.idx];
    const pct = Math.round((s.idx / s.queue.length) * 100);

    root.innerHTML = `
      <div class="session-header">
        <button class="btn btn-ghost btn-sm" id="rev-exit">← Zakończ</button>
        <span class="muted-sm">Szybka powtórka SRS · ${s.idx + 1} / ${s.queue.length}</span>
        <span></span>
      </div>
      <div class="progress-track" style="max-width:660px; margin: 0 auto 14px;">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>

      <div class="card discover-card">
        <div class="discover-top">
          <span class="pill-register">Przypomnij sobie wyrażenie C1/C2</span>
          <span class="badge-mini ${statusLabel(window.SRS.getWordRecord(word.id).level).cls}">
            ${statusLabel(window.SRS.getWordRecord(word.id).level).text}
          </span>
        </div>

        <p class="quiz-prompt" style="margin-top:8px;">${esc(word.pl)}</p>
        <p class="muted-sm" style="margin-bottom:20px;">Kontekst: ${esc(word.situation)}</p>

        ${!s.revealed ? `
          <div style="padding-top:16px; border-top:1px solid var(--border); display:flex; justify-content:flex-end;">
            <button class="btn btn-primary" id="btn-rev-show">Pokaż odpowiedź</button>
          </div>
        ` : `
          <div style="padding-top:18px; border-top:1px solid var(--border);">
            <div class="discover-term-row">
              <h2 class="discover-term" style="font-size:23px;">${esc(word.term)}</h2>
              <button class="icon-btn" id="rev-speak">${audioIconSvg(15)} <span>Wymowa</span></button>
            </div>
            <p class="discover-en" style="margin-bottom:14px;">${esc(word.en)}</p>
            <div class="example-block" style="margin-bottom:12px;">
              <p class="example-en">„${esc(word.exampleEn)}”</p>
              <p class="example-pl">${esc(word.examplePl)}</p>
            </div>

            <div class="srs-rating-row">
              <button class="srs-btn" data-rate="again">
                <strong style="color:var(--danger);">Jeszcze nie</strong>
                <span>wróci za 10 min</span>
              </button>
              <button class="srs-btn" data-rate="hard">
                <strong style="color:var(--warm);">Kojarzę</strong>
                <span>wróci jutro</span>
              </button>
              <button class="srs-btn" data-rate="good">
                <strong style="color:var(--accent);">Znam pewnie</strong>
                <span>wróci za kilka dni</span>
              </button>
            </div>
          </div>
        `}
      </div>
    `;

    document.getElementById('rev-exit').addEventListener('click', () => navigate('dashboard'));
    document.getElementById('btn-rev-show')?.addEventListener('click', () => {
      s.revealed = true;
      renderReviewSession();
    });
    document.getElementById('rev-speak')?.addEventListener('click', () => speak(word.term));

    root.querySelectorAll('[data-rate]').forEach(btn => {
      btn.addEventListener('click', () => {
        window.SRS.recordReview(word.id, btn.dataset.rate);
        if (s.idx < s.queue.length - 1) {
          s.idx++;
          s.revealed = false;
        } else {
          window.SRS.completeSession();
          s.done = true;
        }
        renderReviewSession();
      });
    });
  }

  // =========================================================
  // VIEW 3: INTERACTIVE STORY READER
  // =========================================================
  function renderStories() {
    if (!activeStoryId) {
      root.innerHTML = `
        <div style="margin-bottom: 24px;">
          <h1>Interaktywne czytanie</h1>
          <p class="hero-sub">Kliknij dowolne wyróżnione wyrażenie w tekście, żeby zobaczyć tłumaczenie, przykład i usłyszeć wymowę. Możesz też przełączyć tekst w tryb luk.</p>
        </div>

        ${window.APP_DATA.chapters.map(ch => `
          <section class="chapter-block">
            <h3 class="section-title" style="margin-bottom:10px;">Rozdział ${ch.number}: ${esc(ch.title)}</h3>
            <div class="lesson-list">
              ${ch.stories.map((st, idx) => `
                <div class="lesson-row" style="cursor:pointer;" data-open-story="${st.id}">
                  <div class="lesson-meta">
                    <div class="lesson-num">${idx + 1}</div>
                    <div>
                      <div class="lesson-title">${esc(st.title)}</div>
                      <div class="lesson-sub">${esc(st.subtitle)}</div>
                    </div>
                  </div>
                  <button class="btn btn-secondary btn-sm">Czytaj →</button>
                </div>
              `).join('')}
            </div>
          </section>
        `).join('')}
      `;

      root.querySelectorAll('[data-open-story]').forEach(el => {
        el.addEventListener('click', () => {
          activeStoryId = el.dataset.openStory;
          storyClozeMode = false;
          revealedBlanks.clear();
          renderStories();
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      });
      return;
    }

    const story = window.SRS.getStoryById(activeStoryId);
    if (!story) { activeStoryId = null; return renderStories(); }

    let blankCounter = 0;
    const paragraphsHtml = story.paragraphs.map(p => {
      const rendered = p.replace(/\{\{([^|]+)\|([^}]+)\}\}/g, (_, wordId, displayText) => {
        const key = `${wordId}-${blankCounter++}`;
        if (storyClozeMode) {
          const isRev = revealedBlanks.has(key);
          return `<button class="story-blank ${isRev ? 'revealed' : ''}" data-blank-key="${key}" data-word-id="${wordId}">${isRev ? esc(displayText) : '• • •'}</button>`;
        }
        return `<button class="story-term" data-word-id="${wordId}">${esc(displayText)}</button>`;
      });
      return `<p>${rendered}</p>`;
    }).join('');

    const plainText = story.paragraphs.map(p => p.replace(/\{\{[^|]+\|([^}]+)\}\}/g, '$1')).join(' ');

    root.innerHTML = `
      <div class="session-header">
        <button class="btn btn-ghost btn-sm" id="story-back">← Wszystkie historie</button>
        <span class="muted-sm">${esc(story.chapterTitle)}</span>
      </div>

      <article class="card story-card">
        <div class="story-toolbar">
          <div>
            <h1 style="font-size:24px; margin-bottom:2px;">${esc(story.title)}</h1>
            <p class="muted-sm">${esc(story.subtitle)}</p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="story-speak">${audioIconSvg(14)} Odsłuchaj</button>
            <button class="btn ${storyClozeMode ? 'btn-accent' : 'btn-secondary'} btn-sm" id="story-toggle-cloze">
              ${storyClozeMode ? 'Tryb czytania' : 'Tryb luk (test)'}
            </button>
          </div>
        </div>

        <div class="story-body" lang="en" translate="no">
          ${paragraphsHtml}
        </div>
      </article>
    `;

    document.getElementById('story-back').addEventListener('click', () => {
      window.speechSynthesis?.cancel();
      activeStoryId = null;
      renderStories();
    });

    let speakingStory = false;
    document.getElementById('story-speak').addEventListener('click', (e) => {
      if (speakingStory) {
        window.speechSynthesis?.cancel();
        speakingStory = false;
        e.currentTarget.innerHTML = `${audioIconSvg(14)} Odsłuchaj`;
      } else {
        speak(plainText);
        speakingStory = true;
        e.currentTarget.innerHTML = `■ Zatrzymaj`;
      }
    });

    document.getElementById('story-toggle-cloze').addEventListener('click', () => {
      storyClozeMode = !storyClozeMode;
      revealedBlanks.clear();
      renderStories();
    });

    root.querySelectorAll('.story-term').forEach(btn => {
      btn.addEventListener('click', () => openWordModal(btn.dataset.wordId));
    });

    root.querySelectorAll('.story-blank').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.blankKey;
        if (revealedBlanks.has(key)) {
          openWordModal(btn.dataset.wordId);
        } else {
          revealedBlanks.add(key);
          renderStories();
        }
      });
    });
  }

  // =========================================================
  // VIEW 4: GLOSSARY & SEARCH
  // =========================================================
  function renderGlossary() {
    const all = window.SRS.getAllWords();
    const q = glossaryFilter.query.trim().toLowerCase();

    const filtered = all.filter(w => {
      if (glossaryFilter.chapter !== 'all' && w.chapterId !== glossaryFilter.chapter) return false;
      const rec = window.SRS.getWordRecord(w.id);
      if (glossaryFilter.status === 'new' && rec.level !== 0) return false;
      if (glossaryFilter.status === 'learning' && (rec.level < 1 || rec.level > 2)) return false;
      if (glossaryFilter.status === 'mastered' && rec.level < 3) return false;
      if (glossaryFilter.status === 'sentences' && !rec.ownSentence) return false;
      if (q && !w.term.toLowerCase().includes(q) && !w.pl.toLowerCase().includes(q)) return false;
      return true;
    });

    root.innerHTML = `
      <div style="margin-bottom: 20px;">
        <h1>Słowniczek (${all.length} wyrażeń)</h1>
        <p class="hero-sub">Kliknij dowolne wyrażenie, aby odsłuchać wymowę, zmienić status lub dopisać własne zdanie.</p>
      </div>

      <div class="glossary-controls">
        <input class="search-input" id="glossary-search" type="search" placeholder="Szukaj po angielsku lub polsku..." value="${esc(glossaryFilter.query)}" />
      </div>

      <div class="filter-pills" style="margin-bottom: 16px;">
        ${[
          ['all', 'Wszystkie'],
          ['new', 'Nowe'],
          ['learning', 'W trakcie'],
          ['mastered', 'Opanowane'],
          ['sentences', 'Z własnym zdaniem']
        ].map(([val, label]) => `
          <button class="filter-pill ${glossaryFilter.status === val ? 'active' : ''}" data-status-filter="${val}">${label}</button>
        `).join('')}
        <span style="width:10px;"></span>
        ${[
          ['all', 'Oba rozdziały'],
          ['ch1', 'Rozdz. 1'],
          ['ch2', 'Rozdz. 2']
        ].map(([val, label]) => `
          <button class="filter-pill ${glossaryFilter.chapter === val ? 'active' : ''}" data-ch-filter="${val}">${label}</button>
        `).join('')}
      </div>

      <div class="glossary-list">
        ${filtered.length === 0 ? `<p class="muted-sm" style="padding:20px 0;">Brak wyrażeń spełniających kryteria.</p>` : filtered.map(w => {
          const rec = window.SRS.getWordRecord(w.id);
          const st = statusLabel(rec.level);
          return `
            <div class="glossary-item" data-word-open="${w.id}">
              <div>
                <div class="glossary-term">${esc(w.term)} ${rec.ownSentence ? '<span title="Masz własne zdanie" style="color:var(--accent); font-size:12px;">✎</span>' : ''}</div>
                <div class="glossary-pl">${esc(w.pl)}</div>
              </div>
              <span class="badge-mini ${st.cls}">${st.text}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const searchInput = document.getElementById('glossary-search');
    searchInput.addEventListener('input', (e) => {
      glossaryFilter.query = e.target.value;
      renderGlossary();
      const el = document.getElementById('glossary-search');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });

    root.querySelectorAll('[data-status-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        glossaryFilter.status = btn.dataset.statusFilter;
        renderGlossary();
      });
    });
    root.querySelectorAll('[data-ch-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        glossaryFilter.chapter = btn.dataset.chFilter;
        renderGlossary();
      });
    });
    root.querySelectorAll('[data-word-open]').forEach(el => {
      el.addEventListener('click', () => openWordModal(el.dataset.wordOpen));
    });
  }

  // =========================================================
  // WORD INSPECTOR MODAL
  // =========================================================
  function openWordModal(wordId) {
    const word = window.SRS.getWordById(wordId);
    if (!word) return;
    activeModalWordId = wordId;
    const rec = window.SRS.getWordRecord(wordId);

    document.getElementById('wm-register').textContent = word.register;
    document.getElementById('wm-term').textContent = word.term;
    document.getElementById('wm-pl').textContent = word.pl;
    document.getElementById('wm-en').textContent = word.en;
    document.getElementById('wm-example-en').textContent = `„${word.exampleEn}”`;
    document.getElementById('wm-example-pl').textContent = word.examplePl;
    document.getElementById('wm-note').textContent = word.note;
    document.getElementById('wm-sentence-input').value = rec.ownSentence || '';

    renderWordModalStatus(rec.level);
    document.getElementById('word-modal-backdrop').classList.remove('hidden');
  }

  function renderWordModalStatus(level) {
    const group = document.getElementById('wm-status-group');
    group.innerHTML = [
      [0, 'Nowe'],
      [1, 'W trakcie'],
      [3, 'Opanowane']
    ].map(([lv, label]) => `
      <button class="filter-pill ${level === lv || (lv === 1 && level === 2) ? 'active' : ''}" data-set-lv="${lv}" style="padding:5px 10px; font-size:12px;">${label}</button>
    `).join('');

    group.querySelectorAll('[data-set-lv]').forEach(btn => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.setLv);
        window.SRS.setWordLevel(activeModalWordId, lv);
        renderWordModalStatus(lv);
        showToast('Zaktualizowano status wyrażenia.');
        if (currentView === 'glossary') renderGlossary();
      });
    });
  }

  function closeWordModal() {
    document.getElementById('word-modal-backdrop').classList.add('hidden');
    activeModalWordId = null;
  }

  // =========================================================
  // SYNC MODAL WIRING
  // =========================================================
  function openSyncModal() {
    const cfg = window.SyncManager.loadConfig();
    document.getElementById('gist-token').value = cfg.token || '';
    document.getElementById('gist-id').value = cfg.gistId || '';
    document.getElementById('gist-feedback').textContent = cfg.gistId
      ? `Połączono z Gistem: ${cfg.gistId}`
      : '';
    document.getElementById('code-feedback').textContent = '';
    document.getElementById('file-feedback').textContent = '';
    document.getElementById('sync-modal-backdrop').classList.remove('hidden');
  }

  function closeSyncModal() {
    document.getElementById('sync-modal-backdrop').classList.add('hidden');
  }

  function initModalsAndControls() {
    document.getElementById('nav-home').addEventListener('click', () => navigate('dashboard'));
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.view));
    });
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('btn-sync-open').addEventListener('click', openSyncModal);

    // Word modal
    document.getElementById('wm-close').addEventListener('click', closeWordModal);
    document.getElementById('word-modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'word-modal-backdrop') closeWordModal();
    });
    document.getElementById('wm-audio').addEventListener('click', () => {
      const w = window.SRS.getWordById(activeModalWordId);
      if (w) speak(w.term);
    });
    document.getElementById('wm-example-audio').addEventListener('click', () => {
      const w = window.SRS.getWordById(activeModalWordId);
      if (w) speak(w.exampleEn);
    });
    document.getElementById('wm-save-sentence').addEventListener('click', () => {
      const val = document.getElementById('wm-sentence-input').value;
      window.SRS.saveOwnSentence(activeModalWordId, val);
      showToast('Zapisano Twoje zdanie.');
      if (currentView === 'glossary') renderGlossary();
    });

    // Sync modal
    document.getElementById('sync-close').addEventListener('click', closeSyncModal);
    document.getElementById('sync-modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'sync-modal-backdrop') closeSyncModal();
    });
    document.querySelectorAll('.sync-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.sync-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        ['gist', 'code', 'file'].forEach(name => {
          document.getElementById(`sync-panel-${name}`).classList.toggle('hidden', tab.dataset.syncTab !== name);
        });
      });
    });

    // Gist sync actions
    document.getElementById('btn-gist-save').addEventListener('click', async () => {
      const fb = document.getElementById('gist-feedback');
      const token = document.getElementById('gist-token').value.trim();
      const gistId = document.getElementById('gist-id').value.trim();
      fb.textContent = 'Łączenie z GitHub Gist…';
      try {
        const finalId = await window.SyncManager.pushToGist(window.SRS.getState(), token, gistId);
        document.getElementById('gist-id').value = finalId;
        fb.textContent = `Gotowe! Połączono i zsynchronizowano. ID Gista (wklej to samo na 2. laptopie): ${finalId}`;
        showToast('Zsynchronizowano z chmurą!');
      } catch (e) {
        fb.textContent = e.message;
      }
    });

    document.getElementById('btn-gist-pull').addEventListener('click', async () => {
      const fb = document.getElementById('gist-feedback');
      const token = document.getElementById('gist-token').value.trim();
      const gistId = document.getElementById('gist-id').value.trim();
      fb.textContent = 'Pobieranie z chmury…';
      try {
        const remote = await window.SyncManager.pullFromGist(token, gistId);
        window.SRS.replaceState(remote, true);
        fb.textContent = 'Pobrano najnowszy postęp z chmury!';
        showToast('Postęp zaktualizowany z chmury.');
        render();
      } catch (e) {
        fb.textContent = e.message;
      }
    });

    document.getElementById('btn-gist-disconnect').addEventListener('click', () => {
      window.SyncManager.disconnect();
      document.getElementById('gist-token').value = '';
      document.getElementById('gist-id').value = '';
      document.getElementById('gist-feedback').textContent = 'Rozłączono synchronizację w chmurze.';
    });

    // Progress code actions
    document.getElementById('btn-copy-code').addEventListener('click', async () => {
      const code = window.SyncManager.encodeProgressCode(window.SRS.getState());
      try {
        await navigator.clipboard.writeText(code);
        document.getElementById('code-feedback').textContent = 'Skopiowano kod do schowka! Wyślij go sobie i wklej na drugim laptopie.';
        showToast('Kod postępu skopiowany.');
      } catch {
        document.getElementById('import-code-input').value = code;
        document.getElementById('code-feedback').textContent = 'Kod wklejony poniżej — zaznacz i skopiuj (Cmd+C / Ctrl+C).';
      }
    });

    document.getElementById('btn-import-code').addEventListener('click', () => {
      const raw = document.getElementById('import-code-input').value;
      const fb = document.getElementById('code-feedback');
      try {
        const parsed = window.SyncManager.decodeProgressCode(raw);
        window.SRS.replaceState(parsed);
        fb.textContent = 'Postęp wczytany pomyślnie!';
        showToast('Wczytano postęp z kodu.');
        render();
      } catch (e) {
        fb.textContent = e.message;
      }
    });

    // JSON file export/import
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(window.SRS.getState(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lexicon-progress.json';
      a.click();
      URL.revokeObjectURL(url);
      document.getElementById('file-feedback').textContent = 'Pobrano plik lexicon-progress.json.';
    });

    document.getElementById('input-import-json').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          window.SRS.replaceState(parsed);
          document.getElementById('file-feedback').textContent = 'Wczytano postęp z pliku JSON!';
          showToast('Wczytano postęp z pliku.');
          render();
        } catch {
          document.getElementById('file-feedback').textContent = 'Nieprawidłowy plik JSON.';
        }
      };
      reader.readAsText(file);
    });

    // Export own sentences for Agent review
    document.getElementById('btn-export-sentences').addEventListener('click', async () => {
      const all = window.SRS.getAllWords();
      const lines = [];
      all.forEach(w => {
        const rec = window.SRS.getWordRecord(w.id);
        if (rec.ownSentence) {
          lines.push(`- **${w.term}**: ${rec.ownSentence}`);
        }
      });
      if (lines.length === 0) {
        document.getElementById('file-feedback').textContent = 'Nie masz jeszcze zapisanych własnych zdań.';
        return;
      }
      const text = `Sprawdź proszę naturalność i poprawność moich zdań na poziomie C1/C2:\n\n${lines.join('\n')}`;
      try {
        await navigator.clipboard.writeText(text);
        document.getElementById('file-feedback').textContent = `Skopiowano ${lines.length} zdań — wklej je w czacie do Agenta!`;
        showToast('Skopiowano zdania do sprawdzenia.');
      } catch {
        document.getElementById('file-feedback').textContent = 'Nie udało się skopiować automatycznie.';
      }
    });

    // Keyboard shortcuts (1-6 for quiz options, Enter for Next)
    document.addEventListener('keydown', (e) => {
      const inInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
      if (!activeSession) return;

      if (activeSession.mode === 'checkpoint') {
        if (activeSession.answered && e.key === 'Enter') {
          e.preventDefault();
          document.getElementById('btn-cp-next')?.click();
          return;
        }
        if (!inInput && !activeSession.answered && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
          const btn = root.querySelector(`[data-cp-opt="${Number(e.key) - 1}"]`);
          if (btn) btn.click();
        }
        return;
      }

      if (inInput) return;
      if (activeSession.mode === 'lesson' && (activeSession.phase === 'quiz_pl' || activeSession.phase === 'quiz_ctx')) {
        if (!activeSession.answered && ['1', '2', '3', '4'].includes(e.key)) {
          const btn = root.querySelector(`[data-opt-idx="${Number(e.key) - 1}"]`);
          if (btn) btn.click();
        } else if (activeSession.answered && e.key === 'Enter') {
          document.getElementById('btn-quiz-next')?.click();
        }
      } else if (activeSession.mode === 'lesson' && activeSession.phase === 'discover' && e.key === 'Enter') {
        document.getElementById('btn-next-card')?.click();
      }
    });
  }

  // ---------- Boot ----------
  initTheme();
  initModalsAndControls();
  render();
  window.SyncManager.syncOnStartup().then(updated => {
    if (updated) {
      showToast('Pobrano nowszy postęp z chmury.');
      render();
    }
  });
})();
