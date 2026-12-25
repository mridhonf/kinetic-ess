<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once dirname(__DIR__).'/api/store.php';

if (($argv[1]??'')!=='--confirm' || empty($argv[2])) {
    fwrite(STDERR,"Reset SEMUA akun aktif. Hanya jalankan sebelum go-live jika berwenang.\nUsage: php tools/reset_passwords.php --confirm <path CSV privat di luar folder kode>\n");
    exit(1);
}
$path=$argv[2];
$folder=realpath(dirname($path));
$root=realpath(dirname(__DIR__));
if (!$folder || $folder===$root || str_starts_with($folder,$root.DIRECTORY_SEPARATOR)) {
    fwrite(STDERR,"Simpan CSV di folder privat di luar repository.\n"); exit(1);
}
$handle=null;
try {
    if (!getenv('DATABASE_URL')) {
        fwrite(STDERR,'DATABASE_URL: ');
        $url=fgets(STDIN);
        if (!$url || !trim($url)) throw new RuntimeException('URL kosong.');
        putenv('DATABASE_URL='.trim($url));
    }
    $handle=fopen($path,'x');
    if (!$handle) throw new RuntimeException('File sudah ada atau tidak dapat dibuat.');
    @chmod($path,0600);
    $pdo=databaseConnect();
    $pdo->beginTransaction();
    $row=$pdo->query('select payload::text from ess_private.app_state where id=1 for update')->fetchColumn();
    if ($row===false) throw new RuntimeException('Import terlebih dahulu.');
    $db=json_decode($row,true,512,JSON_THROW_ON_ERROR);
    if (fputcsv($handle,['NIK','role','password_baru'])===false) throw new RuntimeException('CSV gagal ditulis.');
    $count=0;
    foreach ($db['users'] as &$u) if ($u['active']) {
        $password=bin2hex(random_bytes(12));
        $u['password']=password_hash($password,PASSWORD_DEFAULT);
        // Prefix spreadsheet formula characters if present in a NIK.
        $nik=preg_match('/^[=+\-@]/',$u['nik']) ? "'".$u['nik'] : $u['nik'];
        if (fputcsv($handle,[$nik,$u['role'],$password])===false) throw new RuntimeException('CSV gagal ditulis.');
        $count++;
    }
    unset($u);
    if (!fflush($handle)) throw new RuntimeException('CSV gagal disimpan.');
    fclose($handle); $handle=null;
    $q=$pdo->prepare('update ess_private.app_state set payload=cast(:payload as jsonb),updated_at=now() where id=1');
    $q->execute(['payload'=>json_encode($db,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)]);
    $pdo->exec('delete from ess_private.sessions');
    $pdo->exec('delete from ess_private.login_limits');
    $pdo->commit();
    echo "Reset selesai ($count akun aktif). Bagikan password dari CSV hanya kepada masing-masing pemilik akun.\n";
} catch (Throwable $e) {
    if (isset($pdo)&&$pdo->inTransaction()) $pdo->rollBack();
    if (is_resource($handle)) fclose($handle);
    fwrite(STDERR,"Reset gagal atau hasil transaksi belum pasti. Jangan bagikan CSV sebelum memastikan reset berhasil.\n");
    exit(1);
}
