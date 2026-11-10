# Wstępna analiza projektu: System Telemetrii i Diagnostyki Pojazdowej (IoT + AI)

## Plan i rozwój

Ten dokument opisuje **wizję i zakres** projektu. Aktualny plan faz, struktura monorepo i sposób uruchomienia środowiska są w [docs/PLAN.md](docs/PLAN.md). Zasady pracy w repozytorium (gałęzie, commity, PR): [CONTRIBUTING.md](CONTRIBUTING.md).

---

## 1. Cel i zakres

System służy do monitorowania parametrów jazdy, diagnostyki usterek silnika (kody DTC) oraz oceny stanu technicznego pojazdu.

Urządzenie pokładowe oparte na ESP32 odczytuje parametry z magistrali pojazdu (OBD-II/CAN) i zapisuje je lokalnie na karcie micro-SD lub w pamięci wewnętrznej (architektura _Store & Forward_). W przypadku wykrycia błędu DTC zapala się fizyczna, czerwona dioda ostrzegawcza. Po zakończeniu trasy i połączeniu z siecią Wi-Fi (np. domową lub z telefonu) ESP32 przesyła zebrany pakiet danych na backend. Dane z karty micro-SD można też zaimportować ręcznie w aplikacji bezpośrednio z pliku.

Aplikacja webowa udostępnia funkcje dla 3 ról użytkowników, a moduł AI analizuje przesłaną trasę, wyliczając wskaźnik kondycji pojazdu (_Health Score_) oraz wskazując potencjalne anomalie w pracy silnika.

**MVP:**

- **Moduł ESP32:** odczyt podstawowych parametrów silnika (prędkość, RPM, temperatura cieczy chłodzącej, obciążenie silnika / ciśnienie) z częstotliwością 1–2 Hz oraz sprawdzanie kodów błędów DTC.
- **Sygnalizacja sprzętowa:** czerwona dioda LED zapalająca się w momencie wystąpienia usterki DTC oraz dioda statusowa (stan zapisu / połączenie Wi-Fi).
- **Zapis i synchronizacja danych:** logowanie próbek na kartę micro-SD (lub do pamięci Flash) i automatyczne wysyłanie trasy przez HTTP POST po połączeniu z Wi-Fi.
- **Obsługa wcześniej zebranych logów:** możliwość wgrania gotowych plików z trasami (JSON/CSV z dysku) bezpośrednio w aplikacji webowej lub odtworzenia ich z karty micro-SD przez ESP32, co pozwala na przetestowanie i demonstrację działania systemu na prawdziwych danych bez schodzenia do samochodu.
- **3 role użytkowników (prosty RBAC oparty na widokach):**
  - **Kierowca:** podgląd swoich aut, historia tras, ogólny stan pojazdu (Health Score) i ostrzeżenia.
  - **Mechanik / Serwisant:** rozszerzony widok o szczegółowe kody DTC, wykresy telemetryczne z przejazdów oraz podpowiedzi diagnostyczne.
  - **Administrator:** prosty panel zarządzania kontami użytkowników i przypisywania urządzeń ESP32 do pojazdów.
- **Panel webowy:** czytelny interfejs z wykresami parametrów trasy, historią przejazdów i rejestrem usterek.
- **Moduł AI (analityka po trasie):** algorytm wyliczający wskaźnik kondycji auta (0–100%) oraz wykrywający anomalie w parametrach pracy silnika.

**Rozszerzenia:**

- Kasowanie kodów błędów DTC z poziomu panelu mechanika (polecenie zwrotne dla ESP32 przy kolejnej synchronizacji).
- Automatyczna identyfikacja pojazdu po VIN: jednorazowy odczyt numeru VIN z magistrali CAN/OBD (Mode 09 PID 02) przy włączeniu zapłonu i automatyczne rozpoznawanie marki/modelu na backendzie.
- Generowanie raportu PDF z podsumowaniem stanu pojazdu (np. przed zakupem lub przeglądem).
- Powiadomienia e-mail przy wykryciu poważnej usterki (np. przegrzewanie silnika).
- Obsługa logów z zewnętrznych programów diagnostycznych (np. import plików CSV z VCDS).

---

## 2. Wymagania niefunkcjonalne

- **Niezawodność transmisji (Store & Forward):** brak zależności od zasięgu komórkowego w trakcie jazdy. Dane są zapisywane lokalnie na karcie micro-SD / w pamięci Flash i wysyłane dopiero po uzyskaniu połączenia Wi-Fi lub importowane ręcznie z pliku.
- **Bezpieczeństwo pojazdu:** praca kontrolera CAN w trybie pasywnym (_Listen-Only_) lub wykonywanie wyłącznie standardowych zapytań diagnostycznych OBD-II (SAE J1979), co wyklucza zakłócenie pracy sterowników w samochodzie.
- **Bezpieczeństwo aplikacji:** autoryzacja urządzeń ESP32 za pomocą kluczy API (Device Tokens), kontrola dostępu oparta na rolach (prosty RBAC w JWT) oraz szyfrowanie haseł i komunikacji (HTTPS).
- **Wydajność:** płynne rysowanie wykresów z tras w panelu webowym oraz przeliczanie analizy AI w tle bez blokowania API.
- **Prezentacja i testowanie:** możliwość pełnego pokazania działania systemu na podstawie wcześniej nagranych tras z pliku lub karty micro-SD, bez konieczności podłączania układu do auta na żywo.

