<?php
declare(strict_types=1);
require_once __DIR__.'/config.php';

function cloudMode(): bool {
    return getenv('DATABASE_URL') !== false && getenv('DATABASE_URL') !== '';
}

function databaseConnect(): PDO {
    $uri = getenv('DATABASE_URL');
    $p = is_string($uri) ? parse_url($uri) : false;
    if (!$p || !in_array($p['scheme'] ?? '', ['postgresql','postgres'], true) ||
        empty($p['host']) || empty($p['user']) || !isset($p['pass'])) {
        throw new RuntimeException('DATABASE_URL tidak valid.');
    }
    $host = $p['host'];
    $db = rawurldecode(ltrim($p['path'] ?? '/postgres', '/'));
    if (!preg_match('/^[a-zA-Z0-9.:-]+$/D', $host) || !preg_match('/^[a-zA-Z0-9_-]+$/D', $db)) {
        throw new RuntimeException('Host atau nama database tidak valid.');
    }
    $port = (int)($p['port'] ?? 5432);
    if ($port !== 5432) throw new RuntimeException('Gunakan Session pooler Supabase port 5432.');
    $dsn = "pgsql:host=$host;port=$port;dbname=$db;sslmode=require;connect_timeout=10";
    return new PDO($dsn, rawurldecode($p['user']), rawurldecode($p['pass']), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
}

function appProduction(): bool {
    return getenv('APP_ENV') === 'production';
}

function requireCloudConfiguration(): void {
    if (appProduction() && !cloudMode()) throw new RuntimeException('DATABASE_URL belum dikonfigurasi.');
}

function transactPostgres(callable $fn): mixed {
    $pdo = databaseConnect();
    $pdo->beginTransaction();
    try {
        $row = $pdo->query('select payload::text from ess_private.app_state where id=1 for update')->fetchColumn();
        if ($row === false) throw new RuntimeException('Import database terlebih dahulu.');
        // PHP is authoritative for business rules and the database row lock
        // serializes concurrent check-ins/approvals to preserve old semantics.
        $db = json_decode($row, true, 512, JSON_THROW_ON_ERROR);
        $old = $db;
        migrate($db);
        $result = $fn($db);
        if ($old !== $db) {
            $q = $pdo->prepare('update ess_private.app_state set payload=cast(:payload as jsonb), updated_at=now() where id=1');
            $q->execute(['payload'=>json_encode($db, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
        }
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}
