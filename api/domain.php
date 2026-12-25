<?php
declare(strict_types = 1);

const SHIFTS = [
    'non_shift' => [
        'name' => 'Non Shift',
        'start' => '08:00',
        'end' => '17:00'
    ],
    'shift1' => [
        'name' => 'Shift 1',
        'start' => '08:00',
        'end' => '17:00'
    ],
    'shift2' => [
        'name' => 'Shift 2',
        'start' => '17:00',
        'end' => '01:00'
    ],
    'shift3' => [
        'name' => 'Shift 3',
        'start' => '01:00',
        'end' => '08:00'
    ]
];

function migrate(array&$db): void {
    $db['positions'] ??= [];
    $db['next']['positions'] ??= 1;
    $db['score_adjustments'] ??= [];
    $db['next']['score_adjustments'] ??= 1;
    foreach ($db['departments'] as &$d) $d['shift'] ??= 'non_shift';
    unset($d);
    foreach ($db['users'] as &$u) {
        $u['position_id'] ??= null;
        $u['shift_override'] ??= null;
    }
    unset($u);
    $db['announcements'] ??= [];
    $db['next']['announcements'] ??= 1;
    foreach ($db['positions'] as &$p) $p['approval_level'] ??= defaultApprovalLevel($p['name']);
    unset($p);
    // Add missing standard positions without overwriting the existing master.
    if (empty($db['approval_master_initialized'])) {
        foreach ([
            'Operator',
            'Leader',
            'Supervisor',
            'Manager',
            'General Manager'
        ] as $name) {
            if (!array_filter($db['positions'], fn($p) => strcasecmp($p['name'], $name) === 0)) $db['positions'][] = [
                'id' => $db['next']['positions']++,
                'name' => $name,
                'approval_level' => defaultApprovalLevel($name)
            ];
        }
        $db['approval_master_initialized'] = true;
    }
    foreach ($db['leaves'] as &$r) {
        if (isset($r['approval_chain'])) continue;
        $owner = findUser($db, $r['user_id']);
        $r['approval_department_id'] = $owner['department_id'] ?? null;
        $r['approval_chain'] = leaveChain($owner ?? [], $db);
        $r['approval_history'] = [];
        $r['legacy_review'] = $r['status'] !== 'Menunggu';
        if ($r['legacy_review'] && isset($r['reviewed_by'])) {
            $reviewer = findUser($db, $r['reviewed_by']);
            $r['approval_history'][] = [
                'stage' => 'hr',
                'name' => $reviewer['name'] ?? 'HR (data lama)',
                'user_id' => $r['reviewed_by'],
                'status' => $r['status'],
                'note' => $r['note'] ?? '',
                'at' => $r['reviewed_at'] ?? null
            ];
        }
    }
    unset($r);
}

function shiftKey(array $u, array $db): string {
    if (isset(SHIFTS[$u['shift_override'] ?? ''])) return $u['shift_override'];
    foreach ($db['departments'] as $d) if ($d['id'] === ($u['department_id'] ?? null)) return $d['shift'] ?? 'non_shift';
    return 'non_shift';
}

function workDate(string $key, DateTimeImmutable $now): string {
    $s = SHIFTS[$key];
    return $s['end'] < $s['start'] && $now->format('H:i') < $s['end'] ? $now->modify('-1 day')->format('Y-m-d'): $now->format('Y-m-d');
}

function punchRecord(array $rows, int $uid, string $workDate, DateTimeImmutable $now): ? int {
    $same = null;
    $open = null;
    foreach ($rows as $i => $r) {
        if ($r['user_id'] !== $uid) continue;
        if ($r['date'] === $workDate) $same = $i;
        if (empty($r['check_out']) && !empty($r['check_in'])) {
            $age = $now->getTimestamp() - (new DateTimeImmutable($r['check_in']))->getTimestamp();
            if ($age >= 0 && $age <= 86400 && ($open === null || $r['check_in'] > $rows[$open]['check_in'])) $open = $i;
        }
    }
    return $open ?? $same;
}
// Compare against the shift saved at Clock In, including shifts ending the next day.
function earlyCheckout(array $record, DateTimeImmutable $now, string $fallbackShift): bool {
    $shift = SHIFTS[$record['shift'] ?? $fallbackShift] ?? SHIFTS[$fallbackShift];
    $end = new DateTimeImmutable($record['date'] . ' ' . $shift['end'] . ':00');
    if ($shift['end'] < $shift['start']) {
        $end = $end->modify('+1 day');
    }
    return $now < $end;
}

const APPROVAL_LABELS = [
    'employee' => 'Karyawan / Operator',
    'leader' => 'Leader',
    'supervisor' => 'Supervisor',
    'manager' => 'Manager',
    'executive' => 'General Manager / Direksi',
    'hr' => 'HR'
];

