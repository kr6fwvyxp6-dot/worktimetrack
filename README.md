# Työaika ja ajot

Yksinkertainen työajan, joustosaldon ja työajojen seuranta iPhonelle. Sovellus on yksi verkkosivu (PWA), joka asennetaan iPhonen Koti-valikkoon. Se toimii ilman verkkoyhteyttä, eikä tietoja lähetetä minnekään: kaikki tallentuu vain puhelimeen.

## Toiminnot

- Työn aloitus napeilla **Etätyö** tai **Toimisto** ja lopetus napilla **Lopeta työ**. Toimisto kirjaa automaattisesti ajon Koti → Työpaikka aloitettaessa ja Työpaikka → Koti lopetettaessa. Aikoja voi muokata jälkikäteen, ja päivän voi merkitä etäpäiväksi (oletus toimistopäivä, myös vanhoille merkinnöille), ja päivälle voi lisätä useita työjaksoja.
- Ma–pe tavoite 7,5 h (asetus). Viikonloppuna ei tavoitetta, kaikki tehty kertyy saldoon.
- Ruokatauko 30 min vähennetään automaattisesti arkipäivinä (asetukset: minuutit, minimityöaika ja vain arkipäivinä). Tauon voi poistaa yksittäiseltä päivältä.
- "Ei tavoitetta" -päivä (loma, sairaus, arkipyhä). Tyhjä arkipäivä vähentää saldoa 7,5 h (joustovapaa).
- Joustosaldo, raja 80 h ja varoitus 70 h alkaen (asetuksia). Alkusaldo ja seurannan alkupäivä. Saldo sisältää myös tämän päivän: kertymä näkyy heti, ja arkipäivän vaje vähennetään, kun päivän työt on leimattu loppuun.
- Työmatkanapit Koti → Työ ja Työ → Koti. Kilometrit tallentuvat kirjaukseen, joten asetuksen muutos ei muuta vanhoja. Työmatkat eivät oletuksena mene matkalaskulle (voi muuttaa ajon muokkauksesta).
- Muut ajot: **Aloita ajo** lähtiessä (päivä, klo, lähtö, määränpää, tarkoitus, mittari alussa) ja **Päätä ajo** perillä (mittari lopussa, kilometrit, päättymisaika). Koko ajon voi myös kirjata kerralla jälkikäteen. Ajopäiväkirjassa on alku- ja loppuaika.
- Toimiston työmatka-ajoille kirjataan alku- ja loppuaika asetuksen "Työmatkan kesto" mukaan (ajo töihin päättyy aloitushetkeen, ajo kotiin alkaa lopetushetkestä).
- Kilometrikorvaus €/km vuosittain.
- Raportit valitulta ajanjaksolta: etä- ja toimistopäivien määrä, Excel (työaika + juokseva saldo, ajot, tiedot), PDF-ajopäiväkirja ja PDF-matkalasku (liitteeksi matkalaskuohjelmaan, ilman allekirjoituskohtia).

## Miten tiedot säilyvät

- Tiedot tallentuvat puhelimen sovellusmuistiin (IndexedDB). Jokainen työjakso, ajo ja päivän lisätieto on oma tietueensa, ja tallennus vahvistetaan ennen kuin yläreunaan tulee "Tallennettu tähän puhelimeen klo …". Jos tallennus epäonnistuu, sama kohta muuttuu punaiseksi.
- Sovellus pyytää selaimelta pysyvää tallennusta (`navigator.storage.persist()`), jotta iOS ei siivoa tietoja tilan vähetessä.
- Poistettu kirjaus ei katoa: sen voi perua heti ilmoituksen Peru-napista tai palauttaa myöhemmin kohdasta Asetukset → Poistetut kirjaukset. Samasta kohdasta kirjauksen voi myös poistaa pysyvästi (vahvistus vaaditaan, ei peruttavissa).
- **Varmuuskopio:** iOS ei anna verkkosivun tallentaa tiedostoja taustalla, joten täysin automaattista varmuuskopiota ei voi tehdä. Kun edellisestä varmuuskopiosta on kulunut viikko, sovellus näyttää yläreunassa napin **Ota varmuuskopio**. Napautus avaa jakovalikon, josta valitaan **Tallenna Tiedostoihin** ja esimerkiksi iCloud Drive. Viimeisimmän varmuuskopion aika näkyy asetuksissa.
- **Tuonti yhdistää**, ei korvaa: mitään ei poisteta, ja saman kirjauksen uudempi muutos voittaa. Tuonti hyväksyy myös ensimmäisen version (prototyypin) varmuuskopion.

### Tärkeää