---

## 3. Architektura

```text
[ Samochód (OBD-II / CAN) ]
  └── ESP32 + Transceiver CAN + Czytnik micro-SD + Diody LED
        │
        ├── [W trakcie jazdy]: Zapis próbek na kartę SD / Flash + czerwona LED przy błędzie DTC
        │
        └── [Po złapaniu Wi-Fi / Zrzut z nośnika]: Przesłanie logów -> HTTP POST /api/trips (JSON)
                     │
                     ▼
             [ REST API Backend ] (FastAPI lub Node.js)
                     │
                     ├── Baza Danych (PostgreSQL / SQLite)
                     │     └── Profile, trasy, punkty telemetrii, kody DTC, alerty
                     │
                     ├── Serwis Analityczny / AI (Python: scikit-learn)
                     │     └── Kalkulacja Vehicle Health Score i detekcja anomalii
                     │
                     ▼
             [ Panel Webowy (Vite + React) ]
                     ├── Widok Kierowcy (stan auta, trasy, proste ostrzeżenia)
                     ├── Widok Mechanika (kody DTC, wykresy PID, diagnoza AI)
                     └── Widok Administratora (użytkownicy, flota, urządzenia)
```

**Główne encje:** User, Role (Kierowca / Mechanik / Admin), Vehicle, Device (ESP32), TripSession, TelemetrySample, DiagnosticTroubleCode (DTC), HealthReport.

### Kontrakt wymiany danych (przykładowy ładunek JSON)

Wspólny format danych między modułem ESP32 (oraz importerem plików z karty SD / dysku) a backendem (`POST /api/trips`), co pozwala niezależnie rozwijać sprzęt, backend i frontend:

```json
{
  "device_id": "ESP32",
  "vin": "WVGZZZ1TZ6WXXXXXX",
  "start_time": "2026-10-20T10:00:00Z",
  "end_time": "2026-10-20T10:25:00Z",
  "dtc_codes": ["P0115"],
  "telemetry": [
    { "t": 0, "rpm": 850, "speed": 0, "coolant_temp": 45, "load": 20 },
    { "t": 1, "rpm": 1200, "speed": 15, "coolant_temp": 46, "load": 40 },
    { "t": 2, "rpm": 2100, "speed": 35, "coolant_temp": 50, "load": 65 }
  ]
}
```

---

_Pole_ `"vin"` _jest opcjonalne (pozwala backendowi na automatyczne przypisanie trasy do auta lub utworzenie profilu)._

---

## 4. Tech stack

| Warstwa          | Wybór                                    | Uwagi                                                                                                                          |
| ---------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Frontend         | Vite + React + TypeScript, Tailwind CSS  | Responsywny interfejs z gotowymi komponentami shadcn/ui                                                                        |
| Stan i zapytania | TanStack Query                           | Pobieranie danych z API i zarządzanie stanem w przeglądarce                                                                    |
| Wykresy          | Recharts / Chart.js                      | Interaktywne wykresy z trasy (obroty, prędkość, temperatura, obciążenie)                                                       |
| Backend          | Python (FastAPI) lub Node.js (Express)   | FastAPI ułatwia bezpośrednie połączenie logiki API ze skryptami ML w jednym środowisku                                         |
| Baza danych      | PostgreSQL (lub SQLite na start)         | Relacyjna baza na użytkowników, trasy i punkty pomiarowe (SQLite do szybkiego startu lokalnie, PostgreSQL w Dockerze docelowo) |
| AI / ML          | Python, scikit-learn, pandas, numpy      | Model anomalii (Isolation Forest) oraz wyliczanie wskaźnika kondycji (Health Score)                                            |
| Hardware         | ESP32 DevKit, transceiver CAN SN65HVD230 | C/C++ (PlatformIO / Arduino), obsługa CAN, moduł karty micro-SD / LittleFS, diody LED                                          |
| DevOps           | Docker Compose, GitHub Actions           | Konteneryzacja bazy i backendu do szybkiego postawienia projektu lokalnie                                                      |

---

## 5. Moduł AI i Analityka Danych

Moduł AI uruchamia się po odebraniu nowego logu z trasy i wykonuje trzy zadania:

1. **Wskaźnik kondycji pojazdu (Vehicle Health Score 0–100%):**
   - Ogólna ocena pracy silnika na danej trasie wyliczana na podstawie: obecności kodów DTC, czasu pracy silnika w nieodpowiednich temperaturach (niedogrzanie lub przegrzanie) oraz liczby próbek wykraczających poza normy.
