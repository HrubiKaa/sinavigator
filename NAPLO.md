# Napló – Sínavigátor

## Hol tartunk
- **1. szakasz (térkép és rögzítés): kész.**
- **2. szakasz (teljes ski tracker): kész.**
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

## 2. szakasz – hogyan számol a tracker
- **Felvonó:** ha a nyomvonal egy ismert felvonó vonalát követi (legalább 60%-át, 40 m-en belül) és emelkedik. Az app a felvonó nevét is kiírja.
- **Menet:** új menet csak felvonózás után kezdődik. Megállás, hosszú hüttés szünet vagy 40 m-nél kisebb emelkedő nem vág ketté egy menetet.
- **Kimaradt jel felvonón:** ha a két vége egy felvonó állomásainál van, felvonózásnak számít, de kérdőjellel („?”).
- **Kimaradt jel lesiklás közben:** a hiányzó méterek nem számítanak bele, a menetnél ez áll: „Part of this run was not recorded”.
- **Nem menet:** lefelé vivő felvonó, síbusz (pályáktól távoli, lapos mozgás), gyaloglás.
- **Sorban állás:** az „At the lift” és az „On the lift” gomb között mért idő.
- **Kézi javítás:** Days → nap → Edit: összevonás, kettévágás, törlés, visszavonás. A nyers GPS-pontok soha nem változnak.
- **Feltevések:** az összes küszöb a `src/config/analysis.ts` fájlban van. Szimulált adatokon jók, **valódi síeléssel még nem ellenőriztem őket**, a holnapi GPX alapján kell hangolni.
- **Távolság:** vízszintes távolság, a lejtés miatti többlet nélkül; ezért más appoknál pár százalékkal több lehet.
- **Hiba, amit közben javítottam:** a magasságsimítás egy 10 órás napnál 4 másodpercig számolt, ez a telefonon akadozást okozott volna.

### Szimulált tesztek
Több menet felvonóval (5-féle GPS-zajjal), megállás menet közben, hosszú szünet, kis emelkedő, GPS-ugrás, kimaradt jel felvonón és lesiklás közben, felvonó lefelé, síbusz, gyaloglás felfelé, ismeretlen felvonó, magasság nélküli telefon, valamint mind a 49 valódi felvonó közül a 200 m-nél hosszabbak név szerinti felismerése.

## Döntések
- **Nap törlése nincs az appban**, hogy véletlenül se vesszen el felvétel.
- **Háttértérkép nincs**, csak a pályák, felvonók és helyek egyszerű háttéren. Ez offline is működik, és nem függ idegen szolgáltatótól.
- **Egy nap = egy felvétel.** Ha a „Finish” után újra indítod, ugyanaz a nap folytatódik.
- **Bezárt app:** ha rögzítés közben bezárul, újranyitáskor magától folytatja, és a kimaradt részt külön jelöli. 6 óránál régebbi, befejezetlen felvételt lezár.
- **Legnagyobb sebesség:** csak az számít, amit legalább 3 egymást követő mérés tartott. Egyetlen hibás mérés nem ad rekordot.
- **Nyers pontok:** minden mérés mentésre kerül, a pontatlan is. A szűrés csak a kijelzésre és a statisztikára hat, a GPX-be minden pont bekerül.
- **Frissítés:** új verzió rögzítés közben nem tölti újra az appot.
- **Automatikus böngészős próba:** `npm run e2e` (tiszta Chrome, telefonméret, szimulált GPS, kikapcsolt szerver).