function defaultApprovalLevel(string $name): string {
    $n = strtolower(trim($name));
    return match (true) {
        in_array($n, [
            'leader',
            'team leader',
            'line leader'
        ], true) => 'leader',
        in_array($n, [
            'supervisor',
            'spv',
            'super visor',
            'foreman',
            'general foreman'
        ], true) => 'supervisor',
        in_array($n, [
            'manager',
            'manajer'
        ], true) => 'manager',
        in_array($n, [
            'general manager',
            'gm',
            'presiden direktur',
            'direktur utama',
            'direktur operasional',
            'direktur marketing',
            'direktur finance'
        ], true) || str_starts_with($n, 'direktur ') => 'executive',
        default => 'employee'
    };
}

function findUser(array $db, int $id): ? array {
    foreach ($db['users'] as $u) if ($u['id'] === $id) return $u;
    return null;
}

function approvalLevel(array $u, array $db): string {
    if (($u['role'] ?? '') === 'hr') return 'hr';
    foreach ($db['positions'] as $p) if ($p['id'] === ($u['position_id'] ?? null)) return $p['approval_level'] ?? defaultApprovalLevel($p['name']);
    return 'employee';
}

function leaveChain(array $u, array $db): array {
    return match (approvalLevel($u, $db)) {
        'leader' => [
            'supervisor',
            'manager',
            'hr'
        ],
        'supervisor' => [
            'manager',
            'hr'
        ],
        'manager',
        'executive' => [
            'hr'
        ],
        default => [
            'leader',
            'supervisor',
            'manager',
            'hr'
        ]
    };
}

function currentStage(array $r): ? string {
    if ($r['status'] !== 'Menunggu') return null;
    return $r['approval_chain'][count($r['approval_history'])] ?? null;
}

function canReviewLeave(array $r, array $u, array $db): bool {
    $stage = currentStage($r);
    if ($stage === null || !$u['active'] || $u['id'] === $r['user_id'] || approvalLevel($u, $db) !== $stage) return false;
    if ($stage !== 'hr' && ($u['role'] !== 'employee' || $r['approval_department_id'] === null || $u['department_id'] !== $r['approval_department_id'])) return false;
    foreach ($r['approval_history'] as $h) if ($h['user_id'] === $u['id']) return false;
    return true;
}

function leaveVisible(array $r, array $u, array $db): bool {
    if (canReviewLeave($r, $u, $db)) return true;
    if ($u['role'] === 'hr' && ($r['legacy_review'] ?? false)) return true;
    foreach ($r['approval_history'] as $h) if ($h['user_id'] === $u['id'] || ($u['role'] === 'hr' && $h['stage'] === 'hr')) return true;
    return false;
}

function monthlyScores(array $db, int $uid, string $month, ? DateTimeImmutable $now = null): array {
    $now ??= new DateTimeImmutable('now');
    $dates = [];
    foreach ($db['attendance'] as $r) if ($r['user_id'] === $uid && str_starts_with($r['date'], $month . '-') && !empty($r['check_in'])) $dates[$r['date']] = true;
    $u = null;
    foreach ($db['users'] ?? [] as $person) if ($person['id'] === $uid) $u = $person;
    $shift = $u ? SHIFTS[shiftKey($u, $db)]: SHIFTS['non_shift'];
    $first = new DateTimeImmutable($month . '-01');
    $end = $first->modify('first day of next month');
    $absent = 0;
    $completed = 0;
    for ($d = $first; $d < $end && $d <= $now; $d = $d->modify('+1 day')) {
        $date = $d->format('Y-m-d');
        if ((int)$d->format('N') > 5 || ($u && $date < ($u['employment_start'] ?? ''))) continue;
        $finish = new DateTimeImmutable($date . ' ' . $shift['end']);
        if ($shift['end'] < $shift['start']) $finish = $finish->modify('+1 day');
        if ($finish > $now) continue;
        $completed++;
        if (isset($dates[$date])) continue;
        $excused = false;
        foreach ($db['leaves'] ?? [] as $r) if ($r['user_id'] === $uid && $r['status'] === 'Disetujui' && $r['start'] <= $date && $r['end'] >= $date) {
            $excused = true;
            break;
        }
        if (!$excused) $absent++;
    }
    $n = 0;
    foreach ($db['kaizen'] as $r) if ($r['user_id'] === $uid && str_starts_with($r['created_at'], $month . '-') && $r['status'] !== 'Ditolak') $n++;
    $out = [
        'month' => $month
    ];
    foreach ([
        'attendance' => [
            count($dates),
            22,
            max(0, 100 - $absent / 22 * 100)
        ],
        'kaizen' => [
            $n,
            5,
            min(100, $n / 5 * 100)
        ]
    ] as $kind => [
        $count,
        $target,
        $base
    ]) {
        $adjust = 0;
        foreach ($db['score_adjustments'] as $r) if ($r['user_id'] === $uid && $r['month'] === $month && $r['kind'] === $kind) $adjust += $r['points'];
        $base = round($base, 2);
        $out[$kind] = [
            'count' => $count,
            'target' => $target,
            'base' => $base,
            'adjustment' => round($adjust, 2),
            'total' => round(max(0, min(100, $base + $adjust)), 2)
        ];
    }
    $out['attendance']['absent'] = $absent;
    $out['attendance']['completed'] = $completed;
    return $out;
}
