# Qonsort Lab: installing on your own hosting

1. Hosting with **PHP 8.1+**, PDO SQLite (or MySQL/MariaDB), free SSL (HTTPS) and Apache (`.htaccess`). For studies with EU participants, choose servers in the EU.
2. Upload and unzip into `public_html`. (A subfolder also works, but the static info pages for search engines expect the domain root.)
3. Copy `config.sample.php` to `config.php` and fill in `secret` (40+ random characters), the operator details, hosting provider and location, `site_url` and `mail_from`. For reliable e-mail set the `smtp_*` keys (Hetzner: `mail.your-server.de`, 587, `'tls'`, user = full mailbox address, `mail_from` = the same address) and keep `require_verification` on. Add SPF, DKIM and DMARC records to your DNS.
4. Database: SQLite needs nothing (created in `data/`; ideally move it outside the web root). For MySQL set `db_dsn`, `db_user`, `db_pass`; tables are created automatically.
5. Enable HTTPS and uncomment the redirect at the bottom of `.htaccess`.
6. Test: register → “Add a sample study” → “Try as participant” in a private window → responses, analysis, export → “Forgot password”.
7. GDPR: have a lawyer review `legal/*.html`; sign a DPA with your hosting provider; keep a record of processing; plan for breaches (48 h notice to researchers); set up backups; bump `LEGAL_VERSION` in `api.php` and `index.html` when documents change.

Statistics match the R package qmethod 1.8.4 in 213 tested analyses (forced and free distribution); see `/methods/` and the R script in the Export tab.

See `UPUTSTVO.md` for the full guide (Bosnian/Croatian/Serbian).
