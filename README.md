# Elevkåren vid Praktiska Gymnasiet Kalmar – webbplats

Komplett webbplats med nyhetssystem, styrelse, kontaktformulär och adminpanel.
**Frontend:** vanlig HTML/CSS/JS · **Backend:** Node.js + Express · **Databas:** MongoDB Atlas (Mongoose)

`index.html`, `style.css` (i `css/`) och övriga sidor ligger i projektets rotmapp.
Projektet kan köras både **på Netlify** och **lokalt / på egen server**.

> Sidorna hämtar nyheter, styrelse och inloggning från databasen. Därför fungerar de inte om du
> dubbelklickar på `index.html` – kör sajten via Netlify eller `npm start`.

---

## A. MongoDB Atlas (krävs i båda fallen)

1. Skapa ett konto på [mongodb.com/atlas](https://www.mongodb.com/atlas) och ett **gratis (M0) kluster**.
2. **Database Access** → skapa en databasanvändare (välj ett lösenord utan specialtecken, t.ex. bara bokstäver och siffror).
3. **Network Access** → **Add IP Address → Allow access from anywhere (`0.0.0.0/0`)**. Detta krävs för Netlify.
4. **Connect → Drivers** → kopiera anslutningssträngen och lägg till databasnamnet:
   `mongodb+srv://ANVANDARE:LOSENORD@kluster.mongodb.net/praktiska-elevkaren?retryWrites=true&w=majority`

---

## B. Publicera på Netlify

Netlify behöver bygga projektet (installera paket och skapa serverfunktionen), så du kan **inte** dra och släppa mappen. Använd GitHub (enklast):

1. Skapa ett konto på [github.com](https://github.com) och ett nytt **privat** repository.
2. Ladda upp **innehållet i projektmappen** (så att `index.html` och `netlify.toml` ligger i repots rot). `.env` laddas inte upp (den ignoreras av `.gitignore`).
   - Enklast: på GitHub → *Add file → Upload files* → dra in alla filer och mappar → *Commit*.
3. På [netlify.com](https://www.netlify.com): **Add new site → Import an existing project → GitHub** → välj repot.
   Inställningarna läses automatiskt från `netlify.toml`. Klicka **Deploy**.
4. Gå till **Site configuration → Environment variables** och lägg till:

   | Variabel | Värde |
   |---|---|
   | `MONGODB_URI` | din Atlas-anslutningssträng |
   | `JWT_SECRET` | lång slumpmässig text (se nedan) |
   | `COOKIE_SECURE` | `true` |
   | `ADMIN_EMAIL` | `kontakt@praktiskaelevkaren.se` |
   | `ADMIN_PASSWORD` | ditt första lösenord |
   | `ADMIN_NAME` | `Administratör` |

   Generera `JWT_SECRET`: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
5. **Deploys → Trigger deploy → Clear cache and deploy site.**
6. Öppna din Netlify-adress → klicka **Logga in**. Första anropet skapar administratören, styrelsen och en exempelnyhet i databasen.

**Alternativ med Netlify CLI:** `npm i -g netlify-cli`, `netlify login`, `netlify link`, sedan `netlify deploy --build --prod`.

**Egen domän:** Netlify → *Domain management → Add a domain*.

> Bilder du laddar upp i adminpanelen sparas i MongoDB (Netlify har inget beständigt filsystem). Stora bilder förminskas automatiskt i webbläsaren.

---

## C. Köra lokalt eller på egen server

Kräver Node.js 18+ (nodejs.org, LTS).

```bash
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
# fyll i MONGODB_URI och JWT_SECRET i .env
npm start
```
Öppna http://localhost:3000

---

## Inloggning och adminpanel

- Klicka **Logga in** i menyn eller gå till `/login.html` → du kommer till `/admin/`.
- Första administratören skapas från `ADMIN_EMAIL` / `ADMIN_PASSWORD` och sparas i databasen (lösenordet **krypterat med bcrypt**).
- **Det går inte att registrera sig.** Nya inloggningar skapas bara av en inloggad admin under **Inloggningar**, där du också byter e-post/lösenord eller tar bort inloggningar.
- Byt lösenord direkt efter första inloggningen. Lösenordet i miljövariabeln används bara om användaren inte redan finns.
- **Glömt lösenord?** Sätt `ADMIN_EMAIL`/`ADMIN_PASSWORD` i `.env`, kör `npm run reset-admin` (lokalt).

| Avsnitt | Funktion |
|---|---|
| Översikt | Statistik, senaste nyheter, snabbval |
| Nyheter | Skapa, redigera, radera, publicera/avpublicera, utkast, schemalagd publicering, bilder, kategorier, förhandsgranskning |
| Styrelsen | Lägg till, redigera, byt bild, ändra ordning, ta bort |
| Inloggningar | Hantera alla inloggningar |
| Meddelanden | Meddelanden från kontaktformuläret |
| Inställningar | eBas-länk, hero-text och bildspel, om-text, kontaktuppgifter, sociala medier |

## Felsökning

- **"Kunde inte ansluta till databasen"** → kontrollera `MONGODB_URI`, att lösenordet stämmer och att Atlas *Network Access* tillåter `0.0.0.0/0`.
- **"Servern saknar miljövariabeln …"** → lägg till variabeln i Netlify och gör en ny deploy.
- **Fel e-post eller lösenord** → kontrollera `ADMIN_EMAIL`/`ADMIN_PASSWORD`. Fanns användaren redan i databasen används det lösenord som sparats där.
- **Inloggningen fungerar inte på Netlify** → kontrollera att `COOKIE_SECURE=true` och att du använder `https://`-adressen.

## Projektstruktur

```
index.html, om-oss.html, styrelsen.html, nyheter.html,
bli-medlem.html, kontakt.html, login.html, nyhet.html (artikelmall), 404.html
css/style.css        Hela designen
js/                  app.js (sajten), login.js
images/              Logotyp och platshållare
admin/               Adminpanelen (index.html, admin.css, admin.js)
app.js               Express-appen (API + säkerhet)
server.js            Starta lokalt (npm start)
netlify/functions/   Serverfunktionen för Netlify
netlify.toml         Netlify-inställningar
config/, models/, routes/, middleware/, scripts/
```

## Säkerhet

Bcrypt-hashade lösenord, sessioner i httpOnly-cookie (SameSite=Strict), inloggningsspärr (10 försök / 15 min), CSP och säkerhetsrubriker, sanering av artikeltext, kontroll av uppladdade bilder, API:et för admin kräver alltid inloggning.
Adminpanelens HTML-filer är publika filer utan hemligheter – all data skyddas av inloggning på API-nivå.
