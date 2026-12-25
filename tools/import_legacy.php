<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once dirname(__DIR__).'/api/store.php';
require_once dirname(__DIR__).'/api/media_store.php';

function prompt(string $label): string {
    fwrite(STDERR,$label.': ');
    $s=fgets(STDIN);
    if ($s===false || trim($s)==='') throw new RuntimeException('Input kosong.');
    return trim($s);
}
try {
    $path=$argv[1]??'';
    if (!$path || !is_file($path)) throw new RuntimeException("Usage: php tools/import_legacy.php <path ke storage/data.php asli>");
    // No credentials appear in command history. On Windows console, entered input
    // can be visible; use a private screen. Environment variables also work.
    foreach (['DATABASE_URL','SUPABASE_URL','SUPABASE_SECRET_KEY'] as $name)
        if (!getenv($name)) putenv($name.'='.prompt($name));
    $prefix="<?php http_response_code(404); exit; ?>\n";
    $raw=file_get_contents($path);
    if ($raw===false || !str_starts_with($raw,$prefix)) throw new RuntimeException('Format database lama tidak cocok.');
    $db=json_decode(substr($raw,strlen($prefix)),true,512,JSON_THROW_ON_ERROR);
    foreach (['users','departments','attendance','leaves','kaizen','next','settings'] as $k)
        if (!isset($db[$k]) || !is_array($db[$k])) throw new RuntimeException('Struktur data tidak lengkap.');
    migrate($db);
    $pdo=databaseConnect();
    $pdo->beginTransaction();
    $pdo->exec('lock table ess_private.app_state in exclusive mode');
    if ($pdo->query('select 1 from ess_private.app_state where id=1')->fetchColumn()!==false)
        throw new RuntimeException('Database telah berisi data. Import dibatalkan tanpa menimpa.');
    foreach (['users'=>'photo','kaizen'=>'photo','announcements'=>'image'] as $group=>$field) {
        foreach ($db[$group] as &$row) if (!empty($row[$field])) {
            $row[$field]=persistImage($row[$field]);
        }
        unset($row);
    }
    $q=$pdo->prepare('insert into ess_private.app_state(id,payload) values(1,cast(:payload as jsonb))');
    $q->execute(['payload'=>json_encode($db,JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    $pdo->commit();
    echo "Import selesai. File asli tidak diubah. Jumlah data:\n";
    foreach (['users','departments','positions','attendance','leaves','kaizen','announcements'] as $k) echo "$k: ".count($db[$k])."\n";
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    // Never print a PDO error that may contain a URL/password.
    fwrite(STDERR,"Import gagal. ".($e instanceof PDOException?'Periksa koneksi, password, ekstensi PDO dan schema SQL.':$e->getMessage())."\n");
    exit(1);
}
