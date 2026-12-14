<?php
/* Qonsort API: one file, PHP 8.0+, PDO (SQLite or MySQL/MariaDB). No tracking, no IP storage. */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

$C = require __DIR__ . '/config.php';
const LEGAL_VERSION = '2026-11-20';
const STEPS = ['presort', 'grid', 'comments'];

function out(array $a, int $code = 200): never { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $err, int $code = 400, string $msg = ''): never { out(['error' => $err, 'message' => $msg], $code); }
function now(): int { return (int) round(microtime(true) * 1000); }
function rid(int $n = 16): string { $a = 'abcdefghijkmnpqrstuvwxyz23456789'; $s = ''; for ($i = 0; $i < $n; $i++) $s .= $a[random_int(0, strlen($a) - 1)]; return $s; }
function body(): array { static $b = null; if ($b === null) { $raw = file_get_contents('php://input') ?: ''; if (strlen($raw) > 3_000_000) fail('too_large', 413); $b = json_decode($raw, true) ?: []; } return $b; }
function ipkey(string $salt): string { global $C; return hash_hmac('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . gmdate('Y-m-d') . '|' . $salt, $C['secret']); }

/* ---------- database ---------- */
function db(): PDO {
  static $pdo = null; global $C;
  if ($pdo) return $pdo;
  $pdo = new PDO($C['db_dsn'], $C['db_user'] ?? null, $C['db_pass'] ?? null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  if (str_starts_with($C['db_dsn'], 'sqlite')) { $pdo->exec('PRAGMA journal_mode=WAL'); $pdo->exec('PRAGMA foreign_keys=ON'); }
  try { $v = $pdo->query("SELECT v FROM meta WHERE k='schema'")->fetchColumn(); } catch (Throwable $e) { $v = false; }
  if ($v !== '2') { schema($pdo); migrate2($pdo); }
  return $pdo;
}
function schema(PDO $pdo): void {
  $pdo->exec("CREATE TABLE IF NOT EXISTS meta (k VARCHAR(64) PRIMARY KEY, v VARCHAR(255))");
  $pdo->exec("CREATE TABLE IF NOT EXISTS researchers (id VARCHAR(32) PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, pass_hash VARCHAR(255) NOT NULL, name VARCHAR(190), institution VARCHAR(190), created_at BIGINT, terms_version VARCHAR(20), terms_at BIGINT, terms_json TEXT, reset_hash VARCHAR(64), reset_exp BIGINT)");
  $pdo->exec("CREATE TABLE IF NOT EXISTS projects (id VARCHAR(32) PRIMARY KEY, owner_id VARCHAR(32) NOT NULL, data MEDIUMTEXT NOT NULL, created_at BIGINT, updated_at BIGINT)");
  $pdo->exec("CREATE TABLE IF NOT EXISTS responses (id VARCHAR(32) PRIMARY KEY, project_id VARCHAR(32) NOT NULL, token_hash VARCHAR(64) NOT NULL, test TINYINT DEFAULT 0, step VARCHAR(20), started_at BIGINT, last_at BIGINT, submitted_at BIGINT, data MEDIUMTEXT)");
  $pdo->exec("CREATE TABLE IF NOT EXISTS attempts (k VARCHAR(64) NOT NULL, at BIGINT NOT NULL)");
  foreach (['CREATE INDEX idx_proj_owner ON projects(owner_id)', 'CREATE INDEX idx_resp_proj ON responses(project_id, token_hash)', 'CREATE INDEX idx_att ON attempts(k, at)'] as $q) { try { $pdo->exec($q); } catch (Throwable $e) {} }
  $st = $pdo->prepare("DELETE FROM meta WHERE k='schema'"); $st->execute();
  $pdo->prepare("INSERT INTO meta (k, v) VALUES ('schema', '1')")->execute();
}
/* v2: e-mail verification. Accounts that existed before count as verified. */
function migrate2(PDO $pdo): void {
  foreach (['ALTER TABLE researchers ADD COLUMN verified_at BIGINT', 'ALTER TABLE researchers ADD COLUMN verify_hash VARCHAR(64)'] as $q) { try { $pdo->exec($q); } catch (Throwable $e) {} }
  $pdo->exec('UPDATE researchers SET verified_at = COALESCE(created_at, 1) WHERE verified_at IS NULL');
  $pdo->prepare("DELETE FROM meta WHERE k='schema'")->execute();
  $pdo->prepare("INSERT INTO meta (k, v) VALUES ('schema', '2')")->execute();
}

/* ---------- e-mail: authenticated SMTP when configured, otherwise PHP mail() ---------- */
function mailFrom(): array { global $C; $f = (string) ($C['mail_from'] ?? ''); if (preg_match('/<([^>]+)>/', $f, $m)) $f = $m[1]; return [$f, (string) ($C['mail_from_name'] ?? 'Qonsort Lab')]; }
function sendMail(string $to, string $subject, string $text): bool {
  global $C; [$from, $name] = mailFrom(); if (!$from || !filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
  $host = parse_url((string) ($C['site_url'] ?? ''), PHP_URL_HOST) ?: 'localhost';
  $enc = fn($t) => '=?UTF-8?B?' . base64_encode($t) . '?=';
  $text .= "\n\n--\nQonsort Lab · " . rtrim((string) ($C['site_url'] ?? ''), '/');
  $headers = ['From: ' . $enc($name) . " <$from>", "Reply-To: " . ($C['operator_email'] ?? $from), 'Date: ' . date('r'), 'Message-ID: <' . rid(24) . "@$host>", 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', 'Auto-Submitted: auto-generated'];
  $body = chunk_split(base64_encode($text), 76, "\r\n");
  if (empty($C['smtp_host'])) return @mail($to, $enc($subject), $body, implode("\r\n", $headers), '-f' . $from);
  try { return smtpSend($to, $from, array_merge(["To: <$to>", 'Subject: ' . $enc($subject)], $headers), $body); }
  catch (Throwable $e) { error_log('Qonsort SMTP: ' . $e->getMessage()); return false; }
}
function smtpSend(string $to, string $from, array $headers, string $body): bool {
  global $C; $sec = strtolower((string) ($C['smtp_secure'] ?? 'ssl')); $port = (int) ($C['smtp_port'] ?? ($sec === 'ssl' ? 465 : 587));
  $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
  $fp = @stream_socket_client(($sec === 'ssl' ? 'ssl://' : 'tcp://') . $C['smtp_host'] . ':' . $port, $en, $es, 15, STREAM_CLIENT_CONNECT, $ctx);
  if (!$fp) throw new RuntimeException("connect $es");
  stream_set_timeout($fp, 15);
  $read = function () use ($fp) { $r = ''; while (($l = fgets($fp, 515)) !== false) { $r .= $l; if (strlen($l) < 4 || $l[3] === ' ') break; } return $r; };
  $cmd = function (string $c, array $ok) use ($fp, $read) { if ($c !== '') fwrite($fp, $c . "\r\n"); $r = $read(); if (!in_array((int) substr($r, 0, 3), $ok, true)) throw new RuntimeException(trim(preg_replace('/AUTH.*/', 'AUTH …', $c)) . ' -> ' . trim($r)); return $r; };
  $cmd('', [220]); $ehlo = 'EHLO ' . (parse_url((string) ($C['site_url'] ?? ''), PHP_URL_HOST) ?: 'localhost');
  $cmd($ehlo, [250]);
  if ($sec === 'tls') { $cmd('STARTTLS', [220]); if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('starttls'); $cmd($ehlo, [250]); }
  if (!empty($C['smtp_user'])) { $cmd('AUTH LOGIN', [334]); $cmd(base64_encode((string) $C['smtp_user']), [334]); $cmd(base64_encode((string) ($C['smtp_pass'] ?? '')), [235]); }
  $cmd("MAIL FROM:<$from>", [250]); $cmd("RCPT TO:<$to>", [250, 251]); $cmd('DATA', [354]);
  fwrite($fp, implode("\r\n", $headers) . "\r\n\r\n" . $body . "\r\n.\r\n"); $cmd('', [250]);
  try { $cmd('QUIT', [221]); } catch (Throwable $e) {} fclose($fp); return true;
}
function needsVerify(): bool { global $C; return !array_key_exists('require_verification', $C) || !empty($C['require_verification']); }
function sendVerify(string $email, string $lang): void {
  global $C; $tok = rid(40); q('UPDATE researchers SET verify_hash=? WHERE email=?', [hash('sha256', $tok), $email]);
  $link = rtrim((string) $C['site_url'], '/') . '/?verify=' . $tok; $en = $lang === 'en';
  sendMail($email, $en ? 'Qonsort Lab: confirm your e-mail' : 'Qonsort Lab: potvrdite e-mail',
    $en ? "Welcome to Qonsort Lab.\n\nOpen this link to confirm your e-mail address and activate your account:\n\n$link\n\nIf you did not create an account, ignore this e-mail."
        : "Dobro došli u Qonsort Lab.\n\nOtvorite ovaj link da potvrdite e-mail adresu i aktivirate nalog:\n\n$link\n\nAko niste napravili nalog, zanemarite ovaj e-mail.");
}
function q(string $sql, array $p = []): PDOStatement {
  $st = db()->prepare($sql); $i = 1;
  foreach ($p as $v) $st->bindValue($i++, $v, is_int($v) ? PDO::PARAM_INT : ($v === null ? PDO::PARAM_NULL : PDO::PARAM_STR)); // ints must stay ints: SQLite compares INTEGER < TEXT as always true
  $st->execute(); return $st;
}

/* ---------- rate limiting (keys are daily-rotating HMACs, kept 24 h) ---------- */
function limited(string $k, int $max, int $windowMs): bool { return (int) q('SELECT COUNT(*) FROM attempts WHERE k=? AND at>?', [$k, now() - $windowMs])->fetchColumn() >= $max; }
function hit(string $k): void { q('INSERT INTO attempts (k, at) VALUES (?, ?)', [$k, now()]); }

/* ---------- automatic deletion (runs at most once an hour) ---------- */
function cleanup(): void {
  $last = (int) (q("SELECT v FROM meta WHERE k='cleanup'")->fetchColumn() ?: 0);
  if (now() - $last < 3_600_000) return;
  q("DELETE FROM meta WHERE k='cleanup'"); q("INSERT INTO meta (k, v) VALUES ('cleanup', ?)", [(string) now()]);
  q('DELETE FROM attempts WHERE at<?', [now() - 86_400_000]);
  foreach (q('SELECT id, data FROM projects')->fetchAll() as $p) {
    $m = (int) (json_decode($p['data'], true)['retentionMonths'] ?? 24); if ($m <= 0) $m = 24;
    $cut = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify("-{$m} months")->getTimestamp() * 1000;
    q('DELETE FROM responses WHERE project_id=? AND COALESCE(submitted_at, last_at, started_at) < ?', [$p['id'], (int) $cut]);
  }
  backup();
}

/* ---------- daily copy of the SQLite database (kept for backup_days, 14 by default) ----------
   Protects against a damaged file or an accidental overwrite. The copies stay inside data/, which .htaccess closes to the web. */
function backup(): void {
  global $C; $pdo = db(); $dsn = (string) $C['db_dsn']; if (strncmp($dsn, 'sqlite:', 7) !== 0) return;
  $keep = (int) ($C['backup_days'] ?? 14); if ($keep <= 0) return;
  $dir = dirname(substr($dsn, 7)) . '/backups'; $day = gmdate('Y-m-d'); $file = "$dir/qonsort-$day.sqlite";
  if (is_file($file)) return;
  try {
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) return;
    if (!is_file("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\n");
    $tmp = "$file.part"; @unlink($tmp);
    $pdo->exec('VACUUM INTO ' . $pdo->quote($tmp));
    if (!is_file($tmp) || !filesize($tmp)) { @unlink($tmp); return; }
    @chmod($tmp, 0600); rename($tmp, $file);
    $all = glob("$dir/qonsort-*.sqlite") ?: []; sort($all);
    foreach (array_slice($all, 0, max(0, count($all) - $keep)) as $old) @unlink($old);
  } catch (Throwable $e) { error_log('Qonsort backup failed: ' . $e->getMessage()); }
}

/* ---------- sessions (only researchers get a cookie) ---------- */
function startSession(bool $create = false): void {
  if (session_status() === PHP_SESSION_ACTIVE) return;
  if (!$create && !isset($_COOKIE['qonsort_sid'])) return;
  $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
  session_name('qonsort_sid');
  session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'secure' => $https, 'samesite' => 'Lax']);
  session_start();
}
function me(): ?array {
  startSession(); $id = $_SESSION['uid'] ?? null; if (!$id) return null;
  $u = q('SELECT id, email, name, institution, terms_version, terms_at FROM researchers WHERE id=?', [$id])->fetch();
  return $u ?: null;
}
function needMe(): array { $u = me(); if (!$u) fail('auth', 401); return $u; }
function pubUser(array $u): array { return ['id' => $u['id'], 'email' => $u['email'], 'name' => $u['name'], 'institution' => $u['institution'], 'termsVersion' => $u['terms_version'], 'termsAt' => (int) $u['terms_at']]; }
function ownProject(string $id, array $u): array {
  $p = q('SELECT * FROM projects WHERE id=?', [$id])->fetch();
  if (!$p || $p['owner_id'] !== $u['id']) fail('not_found', 404);
  return $p;
}
function projData(array $row): array { $d = json_decode($row['data'], true) ?: []; $d['id'] = $row['id']; $d['updatedAt'] = (int) $row['updated_at']; return $d; }

/* ---------- validation of a participant's response ---------- */
function gridValues(array $p): array { $r = (int) $p['range']; $out = []; foreach ($p['grid'] as $c => $n) for ($i = 0; $i < (int) $n; $i++) $out[] = $c - $r; sort($out); return $out; }
/* forced: the sort must use exactly the grid's values; free: any values within the range, not all the same */
function isFree(array $p): bool { return ($p['dist'] ?? 'forced') === 'free'; }
function checkDist(array $p, array $vals): void {
  if (!isFree($p)) { sort($vals); if ($vals !== gridValues($p)) fail('invalid', 422, 'distribution'); return; }
  $r = (int) $p['range']; foreach ($vals as $v) if ($v < -$r || $v > $r) fail('invalid', 422, 'distribution');
  if (count(array_unique($vals)) < 2) fail('invalid', 422, 'distribution');
}
function cleanText($v, int $max = 5000): string { return mb_substr(trim((string) $v), 0, $max); }
function validResponse(array $p, array $r): array {
  $sort = $r['sort'] ?? null; if (!is_array($sort)) fail('invalid', 422, 'sort');
  $vals = []; $clean = [];
  foreach ($p['statements'] as $s) { $v = $sort[$s['id']] ?? null; if (!is_int($v)) fail('invalid', 422, 'sort'); $vals[] = $v; $clean[$s['id']] = $v; }
  checkDist($p, $vals);
  $ids = array_column($p['statements'], 'id');
  $pre = []; foreach (($r['presort'] ?? []) as $k => $v) if (in_array($k, $ids, true) && in_array($v, ['+', '0', '-'], true)) $pre[$k] = $v;
  $com = []; foreach (($r['comments'] ?? []) as $k => $v) if (in_array($k, $ids, true) && cleanText($v) !== '') $com[$k] = cleanText($v);
  $ans = []; foreach (($r['answers'] ?? []) as $k => $v) if (preg_match('/^[a-z0-9]{1,24}$/i', (string) $k)) $ans[$k] = cleanText($v);
  $c = $r['consent'] ?? null;
  if (!is_array($c) || empty($c['at'])) fail('invalid', 422, 'consent');
  $minAge = (int) ($p['minAge'] ?? 18);
  if ($minAge > 0 && empty($c['ageConfirmed'])) fail('invalid', 422, 'age');
  $consentText = (string) ($p['consent'] ?? '');
  return ['code' => preg_replace('/[^A-Z0-9]/', '', strtoupper((string) ($r['code'] ?? rid(6)))) ?: strtoupper(rid(6)),
    'startedAt' => (int) ($r['startedAt'] ?? now()), 'consentAt' => (int) $c['at'], 'submittedAt' => now(), 'presort' => $pre, 'sort' => $clean, 'comments' => $com, 'answers' => $ans,
    'consent' => ['text' => $consentText, 'sha256' => hash('sha256', $consentText), 'at' => (int) $c['at'], 'minAge' => $minAge, 'ageConfirmed' => !empty($c['ageConfirmed']), 'lang' => cleanText($c['lang'] ?? '', 5), 'projectVersion' => (int) ($c['projectVersion'] ?? 0)],
    'lang' => cleanText($r['lang'] ?? '', 5), 'projectVersion' => (int) ($r['projectVersion'] ?? 0)];
}
/* participant codes: when a study uses them, each code can be submitted once */
function accessCode(array $p, array $b, bool $own): string {
  if (($p['access'] ?? 'open') !== 'codes' || $own) return '';
  $c = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) ($b['access'] ?? '')));
  $codes = array_map(fn($x) => strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $x)), (array) ($p['codes'] ?? []));
  if ($c === '' || !in_array($c, $codes, true)) fail('bad_code', 403);
  return $c;
}
function codeUsed(string $pid, string $code, string $th): bool {
  foreach (q('SELECT data, token_hash FROM responses WHERE project_id=? AND submitted_at IS NOT NULL', [$pid])->fetchAll() as $r)
    if ($r['token_hash'] !== $th && (json_decode((string) $r['data'], true)['access'] ?? '') === $code) return true;
  return false;
}
function notifyOwner(array $row, array $p): void {
  global $C; $k = 'notif_' . $row['id'];
  $last = (int) (q('SELECT v FROM meta WHERE k=?', [$k])->fetchColumn() ?: 0); if (now() - $last < 3_600_000) return;
  q('DELETE FROM meta WHERE k=?', [$k]); q('INSERT INTO meta (k, v) VALUES (?, ?)', [$k, (string) now()]);
  $o = q('SELECT email FROM researchers WHERE id=?', [$row['owner_id']])->fetch(); if (!$o) return;
  $n = (int) q('SELECT COUNT(*) FROM responses WHERE project_id=? AND submitted_at IS NOT NULL AND test=0', [$row['id']])->fetchColumn();
  $t = (string) ($p['title'] ?? ''); $url = rtrim((string) ($C['site_url'] ?? ''), '/') . '/#p-' . $row['id'];
  sendMail($o['email'], "Qonsort Lab: novi odgovor / new response · $t",
    "Vaša studija „{$t}“ ima novi odgovor. Ukupno predatih odgovora: $n.\n$url\n\nYour study \"{$t}\" has a new response. Submitted responses in total: $n.\n\n" .
    "(Najviše jedan e-mail na sat po studiji. Obavijesti isključujete u postavkama studije. / At most one e-mail per hour per study. Turn notifications off in the study settings.)");
}
function publicProject(array $d): array {
  $keys = ['id', 'title', 'intro', 'consent', 'instruction', 'leftLabel', 'rightLabel', 'lang', 'minAge', 'statements', 'range', 'grid', 'dist', 'q', 'custom', 'open', 'updatedAt', 'access'];
  return array_intersect_key($d, array_flip($keys));
}