- **Älä poista sovellusta Koti-valikosta.** iOS poistaa silloin myös sovelluksen tiedot. Jos kuvake on pakko poistaa, ota ensin varmuuskopio.
- **Käytä aina Koti-valikon kuvaketta.** Safarin välilehdellä ja Koti-valikon sovelluksella on iPhonessa eri tallennustilat.
- Puhelinta vaihtaessa: ota varmuuskopio vanhalla puhelimella, asenna sovellus uuteen ja tuo varmuuskopio.

## Asennus iPhoneen

1. Avaa sovelluksen osoite Safarissa: `https://kr6fwvyxp6-dot.github.io/worktimetrack/` (osoite on käytössä, kun GitHub Pages on otettu käyttöön, ks. alla).
2. Napauta Jaa-painiketta (neliö ja nuoli ylöspäin).
3. Valitse **Lisää Koti-valikkoon** ja **Lisää**. Jos iOS kysyy, pidä "Avaa verkkoappina" päällä.
4. Avaa sovellus Koti-valikon kuvakkeesta. Sovellus toimii tämän jälkeen myös ilman verkkoa.

### Tietojen siirto ensimmäisestä versiosta

Ensimmäinen versio tallensi tiedot Clauden tiliin, joten ne eivät siirry automaattisesti.

1. Avaa ensimmäinen versio claude.ai:ssa ja paina Asetukset → **Varmuuskopio (.json)**. Tallenna tiedosto Tiedostoihin.
2. Avaa uusi sovellus Koti-valikosta, Asetukset → **Tuo varmuuskopiosta** ja valitse tiedosto.

Jos ensimmäisen version tiedot ovat saman osoitteen selainmuistissa (`localStorage`, avain `tyoaika-v1`), sovellus tuo ne automaattisesti ensimmäisellä käynnistyksellä eikä poista alkuperäisiä.

## GitHub Pagesin käyttöönotto

1. GitHubissa: repositorion **Settings → Pages**.
2. Kohdassa *Build and deployment* valitse **Source: Deploy from a branch**, haara **main** ja kansio **/ (root)**, ja paina **Save**.
3. Muutaman minuutin päästä sovellus on osoitteessa `https://kr6fwvyxp6-dot.github.io/worktimetrack/`.

Huom: yksityisen (private) repositorion Pages vaatii maksullisen GitHub-tilin (esim. Pro). Ilmaisella tilillä repositorio pitää muuttaa julkiseksi. Julkiseksi tulee vain sovelluksen koodi, ei työaikatietoja, koska ne ovat vain puhelimessa.

Pidä osoite samana. Sovelluksen tiedot on sidottu osoitteeseen, joten jos osoite (käyttäjänimi tai repositorion nimi) muuttuu, uusi osoite aloittaa tyhjästä ja tiedot pitää siirtää varmuuskopiolla.

## Päivitykset

Kun uusi versio julkaistaan, sovellus hakee sen taustalla seuraavalla avauskerralla ja näyttää ilmoituksen **Sovelluksesta on uusi versio → Päivitä**. Päivitys vaihtaa vain sovelluksen koodin. Kirjaukset ja asetukset säilyvät, koska ne ovat erillään IndexedDB:ssä.

## Kehitys

Tiedostot:

- `index.html` – ulkoasu ja tyylit
- `app.js` – käyttöliittymä ja toiminnot
- `calc.js` – laskenta (saldo, ruokatauko, kilometrikorvaus) ja varmuuskopioiden muunnos ja yhdistäminen
- `store.js` – IndexedDB-tallennus
- `sw.js` – service worker (offline-toiminta)
- `vendor/` – SheetJS (Excel, Apache 2.0) ja jsPDF (PDF, MIT); `fonts/` – Inter ja Space Grotesk (SIL OFL)

Paikallinen ajo ja testit (Node 20 tai uudempi):

```sh
npm start      # http://localhost:8000
npm test       # laskennan testit
```

Säännöt jatkokehitykseen, jotta tiedot eivät koskaan katoa:

1. **Nosta `VERSION` tiedostossa `sw.js`** aina kun julkaiset muutoksia, muuten puhelin jatkaa vanhalla versiolla.
2. **Tietokannan rakenne muutetaan vain migraatiolla.** Nosta `DB_VER` tiedostossa `store.js` ja lisää muutos `onupgradeneeded`-käsittelijään. Migraatio saa lisätä tai muuntaa tietoja, mutta ei koskaan poistaa tietovarastoa (object store) tai tietueita.
3. **Uudet kentät ovat valinnaisia** ja niille on oletusarvo luettaessa, jotta vanhat kirjaukset toimivat sellaisinaan.
4. **Varmuuskopion tuonti pysyy taaksepäin yhteensopivana:** jokainen vanha `version` (1, 2, …) pitää pystyä tuomaan. Lisää testi `tests/calc.test.js`-tiedostoon.
5. Poisto on aina pehmeä (`deleted_at`), ja jokaisella tietueella on `updated_at`. Ainoa pysyvä poisto on käyttäjän vahvistama poisto Poistetut kirjaukset -listasta.
