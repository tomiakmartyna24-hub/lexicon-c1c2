# Lexicon C1/C2 — Jak uruchomić i zsynchronizować na 2 laptopach

## 1. Jak otworzyć od razu (lokalnie)
Kliknij dwukrotnie plik `index.html` w folderze `app/`. Aplikacja działa od razu w przeglądarce (Chrome / Safari / Edge) bez żadnej instalacji.

---

## 2. Jak udostępnić sobie na laptopa w pracy (darmowy link w 2 minuty)

Masz dwie równie proste, darmowe opcje:

### Opcja 1: Netlify Drop (najszybsza — 30 sekund, bez GitHuba)
1. Wejdź na [app.netlify.com/drop](https://app.netlify.com/drop) (załóż darmowe konto, żeby strona nie wygasła po 24h).
2. Przeciągnij cały folder `app/` w okno przeglądarki.
3. Dostaniesz własny link typu `https://twoja-nazwa.netlify.app` — zapisz go w zakładkach w domu, w pracy i na telefonie.

### Opcja 2: GitHub Pages (świetna, jeśli planujesz dodawać kolejne rozdziały)
1. Załóż darmowe repozytorium na GitHubie (np. `lexicon-c1c2`).
2. Wrzuć zawartość folderu `app/` (pliki `index.html`, `styles.css`, foldery `data/` i `js/`).
3. W **Settings → Pages → Source** wybierz `Deploy from a branch` (`main` / `root`).
4. Po minucie aplikacja będzie dostępna pod adresem `https://twoj-login.github.io/lexicon-c1c2/`.

---

## 3. Jak synchronizować postęp między pracą a domem?

Kliknij przycisk **Sync** w prawym górnym rogu aplikacji:

* **Auto-sync w chmurze (GitHub Gist — polecam!):**
  1. Na GitHubie wejdź w **Settings → Developer settings → Personal access tokens → Tokens (classic)** → *Generate new token*.
  2. Zaznacz **tylko jedno uprawnienie: `gist`** i wygeneruj token (`ghp_...`).
  3. W aplikacji kliknij **Sync → Auto-sync (GitHub Gist)**, wklej token (pole *ID Gista* zostaw puste) i kliknij **Połącz i synchronizuj**.
  4. Aplikacja wyświetli wygenerowane **ID Gista** — na drugim laptopie wklej ten sam token i to samo ID Gista. Od tej pory postęp zapisuje się i pobiera automatycznie!
* **Szybki kod (zero konfiguracji):**
  Kliknij **Sync → Szybki kod (1 klik)** → *Kopiuj mój kod postępu*, wyślij sobie (np. na Slacka / maila) i wklej na drugim laptopie.

---

## 4. Jak dodać Rozdział 3 (i kolejne)?
1. Zrób zdjęcia kolejnych stron książki i wrzuć je do folderu `materiały z książki/3 - nazwa/`.
2. Napisz mi w czacie: **„Dodaj rozdział 3 do aplikacji”**.
3. Przerobię zdjęcia na gotowe mikro-lekcje od 0 + interaktywne historie i dopiszę je do `app/data/chapter3.js`!
