<?php
declare(strict_types=1);
require_once __DIR__.'/store.php';
require_once __DIR__.'/db_session.php';
require_once __DIR__.'/media_store.php';
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors','0');
try {
    $key=$_GET['key']??null;
    if ($_SERVER['REQUEST_METHOD']!=='GET' || !is_string($key) ||
        !preg_match('/^[a-f0-9]{64}\.(jpg|png|webp)$/D',$key,$m)) {
        http_response_code(404); exit;
    }
    startAppSession();
    $uid=$_SESSION['uid']??null;
    session_write_close();
    if (!is_int($uid)) { http_response_code(401); exit; }
    $ref='api/media.php?key='.$key;
    $allowed=transact(function(array &$db) use ($uid,$ref) {
        foreach ($db['users'] as $u) if ($u['id']===$uid && $u['active']) return canReadMedia($db,$u,$ref);
        return false;
    });
    if (!$allowed) { http_response_code(404); exit; }
    $data=mediaObject('GET',$key);
    header('Content-Type: image/'.($m[1]==='jpg'?'jpeg':$m[1]));
    header('Content-Length: '.strlen($data));
    echo $data;
} catch (Throwable $e) {
    error_log('Kinetic ESS media: '.get_class($e).' ['.$e->getCode().']');
    http_response_code(503);
}
