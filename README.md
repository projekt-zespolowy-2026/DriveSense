# Wstępna analiza projektu: System Telemetrii i Diagnostyki Pojazdowej (IoT + AI)

## 1. Cel i zakres

System monitorowania parametrów jazdy, diagnostyki usterek silnika (kody DTC) oraz automatycznej oceny stanu technicznego pojazdu.

Urządzenie pokładowe oparte na **ESP32** odczytuje parametry z magistrali pojazdu (OBD-II/CAN) i rejestruje je lokalnie w pamięci urządzenia (architektura *Store & Forward*). W przypadku wykrycia błędu DTC zapala się fizyczna, czerwona dioda ostrzegawcza. Po zakończeniu trasy i wykryciu sieci Wi-Fi (np. domowej lub hotspotu) ESP32 automatycznie przesyła zebrany pakiet danych na backend.

Aplikacja webowa udostępnia funkcjonalności dla 3 różnych ról użytkowników, a zintegrowany moduł AI analizuje przesłaną trasę, generując syntetyczny wskaźnik kondycji pojazdu (*Health Score*) oraz raport potencjalnych anomalii.

### MVP:
* **Moduł ESP32:** Odczyt podstawowych parametrów silnika (prędkość, RPM, temperatura cieczy chłodzącej, obciążenie silnika / ciśnienie) z częstotliwością 1–2 Hz oraz sprawdzanie obecności kodów błędów DTC.
* **Sygnalizacja sprzętowa:** Czerwona dioda LED zapalająca się na płytce w momencie wystąpienia usterki DTC; dioda statusowa (stan zapisu / synchronizacja Wi-Fi).
* **Tryb symulatora na biurko:** Wbudowany tryb demonstracyjny w ESP32 pozwalający na odtworzenie trasy i wstrzyknięcie błędu przyciskiem bez konieczności schodzenia do samochodu.
* **Buforowanie i synchronizacja:** Zapis próbek do pamięci Flash (LittleFS/SPIFFS) i automatyczny zrzut trasy przez `HTTP POST` po połączeniu z Wi-Fi.
* **3 role użytkowników (RBAC):**
  * **Kierowca:** Podgląd swoich aut, historia tras, ogólny stan zdrowia pojazdu (*Health Score*) i ostrzeżenia.
  * **Mechanik / Serwisant:** Szczegółowy wgląd w kody DTC, wykresy telemetryczne z zarejestrowanych przejazdów oraz podpowiedzi diagnostyczne AI.
  * **Administrator:** Zarządzanie kontami użytkowników, przypisywanie urządzeń ESP32 do pojazdów.
* **Panel webowy:** Responsywny interfejs z wykresami parametrów trasy, historią przejazdów i rejestrem usterek.
* **Moduł AI (analityka po trasie):** Algorytm wyliczający wskaźnik zdrowia auta (0–100%) oraz wykrywający anomalie parametrów pracy silnika.

### Rozszerzenia:
* Kasowanie kodów błędów DTC z poziomu panelu mechanika (polecenie zwrotne dla ESP32).
* Generowanie raportu PDF z podsumowaniem stanu pojazdu (np. przed zakupem lub przeglądem).
* Zapis logów na zewnętrzną kartę micro-SD dla wielogodzinnych tras.
* Powiadomienia e-mail przy wykryciu usterki zagrażającej bezpieczeństwu (np. przegrzewanie silnika).
* Ręczny import plików z logami CSV (np. z programów VCDS / scan-tool) jako alternatywa dla sprzętu.

---

## 2. Wymagania niefunkcjonalne

* **Niezawodność transmisji (Store & Forward):** Brak zależności od ciągłego zasięgu komórkowego w trakcie jazdy. Dane są w 100% bezpieczne w pamięci nieulotnej ESP32 i wysyłane dopiero po uzyskaniu stabilnego połączenia Wi-Fi.
* **Bezpieczeństwo pojazdu:** Praca kontrolera CAN w trybie pasywnym (*Listen-Only*) lub wykonywanie wyłącznie bezpiecznych, standardowych zapytań diagnostycznych OBD-II (SAE J1979), uniemożliwiających zakłócenie pracy sterowników w samochodzie.
* **Bezpieczeństwo aplikacji:** Autoryzacja urządzeń ESP32 za pomocą unikalnych kluczy API (*Device Tokens*), kontrola dostępu oparta na 3 rolach (RBAC) oraz szyfrowanie haseł i komunikacji (HTTPS).
* **Wydajność:** Szybkie renderowanie wykresów z tras (*downsampling* gęstych próbek na potrzeby interfejsu użytkownika), asynchroniczne przeliczanie modeli AI w tle bez blokowania API.
* **Jakość i prezentacja:** Pełna możliwość demonstracji projektu na biurku za pomocą symulatora sprzętowego bez podłączania do prawdziwego samochodu.

