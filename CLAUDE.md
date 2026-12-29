# Sínavigátor – projektleírás

## Mi ez?
"Waze síelőknek": térkép pályákkal és felvonókkal, útvonaltervezés hüttéhez, felvonóhoz vagy pontos helyhez, menetidő-becsléssel, és teljes értékű ski tracker egyben. Később a felhasználók menetidejeiből tanul, és folyamatosan értékeli a pályák minőségét.

Első terület: Schladming 4-Berge (Hauser Kaibling, Planai, Hochwurzen, Reiteralm) és a köztük lévő összeköttetések.

## Kommunikáció
- Magyarul, egyszerűen válaszolj. A felhasználó nem feltétlenül programozó.
- Ha neki kell valamit csinálnia, adj pontos, számozott lépéseket és bemásolható parancsokat.
- Az app felülete, a kód és a változónevek angolok. A felhasználóval a beszélgetés magyar.

## Jelenlegi cél: 0. verzió, holnapi terepi teszt
Telefonon, böngészőben futó, telepíthető webapp (PWA). Még NEM natív app.

Fontossági sorrend:
1. Térkép pályákkal (színek nehézség szerint) és felvonókkal
2. Saját pozíció a térképen
3. Ski tracker alapok: nyomvonal rögzítése és kirajzolása, aktuális és legnagyobb sebesség, GPX-export
4. Offline működés
5. Automatikus menet- és felvonószámlálás, napi összesítő
6. Útvonal A-ból B-be, becsült idővel
7. Hütték célpontként

Ha fogy az idő, a lista vége maradjon el. Az 1–4. pont stabilan működjön.

NEM része: bejelentkezés, szerver, adatbázis, értékelés, webkamera, verseny, pályán kívüli helyek. Ezeket ne kezdd el kérés nélkül.

## Technológia
- Vite + TypeScript, MapLibre GL JS, vite-plugin-pwa
- Mentés: IndexedDB. Statikus tárhely HTTPS-sel (a helymeghatározáshoz kötelező).
- Az útvonaltervező és a menetidő-számító külön, felületfüggetlen TypeScript modul legyen, hogy később React Native (Expo) appba átvihető legyen.
- Új függőséget csak indokolt esetben adj hozzá.

## Adatok
- Forrás: OpenStreetMap (Overpass API) vagy OpenSkiMap GeoJSON. Licenc: ODbL.
- A térképen mindig látszódjon: "© OpenStreetMap contributors", OpenSkiMap használatakor az is.
- Az adatokat egyszer töltsd le szkripttel, és GeoJSON-ként kerüljenek az appba. Futás közben az app ne hívja az Overpasst.
- Releváns OSM-címkék: `piste:type=downhill`, `piste:difficulty`, `aerialway=*`, `tourism=alpine_hut`, `amenity=restaurant`.
- Háttértérképet csak olyan szolgáltatótól használj, amelynek feltételei ezt engedik. Az OSM saját csempeszerveréről tilos tömegesen offline csempét letölteni. Offline elég a pályák és felvonók rajza egyszerű háttéren.
- Soha ne találj ki pályát, felvonót, hüttét, nyitvatartást vagy összeköttetést. A hiányzó vagy bizonytalan adatot jelezd.

## Útvonaltervezés
- Irányított gráf: a pálya csak lefelé, a felvonó a menetirányában járható.
- A pályák találkozásánál és a felvonók végpontjainál csomópont kell. A közeli, de össze nem érő végpontokat kis tűréssel kösd össze, és ezeket listázd ellenőrzésre.
- Az összeköttetés lehet pálya, felvonó, gyaloglás vagy síbusz. Ha nincs folytonos út, írd ki, ne rajzolj egyenest a terepen át.
- Beállítható legnehezebb pálya: kék, piros vagy fekete.
- Algoritmus: Dijkstra vagy A*, súly: becsült idő.

## Menetidő
Kezdeti feltevések, NEM mért adatok; egy helyen, konfigurációban legyenek:

| Szint | Átlagsebesség megállásokkal |
|---|---|
| 1 kezdő | 8 km/h |
| 2 haladó kezdő | 13 km/h |
| 3 középhaladó | 20 km/h |
| 4 haladó | 28 km/h |
| 5 profi | 35 km/h |

- Pálya: hossz / sebesség, nehézség szerinti szorzóval.
- Felvonó: az OSM `aerialway:duration` értéke, ha van; különben hossz / típus szerinti sebesség. Plusz állítható várakozás, alapból 5 perc.
- Becslésként jelenjen meg ("approx. 12 min").
- Később: szakaszonként az azonos szintűek mért idejének mediánja a fő jel; más szintűeké korrekcióval, kisebb súllyal; kevés mérésnél az alapbecslés dominál.

## Ski tracker
### Rögzítés
- Indítás, szünet, folytatás, befejezés. Egy síelős nap = egy felvétel.
- Pont: idő, szélesség, hosszúság, magasság, pontosság, sebesség.
- Folyamatosan ments, hogy összeomlás vagy újratöltés után se vesszen el semmi.
- A nyers pontokat mindig őrizd meg; a statisztika ezekből bármikor újraszámolható legyen.
- A böngésző zárolt képernyőnél leállíthatja a GPS-t. Használj Wake Lockot, ahol van, és írd ki egyértelműen, ha a rögzítés megszakadt. A kimaradt szakaszt jelöld, ne kösd össze mért útként.
- "At the lift" és "On the lift" gomb a várakozási idő méréséhez.
- Az adat a telefonon marad, amíg a felhasználó nem exportálja (GPX).

