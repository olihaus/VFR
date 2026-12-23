# Swiss 3D Moving Map – Deploy

## Deploy (mit NOTAM/DABS)
Netlify Functions laufen nicht über „Netlify Drop“. Diesen Ordner daher als GitHub-Repo
mit Netlify verbinden (oder `netlify deploy --prod` mit der Netlify CLI). `netlify.toml` ist dabei.

## Zugang (Pflicht – vor dem ersten Deploy setzen!)
Netlify → Site configuration → Environment variables:
- `APP_USERS` – feste Benutzer (immer aktiv), mindestens du als Admin: `olivier=LangesPasswort` (mehrere mit `;` trennen)
- `APP_ADMINS` – wer Anträge freigeben und das Protokoll sehen darf: `olivier`
- `APP_SECRET` – lange Zufallszeichenfolge für die Anmelde-Cookies (ändern meldet alle ab)

Weitere Benutzer beantragen den Zugang selbst auf der Login-Seite („Zugang beantragen“) und können sich erst nach deiner
Freigabe anmelden. Verwaltung (Anträge, Sperren, Löschen) und Zugriffsprotokoll: `/__admin`. Abmelden: `/__logout`.
Daten liegen in Netlify Blobs (Stores `users`, `access-log`); Passwörter nur als PBKDF2-Hash.

## NOTAM-Zugang (eine der beiden Varianten)
Netlify → Site configuration → Environment variables:
- `FAA_CLIENT_ID` und `FAA_CLIENT_SECRET` – kostenlos via https://api.faa.gov (NOTAM API)
- oder `ICAO_API_KEY` – ICAO API Data Service (Realtime NOTAMs, Gratis-Kontingent)
Danach neu deployen.

## DABS
Die Function `dabs` hat keine Standardquelle. Eine berechtigte Quelle per `DABS_URL_TEMPLATE` setzen, z. B.
`https://beispiel/{yymmdd}/{v}` (Platzhalter: {yyyy} {mm} {dd} {yymmdd} {v}).

Nicht für die Navigation zertifiziert. Massgebend sind DABS, NOTAM und AIP der Skyguide.

## Quellen & Lizenzen
Siehe `LICENSES/README.md` und in der App „Quellen & Rechte“.