---

## 3. Architektura

```text
[ Samochód / Symulator biurkowy ]
  └── ESP32 + Transceiver CAN + Diody LED
        ├── [W trakcie jazdy]: Zapis próbek do Flash (LittleFS/SPIFFS)
        └── [Po złapaniu Wi-Fi]: Pojedynczy HTTP POST /api/trips
              ↓
[ REST API Backend ] (FastAPI lub Node.js)
  ├── Baza Danych (PostgreSQL / SQLite)
  │     └── Profile, trasy, punkty telemetryczne, kody DTC
  └── Serwis Analityczny / AI (Python)
        └── Kalkulacja Vehicle Health Score & Wykrywanie anomalii
              ↓
[ Panel Webowy ] (Vite + React)
  ├── Widok Kierowcy (stan auta, trasy, ostrzeżenia)
  ├── Widok Mechanika (kody DTC, wykresy, podpowiedzi AI)
  └── Widok Administratora (użytkownicy, przypisywanie urządzeń)
```

**Główne encje:** `User`, `Role` (Kierowca / Mechanik / Admin), `Vehicle`, `Device` (ESP32), `TripSession`, `TelemetrySample`, `DiagnosticTroubleCode` (DTC), `HealthReport`.

### Kontrakt wymiany danych (przykładowy ładunek JSON)

Pojedynczy punkt styku między modułem ESP32 a backendem (`POST /api/trips`), umożliwiający w pełni niezależny rozwój warstwy sprzętowej, backendowej i webowej od pierwszego dnia:

```json
{
  "device_id": "ESP32-DEV-01",
  "start_time": "2026-10-20T10:00:00Z",
  "end_time": "2026-10-20T10:25:00Z",
  "dtc_codes": ["P0115"],
  "telemetry": [
    { "t": 0, "rpm": 850, "speed": 0, "coolant_temp": 45 },
    { "t": 1, "rpm": 1200, "speed": 15, "coolant_temp": 48 },
    { "t": 2, "rpm": 2100, "speed": 35, "coolant_temp": 52 }
  ]
}
```

---

## 4. Tech stack

| Warstwa | Wybór | Uwagi |
| :--- | :--- | :--- |
| **Frontend** | Vite + React + TypeScript, Tailwind CSS | Nowoczesny, responsywny interfejs z komponentami `shadcn/ui` |
| **Stan i zapytania** | TanStack Query | Płynne pobieranie danych i cache'owanie w przeglądarce |
| **Wykresy** | Recharts / Chart.js | Interaktywne wykresy z trasy (obroty, prędkość, temperatura, doładowanie) |
| **Backend** | Python (FastAPI) lub Node.js (Express) | FastAPI umożliwia bezpośrednie łączenie logiki API z modelami ML w jednym środowisku |
| **Baza danych** | PostgreSQL (lub SQLite na start) | Relacyjna baza na użytkowników, trasy i punkty pomiarowe |
| **AI/ML** | Python, scikit-learn, pandas, numpy | Model anomalii (*Isolation Forest*) oraz algorytm punktacji kondycji (*Health Score*) |
| **Hardware** | ESP32 DevKit, transceiver CAN SN65HVD230 | C/C++ (PlatformIO / Arduino), biblioteka TWAI/CAN, pamięć LittleFS, diody LED |
| **DevOps** | Docker Compose, GitHub Actions | Konteneryzacja bazy i backendu do łatwego uruchomienia na maszynie deweloperskiej |

---

## 5. Moduł AI i Analityka Danych

Moduł AI jest uruchamiany asynchronicznie po otrzymaniu nowego logu z trasy. Zamiast skomplikowanych i niestabilnych modeli czasu rzeczywistego, realizuje precyzyjne zadania podsumowujące:

1. **Wskaźnik zdrowia pojazdu (Vehicle Health Score 0–100%):**
   * Syntetyczna ocena jakości pracy silnika na danej trasie bazująca na: obecności kodów DTC, czasie pracy silnika w nieoptymalnych temperaturach (niedogrzanie / przegrzanie) oraz odsetku próbek wykraczających poza normy.
2. **Wykrywanie anomalii w parametrach pracy silnika (Isolation Forest):**
   * Model uczy się typowych korelacji parametrów (np. relacja obrotów RPM i obciążenia silnika do ciśnienia doładowania / przepływu powietrza).
   * Wykrywa odchylenia od normy (np. spadek ciśnienia doładowania pod dużym obciążeniem sugerujący nieszczelność dolotu lub problem z zaworem regulacyjnym).