2. **Wykrywanie anomalii w parametrach pracy silnika (Isolation Forest):**
   - Model analizuje zależności między parametrami (np. obroty RPM i obciążenie silnika względem ciśnienia w dolocie czy temperatury).
   - Wykrywa nietypowe zachowania (np. brak odpowiedniego ciśnienia pod dużym obciążeniem, co może wskazywać na nieszczelność dolotu).
3. **Tłumaczenie kodów błędów DTC:**
   - Przekładanie surowych kodów (np. `P0115`, `P0299`) na zrozumiałe dla kierowcy opisy, informację o tym, jak pilna jest naprawa, oraz wskazówki dla mechanika, co warto sprawdzić w pierwszej kolejności.

**Dane do trenowania i testów:** publiczne zbiory danych OBD-II (np. z Kaggle) oraz własne logi zebrane podczas wcześniejszych przejazdów samochodem i zapisane na karcie micro-SD.

---

## 6. Moduł sprzętowy (ESP32 + CAN)

Warstwa sprzętowa składa się z prostych i sprawdzonych elementów:

1. **Rejestrator OBD-II / CAN (ESP32):**
   - Układ wpinany w złącze OBD-II przez transceiver CAN SN65HVD230 (3.3V).
   - Zbieranie standardowych parametrów PID z częstotliwością 1–2 Hz i zapisywanie ich w plikach na karcie micro-SD (lub w pamięci Flash).
   - Odczyt aktywnych kodów błędów DTC ze sterownika silnika (tryb Mode 03).
2. **Sygnalizacja świetlna (Diody LED):**
   - **Czerwona LED (Alert DTC):** zapala się, gdy układ odczyta aktywny błąd ze sterownika silnika.
   - **Niebieska/Zielona LED (Status):** mruga podczas zapisu trasy na kartę i świeci ciągle podczas przesyłania danych po Wi-Fi.
3. **Odtwarzanie zebranych logów (na potrzeby prezentacji):**
   - Zamiast podłączać układ do samochodu w trakcie prezentacji, wykorzystane zostaną wcześniej nagrane, prawdziwe logi z przejazdów zapisane na karcie micro-SD.
   - Dane można wysłać z karty micro-SD przez ESP32 po Wi-Fi lub wgrać bezpośrednio z pliku na dysku do panelu webowego, żeby pokazać działanie wykresów, wykrywania błędów i analizy AI.

---

## 7. Ryzyka i sposoby radzenia sobie z nimi

| Ryzyko                                               | Rozwiązanie                                                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Brak dostępu do auta podczas kodowania i prezentacji | Korzystanie z wcześniej zebranych logów z prawdziwych przejazdów (z karty micro-SD lub pliku w aplikacji)             |
| Brak internetu w samochodzie podczas jazdy           | Zapis lokalny (_Store & Forward_) na kartę micro-SD / Flash i synchronizacja po połączeniu z Wi-Fi lub import z pliku |
| Różnice w obsłudze protokołów w różnych autach       | Wykorzystanie standardowego protokołu OBD-II (SAE J1979), który działa w większości aut po 2001 roku                  |
| Zbyt skomplikowane modele AI do wdrożenia            | Użycie lekkiego i sprawdzonego algorytmu _Isolation Forest_ (scikit-learn) oraz prostego wzoru na _Health Score_      |
| Ryzyko zakłócenia elektroniki samochodowej           | Tryb pasywny CAN lub odpytywanie wyłącznie standardowych parametrów diagnostycznych z niską częstotliwością           |

---

## 8. Podział ról w 3-osobowym zespole

- **Osoba 1 (Embedded & Hardware – ESP32):**
  - Oprogramowanie ESP32 (C/C++ w PlatformIO lub ESP-IDF).
  - Obsługa magistrali CAN/OBD-II, zapis logów na kartę micro-SD / Flash oraz obsługa diod LED.
  - Konfiguracja Wi-Fi i automatyczne wysyłanie zapisanych pakietów przez HTTP POST na backend.
- **Osoba 2 (Frontend & UI/UX):**
  - Stworzenie panelu webowego w React/Vite (TypeScript, Tailwind CSS, shadcn/ui).
  - Interaktywne wykresy parametrów jazdy (Recharts) i widoki dostosowane do 3 ról (Kierowca, Mechanik, Admin).
  - Importer plików z logami (drag & drop JSON/CSV) do testowania bez fizycznego ESP32.
- **Osoba 3 (Backend, Baza Danych i Moduł AI):**
  - Stworzenie REST API w Pythonie (FastAPI) z bazą danych (SQLite / PostgreSQL) i autoryzacją JWT.
  - Endpoint do odbierania tras (`POST /api/trips`) i zapisywania telemetrii oraz konfiguracja Dockera.
  - Skrypty analityczne i AI w Pythonie: wyliczanie _Vehicle Health Score_, model detekcji anomalii (_Isolation Forest_) oraz interpretacja kodów DTC.
