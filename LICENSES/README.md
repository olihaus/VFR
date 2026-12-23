# Drittanbieter-Software und Datenquellen

## Software (im Repo mitgeliefert)
- **CesiumJS 1.124.0** – Apache License 2.0, © Cesium GS, Inc. und Mitwirkende. Lizenz: `Cesium-LICENSE.md` (auch in `cesium/LICENSE.md`). Enthaltene Drittkomponenten sind in der Cesium-Lizenzdatei aufgeführt.
- **PDF.js 3.11.174 (pdfjs-dist)** – Apache License 2.0, © Mozilla Foundation. Lizenz: `pdfjs-LICENSE.txt` (auch in `lib/pdfjs-LICENSE.txt`).
- **3D-Luftfahrzeugmodelle** (`models/*.glb`) – eigens für dieses Projekt erzeugt.

## Daten (zur Laufzeit abgerufen, nicht im Repo)
- Geodaten, ICAO-Karte, Lufträume, Luftfahrthindernisse, Flugplätze: © swisstopo / BAZL, geo.admin.ch (OGD, Quellenangabe Pflicht)
- openAIP (optional, eigener API-Key): © openAIP, CC BY-NC 4.0
- open flightmaps: © open flightmaps association – Quellenangabe Pflicht, Fehler an OFMA melden, nicht als primäre Navigationsquelle
- SHV-FSVL Luftraum-API: nur mit schriftlicher Zustimmung des SHV – standardmässig deaktiviert
- ADS-B: adsb.lol (offen lizenziert), adsb.fi (nur persönlich, nicht kommerziell), airplanes.live (nicht kommerziell, ≤ 1 Abfrage/s)
- NOTAM: FAA NOTAM API bzw. ICAO API Data Service – gemäss deren Nutzungsbedingungen
- DABS: nur aus einer selbst hinterlegten, berechtigten Quelle (`DABS_URL_TEMPLATE`)

Private, nicht kommerzielle Nutzung. Nicht für die reale Luftfahrt geeignet.
