// Systeemoverzicht voor beheerders (hoe de site in elkaar zit, welke diensten, wat te doen
// bij storingen). Bron: D:\TMP\Soulex\systeemschema.html (lokaal); bij wijzigingen dit bestand
// opnieuw genereren. Geen wachtwoorden of sleutels hierin: de repo is openbaar.
export const SYSTEM_OVERVIEW_HTML = `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Soulex oefenruimte systeemoverzicht</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Zilla+Slab:wght@600;700&display=swap" rel="stylesheet">
<style>
/* VOICE work: a reference document for a board member who takes over
   IDEA the patch plan of a rehearsal room: what is plugged into what, labelled on every cable
   PICTURE one wiring diagram of the site and the services around it
   COLOUR white ground, Soulex petrol dominant, orange accent for the one key account; night petrol
   TYPE Zilla Slab (as on the site) + Geist
   LAYOUT title and conclusion, the diagram full width, then tables and checklists in one column */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#0b2a38);--ink:light-dark(#0f2530,#e4f0f4);--mute:light-dark(#4b6370,#9fbcc8);--petrol:light-dark(#175670,#5fb3d3);--petrol-ink:#ffffff;--panel:light-dark(#eef6f9,#11384a);--line:light-dark(#c9dde5,#28546a);--orange:light-dark(#d4560a,#ff8a3d)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Geist,system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px)}
.wrap{max-width:1100px;margin:0 auto}
h1,h2{font-family:"Zilla Slab",Georgia,serif;letter-spacing:-.02em;line-height:1.08;margin:0;text-wrap:balance}
h1{font-size:clamp(32px,4.6vw,48px);color:var(--petrol)}
h2{font-size:clamp(24px,3vw,30px);margin-bottom:12px}
p{margin:0 0 12px;max-width:70ch}
a{color:var(--petrol)}
code{font-size:14px;background:var(--panel);padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}
.lead{font-size:18px;margin-top:14px}
.key{display:inline-block;border:2px solid var(--orange);border-radius:8px;padding:2px 10px;font-weight:600;white-space:nowrap}
.top{background:var(--panel);border-bottom:1px solid var(--line)}
.scroll{overflow-x:auto}
.nav{display:flex;gap:18px;flex-wrap:wrap;margin-top:18px;font-size:15px}
figure{margin:0}
.diagram{min-width:780px;width:100%;height:auto;display:block;color:var(--ink)}
figcaption{color:var(--mute);font-size:14px;margin-top:10px;max-width:80ch}
.d-box{fill:var(--bg);stroke:var(--line);stroke-width:1.5}
.d-site{fill:var(--petrol)}
.d-key{fill:var(--bg);stroke:var(--orange);stroke-width:2.5}
.d-t{font:600 15px Geist,system-ui,sans-serif;fill:currentColor}
.d-s{font:13px Geist,system-ui,sans-serif;fill:var(--mute)}
.d-w{fill:var(--petrol-ink)}
.d-ws{font:13px Geist,system-ui,sans-serif;fill:#d6ecf4}
.d-l{font:12.5px Geist,system-ui,sans-serif;fill:currentColor;paint-order:stroke;stroke:var(--bg);stroke-width:5px}
.d-a{stroke:currentColor;stroke-width:1.6;fill:none}
.d-dash{stroke-dasharray:5 5}
.d-o{stroke:var(--orange)}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;vertical-align:top;padding:10px 12px 10px 0;border-bottom:1px solid var(--line)}
th{font-weight:600;color:var(--mute);font-size:14px}
td:first-child{font-weight:600;white-space:nowrap}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:28px 48px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px 20px}
ol,ul{margin:0;padding-left:22px}
li{margin-bottom:8px}
.time{font-weight:600;white-space:nowrap;color:var(--petrol)}
.sched{list-style:none;padding:0}
.sched li{display:grid;grid-template-columns:7.5em minmax(0,1fr);gap:12px;padding:10px 0;border-bottom:1px solid var(--line);margin:0}
.small{font-size:14px;color:var(--mute)}
@media(max-width:600px){table{font-size:14px}th,td{padding:8px 4px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}.stack td{display:flow-root;border:0;padding:3px 0;padding-inline-start:7em}.stack td::before{content:attr(data-l);float:inline-start;width:6.5em;margin-inline-start:-7em;color:var(--mute);font-weight:400}.stack td:first-child{white-space:normal}.sched li{grid-template-columns:1fr}}
</style>
<script>new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})</script>
</head>
<body>

<header class="band top">
  <div class="wrap">
    <p style="margin-bottom:14px"><a href="/admin/handleiding">← Terug naar de handleiding beheer</a></p>
    <h1>Zo werkt de boekingssite van de oefenruimte</h1>
    <p class="lead">De site op <strong>oefenruimte.soulex.nl</strong> is één programma dat vijf diensten aan elkaar knoopt: Vercel (hosting), GitHub (de code), Supabase (de gegevens), Mollie (betalingen) en Resend (mail). Bij al die diensten log je in met <span class="key">beheer@soulex.nl</span>. Wie die mailbox heeft, kan overal bij.</p>
    <nav class="nav scroll" aria-label="Onderdelen">
      <a href="#schema">Schema</a><a href="#diensten">Diensten en inloggen</a><a href="#automatisch">Wat vanzelf gaat</a><a href="#overnemen">Als je het overneemt</a><a href="#storing">Als er iets misgaat</a>
    </nav>
  </div>
</header>

<section class="band" id="schema">
  <div class="wrap">
    <h2>Alles draait om de website; de diensten eromheen doen elk één ding</h2>
    <figure>
      <div class="scroll">
      <svg class="diagram" viewBox="0 0 1000 580" role="img" aria-label="Schema: bands en bestuur gebruiken de website. De website draait bij Vercel, haalt nieuwe versies uit GitHub, bewaart gegevens in Supabase, laat betalen via Mollie en mailt via Resend. De Borgh krijgt mail over vrijgekomen tijden. De mailbox beheer@soulex.nl is de inlog van alle diensten.">
        <defs>
          <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker>
          <marker id="ao" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--orange)"/></marker>
        </defs>

        <!-- links: gebruikers -->
        <rect class="d-box" x="20" y="150" width="200" height="86" rx="10"/>
        <text class="d-t" x="40" y="182">Bands</text>
        <text class="d-s" x="40" y="204">boeken, betalen,</text>
        <text class="d-s" x="40" y="222">"Mijn boekingen"</text>

        <rect class="d-box" x="20" y="300" width="200" height="86" rx="10"/>
        <text class="d-t" x="40" y="332">Bestuur</text>
        <text class="d-s" x="40" y="354">/admin, eigen account</text>
        <text class="d-s" x="40" y="372">per beheerder</text>

        <!-- midden: de site -->
        <rect class="d-site" x="370" y="160" width="270" height="220" rx="14"/>
        <text class="d-t d-w" x="394" y="196" style="font-size:17px">oefenruimte.soulex.nl</text>
        <text class="d-ws" x="394" y="220">de website (Next.js)</text>
        <text class="d-ws" x="394" y="250">draait bij Vercel</text>
        <text class="d-ws" x="394" y="274">elke ochtend: rekeningen,</text>
        <text class="d-ws" x="394" y="292">herinneringen, De Borgh</text>
        <text class="d-ws" x="394" y="322">geheime sleutels staan in</text>
        <text class="d-ws" x="394" y="340">Vercel, niet in de code</text>

        <!-- boven: GitHub -->
        <rect class="d-box" x="395" y="20" width="220" height="70" rx="10"/>
        <text class="d-t" x="415" y="50">GitHub</text>
        <text class="d-s" x="415" y="72">de code (openbaar)</text>
        <line class="d-a" x1="505" y1="90" x2="505" y2="158" marker-end="url(#ar)"/>
        <text class="d-l" x="515" y="130">nieuwe versie = live</text>

        <!-- rechts: diensten -->
        <rect class="d-box" x="780" y="40" width="200" height="74" rx="10"/>
        <text class="d-t" x="800" y="70">Supabase</text>
        <text class="d-s" x="800" y="92">database: alle gegevens</text>

        <rect class="d-box" x="780" y="170" width="200" height="74" rx="10"/>
        <text class="d-t" x="800" y="200">Mollie</text>
        <text class="d-s" x="800" y="222">betalingen, terugstorten</text>

        <rect class="d-box" x="780" y="300" width="200" height="74" rx="10"/>
        <text class="d-t" x="800" y="330">Resend</text>
        <text class="d-s" x="800" y="352">verstuurt alle mails</text>

        <rect class="d-box" x="780" y="430" width="200" height="74" rx="10"/>
        <text class="d-t" x="800" y="460">De Borgh</text>
        <text class="d-s" x="800" y="482">zalenplanner (MRBS)</text>

        <!-- pijlen gebruikers -> site -->
        <line class="d-a" x1="220" y1="193" x2="368" y2="215" marker-start="url(#ar)" marker-end="url(#ar)"/>
        <text class="d-l" x="236" y="180">via de browser</text>
        <line class="d-a" x1="220" y1="343" x2="368" y2="325" marker-start="url(#ar)" marker-end="url(#ar)"/>
        <text class="d-l" x="236" y="366">beheren</text>

        <!-- site -> diensten -->
        <path class="d-a" d="M640 190 C 710 190, 710 77, 778 77" marker-start="url(#ar)" marker-end="url(#ar)"/>
        <text class="d-l" x="650" y="130">leest en</text>
        <text class="d-l" x="650" y="146">schrijft</text>
        <line class="d-a" x1="640" y1="230" x2="778" y2="207" marker-end="url(#ar)"/>
        <line class="d-a" x1="778" y1="225" x2="640" y2="250" marker-end="url(#ar)"/>
        <text class="d-l" x="652" y="207">betaling maken</text>
        <text class="d-l" x="660" y="270">"betaald"</text>
        <path class="d-a" d="M640 330 L 778 337" marker-end="url(#ar)"/>
        <text class="d-l" x="660" y="322">mail sturen</text>

        <!-- Resend -> mailboxen -->
        <path class="d-a d-dash" d="M880 374 L 880 428" marker-end="url(#ar)"/>
        <text class="d-l" x="890" y="406">vrijgekomen tijden</text>
        <path class="d-a" d="M780 360 C 600 420, 300 420, 140 388" marker-end="url(#ar)"/>
        <text class="d-l" x="410" y="420">bevestigingen, rekeningen, meldingen</text>

        <!-- bestuur -> De Borgh met de hand -->
        <path class="d-a d-dash" d="M120 386 L 120 545 L 880 545 L 880 506" marker-end="url(#ar)"/>
        <text class="d-l" x="140" y="536">vaste tijden met de hand in hun planner zetten (tab Zalenplanner helpt)</text>

        <!-- de sleutel: mailbox -->
        <rect class="d-key" x="395" y="430" width="250" height="74" rx="10"/>
        <text class="d-t" x="415" y="460">Mailbox beheer@soulex.nl</text>
        <text class="d-s" x="415" y="482">inlog en wachtwoordherstel</text>
        <text class="d-s" x="415" y="498">van alle diensten</text>
      </svg>
      </div>
      <figcaption>Doorgetrokken lijnen gaan vanzelf; gestippelde lijnen zijn mail aan De Borgh (alleen als die instelling aan staat) of handwerk. Bands en bestuur zien alleen de website; de diensten rechts ziet alleen wie onderhoud doet.</figcaption>
    </figure>
  </div>
</section>

<section class="band top" id="diensten">
  <div class="wrap">
    <h2>Zeven plekken, één inlognaam</h2>
    <p>Overal is de gebruikersnaam <strong>beheer@soulex.nl</strong>, behalve in het beheer van de site zelf (ieder bestuurslid een eigen account) en de planner van De Borgh. Wachtwoorden staan niet op deze pagina; die krijg je van wie het nu beheert.</p>
    <div class="scroll">
    <table class="stack">
      <thead><tr><th>Dienst</th><th>Adres</th><th>Waarvoor</th><th>Wat je er zelf doet</th></tr></thead>
      <tbody>
        <tr><td>Boekingssite</td><td><a href="https://oefenruimte.soulex.nl">oefenruimte.soulex.nl</a><br><a href="https://oefenruimte.soulex.nl/admin">…/admin</a></td><td>Boeken, vaste plekken, betalen; het beheer voor het bestuur</td><td>Bijna al het dagelijkse werk: leden, abonnementen, betalingen, sleutels, instellingen. Eigen beheerdersaccount per bestuurslid.</td></tr>
        <tr><td>Mailbox</td><td><a href="https://mail.zxcs.nl/">mail.zxcs.nl</a></td><td>Het adres beheer@soulex.nl</td><td>Mails van bands lezen; wachtwoord vergeten bij een dienst? De herstelmail komt hier binnen.</td></tr>
        <tr><td>Vercel</td><td><a href="https://vercel.com/soulex1">vercel.com/soulex1</a></td><td>Hier draait de website (gratis Hobby-plan)</td><td>Zien of een nieuwe versie gelukt is (Deployments), foutmeldingen (Logs), geheime sleutels (Settings → Environment Variables).</td></tr>
        <tr><td>GitHub</td><td><a href="https://github.com/soulex-muziekvereniging/oefenruimte-booking">github.com/soulex-muziekvereniging/…</a></td><td>De code; openbaar, dus nooit wachtwoorden of persoonsgegevens erin</td><td>Alleen nodig om de site te veranderen. Elke wijziging op <code>main</code> staat binnen een paar minuten live.</td></tr>
        <tr><td>Supabase</td><td><a href="https://supabase.com/dashboard">supabase.com/dashboard</a></td><td>De database met alle boekingen, leden, betalingen en instellingen</td><td>Meekijken in de tabellen; database-aanpassingen ("migraties") met de hand in de SQL Editor.</td></tr>
        <tr><td>Mollie</td><td><a href="https://my.mollie.com">my.mollie.com</a></td><td>iDEAL en andere betalingen</td><td>Betalingen en terugbetalingen inzien, uitbetalingen naar de bank van de vereniging.</td></tr>
        <tr><td>Resend</td><td><a href="https://resend.com">resend.com</a></td><td>Verstuurt de mails namens beheer@soulex.nl</td><td>Nagaan of een mail echt is aangekomen (Emails: Delivered of Bounced).</td></tr>
        <tr><td>De Borgh</td><td><a href="https://deborghbudel.nl/mrbs/">deborghbudel.nl/mrbs</a></td><td>Planner van het gemeenschapshuis, ruimte 0.37</td><td>Vaste tijden invoeren (eigen inlog bij De Borgh). Verwijderen kan alleen De Borgh zelf, via mail of telefoon.</td></tr>
      </tbody>
    </table>
    </div>
    <p class="small" style="margin-top:12px">Het adres oefenruimte.soulex.nl en de mail-instellingen voor Resend staan in de DNS van het domein soulex.nl, bij ZXCS (dezelfde partij als de webmail).</p>
  </div>
</section>

<section class="band" id="automatisch">
  <div class="wrap cols">
    <div>
      <h2>Wat vanzelf gaat</h2>
      <ul class="sched">
        <li><span class="time">Direct</span><span>Band betaalt bij Mollie → Mollie meldt "betaald" aan de site → boeking staat vast → bevestiging per mail via Resend.</span></li>
        <li><span class="time">± 6:00</span><span>Ochtendronde De Borgh: vrijgekomen tijden in één mail naar De Borgh (alleen als dat in Instellingen aan staat).</span></li>
        <li><span class="time">± 7:00</span><span>Ochtendronde rekeningen: nieuwe rekeningen, herinneringen, laatste waarschuwingen; vaste plekken waarvoor na de vervaltermijn niet betaald is, vervallen. Wat er verstuurd is, staat in de tab Betalingen.</span></li>
      </ul>
      <p class="small" style="margin-top:10px">In de zomertijd een uur later.</p>
    </div>
    <div>
      <h2>Het ritme van een vaste plek</h2>
      <ul class="sched">
        <li><span class="time">7 dagen vooraf</span><span>Rekening voor de volgende 4 weken, met betaallink. Al geannuleerde keren staan er niet op; later geannuleerde keren worden op de volgende rekening verrekend.</span></li>
        <li><span class="time">+ 7 dagen</span><span>Herinnering als er nog niet betaald is.</span></li>
        <li><span class="time">7 dagen voor einde</span><span>Laatste waarschuwing.</span></li>
        <li><span class="time">Na termijn</span><span>Vaste plek vervalt, het dagdeel komt vrij (termijn standaard 21 dagen, instelbaar).</span></li>
      </ul>
    </div>
  </div>
</section>

<section class="band top" id="overnemen">
  <div class="wrap cols">
    <div>
      <h2>Als je het overneemt</h2>
      <ol>
        <li><strong>Zorg dat je in de mailbox beheer@soulex.nl kunt.</strong> Daarmee kom je via "wachtwoord vergeten" bij elke dienst.</li>
        <li><strong>Laat een beheerdersaccount voor je aanmaken</strong> op de site (Instellingen → Beheerders), zodat je niet op andermans account werkt.</li>
        <li><strong>Het meeste regel je in /admin.</strong> Tarieven, betaaltermijnen, hoe ver vooruit geboekt mag worden, wie meldingen krijgt, de sleutelbeheerder (sleuteloverdracht bij losse boekingen), een testband om mee te proberen en het boekjaar staan allemaal onder Instellingen; de mail aan De Borgh onder Zalenplanner. Daar hoef je geen code voor aan te raken.</li>
        <li><strong>Voor de rest is er documentatie in GitHub:</strong> <code>BESTUUR.md</code> (spelregels en afspraken), <code>HANDLEIDING.md</code> (voor bands, ook op de site onder /handleiding) en <code>README.md</code> (techniek).</li>
      </ol>
    </div>
    <div class="panel">
      <h2>Geheime sleutels</h2>
      <p>De site praat met Supabase, Mollie en Resend via geheime sleutels die alleen in Vercel staan. Ze <strong>verlopen niet</strong>. Vernieuwen hoeft alleen als er een uitgelekt kan zijn, of als iemand met toegang uit het bestuur stopt:</p>
      <ol>
        <li>Nieuwe sleutel aanmaken bij de dienst.</li>
        <li>In Vercel → Settings → Environment Variables invullen.</li>
        <li>Deployments → Redeploy.</li>
        <li>Pas daarna de oude sleutel intrekken.</li>
      </ol>
    </div>
  </div>
</section>

<section class="band" id="storing">
  <div class="wrap">
    <h2>Als er iets misgaat: waar je kijkt</h2>
    <div class="scroll">
    <table class="stack">
      <thead><tr><th>Wat je merkt</th><th>Eerst kijken</th><th>Daarna</th></tr></thead>
      <tbody>
        <tr><td>Site laadt niet</td><td>Vercel → Deployments: is de laatste versie rood?</td><td>Terug naar de vorige werkende versie met "Instant Rollback".</td></tr>
        <tr><td>Band krijgt geen mail</td><td>Tab Betalingen (verzendlog) en Resend → Emails</td><td>Bounced: e-mailadres van het lid aanpassen in de tab Leden.</td></tr>
        <tr><td>Betaald, maar staat open</td><td>Mollie: is de betaling echt "betaald"?</td><td>Vercel → Logs zoeken op "webhook"; in het beheer kan een rekening ook met de hand op betaald.</td></tr>
        <tr><td>Iets klopt niet in de gegevens</td><td>Supabase → Table Editor</td><td>Liever corrigeren via /admin dan in de tabellen; daar blijven mails en controles kloppen.</td></tr>
        <tr><td>Rekening of mail ging niet vanzelf</td><td>Tab Betalingen: staat de laatste ochtendronde erin?</td><td>Instellingen: staan rekeningen aan? Vercel → Settings → Cron Jobs.</td></tr>
      </tbody>
    </table>
    </div>
    <p class="small" style="margin-top:16px">Stand van zaken: 7 december 2026.</p>
  </div>
</section>

</body>
</html>
`;
