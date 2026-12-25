<?php
declare(strict_types = 1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/media_store.php';
require_once __DIR__ . '/db_session.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');

class ApiError extends RuntimeException {
    public function __construct(string $message, public int $status = 400) {
        parent::__construct($message);
    }
}

function fail(string $msg, int $status = 400): never {
    throw new ApiError($msg, $status);
}

function str(array $b, string $k, int $max = 200, bool $required = true): string {
    $v = $b[$k] ?? '';
    if (!is_string($v)) fail('Input tidak valid.');
    $v = trim($v);
    if (($required && $v === '') || strlen($v) > $max) fail('Periksa kolom ' . $k . '.');
    return $v;
}

function number(array $b, string $k, float $min, float $max): float {
    $v = $b[$k] ?? null;
    if (!is_numeric($v) || !is_finite((float)$v) || $v < $min || $v > $max) fail('Nilai ' . $k . ' tidak valid.');
    return (float)$v;
}

function idx(array $rows, int $id): int {
    foreach ($rows as $i => $row) if ($row['id'] === $id) return $i;
    fail('Data tidak ditemukan.', 404);
}

function idval(array $b, string $k = 'id'): int {
    $v = $b[$k] ?? null;
    if (filter_var($v, FILTER_VALIDATE_INT) === false || (int)$v < 1) fail('ID tidak valid.');
    return (int)$v;
}

function userPublic(array $u, array $db): array {
    unset($u['password']);
    $u['department'] = '—';
    $u['position'] = '—';
    foreach ($db['departments'] as $d) if ($d['id'] === $u['department_id']) $u['department'] = $d['name'];
    foreach ($db['positions'] as $p) if ($p['id'] === $u['position_id']) $u['position'] = $p['name'];
    $key = shiftKey($u, $db);
    $u['shift'] = SHIFTS[$key] + [
        'key' => $key
    ];
    $u['approval_level'] = approvalLevel($u, $db);
    if ($u['role'] === 'employee') $u['scores'] = monthlyScores($db, $u['id'], date('Y-m'));
    return $u;
}

function shiftValue(array $b, string $key, bool $inherit = false): ? string {
    $v = str($b, $key, 20, false);
    if ($inherit && $v === '') return null;
    if (!isset(SHIFTS[$v])) fail('Shift tidak valid.');
    return $v;
}

function nikValue(array $b): string {
    $nik = str($b, 'nik', 50);
    if (!preg_match('/^[A-Za-z0-9._-]+$/', $nik)) fail('NIK hanya huruf, angka, titik, garis bawah, atau strip.');
    return $nik;
}

function uniqueNik(array $db, string $nik, ? int $id = null): void {
    foreach ($db['users'] as $x) if ($x['id'] !== $id && strcasecmp($x['nik'], $nik) === 0) fail('NIK sudah digunakan.');
}

function passwordValue(array $b, bool $required = true): string {
    $v = str($b, 'password', 72, $required);
    if ($v !== '' && strlen($v) < 8) fail('Kata sandi minimal 8 karakter.');
    return $v;
}

function dateValue(array $b, string $k): string {
    $v = str($b, $k, 10);
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) fail('Tanggal tidak valid.');
    return $v;
}

function mine(array $rows, int $uid): array {
    return array_values(array_filter($rows, fn($r) => $r['user_id'] === $uid));
}

function days(string $s, string $e): int {
    return (int)(new DateTimeImmutable($s))->diff(new DateTimeImmutable($e))->days + 1;
}

function remaining(array $db, int $uid, int $year): int {
    $n = ANNUAL_LEAVE;
    foreach (mine($db['leaves'], $uid) as $r) if ($r['status'] === 'Disetujui' && $r['type'] === 'Cuti Tahunan' && (int)substr($r['start'], 0, 4) === $year) $n -= $r['days'];
    return max(0, $n);
}

function distance(float $a, float $b, float $c, float $d): float {
    $x = sin(deg2rad($c - $a) / 2) ** 2 + cos(deg2rad($a)) * cos(deg2rad($c)) * sin(deg2rad($d - $b) / 2) ** 2;
    return 12742000 * asin(sqrt(min(1, max(0, $x))));
}

