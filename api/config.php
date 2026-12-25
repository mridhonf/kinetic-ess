<?php
declare(strict_types = 1);
date_default_timezone_set('Asia/Jakarta');

const APP_NAME = 'Kinetic ESS';

const SHIFT_START = '08:00:00';

const ANNUAL_LEAVE = 12;
// Set ESS_DATA_DIR to a directory outside the web root for hosting.
define('DATA_DIR', getenv('ESS_DATA_DIR') ? : dirname(__DIR__) . '/storage');