/* ---------- router ---------- */
$a = $_GET['a'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_SERVER['HTTP_X_QONSORT'] ?? '') !== '1') fail('csrf', 403);
try {
  cleanup();
  switch ($a) {
    case 'config':
      out(['config' => array_intersect_key($C, array_flip(['operator_name', 'operator_email', 'operator_address', 'hosting_provider', 'hosting_location', 'site_url', 'linkedin_url', 'instagram_url', 'doi']))]);

    case 'me':
      $u = me(); out(['user' => $u ? pubUser($u) : null]);

    case 'register': {
      if (empty($C['registration_open'])) fail('closed', 403);
      $b = body(); $email = strtolower(trim((string) ($b['email'] ?? ''))); $pw = (string) ($b['password'] ?? ''); $acc = $b['accepted'] ?? [];
      if (limited(ipkey('reg'), 10, 3_600_000)) fail('rate', 429);
      hit(ipkey('reg'));
      if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('email', 422);
      if (mb_strlen($pw) < 10) fail('weak', 422);
      if (empty($acc['terms']) || empty($acc['dpa']) || empty($acc['privacy']) || empty($acc['responsibility']) || ($acc['version'] ?? '') !== LEGAL_VERSION) fail('terms', 422);
      if (q('SELECT 1 FROM researchers WHERE email=?', [$email])->fetchColumn()) fail('exists', 409);
      $id = rid(16);
      q('INSERT INTO researchers (id, email, pass_hash, name, institution, created_at, terms_version, terms_at, terms_json) VALUES (?,?,?,?,?,?,?,?,?)',
        [$id, $email, password_hash($pw, PASSWORD_DEFAULT), cleanText($b['name'] ?? '', 190), cleanText($b['institution'] ?? '', 190), now(), LEGAL_VERSION, now(), json_encode(['terms' => true, 'dpa' => true, 'privacy' => true, 'responsibility' => true, 'lang' => cleanText($acc['lang'] ?? '', 5)])]);
      if (needsVerify()) { sendVerify($email, (string) ($acc['lang'] ?? '')); out(['verify' => true]); }
      q('UPDATE researchers SET verified_at=? WHERE id=?', [now(), $id]);
      startSession(true); session_regenerate_id(true); $_SESSION['uid'] = $id;
      out(['user' => pubUser(me())]);
    }
    case 'verify': {
      $tok = (string) (body()['token'] ?? ''); if (strlen($tok) < 20) fail('bad_token', 400);
      $u = q('SELECT * FROM researchers WHERE verify_hash=?', [hash('sha256', $tok)])->fetch(); if (!$u) fail('bad_token', 400);
      q('UPDATE researchers SET verified_at=?, verify_hash=NULL WHERE id=?', [now(), $u['id']]);
      startSession(true); session_regenerate_id(true); $_SESSION['uid'] = $u['id'];
      out(['user' => pubUser(me())]);
    }
    case 'resend_verify': {
      $b = body(); $email = strtolower(trim((string) ($b['email'] ?? '')));
      if (limited(ipkey('verify'), 5, 3_600_000)) fail('rate', 429); hit(ipkey('verify'));
      if (q('SELECT 1 FROM researchers WHERE email=? AND verified_at IS NULL', [$email])->fetchColumn()) sendVerify($email, (string) ($b['lang'] ?? ''));
      out(['ok' => true]);
    }
    case 'login': {
      $b = body(); $email = strtolower(trim((string) ($b['email'] ?? ''))); $k = ipkey('login' . $email);
      if (limited($k, 6, 900_000)) fail('rate', 429);
      $u = q('SELECT * FROM researchers WHERE email=?', [$email])->fetch();
      if (!$u || !password_verify((string) ($b['password'] ?? ''), $u['pass_hash'])) { hit($k); fail('bad_login', 401); }
      if (needsVerify() && empty($u['verified_at'])) fail('unverified', 403);
      startSession(true); session_regenerate_id(true); $_SESSION['uid'] = $u['id'];
      out(['user' => pubUser($u)]);
    }
    case 'logout':
      startSession(); $_SESSION = []; if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
      setcookie('qonsort_sid', '', ['expires' => time() - 3600, 'path' => '/']); out(['ok' => true]);

    case 'reset_request': {
      $b = body(); $email = strtolower(trim((string) ($b['email'] ?? '')));
      if (limited(ipkey('reset'), 5, 3_600_000)) fail('rate', 429); hit(ipkey('reset'));
      $u = q('SELECT id FROM researchers WHERE email=?', [$email])->fetch();
      if ($u) {
        $tok = rid(40); q('UPDATE researchers SET reset_hash=?, reset_exp=? WHERE id=?', [hash('sha256', $tok), now() + 3_600_000, $u['id']]);
        $link = rtrim($C['site_url'], '/') . '/?reset=' . $tok; $en = ($b['lang'] ?? '') === 'en';
        $subj = $en ? 'Qonsort Lab: reset your password' : 'Qonsort Lab: nova lozinka';
        $msg = $en ? "Open this link within one hour to set a new password:\n\n$link\n\nIf you did not ask for this, ignore this e-mail." : "Otvorite ovaj link u roku od sat vremena da postavite novu lozinku:\n\n$link\n\nAko niste tražili promjenu, zanemarite ovaj e-mail.";
        sendMail($email, $subj, $msg);
      }
      out(['ok' => true]);
    }
    case 'reset': {
      $b = body(); $pw = (string) ($b['password'] ?? ''); if (mb_strlen($pw) < 10) fail('weak', 422);
      $u = q('SELECT id FROM researchers WHERE reset_hash=? AND reset_exp>?', [hash('sha256', (string) ($b['token'] ?? '')), now()])->fetch();
      if (!$u) fail('bad_token', 400);
      q('UPDATE researchers SET pass_hash=?, reset_hash=NULL, reset_exp=NULL, verified_at=COALESCE(verified_at, ?) WHERE id=?', [password_hash($pw, PASSWORD_DEFAULT), now(), $u['id']]);
      out(['ok' => true]);
    }

    case 'projects': {
      $u = needMe(); $out = [];
      foreach (q('SELECT * FROM projects WHERE owner_id=? ORDER BY updated_at DESC', [$u['id']])->fetchAll() as $row) {
        $d = projData($row);
        $c = q('SELECT SUM(CASE WHEN submitted_at IS NOT NULL AND test=0 THEN 1 ELSE 0 END) AS done, SUM(CASE WHEN submitted_at IS NULL AND test=0 THEN 1 ELSE 0 END) AS started FROM responses WHERE project_id=?', [$row['id']])->fetch();
        $d['counts'] = ['done' => (int) $c['done'], 'started' => (int) $c['started']]; $out[] = $d;
      }
      out(['projects' => $out]);
    }
    case 'project': { $u = needMe(); out(['project' => projData(ownProject((string) ($_GET['id'] ?? ''), $u))]); }
    case 'project_save': {
      $u = needMe(); $p = body()['project'] ?? null;
      if (!is_array($p) || !preg_match('/^[a-z0-9]{6,32}$/', (string) ($p['id'] ?? ''))) fail('invalid', 422);
      foreach (['counts', 'isOwner'] as $k) unset($p[$k]);
      $json = json_encode($p, JSON_UNESCAPED_UNICODE); if (strlen($json) > 2_000_000) fail('too_large', 413);
      $row = q('SELECT * FROM projects WHERE id=?', [$p['id']])->fetch();
      if ($row) {
        if ($row['owner_id'] !== $u['id']) fail('not_found', 404);
        $old = json_decode($row['data'], true);
        $has = (int) q('SELECT COUNT(*) FROM responses WHERE project_id=? AND submitted_at IS NOT NULL', [$p['id']])->fetchColumn();
        if ($has && (json_encode($old['statements'] ?? null) !== json_encode($p['statements'] ?? null) || (!isFree($old) && json_encode($old['grid'] ?? null) !== json_encode($p['grid'] ?? null)) || ($old['range'] ?? null) != ($p['range'] ?? null) || ($old['dist'] ?? 'forced') !== ($p['dist'] ?? 'forced'))) fail('locked', 409);
        $t = now(); q('UPDATE projects SET data=?, updated_at=? WHERE id=?', [$json, $t, $p['id']]);
      } else { $t = now(); q('INSERT INTO projects (id, owner_id, data, created_at, updated_at) VALUES (?,?,?,?,?)', [$p['id'], $u['id'], $json, $t, $t]); }
      out(['ok' => true, 'updatedAt' => $t]);
    }
    case 'project_delete': {
      $u = needMe(); $id = (string) (body()['id'] ?? ''); ownProject($id, $u);
      q('DELETE FROM responses WHERE project_id=?', [$id]); q('DELETE FROM projects WHERE id=?', [$id]); out(['ok' => true]);
    }
    case 'responses': {
      $u = needMe(); $pid = (string) ($_GET['pid'] ?? ''); ownProject($pid, $u); $out = [];
      foreach (q('SELECT * FROM responses WHERE project_id=? ORDER BY COALESCE(submitted_at, started_at)', [$pid])->fetchAll() as $r) {
        $base = ['uid' => $r['id'], 'test' => (bool) $r['test'], 'step' => $r['step'], 'startedAt' => (int) $r['started_at'], 'lastAt' => (int) $r['last_at']];
        $out[] = $r['submitted_at'] ? array_merge(json_decode((string) $r['data'], true) ?: [], $base, ['submittedAt' => (int) $r['submitted_at']]) : $base;
      }
      out(['responses' => $out]);
    }
    case 'import': {
      $u = needMe(); $b = body(); $pid = (string) ($b['pid'] ?? ''); ownProject($pid, $u);
      $row = q('SELECT * FROM projects WHERE id=?', [$pid])->fetch(); $p = projData($row);
      $rows = $b['rows'] ?? null; if (!is_array($rows) || !$rows || count($rows) > 1000) fail('invalid', 422);
      $want = gridValues($p); $ids = array_column($p['statements'] ?? [], 'id'); $clean = [];
      foreach ($rows as $r) {
        $sort = $r['sort'] ?? null; if (!is_array($sort)) fail('invalid', 422, 'sort');
        $vals = []; $cs = []; foreach ($ids as $id) { $v = $sort[$id] ?? null; if (!is_int($v)) fail('invalid', 422, 'sort'); $vals[] = $v; $cs[$id] = $v; }
        checkDist($p, $vals);
        $com = []; foreach (($r['comments'] ?? []) as $k => $v) if (in_array($k, $ids, true) && cleanText($v) !== '') $com[$k] = cleanText($v, 2000);
        $t = now(); $imp = (array) ($r['imported'] ?? []);
        $clean[] = ['code' => cleanText(preg_replace('/[^\p{L}\p{N}_.-]/u', '', (string) ($r['code'] ?? '')), 24) ?: strtoupper(rid(6)), 'startedAt' => $t, 'submittedAt' => $t, 'sort' => $cs, 'comments' => $com, 'answers' => [], 'presort' => [],
          'consent' => null, 'imported' => ['at' => $t, 'file' => cleanText($imp['file'] ?? '', 120), 'by' => $u['id']]];
      }
      foreach ($clean as $c) { $t = now(); q('INSERT INTO responses (id, project_id, token_hash, test, step, started_at, last_at, submitted_at, data) VALUES (?,?,?,?,?,?,?,?,?)', [rid(16), $pid, hash('sha256', 'import' . rid(24)), 0, 'done', $t, $t, $t, json_encode($c, JSON_UNESCAPED_UNICODE)]); }
      out(['ok' => true, 'n' => count($clean)]);
    }
    case 'response_delete': {
      $u = needMe(); $b = body(); ownProject((string) ($b['pid'] ?? ''), $u);
      q('DELETE FROM responses WHERE id=? AND project_id=?', [(string) ($b['id'] ?? ''), (string) $b['pid']]); out(['ok' => true]);
    }
    case 'export_all': {
      $u = needMe(); $ps = [];
      foreach (q('SELECT * FROM projects WHERE owner_id=?', [$u['id']])->fetchAll() as $row) {
        $rs = array_map(fn($r) => ['id' => $r['id'], 'test' => (bool) $r['test'], 'step' => $r['step'], 'startedAt' => (int) $r['started_at'], 'submittedAt' => $r['submitted_at'] ? (int) $r['submitted_at'] : null, 'data' => json_decode((string) $r['data'], true)], q('SELECT * FROM responses WHERE project_id=?', [$row['id']])->fetchAll());
        $ps[] = ['project' => projData($row), 'responses' => $rs];
      }
      out(['exportedAt' => gmdate('c'), 'account' => pubUser($u), 'studies' => $ps]);
    }
    case 'delete_account': {
      $u = needMe(); $row = q('SELECT pass_hash FROM researchers WHERE id=?', [$u['id']])->fetch();
      if (!password_verify((string) (body()['password'] ?? ''), $row['pass_hash'])) fail('bad_login', 401);
      foreach (q('SELECT id FROM projects WHERE owner_id=?', [$u['id']])->fetchAll() as $p) q('DELETE FROM responses WHERE project_id=?', [$p['id']]);
      q('DELETE FROM projects WHERE owner_id=?', [$u['id']]); q('DELETE FROM researchers WHERE id=?', [$u['id']]);
      $_SESSION = []; session_destroy(); out(['ok' => true]);
    }

    /* ---------- participants (no account, no cookie) ---------- */
    case 'public': {
      $row = q('SELECT * FROM projects WHERE id=?', [(string) ($_GET['pid'] ?? '')])->fetch();
      if (!$row) out(['project' => null]);
      $u = me(); $own = $u && $u['id'] === $row['owner_id']; $d = projData($row);
      if (empty($d['open']) && !$own) out(['project' => ['id' => $d['id'], 'title' => $d['title'] ?? '', 'lang' => $d['lang'] ?? 'bs', 'open' => false, 'statements' => [], 'grid' => [], 'range' => 0], 'isOwner' => false]);
      out(['project' => publicProject($d), 'isOwner' => $own]);
    }
    case 'mine': {
      $b = body(); $r = q('SELECT data FROM responses WHERE project_id=? AND token_hash=? AND submitted_at IS NOT NULL', [(string) ($b['pid'] ?? ''), hash('sha256', (string) ($b['token'] ?? ''))])->fetch();
      out(['response' => $r ? ['code' => (json_decode((string) $r['data'], true)['code'] ?? '')] : null]);
    }
    case 'progress': case 'submit': {
      $b = body(); $pid = (string) ($b['pid'] ?? ''); $tok = (string) ($b['token'] ?? '');
      if (strlen($tok) < 16 || strlen($tok) > 64) fail('invalid', 422);
      $row = q('SELECT * FROM projects WHERE id=?', [$pid])->fetch(); if (!$row) fail('not_found', 404);
      $u = me(); $own = $u && $u['id'] === $row['owner_id']; $p = projData($row);
      if (empty($p['open']) && !$own) fail('closed', 403);
      $k = ipkey('part' . $pid); if (limited($k, 120, 3_600_000)) fail('rate', 429); hit($k);
      $th = hash('sha256', $tok);
      $ex = q('SELECT * FROM responses WHERE project_id=? AND token_hash=?', [$pid, $th])->fetch();
      $code = accessCode($p, $b, $own);
      if ($code !== '' && codeUsed($pid, $code, $th)) fail('code_used', 409);
      if ($a === 'progress') {
        $step = (string) ($b['step'] ?? ''); if (!in_array($step, STEPS, true)) fail('invalid', 422);
        if ($ex && $ex['submitted_at']) out(['ok' => true]);
        if ($ex) q('UPDATE responses SET step=?, last_at=? WHERE id=?', [$step, now(), $ex['id']]);
        else q('INSERT INTO responses (id, project_id, token_hash, test, step, started_at, last_at) VALUES (?,?,?,?,?,?,?)', [rid(16), $pid, $th, $own ? 1 : 0, $step, now(), now()]);
        out(['ok' => true]);
      }
      if ($ex && $ex['submitted_at'] && !$own) fail('duplicate', 409);
      $clean = validResponse($p, (array) ($b['response'] ?? [])); if ($code !== '') $clean['access'] = $code;
      $json = json_encode($clean, JSON_UNESCAPED_UNICODE); if (strlen($json) > 400_000) fail('too_large', 413);
      if ($ex) q('UPDATE responses SET data=?, submitted_at=?, step=?, last_at=?, test=? WHERE id=?', [$json, now(), 'done', now(), $own ? 1 : 0, $ex['id']]);
      else q('INSERT INTO responses (id, project_id, token_hash, test, step, started_at, last_at, submitted_at, data) VALUES (?,?,?,?,?,?,?,?,?)', [rid(16), $pid, $th, $own ? 1 : 0, 'done', $clean['startedAt'], now(), now(), $json]);
      if (!$own && !empty($p['notify'])) { try { notifyOwner($row, $p); } catch (Throwable $e) { error_log('Qonsort notify: ' . $e->getMessage()); } }
      out(['ok' => true, 'code' => $clean['code']]);
    }
    default: fail('unknown', 404);
  }
} catch (PDOException $e) {
  error_log('Qonsort DB error: ' . $e->getMessage()); fail('server', 500);
}
