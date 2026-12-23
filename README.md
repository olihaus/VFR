# Swiss 3D Moving Map – Deploy

## Deploy (mit NOTAM/DABS)
Netlify Functions laufen nicht über „Netlify Drop“. Diesen Ordner daher als GitHub-Repo
mit Netlify verbinden (oder `netlify deploy --prod` mit der Netlify CLI). `netlify.toml` ist dabei.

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
