# Smart Golfcaddie

En mobilvänlig golfcaddie som körs direkt i webbläsaren (inga beroenden, ingen build).

- Avstånd till fram, mitten och bak på green samt till hinder (bunkrar, vatten, OB, träd): kortaste avstånd (carry) och bortre kant
- Höjdskillnad från banguiden ger "spelas som"-avstånd
- Välj klubba, tryck **Slå med …**: slaget mäts automatiskt med GPS och sparas
- Snittavstånd per klubba byggs upp av dina egna slag (extremvärden filtreras bort) och används för klubbförslag och varning om att spridningen kan hamna i ett hinder
- Greenlutning visas som pilar och text (medlut, uppför, bryter vänster/höger) sett från din position
- Importera egna banguider som JSON
- Score, statistik och rundhistorik i flikar längst ner
- Greenbild från banguiden som går att förstora
- Fungerar offline efter första besöket och håller skärmen tänd
- Demoläge med fiktiv bana, så du kan testa hemma

## Lägg på GitHub och kör på mobilen

1. Skapa ett nytt repo och ladda upp filerna (`index.html`, `app.js`, `data/`, `README.md`).
2. Gå till **Settings → Pages**, välj branch `main` och mappen `/ (root)`.
3. Öppna adressen `https://<ditt-användarnamn>.github.io/<repo>/` på mobilen och tillåt platsåtkomst. GPS kräver https, vilket GitHub Pages ger.
4. Lägg till på hemskärmen för snabb åtkomst.

Lokalt: `python3 -m http.server` i mappen och öppna `http://localhost:8000` (testa med Demoläge).

## Så fungerar slagspårningen

1. Välj klubba, tryck **Slå med 7-järn** vid bollen. Startpositionen sparas.
2. Gå till bollen och tryck **Bollen ligger här** (eller tryck på nästa slag, så avslutas det förra automatiskt).
3. Avståndet sparas på klubban. Slag kortare än 15 m ignoreras (misstag, putter, droppar). **Ångra** kastar ett pågående slag.

Klubbans värde = ditt snitt blandat med startvärdet (räknas som 2 slag) tills du har många egna slag. Startvärdena kan ändras under **Min bag**.

Mätt är *totalt* avstånd (inte carry), så hinderlogiken är en uppskattning med klubbans spridning (standardavvikelse).

## Banguideformat (JSON)

Importera via **Data → Importera banguide**. Se `data/demobana.json` för ett komplett exempel.

```json
{
  "name": "Min bana",
  "holes": [{
    "number": 1, "par": 4,
    "tee":   { "lat": 58.0, "lng": 15.0, "ele": 30 },
    "green": {
      "front":  { "lat": 58.003, "lng": 15.0002 },
      "center": { "lat": 58.0031, "lng": 15.0002 },
      "back":   { "lat": 58.0032, "lng": 15.0002 },
      "ele": 22,
      "slope": [ { "lat": 58.0031, "lng": 15.0002, "fall": 180, "pct": 2.5 } ]
    },
    "profile": [[0, 30], [120, 34], [250, 27], [340, 22]],
    "hazards": [
      { "type": "bunker", "name": "Fairwaybunker vä", "points": [[58.0019, 14.9999], [58.0020, 15.0000], [58.0019, 15.0001]] }
    ]
  }]
}
```

- `ele` är höjd över havet i meter. `profile` är valfri: `[meter från tee, höjd]`. Utan den räknas höjden linjärt mellan tee och green.
- `green.image` är valfri: en bildadress eller en inbäddad bild (`data:image/...`) på greenen som visas och kan förstoras.
- `slope.fall` är kompassriktningen (0–360°) som bollen rullar mot, `pct` är lutningen i procent. Lägg gärna flera punkter per green.
- `type` för hinder: `bunker`, `water`, `ob`, `trees`. Hinder är polygoner med `[lat, lng]`-punkter.

Tips: banpunkter kan ritas på geojson.io eller tas ur OpenStreetMap och konverteras till formatet ovan. Höjder kan hämtas från Lantmäteriets höjddata.

## Banor utan koordinater (Lindö Dal)

`data/lindodal.json` innehåller bara par och index per hål. Första gången du spelar ett hål markerar du tee och mitten av green med GPS (flik Spela). Då räknas fram och bak ut automatiskt och allt sparas i telefonen. Höjd och greenlutning saknas tills de läggs in i banguiden.

## Begränsningar

GPS i mobil är oftast ±3–5 m. Det finns ingen vindhantering, ingen automatisk banhämtning från OpenStreetMap och ingen direkt GeoJSON-import. Det är naturliga nästa steg.
