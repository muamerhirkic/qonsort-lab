# Qonsort Lab: postavljanje na vlastiti hosting

Ovaj paket je kompletna web aplikacija za Q metodologiju: registracija istraživača, prikupljanje odgovora preko linka, analiza i izvoz. Radi na običnom web hostingu s PHP-om, nije potreban nikakav poseban server ni alati.

## Šta je u paketu

| Datoteka | Šta je |
|---|---|
| `index.html` | Cijela aplikacija (sučelje, analiza, grafikoni). |
| `api.php` | Server: nalozi, projekti, odgovori, automatsko brisanje. |
| `config.sample.php` | Predložak postavki, kopirate ga u `config.php`. |
| `legal/` | Politika privatnosti, Uslovi korištenja i Ugovor o obradi podataka (BHS i EN). **Ovo su predlošci i treba da ih pregleda pravnik.** |
| `fonts/`, `fonts.css` | Font Plus Jakarta Sans, na vašem serveru (bez Google Fonts, zbog GDPR-a). |
| `data/` | Ovdje se automatski pravi baza (ako koristite SQLite). |
| `.htaccess` | Sigurnosna pravila za Apache server. |
| `methods/`, `what-is-q-methodology/`, `q-methodology-fields/`, `q-resources/` | Statične kopije informativnih stranica, da ih Google može indeksirati. Rade kad je aplikacija u korijenu domene. |
| `sitemap.xml`, `robots.txt` | Za pretraživače. |

## Šta vam treba