function gps(array $b, array $settings): array {
    $lat = number($b, 'lat', - 90, 90);
    $lng = number($b, 'lng', - 180, 180);
    $acc = number($b, 'accuracy', 0, 100000);
    $dist = round(distance($lat, $lng, $settings['lat'], $settings['lng']));
    if ($settings['enabled'] && ($dist > $settings['radius'] || $acc > 200)) fail('Di luar radius kantor atau akurasi GPS lebih dari 200 m.');
    return [
        'lat' => $lat,
        'lng' => $lng,
        'accuracy' => round($acc),
        'distance' => $settings['enabled'] ? $dist: null
    ];
}

function addrow(array&$db, string $key, array $r): array {
    $r['id'] = $db['next'][$key]++;
    $db[$key][] = $r;
    return $r;
}

function imageValue(array $b, string $field): string {
    $photo = str($b, $field, 2800000);
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#D', $photo, $m)) fail('Gunakan foto JPG, PNG, atau WebP.');
    $bytes = base64_decode($m[2], true);
    $info = $bytes !== false ? @getimagesizefromstring($bytes): false;
    if (!$info || $info['mime'] !== 'image/' . $m[1] || strlen($bytes) > 2000000 || $info[0] > 3000 || $info[1] > 3000) fail('Foto tidak valid atau terlalu besar (maks. 2 MB dan 3000 px).');
    return persistImage($photo);
}
// Kaizen accepts one optional JPG, PNG, or WebP photo, up to 5 MB.
function kaizenPhoto(array $b): ? string {
    $photo = $b['photo'] ?? '';
    if ($photo === '') return null;
    if (!is_string($photo) || strlen($photo) > 6666700) fail('Foto Kaizen maksimal 5 MB.');
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#D', $photo, $m)) fail('Gunakan foto JPG, PNG, atau WebP.');
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || strlen($bytes) > 5000000) fail('Foto Kaizen maksimal 5 MB.');
    $info = @getimagesizefromstring($bytes);
    if (!$info || $info['mime'] !== 'image/' . $m[1]) fail('Foto Kaizen tidak valid.');
    return persistImage($photo);
}

