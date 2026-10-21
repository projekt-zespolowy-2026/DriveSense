# Wstępna analiza projektu: System Telemetrii i Diagnostyki Pojazdowej (IoT + AI)

---

## 1. Cel i zakres

System służy do monitorowania parametrów jazdy, diagnostyki usterek silnika (kody DTC) oraz oceny stanu technicznego pojazdu.

Urządzenie pokładowe oparte na ESP32 odczytuje parametry z magistrali pojazdu (OBD-II/CAN) i zapisuje je lokalnie na karcie micro-SD lub w pamięci wewnętrznej (architektura *Store & Forward*). W przypadku wykrycia błędu DTC zapala się fizyczna, czerwona dioda ostrzegawcza. Po zakończeniu trasy i połączeniu z siecią Wi-Fi (np. domową lub z telefonu) ESP32 przesyła zebrany pakiet danych na backend. Dane można też przenieść ręcznie na karcie SD lub pendrivie.

Aplikacja webowa udostępnia funkcje dla 3 ról użytkowników, a moduł AI analizuje przesłaną trasę, wyliczając wskaźnik kondycji pojazdu (*Health Score*) oraz wskazując potencjalne anomalie w pracy silnika.

**MVP:**

- **Moduł ESP32:** odczyt podstawowych parametrów silnika (prędkość, RPM, temperatura cieczy chłodzącej, obciążenie silnika / ciśnienie) z częstotliwością 1–2 Hz oraz sprawdzanie kodów błędów DTC.
- **Sygnalizacja sprzętowa:** czerwona dioda LED zapalająca się w momencie wystąpienia usterki DTC oraz dioda statusowa (stan zapisu / połączenie Wi-Fi).
- **Zapis i synchronizacja danych:** logowanie próbek na kartę micro-SD (lub do pamięci Flash) i automatyczne wysyłanie trasy przez HTTP POST po połączeniu z Wi-Fi.
- **Obsługa wcześniej zebranych logów:** możliwość wgrania gotowych plików z trasami (np. z pendrive'a lub karty SD) bezpośrednio w aplikacji lub odczytania ich przez ESP32, co pozwala na przetestowanie i pokazanie działania systemu na prawdziwych danych bez schodzenia do samochodu.
- **3 role użytkowników (RBAC):**
  - **Kierowca:** podgląd swoich aut, historia tras, ogólny stan pojazdu (Health Score) i ostrzeżenia.
  - **Mechanik / Serwisant:** szczegółowy wgląd w kody DTC, wykresy telemetryczne z przejazdów oraz podpowiedzi diagnostyczne.
  - **Administrator:** zarządzanie kontami użytkowników, przypisywanie urządzeń ESP32 do pojazdów.
- **Panel webowy:** czytelny interfejs z wykresami parametrów trasy, historią przejazdów i rejestrem usterek.
- **Moduł AI (analityka po trasie):** algorytm wyliczający wskaźnik kondycji auta (0–100%) oraz wykrywający anomalie w parametrach pracy silnika.

**Rozszerzenia:**

- Kasowanie kodów błędów DTC z poziomu panelu mechanika (polecenie zwrotne dla ESP32 przy kolejnej synchronizacji).
- Generowanie raportu PDF z podsumowaniem stanu pojazdu (np. przed zakupem lub przeglądem).
- Powiadomienia e-mail przy wykryciu poważnej usterki (np. przegrzewanie silnika).
- Obsługa logów z zewnętrznych programów diagnostycznych (np. import plików CSV z VCDS).

---

## 2. Wymagania niefunkcjonalne

- **Niezawodność transmisji (Store & Forward):** brak zależności od zasięgu komórkowego w trakcie jazdy. Dane są zapisywane lokalnie na karcie SD / w pamięci Flash i wysyłane dopiero po uzyskaniu połączenia Wi-Fi lub przenoszone fizycznie na nośniku.
- **Bezpieczeństwo pojazdu:** praca kontrolera CAN w trybie pasywnym (*Listen-Only*) lub wykonywanie wyłącznie standardowych zapytań diagnostycznych OBD-II (SAE J1979), co wyklucza zakłócenie pracy sterowników w samochodzie.
- **Bezpieczeństwo aplikacji:** autoryzacja urządzeń ESP32 za pomocą kluczy API (Device Tokens), kontrola dostępu oparta na rolach (RBAC) oraz szyfrowanie haseł i komunikacji (HTTPS).
- **Wydajność:** płynne rysowanie wykresów z tras (uproszczenie gęstych próbek na potrzeby interfejsu użytkownika) oraz przeliczanie modeli AI w tle bez blokowania API.
- **Prezentacja i testowanie:** możliwość pełnego pokazania działania systemu na podstawie wcześniej nagranych tras z pendrive'a lub karty SD, bez konieczności podłączania układu do auta na żywo.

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

Wspólny format danych między modułem ESP32 (oraz importerem plików z pendrive'a/SD) a backendem (`POST /api/trips`), co pozwala niezależnie rozwijać sprzęt, backend i frontend:

```json
{
  "device_id": "ESP32-DEV-01",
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

## 4. Tech stack

| Warstwa          | Wybór                                      | Uwagi                                                                                   |
| ---------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Frontend         | Vite + React + TypeScript, Tailwind CSS    | Responsywny interfejs z gotowymi komponentami shadcn/ui                                 |
| Stan i zapytania | TanStack Query                             | Pobieranie danych z API i zarządzanie stanem w przeglądarce                             |
| Wykresy          | Recharts / Chart.js                        | Interaktywne wykresy z trasy (obroty, prędkość, temperatura, obciążenie)                |
| Backend          | Python (FastAPI) lub Node.js (Express)     | FastAPI ułatwia bezpośrednie połączenie logiki API ze skryptami ML w jednym środowisku  |
| Baza danych      | PostgreSQL (lub SQLite na start)           | Relacyjna baza na użytkowników, trasy i punkty pomiarowe                                |
| AI / ML          | Python, scikit-learn, pandas, numpy        | Model anomalii (Isolation Forest) oraz wyliczanie wskaźnika kondycji (Health Score)     |
| Hardware         | ESP32 DevKit, transceiver CAN SN65HVD230   | C/C++ (PlatformIO / Arduino), obsługa CAN, moduł karty micro-SD / LittleFS, diody LED   |
| DevOps           | Docker Compose, GitHub Actions             | Konteneryzacja bazy i backendu do szybkiego postawienia projektu lokalnie               |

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

**Dane do trenowania i testów:** publiczne zbiory danych OBD-II (np. z Kaggle) oraz własne logi zebrane podczas wcześniejszych przejazdów samochodem i zapisane na karcie SD / pendrivie.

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
   - Zamiast podłączać układ do samochodu w trakcie prezentacji, wykorzystane zostaną wcześniej nagrane, prawdziwe logi z przejazdów zapisane na karcie micro-SD lub pendrivie.
   - Dane można wysłać z karty SD przez ESP32 po Wi-Fi lub wgrać bezpośrednio z pendrive'a do panelu webowego, żeby pokazać działanie wykresów, wykrywania błędów i analizy AI.

---

## 7. Ryzyka i sposoby radzenia sobie z nimi

| Ryzyko                                                      | Rozwiązanie                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Brak dostępu do auta podczas kodowania i prezentacji        | Korzystanie z wcześniej zebranych logów z prawdziwych przejazdów zapisanych na pendrivie lub karcie SD |
| Brak internetu w samochodzie podczas jazdy                  | Zapis lokalny (*Store & Forward*) na kartę SD / Flash i synchronizacja po połączeniu z Wi-Fi lub zrzut z nośnika |
| Różnice w obsłudze protokołów w różnych autach              | Wykorzystanie standardowego protokołu OBD-II (SAE J1979), który działa w większości aut po 2001 roku  |
| Zbyt skomplikowane modele AI do wdrożenia                   | Użycie lekkiego i sprawdzonego algorytmu *Isolation Forest* (scikit-learn) oraz prostego wzoru na *Health Score* |
| Ryzyko zakłócenia elektroniki samochodowej                  | Tryb pasywny CAN lub odpytywanie wyłącznie standardowych parametrów diagnostycznych z niską częstotliwością |

---

## 8. Podział ról w 3-osobowym zespole

- **Osoba 1 (Embedded & Hardware):**
  - Oprogramowanie ESP32 (C/C++) w ESP-IDF.
  - Obsługa magistrali CAN/OBD-II, zapis logów na kartę micro-SD / Flash oraz obsługa diod LED.
  - Konfiguracja Wi-Fi i wysyłanie zapisanych plików z trasami przez HTTP POST.
- **Osoba 2 (Backend, Baza Danych i Uprawnienia):**
  - Stworzenie REST API w FastAPI lub Node.js/Express.
  - Baza danych, logowanie i obsługa 3 ról użytkowników (Kierowca, Mechanik, Administrator).
  - Endpoint do odbierania tras (zarówno z ESP32, jak i wgrywanych z pliku z pendrive'a/SD) oraz konfiguracja Dockera.
- **Osoba 3 (Frontend & Moduł AI):**
  - Stworzenie panelu webowego w React/Vite z wykresami (Recharts) i widokami dla poszczególnych ról.
  - Napisanie skryptów analitycznych w Pythonie (wyliczanie *Vehicle Health Score* i detekcja anomalii *Isolation Forest*).
  - Wyświetlanie wyników analizy AI, kodów DTC i parametrów jazdy w aplikacji.