### Élő nézet
- Aktuális sebesség nagy számmal (km/h), mai legnagyobb sebesség, menetek száma, lesiklott távolság és szintkülönbség.
- A megtett út a térképen, a menetek és a felvonózások eltérő stílussal.

### Menetszámlálás
- Állapotok: lesiklás, felvonó, állás/pihenő, egyéb (pl. gyaloglás, síbusz).
- Lesiklás: tartós magasságcsökkenés mozgás közben. Felvonó: tartós emelkedés, lehetőleg ismert felvonó vonalához illesztve.
- Új menet akkor kezdődik, ha két lesiklás között felvonózás volt. Rövid megállás vagy kis emelkedő nem oszt ketté egy menetet.
- Lefelé vivő felvonó és síbusz ne számítson menetnek.
- Simítsd a magasságot, és használj késleltetett állapotváltást (hiszterézist). A küszöbök egy konfigurációban legyenek; mért GPX-ek alapján hangoljuk őket.
- A menetek utólag összevonhatók, szétválaszthatók, törölhetők legyenek.

### Statisztika
- Menetenként: kezdés, időtartam, hossz, szintkülönbség, átlag- és legnagyobb sebesség, érintett pályák.
- Naponta: menetek és felvonózások száma, lesiklott távolság és szint, legnagyobb sebesség, síelési / felvonós / pihenőidő.
- Előzmények: korábbi napok listája, szezonösszesítő.
- A felvonón megtett út, szint és sebesség NEM számít bele a síelési adatokba.

### Sebesség pontossága
- Elsősorban a GPS által adott sebességet használd; ha nincs, a pontokból számolj.
- Szűrd ki a pontatlan pontokat és a lehetetlen ugrásokat. A legnagyobb sebesség több egymást követő pontból jöjjön, ne egyetlen kiugró értékből.
- Bizonytalan értéket jelölj, ne mutass hamis pontosságot.

## Felület
- Napfényben olvasható, nagy kontraszt; kesztyűvel is nyomható, legalább 56 px-es gombok.
- Akkukímélő: ne rajzold újra fölöslegesen a térképet.

## Biztonság
- Indításkor rövid figyelmeztetés: a térkép hibás lehet, a helyszíni jelzés és lezárás az irányadó, menet közben ne nézd a telefont.
- Az app nem tudja, mi van nyitva: ezt írd ki.
- Pályán kívüli útvonalat ne tervezz. Ne legyen sebességverseny.
- Kulcs, jelszó soha ne kerüljön a kódba vagy a Gitbe.

## Munkamódszer
- Egyszerre egy funkció. Előtte rövid terv, utána ellenőrzés, majd Git commit.
- Az útvonaltervezőhöz, a menetidőhöz, a menetszámláláshoz és a sebességszűréshez írj automatikus teszteket.
- Csak azt mondd késznek, amit lefuttattál. Írd le külön, mit kell telefonon kipróbálni.
- Fontos döntés után frissítsd ezt a fájlt.

## Később
1. Mért GPX-ek illesztése pályákhoz, menetidők javítása
2. Expo mobilapp, háttérben futó GPS
3. Profil (kész hitelesítési szolgáltatással), szintek
4. Pályaértékelés, tanuló menetidő
5. Meglátogatott síterepek száma, jelvények, verseny (nem sebességre)
6. Webkamera-elemzés, ha van rá engedély
7. Felhasználói helyek; pályán kívül csak lavinainformációval és jogi átnézés után

## Fejlesztői környezet
- Node.js és GitHub CLI a `~/.local/opt` mappában, a PATH-ot a `~/.zshenv` állítja be. Ha egy parancs "command not found" hibát ad: `. ~/.zshenv`.
- Parancsok: `npm run dev`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:data` (az adatforrások elérhetősége).
- Feltöltés: a `main` ágra pusholt kódot a `.github/workflows/deploy.yml` ellenőrzi (típusok, tesztek, build), és csak siker esetén teszi ki GitHub Pagesre. Az app címe a `/sinavigator/` útvonal alatt van, ezért a Vite `base` értéke is ez.
- A repó nyilvános: személyes adat, valódi GPX-nyomvonal, kulcs ne kerüljön bele. A commitok a GitHub "noreply" e-mail-címét használják.
- MapLibre 6: a háttérfolyamat fájlját a `setWorkerUrl` adja meg a `src/main.ts`-ben; enélkül a GeoJSON hiba nélkül láthatatlan marad. Térképes változtatás után mindig a buildelt appot nézd meg böngészőben.
- Naplózás: a napi állapot, a döntések és a telefonos próbalista a `NAPLO.md`-ben van. Gépi jelentések: `docs/data-report.md` (`npm run data`), `docs/routing-report.md` (`npm run report:routes`).
- Böngészős próba: `npm run e2e` (tiszta Chrome, telefonméret, szimulált GPS, offline). Minden pusholás előtt fusson le; az élő címre: `npm run e2e -- --url <cím>`.
- Küszöbök és feltevések: `src/config/` (tracker, analysis, routing, area). A `src/core` mappa felületfüggetlen, ez vihető majd át mobilappba.
- Állapot (2026-12-30): a 0. verzió mind a hét pontja kész, címkék: `szakasz-1`, `szakasz-2`, `szakasz-3`. Következő: a valódi GPX-ek alapján a küszöbök hangolása.
