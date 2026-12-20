# Skrytka MTZ — wersja końcowa (Vercel + Upstash)

## Zawartość
- `index.html` — cały interfejs (logo wbudowane, token bazy NIE jest w przeglądarce).
- `api/auth.js` — rejestracja, logowanie, wylogowanie (hasła haszowane scrypt, sesja w cookie HttpOnly).
- `api/data.js` — odczyt/zapis danych tylko w obrębie zalogowanego konta.
- `lib/redis.js` — klient Upstash REST, sesje, odczyt żądań (limit 150 KB).
- `package.json`

## Test po wdrożeniu
Otwórz `/api/data?health=1`: `{"ok":true,"v":3}` = wszystko działa. Przy błędzie odpowiedź zawiera `reason` i `env` (czy zmienne są ustawione, bez ujawniania ich wartości).

`config.js` nie jest już potrzebny — nie wgrywaj go.

## Wdrożenie
1. Wgraj całą zawartość tego folderu do repozytorium (nadpisz stary `index.html`, usuń `config.js`).
2. W Upstash wygeneruj NOWY token REST z prawem zapisu (stary był ujawniony).
3. W Vercel: Project → Settings → Environment Variables (Production i Preview):
   - `UPSTASH_REDIS_REST_URL` — adres z zakładki REST API (https://….upstash.io)
   - `UPSTASH_REDIS_REST_TOKEN` — nowy token zapisu
4. Redeploy.
5. Otwórz stronę: powinien być komunikat „Baza danych: połączono przez bezpieczny backend”. Załóż konto testowe, dodaj wpis, odśwież i zaloguj się ponownie.

## Uwagi
- Notatki są szyfrowane w przeglądarce (AES-GCM) kluczem z hasła. Zapomnianego hasła nie da się odzyskać.
- Wszystkie klucze w Redis zaczynają się od `skrytka:` — nie koliduje to ze sklepem MTZ. Nie uruchamiaj FLUSHDB/FLUSHALL.
- Strona musi działać na Vercel (potrzebuje `/api`); otwarcie `index.html` z dysku nie zadziała.
- Konta ze starej wersji (zapis bezpośrednio w Upstash przez config.js) nie są przenoszone — nowa wersja ma własne konta i klucze.
