<?php
declare(strict_types=1);
require_once __DIR__.'/postgres.php';
header('Content-Type: application/json');
header('Cache-Control: no-store');
ini_set('display_errors','0');
try {
    requireCloudConfiguration();
    if (cloudMode()) {
        if (!getenv('SUPABASE_URL') || !getenv('SUPABASE_SECRET_KEY')) throw new RuntimeException('Storage belum dikonfigurasi.');
        $pdo=databaseConnect();
        if (!$pdo->query('select 1 from ess_private.app_state where id=1')->fetchColumn()) throw new RuntimeException('Data belum diimport.');
    }
    echo '{"ok":true}';
} catch (Throwable $e) {
    http_response_code(503);
    echo '{"ok":false}';
}
