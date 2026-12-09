<div align="center">
  <img src="images/logo-640.png" alt="Elevkårens emblem" width="180">

  <h1>Elevkåren vid Praktiska Gymnasiet Kalmar</h1>
  <p><strong>Vi gör skoltiden bättre.</strong></p>
  <p>Gemenskap, elevinflytande och minnen för livet – tillsammans.</p>

  <p>
    <a href="https://praktiskaelevkaren.se">
      <img src="https://img.shields.io/badge/BES%C3%96K%20WEBBPLATSEN-praktiskaelevkaren.se-0a0f2c?style=for-the-badge" alt="Besök praktiskaelevkaren.se">
    </a>
  </p>
  <p>
    <a href="https://praktiskaelevkaren.se">Webbplats</a>
    &nbsp;·&nbsp;
    <a href="mailto:kontakt@praktiskaelevkaren.se">Kontakta elevkåren</a>
  </p>
</div>

---

## Välkommen!

Vi är Elevkåren vid Praktiska Gymnasiet Kalmar – en elevdriven och demokratisk gemenskap som arbetar för att göra skoltiden bättre för alla elever.

Här samlar vi information om elevkåren, vad vi gör och hur du kan vara med och påverka.

## Upptäck elevkåren

| | |
|:--|:--|
| **📰 Nyheter** | Håll dig uppdaterad om vad som händer och kommande aktiviteter. |
| **🤝 Om oss** | Läs om elevkårens uppdrag, idéer och engagemang. |
| **🏫 Styrelsen** | Lär känna eleverna som arbetar för att utveckla elevkåren. |
| **✨ Medlemskap** | Ta reda på hur du blir medlem och blir en del av gemenskapen. |
| **✉️ Kontakt** | Hör av dig med frågor, förslag eller idéer. |

## Vad vi står för

- **Elevinflytande** – elevernas röster ska bli hörda.
- **Gemenskap** – vi vill att fler ska känna sig välkomna och delaktiga.
- **Aktiviteter och evenemang** – vi skapar tillfällen att träffas och ha roligt.
- **Samarbete** – tillsammans kan vi göra skolan ännu bättre.

## Besök oss

Den senaste informationen finns alltid på vår webbplats:

**[praktiskaelevkaren.se](https://praktiskaelevkaren.se)**

Har du en fråga eller en idé? Skriv till [kontakt@praktiskaelevkaren.se](mailto:kontakt@praktiskaelevkaren.se).

---

## Upphovsrätt

© 2026 **Florian König**. Alla rättigheter förbehållna.

Upphovsrätten till originalkod och originaldesign som skapats av Florian König tillhör Florian König. Tredjepartsmaterial, externa varumärken, bibliotek och innehåll som tillhör andra rättighetsinnehavare omfattas av respektive ägares rättigheter och villkor.

---

<div align="center">
  <sub>Skapad med engagemang för eleverna på Praktiska Gymnasiet Kalmar.</sub>
</div>


### Tvåstegsverifiering (TOTP)

Frivilligt skydd för alla konton, även administratörer, via Profil → Säkerhet. Standard TOTP (SHA-1, 6 siffror, 30 sekunder); QR-koden genereras lokalt utan externa API:er. Vid aktivering visas åtta engångsreservkoder. Spara dessa separat. TOTP-nycklar krypteras med en domänseparerad nyckel härledd från den befintliga JWT_SECRET. Behåll den stabil: vid rotation kan befintliga TOTP-nycklar inte längre dekrypteras; användare behöver då lösenord och en reservkod för att avaktivera och konfigurera 2FA igen. Förlorad app och samtliga reservkoder kräver ett separat, verifierat återställningsförfarande; lösenordsbyte stänger inte av 2FA.

WebAuthn: passkeys och FIDO2-säkerhetsnycklar fungerar som alternativ till TOTP efter lösenordet. Upp till tio nycklar per konto, med användarverifiering (PIN/biometri). WebAuthn är bundet till https://praktiskaelevkaren.se och https://www.praktiskaelevkaren.se; lokal utveckling kan använda http://localhost. Nycklar kan registreras och tas bort efter lösenord och befintlig faktor. Reservkoder gäller även för nyckelbaserad 2FA. Inga privata WebAuthn-nycklar lagras av servern.
