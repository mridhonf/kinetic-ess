<?php
declare(strict_types = 1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once dirname(__DIR__) . '/api/store.php';
$nik = $argv[1] ?? 'IT001';
if (!preg_match('/^[A-Za-z0-9._-]{1,50}$/', $nik)) {
    fwrite(STDERR, "NIK tidak valid.\n");
    exit(1);
}
$password = bin2hex(random_bytes(12));
try {
    transact(function (array&$db) use($nik, $password, $argv) {
        foreach ($db['users'] as &$u) if (strcasecmp($u['nik'], $nik) === 0) {
            if ($u['role'] !== 'it' || ($argv[2] ?? '') !== '--reset') throw new RuntimeException('NIK sudah ada. Untuk reset akun IT gunakan --reset.');
            $u['password'] = password_hash($password, PASSWORD_DEFAULT);
            return;
        }
        unset($u);
        $db['users'][] = [
            'id' => $db['next']['users']++,
            'nik' => $nik,
            'name' => 'Tim IT',
            'role' => 'it',
            'department_id' => null,
            'position_id' => null,
            'shift_override' => null,
            'score' => 0,
            'active' => true,
            'photo' => null,
            'password' => password_hash($password, PASSWORD_DEFAULT)
        ];
    });
    echo "NIK: $nik\nPassword: $password\nBuka it.html dan simpan password secara aman.\n";
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
