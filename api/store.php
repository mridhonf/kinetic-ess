<?php
declare(strict_types = 1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/domain.php';
require_once __DIR__ . '/postgres.php';

function seed(): array {
    return [
        'users' => [],
        'departments' => [
            [
                'id' => 1,
                'name' => 'Produksi & Operasional'
            ],
            [
                'id' => 2,
                'name' => 'Quality Control'
            ],
            [
                'id' => 3,
                'name' => 'Human Resources'
            ]
        ],
        'attendance' => [],
        'leaves' => [],
        'kaizen' => [],
        'next' => [
            'users' => 1,
            'departments' => 4,
            'attendance' => 1,
            'leaves' => 1,
            'kaizen' => 1
        ],
        'settings' => [
            'enabled' => false,
            'lat' => - 6.3328,
            'lng' => 107.1197,
            'radius' => 200
        ]
    ];
}

function transact(callable $fn): mixed {
    requireCloudConfiguration();
    if (cloudMode()) return transactPostgres($fn);
    if (!is_dir(DATA_DIR) && !mkdir(DATA_DIR, 0700, true) && !is_dir(DATA_DIR)) throw new RuntimeException('Folder penyimpanan tidak tersedia.');
    $lock = fopen(DATA_DIR . '/data.lock.php', 'c+');
    if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('Penyimpanan sedang tidak tersedia.');
    $path = DATA_DIR . '/data.php';
    try {
        $prefix = "<?php http_response_code(404); exit; ?>\n";
        if (is_file($path)) {
            $raw = file_get_contents($path);
            if ($raw === false || !str_starts_with($raw, $prefix)) throw new RuntimeException('Data tidak valid.');
            $db = json_decode(substr($raw, strlen($prefix)), true, 512, JSON_THROW_ON_ERROR);
            $old = $db;
        } else {
            $db = seed();
            $old = null;
        }
        migrate($db);
        $result = $fn($db);
        if ($old !== $db) {
            $tmp = tempnam(DATA_DIR, 'ess_');
            if ($tmp === false) throw new RuntimeException('Tidak dapat membuat data.');
            try {
                $content = $prefix . json_encode($db, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
                if (file_put_contents($tmp, $content) !== strlen($content) || !rename($tmp, $path)) throw new RuntimeException('Gagal menyimpan data.');
                @chmod($path, 0600);
            } finally {
                if (is_file($tmp))@unlink($tmp);
            }
        }
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}
