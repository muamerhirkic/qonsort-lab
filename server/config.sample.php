<?php
/* Qonsort Lab configuration. Copy this file to config.php and fill in every value. */
return [
  /* Database. SQLite needs no setup: the file is created automatically.
     Put it OUTSIDE the public web folder if your host allows (e.g. '/home/USER/qonsort-data/qonsort.sqlite').
     For MySQL/MariaDB use: 'mysql:host=localhost;dbname=qonsort;charset=utf8mb4' and set db_user/db_pass. */
  'db_dsn'  => 'sqlite:' . __DIR__ . '/data/qonsort.sqlite',
  'db_user' => null,
  'db_pass' => null,

  /* A long random string (at least 40 characters). Used to hash IP addresses for rate limiting. Never share it. */
  'secret' => 'CHANGE-ME-to-a-long-random-string-0123456789abcdefghij',

  /* Who runs this site. Shown in the privacy policy, terms and data processing agreement. */
  'operator_name'    => 'Ime Prezime / Naziv organizacije',
  'operator_email'   => 'kontakt@qonsortlab.org',
  'operator_address' => 'Ulica i broj, poštanski broj, grad, država',
  'hosting_provider' => 'Naziv hosting firme',
  'hosting_location' => 'Država u kojoj su serveri (npr. Njemačka, EU)',

  /* Public address of the site, without a trailing slash, and the sender for password e-mails. */
  'site_url'  => 'https://qonsortlab.org',
  'mail_from' => 'no-reply@qonsortlab.org',
  'mail_from_name' => 'Qonsort Lab',

  /* Sending e-mail through your mailbox (recommended, keeps e-mails out of spam).
     Hetzner: server mail.your-server.de, port 587, 'tls' (port 465 is refused from Hetzner web hosting), user = the full mailbox address. Leave smtp_host '' to use PHP mail(). */
  'smtp_host'   => '',
  'smtp_port'   => 587,
  'smtp_secure' => 'tls',
  'smtp_user'   => '',
  'smtp_pass'   => '',

  /* New researchers must confirm their e-mail before they can sign in. */
  'require_verification' => true,

  /* Links in the footer. Leave empty ('') until the profiles exist. */
  'linkedin_url'  => 'https://www.linkedin.com/company/qonsort-lab-a-free-online-tool-for-q-methodology/',

  /* Zenodo DOI for the "How to cite" text, e.g. '10.5281/zenodo.1234567'. Leave empty until you have it. */
  'doi' => '',

  /* Daily copy of the database in data/backups/, kept this many days (SQLite only). 0 turns it off. */
  'backup_days' => 14,

  /* Set to false to stop new researcher registrations. */
  'registration_open' => true,
];
