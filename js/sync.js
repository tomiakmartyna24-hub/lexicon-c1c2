// Two-Laptop Sync Manager: GitHub Gist auto-sync + 1-click progress code + JSON file
(function () {
  const CONFIG_KEY = 'lexicon_sync_config_v1';
  const GIST_FILENAME = 'lexicon-c1c2-progress.json';
  let pushTimer = null;

  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      return raw ? JSON.parse(raw) : { token: '', gistId: '', lastSyncAt: null };
    } catch {
      return { token: '', gistId: '', lastSyncAt: null };
    }
  }

  function saveConfig(cfg) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    updateSyncIndicator();
  }

  function isConnected() {
    const cfg = loadConfig();
    return Boolean(cfg.token && cfg.gistId);
  }

  function updateSyncIndicator(statusText) {
    const dot = document.getElementById('sync-status-dot');
    const label = document.getElementById('sync-status-label');
    if (!dot || !label) return;
    if (isConnected()) {
      dot.classList.add('connected');
      label.textContent = statusText || 'Chmura OK';
    } else {
      dot.classList.remove('connected');
      label.textContent = statusText || 'Sync';
    }
  }

  // UTF-8 safe Base64 helpers for 1-click progress code
  function encodeProgressCode(stateObj) {
    const json = JSON.stringify(stateObj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return 'LEX1:' + btoa(bin);
  }

  function decodeProgressCode(codeStr) {
    const cleaned = (codeStr || '').trim();
    if (!cleaned.startsWith('LEX1:')) {
      throw new Error('Nieprawidłowy format kodu (powinien zaczynać się od LEX1:).');
    }
    const bin = atob(cleaned.slice(5));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !parsed.words) {
      throw new Error('Kod nie zawiera poprawnych danych postępu.');
    }
    return parsed;
  }

  async function pushToGist(stateObj, explicitToken, explicitGistId) {
    const cfg = loadConfig();
    const token = (explicitToken ?? cfg.token).trim();
    const gistId = (explicitGistId ?? cfg.gistId).trim();
    if (!token) throw new Error('Wklej GitHub Personal Access Token.');

    const payload = {
      description: 'Lexicon C1/C2 — postęp nauki angielskiego (auto-sync)',
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(stateObj, null, 2)
        }
      }
    };

    const url = gistId
      ? `https://api.github.com/gists/${encodeURIComponent(gistId)}`
      : 'https://api.github.com/gists';

    const res = await fetch(url, {
      method: gistId ? 'PATCH' : 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Błąd GitHub API (${res.status}): sprawdź token (scope: gist) lub ID Gista. ${errText.slice(0, 120)}`);
    }

    const data = await res.json();
    saveConfig({ token, gistId: data.id, lastSyncAt: Date.now() });
    return data.id;
  }

  async function pullFromGist(explicitToken, explicitGistId) {
    const cfg = loadConfig();
    const token = (explicitToken ?? cfg.token).trim();
    const gistId = (explicitGistId ?? cfg.gistId).trim();
    if (!token || !gistId) throw new Error('Podaj token i ID Gista, aby pobrać dane.');

    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json'
      }
    });

    if (!res.ok) {
      throw new Error(`Nie udało się pobrać Gista (${res.status}). Sprawdź token i ID.`);
    }

    const data = await res.json();
    const file = data.files?.[GIST_FILENAME];
    if (!file || !file.content) {
      throw new Error('W tym Giście nie znaleziono pliku z postępem.');
    }

    const remoteState = JSON.parse(file.content);
    saveConfig({ token, gistId, lastSyncAt: Date.now() });
    return remoteState;
  }

  function scheduleAutoPush(stateObj) {
    if (!isConnected()) return;
    if (pushTimer) clearTimeout(pushTimer);
    updateSyncIndicator('Zapisuję…');
    pushTimer = setTimeout(async () => {
      try {
        await pushToGist(stateObj);
        updateSyncIndicator('Chmura OK');
      } catch (e) {
        console.warn('Auto-sync error:', e);
        updateSyncIndicator('Błąd sync');
      }
    }, 1200);
  }

  async function syncOnStartup() {
    updateSyncIndicator();
    if (!isConnected()) return false;
    try {
      const remote = await pullFromGist();
      const local = window.SRS.getState();
      if ((remote.updatedAt || 0) > (local.updatedAt || 0)) {
        window.SRS.replaceState(remote, true);
        return true;
      }
    } catch (e) {
      console.warn('Startup sync skipped:', e.message);
    }
    return false;
  }

  function disconnect() {
    saveConfig({ token: '', gistId: '', lastSyncAt: null });
  }

  window.SyncManager = {
    loadConfig,
    saveConfig,
    isConnected,
    updateSyncIndicator,
    encodeProgressCode,
    decodeProgressCode,
    pushToGist,
    pullFromGist,
    scheduleAutoPush,
    syncOnStartup,
    disconnect
  };
})();
