<?php
// Router for the PHP development server only. Apache does not need this file.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ? : '/');
if (preg_match('~(?:^|/)(?:storage|tests|tools|supabase|private|\.[^/]+)(?:/|$)~i', $path) || preg_match('~(?:^|/)(?:Dockerfile|apache-ess\.conf|README\.md|TEST_RESULTS\.txt|router\.php|api/(?:store|config|domain|postgres|media_store|db_session)\.php)$~i', $path)) {
    http_response_code(404);
    exit;
}
return false;