function publicLeave(array $r, array $u, array $db): array {
    $r['current_stage'] = currentStage($r);
    $r['can_review'] = canReviewLeave($r, $u, $db);
    return $r;
}
try {
    startAppSession();
    $action = $_GET['action'] ?? 'session';
    if (!is_string($action)) fail('Aksi tidak valid.');
    $method = $_SERVER['REQUEST_METHOD'];
    $get = [
        'session',
        'dashboard'
    ];
    if (in_array($action, $get, true) ? $method !== 'GET': $method !== 'POST') fail('Metode tidak diizinkan.', 405);
    $b = [];
    if ($method === 'POST') {
        if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) fail('Sesi tidak valid. Muat ulang halaman.', 403);
        $limit = $action === 'kaizen_add' ? 6700000: 3000000;
        $raw = file_get_contents('php://input', false, null, 0, $limit + 1);
        if (strlen($raw) > $limit) fail('Ukuran data terlalu besar.', 413);
        $b = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($b)) fail('Input tidak valid.');
    }
    $result = transact(function (array&$db) use($action, $b) {
        $u = null;
        foreach ($db['users'] as $x) if ($x['id'] === ($_SESSION['uid'] ?? null) && $x['active']) $u = $x;
        if ($action === 'session') return [
            'user' => $u ? userPublic($u, $db): null,
            'csrf' => $_SESSION['csrf']
        ];
        if ($action === 'login') {
            if (($_SESSION['blocked_until'] ?? 0) > time()) fail('Terlalu banyak percobaan. Coba lagi dalam satu menit.', 429);
            $nik = str($b, 'nik', 50);
            $pw = str($b, 'password', 72);
            if (!cloudLoginAllowed($nik)) fail('Terlalu banyak percobaan. Coba lagi dalam lima menit.', 429);
            foreach ($db['users'] as $x) if ($x['active'] && strcasecmp($x['nik'], $nik) === 0 && password_verify($pw, $x['password'])) {
                session_regenerate_id(true);
                $_SESSION = [
                    'uid' => $x['id'],
                    'csrf' => bin2hex(random_bytes(32))
                ];
                return [
                    'user' => userPublic($x, $db),
                    'csrf' => $_SESSION['csrf']
                ];
            }
            $_SESSION['attempts'] = ($_SESSION['attempts'] ?? 0) + 1;
            if ($_SESSION['attempts'] >= 5) {
                $_SESSION['blocked_until'] = time() + 60;
                $_SESSION['attempts'] = 0;
            }
            fail('NIK atau kata sandi salah.', 401);
        }
        if (!$u) fail('Silakan masuk kembali.', 401);
        if ($action === 'logout') {
            $_SESSION = [];
            session_regenerate_id(true);
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            return [
                'csrf' => $_SESSION['csrf']
            ];
        }
        $uid = $u['id'];
        $hr = $u['role'] === 'hr';
        $today = date('Y-m-d');
        $now = date('Y-m-d H:i:s');
        if ($u['role'] === 'it') {
            if ($action === 'dashboard') return [
                'user' => userPublic($u, $db),
                'hr_accounts' => array_values(array_map(fn($x) => userPublic($x, $db), array_filter($db['users'], fn($x) => $x['role'] === 'hr')))
            ];
            if ($action === 'hr_create') {
                $nik = nikValue($b);
                uniqueNik($db, $nik);
                return userPublic(addrow($db, 'users', [
                    'nik' => $nik,
                    'name' => str($b, 'name', 120),
                    'role' => 'hr',
                    'department_id' => null,
                    'position_id' => null,
                    'shift_override' => null,
                    'score' => 0,
                    'photo' => null,
                    'active' => true,
                    'password' => password_hash(passwordValue($b), PASSWORD_DEFAULT)
                ]), $db);
            }
            if ($action !== 'change_password') fail('Aksi tidak tersedia untuk IT.', 403);
        }
        if ($action === 'dashboard') {
            $key = shiftKey($u, $db);
            $dt = new DateTimeImmutable($now);
            $work = workDate($key, $dt);
            $i = punchRecord($db['attendance'], $uid, $work, $dt);
            $out = [
                'user' => userPublic($u, $db),
                'date' => $today,
                'server_time' => $now,
                'shift_start' => SHIFTS[$key]['start'],
                'work_date' => $work,
                'previous_date' => $dt->modify('-1 day')->format('Y-m-d'),
                'punch_record' => $i === null ? null: $db['attendance'][$i],
                'settings' => $db['settings'],
                'shifts' => SHIFTS
            ];
            if ($hr) {
                $out['employees'] = array_values(array_map(fn($x) => userPublic($x, $db), array_filter($db['users'], fn($x) => $x['role'] === 'employee')));
                foreach ([
                    'departments',
                    'positions',
                    'attendance',
                    'kaizen',
                    'score_adjustments'
                ] as $k) $out[$k] = $db[$k];
                $out['leaves'] = array_values(array_map(fn($r) => publicLeave($r, $u, $db), array_filter($db['leaves'], fn($r) => leaveVisible($r, $u, $db))));
            } else {
                foreach ([
                    'attendance',
                    'kaizen'
                ] as $k) $out[$k] = mine($db[$k], $uid);
                $out['leaves'] = array_map(fn($r) => publicLeave($r, $u, $db), mine($db['leaves'], $uid));
                $out['approval_inbox'] = [];
                foreach ($db['leaves'] as $r) if (leaveVisible($r, $u, $db)) {
                    $owner = findUser($db, $r['user_id']);
                    $row = publicLeave($r, $u, $db);
                    $row['employee_name'] = $owner['name'] ?? 'Karyawan';
                    $row['employee_nik'] = $owner['nik'] ?? '—';
                    $out['approval_inbox'][] = $row;
                }
                $out['leave_remaining'] = remaining($db, $uid, (int)date('Y'));
            }
            $out['announcements'] = $db['announcements'];
            return $out;
        }
        if ($action === 'change_password') {
            $i = idx($db['users'], $uid);
            if (!password_verify(str($b, 'old_password', 72), $u['password'])) fail('Kata sandi lama salah.');
            $db['users'][$i]['password'] = password_hash(passwordValue($b), PASSWORD_DEFAULT);
            return [];
        }
        if ($action === 'photo') {
            $photo = imageValue($b, 'photo');
            $db['users'][idx($db['users'], $uid)]['photo'] = $photo;
            return [];
        }
        if ($action === 'review' && ($b['kind'] ?? '') === 'leaves') {
            $i = idx($db['leaves'], idval($b));
            $r = $db['leaves'][$i];
            if (!canReviewLeave($r, $u, $db)) fail('Pengajuan belum menjadi giliran Anda atau sudah diproses.', 403);
            $stage = currentStage($r);
            $status = str($b, 'status', 30);
            if (!in_array($status, [
                'Disetujui',
                'Ditolak'
            ], true)) fail('Status tidak valid.');
            if ($stage === 'hr' && $status === 'Disetujui' && $r['type'] === 'Cuti Tahunan' && $r['days'] > remaining($db, $r['user_id'], (int)substr($r['start'], 0, 4))) fail('Saldo cuti tidak mencukupi.');
            $note = str($b, 'note', 500, false);
            $r['approval_history'][] = [
                'stage' => $stage,
                'user_id' => $uid,
                'name' => $u['name'],
                'status' => $status,
                'note' => $note,
                'at' => $now
            ];
            if ($status === 'Ditolak' || $stage === 'hr') {
                $r['status'] = $status;
                $r['note'] = $note;
                $r['reviewed_at'] = $now;
                $r['reviewed_by'] = $uid;
            }
            $db['leaves'][$i] = $r;
            return publicLeave($r, $u, $db);
        }
        if ($hr) {
            if ($action === 'announcement_save') {
                $id = !empty($b['id']) ? idval($b): null;
                $old = $id === null ? null: $db['announcements'][idx($db['announcements'], $id)];
                $photo = !empty($b['image']) ? imageValue($b, 'image'): ($old['image'] ?? null);
                if (!$photo) fail('Foto pengumuman wajib diisi.');
                $row = [
                    'title' => str($b, 'title', 120),
                    'summary' => str($b, 'summary', 250),
                    'detail' => str($b, 'detail', 8000),
                    'image' => $photo,
                    'author' => $u['name'],
                    'created_at' => $old['created_at'] ?? $now,
                    'updated_at' => $now
                ];
                if ($id === null) return addrow($db, 'announcements', $row);
                $db['announcements'][idx($db['announcements'], $id)] = [
                    'id' => $id
                ] + $row;
                return [];
            }
            if ($action === 'announcement_delete') {
                array_splice($db['announcements'], idx($db['announcements'], idval($b)), 1);
                return [];
            }
            if (in_array($action, [
                'department_add',
                'department_save',
                'position_save'
            ], true)) {
                $key = $action === 'position_save' ? 'positions': 'departments';
                $id = !empty($b['id']) ? idval($b): null;
                $name = str($b, 'name', 100);
                foreach ($db[$key] as $d) if ($d['id'] !== $id && strcasecmp($d['name'], $name) === 0) fail('Nama sudah digunakan.');
                $row = [
                    'name' => $name
                ];
                if ($key === 'departments') $row['shift'] = shiftValue($b, 'shift', true) ?? 'non_shift';
                else {
                    $level = $b['approval_level'] ?? defaultApprovalLevel($name);
                    if (!is_string($level) || !in_array($level, [
                        'employee',
                        'leader',
                        'supervisor',
                        'manager',
                        'executive'
                    ], true)) fail('Level approval tidak valid.');
                    $row['approval_level'] = $level;
                }
                if ($id === null) return addrow($db, $key, $row);
                $i = idx($db[$key], $id);
                $db[$key][$i] = [
                    'id' => $id
                ] + $row;
                if ($key === 'departments' && ($b['apply_all'] ?? false) === true) foreach ($db['users'] as &$x) if ($x['role'] === 'employee' && $x['department_id'] === $id) $x['shift_override'] = null;
                unset($x);
                return $db[$key][$i];
            }
            if (in_array($action, [
                'department_delete',
                'position_delete'
            ], true)) {
                $key = $action === 'department_delete' ? 'departments': 'positions';
                $field = $key === 'departments' ? 'department_id': 'position_id';
                $id = idval($b);
                $i = idx($db[$key], $id);
                foreach ($db['users'] as $x) if (($x[$field] ?? null) === $id && $x['active']) fail('Masih digunakan akun aktif. Pindahkan karyawan ke kategori lain dahulu.');
                foreach ($db['users'] as &$x) if (($x[$field] ?? null) === $id) $x[$field] = null;
                unset($x);
                array_splice($db[$key], $i, 1);
                return [];
            }
            if ($action === 'employee_save') {
                $id = isset($b['id']) && $b['id'] !== '' ? idval($b): null;
                $nik = nikValue($b);
                uniqueNik($db, $nik, $id);
                $name = str($b, 'name', 120);
                $dep = idval($b, 'department_id');
                idx($db['departments'], $dep);
                $pos = !empty($b['position_id']) ? idval($b, 'position_id'): null;
                if ($pos !== null) idx($db['positions'], $pos);
                elseif ($id === null || count($db['positions']) > 0) fail('Pilih jabatan karyawan. Tambahkan master jabatan dahulu.');
                $shift = shiftValue($b, 'shift_override', true);
                $pw = passwordValue($b, $id === null);
                $fields = [
                    'nik' => $nik,
                    'name' => $name,
                    'department_id' => $dep,
                    'position_id' => $pos,
                    'shift_override' => $shift
                ];
                if ($id === null) return userPublic(addrow($db, 'users', $fields + [
                    'employment_start' => $today,
                    'score' => 0,
                    'role' => 'employee',
                    'active' => true,
                    'photo' => null,
                    'password' => password_hash($pw, PASSWORD_DEFAULT)
                ]), $db);
                $i = idx($db['users'], $id);
                if ($db['users'][$i]['role'] !== 'employee' || !$db['users'][$i]['active']) fail('Akun tidak dapat diubah.', 403);
                foreach ($fields as $k => $v) $db['users'][$i][$k] = $v;
                if ($pw !== '') $db['users'][$i]['password'] = password_hash($pw, PASSWORD_DEFAULT);
                return userPublic($db['users'][$i], $db);
            }
            if ($action === 'score_adjust') {
                $id = idval($b, 'user_id');
                $i = idx($db['users'], $id);
                if ($db['users'][$i]['role'] !== 'employee') fail('Bukan akun karyawan.');
                $kind = str($b, 'kind', 20);
                if (!in_array($kind, [
                    'attendance',
                    'kaizen'
                ], true)) fail('Jenis skor tidak valid.');
                $month = str($b, 'month', 7);
                if ($month !== date('Y-m')) fail('Penyesuaian hanya untuk bulan berjalan.');
                $points = round(number($b, 'points', - 100, 100), 2);
                if ($points == 0) fail('Poin tidak boleh nol.');
                return addrow($db, 'score_adjustments', [
                    'user_id' => $id,
                    'kind' => $kind,
                    'month' => $month,
                    'points' => $points,
                    'reason' => str($b, 'reason', 500),
                    'hr_id' => $uid,
                    'created_at' => $now
                ]);
            }
            if ($action === 'hr_profile') {
                $i = idx($db['users'], $uid);
                $db['users'][$i]['name'] = str($b, 'name', 120);
                return userPublic($db['users'][$i], $db);
            }
            if ($action === 'employee_delete') {
                $i = idx($db['users'], idval($b));
                if ($db['users'][$i]['role'] !== 'employee') fail('Tidak dapat menghapus HR.', 403);
                $db['users'][$i]['active'] = false;
                return [];
            }
            if ($action === 'review') {
                $key = str($b, 'kind', 20);
                if ($key !== 'kaizen') fail('Jenis tidak valid.');
                $i = idx($db[$key], idval($b));
                $r = $db[$key][$i];
                if ($r['status'] !== 'Menunggu') fail('Pengajuan sudah diproses.');
                $status = str($b, 'status', 30);
                if (!in_array($status, [
                    'Disetujui',
                    'Ditolak'
                ], true)) fail('Status tidak valid.');
                if ($key === 'leaves' && $status === 'Disetujui' && $r['type'] === 'Cuti Tahunan' && $r['days'] > remaining($db, $r['user_id'], (int)substr($r['start'], 0, 4))) fail('Saldo cuti tidak mencukupi.');
                $db[$key][$i]['status'] = $status;
                $db[$key][$i]['note'] = str($b, 'note', 500, false);
                $db[$key][$i]['reviewed_at'] = $now;
                $db[$key][$i]['reviewed_by'] = $uid;
                return [];
            }
            if ($action === 'settings') {
                $db['settings'] = [
                    'enabled' => ($b['enabled'] ?? false) === true,
                    'lat' => number($b, 'lat', - 90, 90),
                    'lng' => number($b, 'lng', - 180, 180),
                    'radius' => number($b, 'radius', 20, 10000)
                ];
                return [];
            }
            fail('Aksi tidak tersedia untuk HR.', 403);
        }
        if ($action === 'attendance') {
            $type = str($b, 'type', 20);
            if (!in_array($type, [
                'in',
                'out'
            ], true)) fail('Jenis presensi tidak valid.');
            $loc = gps($b, $db['settings']);
            $key = shiftKey($u, $db);
            $dt = new DateTimeImmutable($now);
            $work = workDate($key, $dt);
            $i = punchRecord($db['attendance'], $uid, $work, $dt);
            if ($type === 'in') {
                if ($i !== null) fail('Sudah absen masuk atau masih ada presensi yang belum ditutup.');
                $s = SHIFTS[$key];
                return addrow($db, 'attendance', [
                    'user_id' => $uid,
                    'date' => $work,
                    'check_in' => $now,
                    'check_out' => null,
                    'in_location' => $loc,
                    'out_location' => null,
                    'shift' => $key,
                    'status' => $now > $work . ' ' . $s['start'] . ':00' ? 'Terlambat': 'Tepat Waktu'
                ]);
            }
            if ($i === null || $db['attendance'][$i]['check_out']) fail('Absen masuk dahulu atau kamu sudah absen pulang.');
            $warning = earlyCheckout($db['attendance'][$i], $dt, $key) ? 'Pulang tidak sesuai jadwal!': null;
            $db['attendance'][$i]['check_out'] = $now;
            $db['attendance'][$i]['out_location'] = $loc;
            return $db['attendance'][$i] + [
                'warning' => $warning
            ];
        }
        if ($action === 'leave_add') {
            $type = str($b, 'type', 40);
            if (!in_array($type, [
                'Cuti Tahunan',
                'Cuti Sakit',
                'Cuti Khusus'
            ], true)) fail('Jenis cuti tidak valid.');
            $s = dateValue($b, 'start');
            $e = dateValue($b, 'end');
            if ($s < $today || $e < $s || substr($s, 0, 4) !== substr($e, 0, 4) || days($s, $e) > 90) fail('Tanggal cuti harus valid, satu tahun kalender, dan maksimal 90 hari.');
            foreach (mine($db['leaves'], $uid) as $r) if ($r['status'] !== 'Ditolak' && $s <= $r['end'] && $e >= $r['start']) fail('Tanggal bertabrakan dengan pengajuan lain.');
            $n = days($s, $e);
            if ($type === 'Cuti Tahunan' && $n > remaining($db, $uid, (int)substr($s, 0, 4))) fail('Saldo cuti tidak mencukupi.');
            return addrow($db, 'leaves', [
                'user_id' => $uid,
                'type' => $type,
                'start' => $s,
                'end' => $e,
                'days' => $n,
                'reason' => str($b, 'reason', 1000),
                'status' => 'Menunggu',
                'created_at' => $now,
                'note' => '',
                'approval_chain' => leaveChain($u, $db),
                'approval_history' => [],
                'approval_department_id' => $u['department_id'],
                'legacy_review' => false
            ]);
        }
        if ($action === 'kaizen_add') {
            return addrow($db, 'kaizen', [
                'user_id' => $uid,
                'title' => str($b, 'title', 120),
                'category' => str($b, 'category', 80),
                'problem' => str($b, 'problem', 1500),
                'solution' => str($b, 'solution', 1500),
                'photo' => kaizenPhoto($b),
                'status' => 'Menunggu',
                'created_at' => $now,
                'note' => ''
            ]);
        }
        fail('Aksi tidak tersedia untuk karyawan.', 403);
    });
    if (session_status() === PHP_SESSION_ACTIVE && !session_write_close()) throw new RuntimeException('Sesi gagal disimpan.');
    echo json_encode([
        'ok' => true,
        'data' => $result
    ], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
} catch (ApiError $e) {
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
    http_response_code($e->status);
    echo json_encode([
        'ok' => false,
        'message' => $e->getMessage()
    ]);
} catch (JsonException $e) {
    http_response_code(400);
    echo json_encode([
        'ok' => false,
        'message' => 'Data JSON tidak valid.'
    ]);
} catch (Throwable $e) {
    error_log('Kinetic ESS API: '.get_class($e).' ['.$e->getCode().']');
    http_response_code(500);
    echo json_encode([
        'ok' => false,
        'message' => 'Terjadi gangguan server. Periksa log dan izin penyimpanan.'
    ]);
}
