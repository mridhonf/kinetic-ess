<?php
declare(strict_types=1);
require_once __DIR__.'/postgres.php';

function mediaObject(string $method, string $key, ?string $bytes=null, ?string $mime=null): string {
    if (!preg_match('/^[a-f0-9]{64}\.(jpg|png|webp)$/D', $key)) throw new RuntimeException('Media tidak valid.');
    $base = rtrim((string)getenv('SUPABASE_URL'), '/');
    $secret = (string)getenv('SUPABASE_SECRET_KEY');
    if (!preg_match('#^https://[a-z0-9-]+\.supabase\.co$#D', $base) || $secret === '')
        throw new RuntimeException('Konfigurasi Storage belum lengkap.');
    $headers = ['apikey: '.$secret];
    // Legacy service-role JWTs also use Authorization. New sb_secret keys use apikey.
    if (str_starts_with($secret, 'eyJ')) $headers[] = 'Authorization: Bearer '.$secret;
    if ($method === 'POST') {
        $headers[] = 'Content-Type: '.$mime;
        $headers[] = 'x-upsert: true';
    }
    $path = $method === 'GET' ? '/storage/v1/object/authenticated/ess-private/' : '/storage/v1/object/ess-private/';
    $ch = curl_init($base.$path.$key);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST=>$method, CURLOPT_RETURNTRANSFER=>true,
        CURLOPT_HTTPHEADER=>$headers, CURLOPT_CONNECTTIMEOUT=>10, CURLOPT_TIMEOUT=>45,
        CURLOPT_FOLLOWLOCATION=>false, CURLOPT_SSL_VERIFYPEER=>true,
        CURLOPT_SSL_VERIFYHOST=>2
    ]);
    if ($method === 'POST') curl_setopt($ch, CURLOPT_POSTFIELDS, $bytes);
    $out = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($out === false || $status < 200 || $status >= 300) throw new RuntimeException('Storage gagal (HTTP '.(int)$status.').');
    return $out;
}

function persistImage(string $photo): string {
    if (!cloudMode()) return $photo;
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#D', $photo, $m)) throw new RuntimeException('Format foto lama tidak valid.');
    $bytes = base64_decode($m[2], true);
    $info = $bytes !== false ? @getimagesizefromstring($bytes) : false;
    if (!$info || $info['mime'] !== 'image/'.$m[1] || strlen($bytes)>5000000) throw new RuntimeException('Foto tidak valid atau lebih dari 5 MB.');
    $ext = $m[1] === 'jpeg' ? 'jpg' : $m[1];
    $key = hash('sha256',$bytes).'.'.$ext;
    mediaObject('POST', $key, $bytes, $info['mime']);
    return 'api/media.php?key='.$key;
}

function canReadMedia(array $db, array $u, string $ref): bool {
    foreach ($db['users'] as $row) {
        if (($row['photo'] ?? null) === $ref &&
            ($row['id'] === $u['id'] || ($u['role']==='hr' && $row['role']==='employee') || ($u['role']==='it' && $row['role']==='hr'))) return true;
    }
    if ($u['role']==='hr' || $u['role']==='employee') {
        foreach ($db['announcements'] as $row) if (($row['image'] ?? null) === $ref) return true;
        foreach ($db['kaizen'] as $row) if (($row['photo'] ?? null) === $ref && ($u['role']==='hr' || $row['user_id']===$u['id'])) return true;
    }
    return false;
}
