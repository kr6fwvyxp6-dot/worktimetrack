# Ohjeet tähän repositorioon

Sovellus on yhden käyttäjän PWA iPhonelle, tiedot vain IndexedDB:ssä. Käyttäjä käyttää sovellusta oikeasti: tietojen säilyminen päivityksissä on tärkein vaatimus.

- Lue README:n kohta "Säännöt jatkokehitykseen" ennen muutoksia. Lyhyesti: nosta `VERSION` (sw.js) jokaisessa julkaisussa, skeemamuutokset vain `DB_VER`-migraatiolla (store.js), joka ei koskaan poista dataa, uudet kentät valinnaisia, vanhat varmuuskopioversiot tuotavissa, poisto aina pehmeä (pysyvä poisto vain käyttäjän vahvistamana Poistetut kirjaukset -listasta).
- Jos lisäät tiedoston, lisää se `FILES`-listaan tiedostossa `sw.js`.
- Aja `npm test` ennen committia. Laskenta kuuluu `calc.js`:ään, jotta sen voi testata.
- Käyttöliittymä ja README suomeksi.