3. **Interpretator kodów błędów DTC:**
   * Mapowanie suchych kodów (np. `P0115`, `P0299`) na czytelne dla kierowcy wyjaśnienia, stopień pilności naprawy oraz rekomendowane kroki weryfikacyjne dla mechanika.

**Dane do trenowania:** publiczne zbiory OBD-II (np. Kaggle OBD-II dataset), własne logi z przejazdów autem oraz syntetyczne trasy wygenerowane z poziomu symulatora.

---

## 6. Moduł sprzętowy (ESP32 + CAN)

Konstrukcja warstwy fizycznej została zoptymalizowana pod kątem prostoty, niezawodności i łatwości obrony projektu:

1. **Rejestrator OBD-II / CAN (ESP32):**
   * Układ wpinany w złącze OBD-II za pośrednictwem transceivera CAN SN65HVD230 (3.3V).
   * Zbieranie standardowych parametrów PID w pętli 1–2 Hz i zapis w buforze pamięci Flash (LittleFS).
   * Odczyt aktywnych kodów błędów DTC (tryb Service 03 / Mode 03).
2. **Fizyczna sygnalizacja usterki (Dioda LED):**
   * **Czerwona LED (Alert DTC):** zapala się w momencie odczytania aktywnego błędu ze sterownika silnika.
   * **Niebieska/Zielona LED (Status):** mruga podczas rejestracji trasy, świeci światłem ciągłym podczas transmisji danych po Wi-Fi.
3. **Biurkowy symulator demonstracyjny (Desk Demo):**
   * Tryb w oprogramowaniu ESP32 odtwarzający zapisaną trasę demonstracyjną z pamięci.
   * Przycisk podłączony do pinu GPIO, którego wciśnięcie symuluje wystąpienie usterki silnika (zapalenie czerwonej diody i dopisanie kodu błędu DTC do pakietu), co umożliwia bezpieczną i efektowną prezentację przed komisją bez schodzenia na parking.

---

## 7. Ryzyka i ich mitygacja

| Ryzyko | Rozwiązanie i mitygacja |
| :--- | :--- |
| **Brak dostępu do auta podczas prac i na obronie** | Pełny tryb symulatora biurkowego w ESP32 oraz funkcja ręcznego wgrywania plików CSV przez przeglądarkę. |
| **Utrata zasięgu sieci komórkowej w trasie** | Model *Store & Forward*: logowanie do pamięci lokalnej Flash i synchronizacja dopiero po powrocie pod dom/Wi-Fi. |
| **Różnice w obsłudze protokołów w różnych autach** | Wykorzystanie ustandaryzowanego protokołu OBD-II (SAE J1979) obecnego w niemal każdym aucie po 2001 r. |
| **Zbyt skomplikowane i trudne do wytrenowania modele AI** | Skupienie się na gotowym algorytmie *Isolation Forest* oraz estymatorze *Health Score* zamiast RAG i sieci głębokich. |
| **Przypadkowe zakłócenie elektroniki samochodowej** | Tryb pasywny CAN lub odpytywanie wyłącznie standardowych parametrów diagnostycznych niską częstotliwością. |

---

## 8. Podział ról w 3-osobowym zespole

* **Osoba 1 (Embedded & Hardware):**
  * Oprogramowanie ESP32 (C/C++ w PlatformIO lub Arduino).
  * Obsługa magistrali CAN/OBD-II, buforowanie danych w pamięci LittleFS oraz obsługa diod LED i przycisku symulatora.
  * Implementacja klienta Wi-Fi i wysyłki zgromadzonych danych przez `HTTP POST`.
* **Osoba 2 (Backend, Baza Danych i Uprawnienia):**
  * Implementacja REST API w FastAPI lub Node.js/Express.
  * Model danych, migracje bazy i obsługa ról użytkowników (Kierowca, Mechanik, Administrator).
  * Endpoint odbierający zrzut trasy z ESP32, walidacja danych oraz przygotowanie kontenerów Docker Compose.
* **Osoba 3 (Frontend & Moduł AI):**
  * Budowa panelu webowego w React/Vite z biblioteką wykresów (Recharts) i widokami dla poszczególnych ról.
  * Przygotowanie modułu analityczno-maszynowego w Pythonie (wskaźnik kondycji *Vehicle Health Score*, model anomalii *Isolation Forest*).
  * Prezentacja wyników analizy AI, kodów DTC i parametrów jazdy na dashboardzie.