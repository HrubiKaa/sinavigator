# Napló – Sínavigátor

## Hol tartunk
- **1. szakasz (térkép és rögzítés): kész.**
- 2. szakasz (teljes ski tracker): még nincs kész.
- 3. szakasz (útvonaltervezés): még nincs kész.

App: https://hrubikaa.github.io/sinavigator/

## Adatok: miből hány van
Forrás: OpenStreetMap (2026-12-29-i állapot) és OpenSkiMap (magasság, síterület). Részletes, gépi jelentés: `docs/data-report.md`.

Az OSM egy pályát gyakran több darabban tárol, ezért a számok **pályadarabok**, nem névvel ellátott pályák.

| Hegy | Kék | Piros | Fekete | Pálya km | Felvonó |
|---|---|---|---|---|---|
| Hauser Kaibling | 34 | 14 | 6 | 28,8 | 11 |
| Planai | 65 (ebből 9 gyakorló) | 43 | 8 | 43,5 | 17 |
| Hochwurzen | 19 | 17 | 0 | 23,3 | 8 |
| Reiteralm | 33 | 20 | 4 | 28,6 | 13 |
| **Összesen** | **151** | **94** | **18** | **124,2** | **49** |

Ezen felül 15 összekötő szakasz és 65 hely a pályák mellett: 6 menedékház (OSM: `alpine_hut`), a többi étterem, bár, kávézó.

### Mi hiányos vagy bizonytalan
- 72 pályadarabnak nincs neve, 94-nek nincs száma. Az app ilyenkor „Slope without a name” feliratot ír, nem talál ki nevet.
- A 49 felvonóból csak 12-nek van menetideje az OSM-ben, a többié becslés lesz.
- **Nyitva/zárva információ nincs**, ezt az app ki is írja.
- A Planai és a Hochwurzen az adatokban egy síterület; a kettőt földrajzi hosszúság alapján választottam szét.
- 6 pályadarabnak nincs síterülete, ezeket a legközelebbi felvonó hegyéhez soroltam (köztük a 40-es „Abfahrt Pichl”).
- A menedékházak közül 10 kimaradt, mert 200 m-nél messzebb van minden pályától és felvonótól.

### Amit szándékosan kihagytam
- Kezeletlen síutak („Skiroute”): biztonsági okból, mert pályán kívülinek számíthatnak.
- Ennslingalmlift I és II (az OSM szerint használaton kívül), WM Shuttle (magán), teherfelvonók.
- Ramsau (Rittisberg): nem a 4 hegy része.

## Döntések
- **Háttértérkép nincs**, csak a pályák, felvonók és helyek egyszerű háttéren. Ez offline is működik, és nem függ idegen szolgáltatótól.
- **Egy nap = egy felvétel.** Ha a „Finish” után újra indítod, ugyanaz a nap folytatódik.
- **Bezárt app:** ha rögzítés közben bezárul, újranyitáskor magától folytatja, és a kimaradt részt külön jelöli. 6 óránál régebbi, befejezetlen felvételt lezár.
- **Legnagyobb sebesség:** csak az számít, amit legalább 3 egymást követő mérés tartott. Egyetlen hibás mérés nem ad rekordot.
- **Nyers pontok:** minden mérés mentésre kerül, a pontatlan is. A szűrés csak a kijelzésre és a statisztikára hat, a GPX-be minden pont bekerül.
- **Frissítés:** új verzió rögzítés közben nem tölti újra az appot.
- **Automatikus böngészős próba:** `npm run e2e` (tiszta Chrome, telefonméret, szimulált GPS, kikapcsolt szerver).