1. **Domena**, npr. `qonsortlab.org`. Kupuje se kod registrara (za `.ba` preko NIC.ba ili ovlaštenog prodavca; za `.com/.org` npr. Cloudflare, Namecheap, Porkbun). Najčešće je može prodati i sam hosting.
2. **Web hosting** sa:
   - PHP **8.1 ili novijim**, s uključenim PDO SQLite (ili MySQL/MariaDB),
   - besplatnim SSL certifikatom (HTTPS, npr. Let's Encrypt), obavezno,
   - Apache serverom (`.htaccess`), što je standard na većini hostinga s cPanelom,
   - mogućnošću slanja e-maila iz PHP-a (za „zaboravljenu lozinku“).

   **Gdje?** Ako će studije imati učesnike ili istraživače iz EU, najjednostavnije je pravno izabrati hosting sa serverima **u EU** (npr. Njemačka, Austrija, Holandija), tada nema pitanja prijenosa podataka izvan EU. Za studije samo s učesnicima iz BiH, domaći hosting (npr. BH Telecom) je sasvim u redu, uz domaći zakon o zaštiti ličnih/osobnih podataka. Prije kupovine provjerite da paket ima PHP 8.1+ i SSL.

## Postavljanje, korak po korak

1. **Povežite domenu s hostingom** (ako ih ne kupujete na istom mjestu, hosting vam daje „nameservere“ koje upišete kod registrara).
2. **Uključite HTTPS** u kontrolnom panelu hostinga (obično „SSL/TLS“ → Let's Encrypt).
3. **Prenesite datoteke**: u cPanelu otvorite *File Manager* → `public_html` → *Upload* i otpakujte ZIP tako da `index.html` bude direktno u `public_html` (ili u podfolderu, npr. `public_html/qonsort`, ako želite adresu `domena.ba/qonsort`).
4. **Napravite `config.php`**: kopirajte `config.sample.php` u `config.php` i upišite:
   - `secret`: dug nasumičan niz (40+ znakova). Možete ga dobiti npr. s generatora lozinki;
   - podatke operatera (`operator_name`, `operator_email`, `operator_address`): to ste vi ili vaša organizacija; ovi podaci se ispisuju u pravnim dokumentima;
   - `hosting_provider` i `hosting_location`: naziv hosting firme i država servera;
   - `site_url` (npr. `https://qonsortlab.org`) i `mail_from` (npr. `no-reply@qonsortlab.org`);
   - slanje e-maila preko SMTP-a (preporučeno, da potvrde i resetovanje lozinke ne idu u spam): `smtp_host`, `smtp_port`, `smtp_secure`, `smtp_user`, `smtp_pass`. Na Hetzneru: `mail.your-server.de`, port `587`, `'tls'` (port 465 Hetzner odbija sa web hostinga), korisnik je puna adresa sandučeta. `mail_from` mora biti ta ista adresa;
   - `require_verification` => `true`: novi istraživači moraju potvrditi e-mail prije prve prijave.
5. **Baza**:
   - *SQLite (preporučeno, nema podešavanja):* ništa ne radite, baza se sama napravi u `data/`. Ako hosting dozvoljava, bolje je bazu staviti **izvan** `public_html` (npr. `'db_dsn' => 'sqlite:/home/KORISNIK/qonsort-data/qonsort.sqlite'`), i taj folder napraviti ručno.
   - *MySQL/MariaDB:* u cPanelu napravite bazu i korisnika, pa u `config.php` upišite `'db_dsn' => 'mysql:host=localhost;dbname=IME;charset=utf8mb4'`, `db_user` i `db_pass`. Tabele se prave same. (Paket je detaljno testiran sa SQLite-om; MySQL je podržan, ali prvo isprobajte cijeli tok.)
6. **Uključite preusmjeravanje na HTTPS**: u `.htaccess` uklonite `#` ispred tri reda pri dnu.
7. **Isprobajte**: otvorite domenu → registrujte se → „Dodaj primjer projekta“ → „Probaj kao učesnik“ (najbolje u privatnom prozoru preglednika) → provjerite odgovore, analizu i izvoz. Zatim isprobajte „Zaboravljena lozinka“ da vidite stiže li e-mail.
8. Ako ne želite da se bilo ko registruje, u `config.php` postavite `'registration_open' => false` (postojeći nalozi i dalje rade).

## GDPR: šta morate uraditi vi (operater)

Platforma je napravljena tako da prikuplja što manje podataka: učesnici se ne registruju i ne dobijaju kolačiće, IP adrese se ne čuvaju (samo dnevno promjenjiv otisak za zaštitu od zloupotrebe, briše se nakon 24 sata), nema analitike ni servisa trećih strana, svaki istraživač vidi samo svoje studije, a odgovori se automatski brišu po isteku roka. Ali pravna usklađenost zavisi i od vas:

- [ ] **Neka pravnik pregleda** `legal/*.html` (posebno Ugovor o obradi podataka) i prilagodi ih vašoj situaciji i zakonu države u kojoj ste.
- [ ] Popunite podatke operatera i hostinga u `config.php`.
- [ ] **Potpišite ugovor o obradi podataka s hosting firmom** (većina ga nudi u korisničkom panelu), jer je hosting vaš podobrađivač.
- [ ] Vodite **evidenciju aktivnosti obrade** (kratak dokument: koje podatke, zašto, gdje, koliko dugo; sve piše u Politici privatnosti).
- [ ] Imajte **plan za povredu podataka**: ko provjerava, kako obavještavate istraživače (rok iz ugovora: 48 sati) i nadzorno tijelo.
- [ ] **Rezervne kopije**: uključite automatske kopije kod hostinga i povremeno preuzmite `data/qonsort.sqlite` na šifrovani disk. Znajte koliko dugo hosting čuva kopije (to piše u Politici privatnosti).
- [ ] Redovno ažurirajte PHP verziju u panelu hostinga.
- [ ] Kad promijenite pravne dokumente, promijenite datum verzije `LEGAL_VERSION` u `api.php` i u `index.html` (traži se tekst `LEGAL_VERSION`), da novi istraživači prihvate novu verziju; postojeće obavijestite e-mailom.

## Šta platforma (još) nema

- dvofaktorsku prijavu,
- administratorski panel (nalozi se po potrebi uređuju direktno u bazi),
- slike umjesto izjava, dijeljenje studije s koautorom i spajanje više projekata u jednu analizu.

## Sigurnosne kopije

Podaci postoje na tri mjesta:

1. **Dnevna kopija u aplikaciji.** `api.php` jednom dnevno napravi kopiju baze u `data/backups/` (`qonsort-GGGG-MM-DD.sqlite`) i čuva posljednjih 14. Broj dana mijenjate sa `'backup_days'` u `config.php`. Folder je zatvoren za web.
2. **Hetznerov backup.** Webhosting paketi imaju kopije 14 dana. Vraćanje: konsoleH → Services → Backup.
3. **Kopija van servera.** Jednom sedmično preuzmite FileZillom najnoviju datoteku iz `data/backups/` i čuvajte je na šifriranom disku ili u šifriranoj arhivi. Sadrži lične podatke učesnika.

Ne kopirajte direktno `data/qonsort.sqlite` dok sajt radi: baza koristi WAL način i najnovije promjene mogu biti u `qonsort.sqlite-wal`. Kopije u `backups/` su uvijek potpune.

**Vraćanje iz kopije:** preimenujte trenutni `data/qonsort.sqlite` (npr. u `qonsort-pokvarena.sqlite`), obrišite `qonsort.sqlite-wal` i `qonsort.sqlite-shm` ako postoje, pa željenu kopiju iz `backups/` kopirajte u `data/` pod imenom `qonsort.sqlite`.

## E-mail bez spama (DNS)

U DNS postavkama domene (kod Hetznera: konsoleH ili DNS Console) trebaju postojati tri zapisa:

- **SPF** (TXT na `@`): `v=spf1 include:spf.your-server.de ~all`
- **DKIM**: uključite DKIM za domenu u konsoleH (Mail → DKIM) i objavite TXT zapis koji vam ponudi.
- **DMARC** (TXT na `_dmarc`): `v=DMARC1; p=none; rua=mailto:vasa@adresa`

Provjera: pošaljite reset lozinke na Gmail, otvorite poruku → „Prikaži original“. SPF, DKIM i DMARC trebaju biti PASS.

## Provjera statistike

Rezultati se poklapaju s R paketom `qmethod` 1.8.4: provjereno na 213 analiza (Lipsetov skup podataka i 13 simuliranih studija, od toga 5 sa slobodnom raspodjelom; PCA i centroid; varimax, bez rotacije, ručna rotacija i ručne oznake). Poklapaju se opterećenja, oznake, z-vrijednosti, faktorski nizovi te razlikovne i konsenzus izjave. Detalji su na stranici `/methods/`. Za svaku studiju u kartici *Izvoz* možete preuzeti R skriptu koja ponovi analizu u qmethodu i sama javi grešku ako se rezultat razlikuje.
