# Napló – Sínavigátor

**App:** https://hrubikaa.github.io/sinavigator/

**Állapot (2026-12-30, éjszaka):** mind a három szakasz kész, feltöltve és megjelölve: `szakasz-1`, `szakasz-2`, `szakasz-3`.

> Minden ellenőrzés szimulált GPS-szel, számítógépes Chrome-ban, telefonméretben futott. **Valódi telefonon és valódi síelés közben még semmi sincs kipróbálva.**

## Mi működik
- **Térkép:** a 4 hegy pályái színnel, felvonók, hütték és éttermek. Koppintásra név és típus.
- **Saját pozíció** a pontossággal együtt, a ◎ gombbal középre ugrik.
- **Rögzítés:** indítás, szünet, befejezés. Minden pont azonnal mentődik, bezárás után folytatja, a kimaradt részt jelöli.
- **Sebesség:** aktuális és legnagyobb, a kiugró GPS-hibák szűrésével.
- **GPX-export.**
- **Offline:** az első megnyitás után internet nélkül is betölt.
- **Menetek és felvonózások** automatikus számlálása, menetenkénti és napi statisztika, sorban állás mérése.
- **Korábbi napok** szezonösszesítővel és kézi javítással (összevonás, kettévágás, törlés, visszavonás).
- **Útvonal** hüttéhez, felvonóhoz vagy térképi pontra, szinttel, legnehezebb pályával és várakozással, becsült idővel.

## Mi nem működik, vagy nincs benne
- **Zárolt képernyőnél a telefon leállíthatja a GPS-t.** Az app ébren tartja a képernyőt, de ha kézzel lezárod, a felvétel megszakad. Ez webappnál nem kerülhető meg.
- **Nem tudja, mi van nyitva.** Az útvonal zárt pályára vagy álló felvonóra is mutathat.
- **A menetidők feltevések**, nem mért adatok.
- **Nincs síbusz** és nincs domborzati háttértérkép.
- **Nem vezet kanyarról kanyarra.** Ha letérsz, az „Update from here” gombbal tervezz újra.
- **Felfelé gyaloglást nem tervez a pályán**, ezért rövid emelkedő helyett kerülőt ajánlhat. Példa: a Krummholzhüttétől előbb lesiklat, majd a Kaiblinggrat felvonóval visz vissza.
- **Burgstallhütten:** ehhez az egy helyhez nem talál útvonalat.

## Mit próbálj ki reggel a telefonodon

### Otthon, wifin (5 perc)
1. Nyisd meg a címet. Alul három fülnek kell lennie: **Track, Route, Days**. Ha még a régi, üres változatot látod („Setup build”), várj 10 másodpercet, vagy zárd be teljesen, és nyisd meg újra.
2. Tedd ki a kezdőképernyőre, és **mindig az ikonról indítsd**. iPhone-on a Safari és az ikon külön tárolja a felvételeket.
3. Nyomd meg az **I understand** gombot, és engedélyezd a helymeghatározást. Otthon ezt kell látnod: „You are outside the mapped ski area”. Ez jó.
4. **Start recording**, sétálj 1-2 percet, majd **Finish** és **Export GPX**. Ellenőrizd, hogy a fájl megérkezik.
5. Kapcsolj **repülő módot**, zárd be, és nyisd meg az ikonról. A térképnek be kell töltenie.
6. Ha azt írja, hogy a telefon nem tudja ébren tartani a képernyőt, kapcsold ki az automatikus zárolást a telefon beállításaiban.

### A hegyen
1. Az első felvonónál **Start recording**. Beállsz a sorba: **At the lift**. Beszállsz: **On the lift**.
2. Az első 2 menet után nézd meg a **Runs** számot és a **Days** fülön a felvonó nevét. Ha téves, írd fel, mi történt valójában.
3. Állj meg menet közben 2-3 percre. A menetnek egynek kell maradnia.
4. Állva próbáld ki a **Route** fület: válassz egy közeli hüttét, és nézd meg, értelmes-e az út. Írd fel, mennyi idő volt valójában.
5. Nézd meg a sebességet és az akkut egy óra után.
6. A nap végén **Finish**, majd **Export GPX**, és küldd el nekem a fájlt. Ebből hangolom a menetszámlálást és a menetidőket.

**Kérdezd meg a helyszínen:** a Planai West gondolával szabad-e **lefelé** utazni a Rohrmoos/Hochwurzen felé? (Lásd a 3. szakasznál.)

---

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

