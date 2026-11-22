# Contributing

Krótki przewodnik po pracy w projekcie. Szczegóły znajdziesz w `docs/PLAN.md` (Workflow GitHub §4, Workflow Jira §5, Definition of Done §8).

## Zanim zaczniesz

```bash
git clone https://github.com/projekt-zespolowy-2026/projekt-zespolowy.git
cd projekt-zespolowy
```

Jeśli masz skonfigurowany klucz SSH, możesz użyć adresu `git@github.com:projekt-zespolowy-2026/projekt-zespolowy.git`.

Potrzebujesz:

- Docker + Docker Compose,
- Python 3.12 (opcjonalnie, poza kontenerem),
- Node.js 20+ (frontend),
- dostępu do repozytorium GitHub i projektu `PZ` w Jirze.

Przeczytaj `README.md` i `docs/PLAN.md`, zanim podejmiesz pierwsze zadanie.

## Jira — organizacja pracy

Statusy: `Do zrobienia → W toku → W trakcie weryfikacji → Gotowe → Wdrożone`.

Przed rozpoczęciem pracy:

1. Sprawdź tablicę i wyszukaj istniejący ticket po słowach kluczowych.
2. Przeczytaj opis, zakres i kryteria akceptacji.
3. Przypisz siebie do ticketu i przenieś go do `W toku`.
4. Dopiero potem utwórz gałąź.

Zasady:

- Maksymalnie **2 zadania `W toku` na osobę**.
- Jedna gałąź = jeden ticket = jeden PR.
- Zmiana zakresu → nowy ticket, nie rozszerzaj istniejącego.
- Blokada → labelka `blocked` i komentarz z powodem.
- Labelki: `area-*`, `phase-*`, `plan-md`; kanoniczny zestaw GitHub: `.github/labels.yml`.
- `W toku` przy starcie, `W trakcie weryfikacji` po otwarciu PR, `Gotowe` po merge, `Wdrożone` po wdrożeniu.
- Definition of Done: `docs/PLAN.md` §8.

### Jak nie duplikować pracy

- Przed startem sprawdź tablicę i wyszukaj ticket po tytule, opisie i labelce `area-*`.
- Sprawdź, czy ktoś jest już przypisany i czy ticket nie jest `W toku`.
- Jeśli ticketu nie ma, utwórz go w Jirze, opisz zakres i dodaj labelki `area-*` oraz `phase-*`.
- Jeśli widzisz podobne zadanie, skomentuj je i ustal zakres zamiast tworzyć drugie.
- Nowy, niezwiązany zakres zawsze dostaje osobny ticket.

## GitHub — gałąź, commit, PR

### Gałąź

Zawsze zaczynaj od aktualnego `main`:

```bash
git switch main
git pull origin main
git switch -c feat/42-trip-ingest
```

Wzór: `feat/<numer>-<krótki-slug>`, gdzie `<numer>` to numer ticketu `PZ` bez prefiksu. Przykład: `feat/42-trip-ingest`.

### Commit

Używaj Conventional Commits i dodawaj klucz ticketu:

```bash
git add .
git commit -m "feat(api): add trip ingest (PZ-42)"
git push -u origin feat/42-trip-ingest
```

Przykłady:

```text
feat(api): add trip ingest (PZ-42)
fix(frontend): handle empty telemetry (PZ-57)
docs(contract): add health report schema (PZ-63)
chore(infra): add postgres healthcheck (PZ-71)
```

Dodawaj tylko pliki związane z ticketem. Nie commituj `.env` ani sekretów.

### Pull request

- Tytuł: `[PZ-42] Krótki opis`.
- Opis: link do ticketu, zakres, sposób testowania, ryzyka i screenshot dla zmian UI.
- Wymagane: 1 approval, zielone checki i brak konfliktów.
- Zmiany w `docs/api`, `compose.yaml` lub `.github/` wymagają review z drugiego obszaru.

### Etykiety GitHub

Kanoniczny zestaw etykiet GitHub znajduje się w `.github/labels.yml` i musi być
zgodny z Jirą (`docs/PLAN.md` §5). Etykiety GitHub dotyczą issues i PR w
repozytorium; nie synchronizują się automatycznie z Jirą.

Po zmianie manifestu zsynchronizuj etykiety (wymaga tokenu z `Issues: write`):

```bash
python3 -m pip install -r scripts/requirements.txt
export GITHUB_TOKEN=...
python3 scripts/sync_github_labels.py --apply --repo projekt-zespolowy-2026/projekt-zespolowy
python3 scripts/sync_github_labels.py --check --repo projekt-zespolowy-2026/projekt-zespolowy
```

Etykiety dodawaj do issues/PR w panelu po prawej stronie albo przez `gh`:

```bash
gh issue edit 42 --add-label area-backend --add-label phase-2
gh pr edit 17 --add-label area-infra,phase-1
```

Filtruj po etykietach w wyszukiwarce GitHuba: `label:area-backend`,
`label:blocked`, `label:area-frontend label:phase-3`.

### Review i approval

1. Autor przypisuje recenzenta w PR.
2. Recenzent otwiera **Files changed → Review changes → Approve**.
3. Autor poprawia uwagi i pushuje zmiany do tej samej gałęzi.
4. Nie zatwierdzaj własnego PR.

### Aktualizacja gałęzi

Jeśli PR jest za `main`, użyj przycisku **Update branch** na GitHubie albo lokalnie:

```bash
git fetch origin
git merge origin/main
git push
```

Rozwiąż konflikty lokalnie przed merge.

### Squash and merge

1. Poczekaj na approval i zielone checki.
2. Na stronie PR wybierz **Merge pull request → Squash and merge**.
3. Ustaw commit message, np. `[PZ-42] Add trip ingest`.
4. Kliknij **Confirm squash and merge**, a następnie **Delete branch**.
5. Lokalnie posprzątaj:

```bash
git switch main
git pull origin main
git branch -d feat/42-trip-ingest
```

Po merge przenieś ticket do `Gotowe`. Jeśli integracja Jira–GitHub zamknie go automatycznie, tylko sprawdź status.

## Zasady

- Nie pushuj bezpośrednio do `main`.
- Nie commituj `.env` ani sekretów.
- Nie zmieniaj fixture'ów `data/trips` bez ticketu.
- Nie zaczynaj pracy bez ticketu.
- Jedna gałąź = jeden ticket = jeden PR.

## Szybka checklista

- [ ] ticket przypisany i `W toku`
- [ ] gałąź `feat/<nr>-<slug>` od aktualnego `main`
- [ ] commit z kluczem `PZ-...`
- [ ] PR z tytułem `[PZ-...]`
- [ ] checki zielone i 1 approval
- [ ] squash and merge
- [ ] gałąź usunięta, ticket `Gotowe`