## 3. szakasz – útvonaltervezés
- **Szabály:** a pálya csak lefelé, a felvonó csak a menetirányában járható. A leggyorsabb utat keresi becsült idő szerint.
- **Ha nincs út:** kiírja, és nem rajzol egyenest a terepen át. Ha nehezebb pályával lenne út, azt is megmondja, de magától nem lépi túl a beállított nehézséget.
- **Alapbeállítás:** 2-es szint, legfeljebb piros pálya, 5 perc várakozás felvonónként. A telefon megjegyzi, amit átállítasz.
- **Menetidő:** a CLAUDE.md táblázata szerint. A saját feltevéseim a `src/config/routing.ts` fájlban: lapos szakasz 1,5-szeres idő, fekete pálya 1,2-szeres, felvonósebesség típusonként. 12 felvonónál az OSM menetideje számít.

### Ellenőrzött valós útvonalak (3-as szint, 5 perc várakozás)
| Honnan – hová | Legnehezebb | Becslés | Főbb felvonók |
|---|---|---|---|
| Planaibahn I völgyállomás – Schladminger Hütte | fekete | 22 perc | Planaibahn I, II |
| Haus völgyállomás – Krummholzhütte | kék | 25 perc | Hauser Kaiblingbahn, Kaiblinggrat |
| Silver Jet völgyállomás – Gasselhöhe Hütte | piros | 25 perc | Silver Jet, Gasselhöhe II |
| **Hegyek között:** Krummholzhütte – Schladminger Hütte | piros | 63 perc | Kaiblinggrat, Mitterhausalm I és II, Märchenwiesebahn |
| **Hegyek között:** Hochwurzenhütte – Eiskarhütte | piros | 44 perc | Reiteralm I és II |
| **Hegyek között:** Schladminger Hütte – Hochwurzenhütte | piros | 67 perc | Planai West lefelé (!), Rohrmoos I és II, Gipfelbahn |
| **Hegyek között:** Eiskarhütte – Krummholzhütte | piros | 97 perc | Hochwurzen 1, Planai West I és II, Lärchkogel, Märchenwiese, Senderbahn |

A teszt azt is nézi, hogy az út folytonos-e, a pályák lefelé mennek-e, és nincs-e benne a megengedettnél nehezebb. Teljes lépéslista: `docs/routing-report.md`.

### Gyanús kapcsolatok
1. **Planai → Hochwurzen:** az OSM-ben a Planai West középállomásától (920 m) nem vezet pálya a völgybe. Az app ezért **végső megoldásként lefelé gondolázást** ajánl („ride DOWN · ask at the lift if this is possible”). Hivatalos megerősítést nem találtam, **a helyszínen kell megkérdezni**.
2. Wollis Tellerlift felső állomása – 2A Prenner-Talabfahrt: 81 m távolság.
3. Reiteralm, „8 Verbindungspisten” alsó vége – egy név nélküli pálya: 23 m.
4. Reiteralm, egy név nélküli pálya teteje – 2a Talabfahrt (Mitte): 22 m, 8 m szintkülönbséggel.
5. Planai, két név nélküli pályadarab: 25 m.
6. Planai, „SG Start” (versenyrajt) – 2 WM Damenstrecke: 32 m. Lehet, hogy a közönségnek nem járható.
7. Egy egyirányú hochwurzeni pályadarab (way/847406908) 12 m-t emelkedik a menetirányban.
8. Zsákutca: 3 pályavég (Reiteralm, Hochwurzen, Hauser Kaibling).
9. 7 helyen két pálya közös pont nélkül keresztezi egymást; ezeket összekötöttem, mert nincs jelölve híd vagy alagút.

Ezen felül 281 apró kapcsolat van, főleg felvonóállomás és pálya között (60 m-en belül). A lista a jelentésben van.

## Döntések
- **Nap törlése nincs az appban**, hogy véletlenül se vesszen el felvétel.
- **Háttértérkép nincs**, csak a pályák, felvonók és helyek egyszerű háttéren. Ez offline is működik, és nem függ idegen szolgáltatótól.
- **Egy nap = egy felvétel.** Ha a „Finish” után újra indítod, ugyanaz a nap folytatódik.
- **Bezárt app:** ha rögzítés közben bezárul, újranyitáskor magától folytatja, és a kimaradt részt külön jelöli. 6 óránál régebbi, befejezetlen felvételt lezár.
- **Legnagyobb sebesség:** csak az számít, amit legalább 3 egymást követő mérés tartott. Egyetlen hibás mérés nem ad rekordot.
- **Nyers pontok:** minden mérés mentésre kerül, a pontatlan is. A szűrés csak a kijelzésre és a statisztikára hat, a GPX-be minden pont bekerül.
- **Frissítés:** új verzió rögzítés közben nem tölti újra az appot.
- **Automatikus böngészős próba:** `npm run e2e` (tiszta Chrome, telefonméret, szimulált GPS, kikapcsolt szerver).
- **Frissítés kipróbálva:** a legelső feltöltött verzióról az app pár másodperc alatt magától átállt az újra.
- **npm-figyelmeztetés:** 4 közepes hiba az offline csomagolóban. Csak a gépen, az app összeállításakor fut, a telefonra nem kerül.
