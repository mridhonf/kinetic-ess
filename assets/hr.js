'use strict';
let data,
    page = 'dashboard',
    selected = null,
    map = null,
    markers = null,
    filter = '',
    depFilter = '',
    dateFilter = '',
    requestFilter = 'all',
    loading = false;
const main = $('#hr-main');
const pages = {
    dashboard: 'Dashboard Monitoring',
    attendance: 'Live Attendance & GPS',
    employees: 'Data Karyawan',
    departments: 'Departemen',
    leave: 'Pengajuan Cuti',
    kaizen: 'Kaizen Teian',
    settings: 'Pengaturan',
    positions: 'Jabatan',
    profile: 'Profil HR',
    announcements: 'Pengumuman HR'
};
const active = () => data.employees.filter(u => u.active), person = id => data.employees.find(u => u.id === id) || {
    id, name: 'Karyawan tidak tersedia', nik: '—', department: '—'
};
const today = () => data.attendance.filter(a => a.date === data.date);

function header(title, sub, actions = '') {
    if (HRReport.allowed(page))
        actions += `<button type="button" class="secondary report-button" data-action="report" aria-label="Unduh Report PDF">${icon('download')} Report</button>`;
    return (`<div class="page-heading"><div><span class="eyebrow blue">HR MANAGEMENT PORTAL</span>` +
        `<h1>${esc(title)}</h1><p class="muted">${esc(sub)}</p></div><div class="actions">${actions}</div>` +
        `</div>`);
}

function nav(p) {
    if (!pages[p])
        p = 'dashboard';
    if (location.hash !== `#${p}`)
        location.hash = p;
    else
        render();
    $('#sidebar').classList.remove('open');
    $('#menu-toggle').setAttribute('aria-expanded', 'false');
}
let refreshQueue = Promise.resolve();

function refresh(renderNow = true) {
    const task = refreshQueue.catch(() => {
    }).then(async () => {
        loading = true;
        try {
            data = await api('dashboard');
            $('#refresh-status').textContent = 'Sinkron ' + data.server_time.slice(11, 16);
            if (renderNow)
                render();
        }
        finally {
            loading = false;
        }
    });
    refreshQueue = task;
    return task;
}

function render() {
    if (!data)
        return;
    const newPage = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
    if (map) {
        map.remove();
        map = null;
        markers = null;
    }
    page = newPage;
    $('#breadcrumb').textContent = pages[page];
    $('#hr-name').textContent = data.user.name;
    $('#hr-side-avatar').innerHTML = avatar(data.user, 'small');
    $('#hr-top-avatar').innerHTML = avatar(data.user, 'small');
    $$('.sidebar nav button').forEach(b => {
        b.classList.toggle('active', b.dataset.page === page);
        b.setAttribute('aria-current', b.dataset.page === page ? 'page' : 'false');
    });
    $('#leave-count').textContent = data.leaves.filter(x => x.can_review).length || '';
    $('#kaizen-count').textContent = data.kaizen.filter(x => x.status === 'Menunggu').length || '';
    main.innerHTML = ({
        dashboard,
        attendance,
        employees,
        departments,
        leave: () => requests('leaves'),
        kaizen: () => requests('kaizen'),
        settings,
        positions,
        profile: hrProfile,
        announcements
    }[page])();
    if (page === 'attendance')
        initMap();
}

function employeeCell(u) {
    return (`<div class="person-cell">${avatar(u, 'small')}<div><strong>${esc(u.name)}</strong>` +
        `<small>${esc(u.nik)} · ${esc(u.department)}</small></div></div>`);
}

function metrics() {
    const a = active(), r = today().filter(x => a.some(u => u.id === x.user_id)), late = r.filter(x => x.status === 'Terlambat').length;
    return (`<div class="stats-grid">${stat('Total karyawan', a.length, 'Akun aktif', 'users')}` +
        `${stat('Hadir hari ini', r.length, `${a.length ? Math.round(r.length / a.length * 100) : 0}% dari karyawan aktif`, 'check', 'green')}` +
        `${
            stat('Terlambat', late, 'Presensi hari ini', 'clock', 'amber')
        }${
            stat('Belum absen', a.length - r.length, 'Karyawan aktif', 'user', 'red')
        }</div>`);
}

function dashboard() {
    const a = active(),
        r = today().filter(x => a.some(u => u.id === x.user_id)),
        pct = a.length ? Math.round(r.length / a.length * 100) : 0,
        pending = data.leaves.filter(x => x.can_review),
        k = data.kaizen.filter(x => x.created_at.startsWith(data.date.slice(0, 7))),
        ok = k.filter(x => x.status === 'Disetujui').length;
    return (`${header('Selamat Datang, ' + data.user.name, 'Ringkasan real-time operasional dan kehadiran karyawan.', (`<span class="date-chip">${icon('calendar')} ${dateID(data.date)}</span>` +
        `<button class="primary" data-page="attendance">${icon('pin')} Pantau Presensi</button>`))}` +
        `${metrics()}<div class="dashboard-grid"><section class="card"><div class="section-heading">` +
        `<div><h2>Statistik kehadiran hari ini</h2><p>Data berdasarkan presensi yang tercatat</p>` +
        `</div><span class="badge green">Live</span></div><div class="attendance-chart">` +
        `<div class="donut" style="--percent:${pct}%"><div><strong>${pct}%</strong>` +
        `<small>Kehadiran</small></div></div><div class="chart-breakdown"><div class="score-line">` +
        `<span>Tepat waktu</span><strong>${r.filter(x => x.status === 'Tepat Waktu').length}</strong>` +
        `</div>${progress(a.length ? r.filter(x => x.status === 'Tepat Waktu').length / a.length * 100 : 0)}<div class="score-line">` +
        `<span>Terlambat</span><strong>${r.filter(x => x.status === 'Terlambat').length}</strong>` +
        `</div>${progress(a.length ? r.filter(x => x.status === 'Terlambat').length / a.length * 100 : 0)}<div class="score-line">` +
        `<span>Belum absen</span><strong>${a.length - r.length}</strong></div>` +
        `</div></div></section><section class="card"><div class="section-heading">` +
        `<div><h2>Kaizen Teian Bulanan</h2><p>${esc(data.date.slice(0, 7))}</p>` +
        `</div><span class="metric-icon green">${icon('bulb')}</span></div>` +
        `<div class="big-number">${k.length} <small>usulan</small></div><div class="score-line">` +
        `<span>Disetujui</span><strong>${ok} / ${k.length}</strong></div>${
            progress(k.length ? ok / k.length * 100 : 0)
        }<button class="secondary full" data-page="kaizen">Lihat seluruh usulan</button>` +
        `</section><section class="card"><div class="section-heading"><div>` +
        `<h2>Perlu tindakan cepat</h2><p>Pengajuan cuti menunggu peninjauan</p>` +
        `</div>${badge(`${pending.length} Menunggu`)}</div>` +
        `${pending.length ? pending.slice(-4).reverse().map(x => (`<div class="feed">${avatar(person(x.user_id), 'small')}<div><strong>${esc(person(x.user_id).name)}</strong>` +
            `<small>${esc(x.type)} · ${x.days} hari</small></div><button class="secondary compact" data-review="leaves:${x.id}">Tinjau</button>` +
            `</div>`)).join('') : empty('Tidak ada pengajuan cuti tertunda.')}` +
        `</section><section class="card"><div class="section-heading"><div>` +
        `<h2>Live Feed Presensi</h2><p>Presensi terbaru hari ini</p></div><button class="text-button" data-page="attendance">Lihat peta</button>` +
        `</div>${today().length ? today().slice(-5).reverse().map(x => (`<div class="feed">${avatar(person(x.user_id), 'small')}<div><strong>${esc(person(x.user_id).name)}</strong>` +
            `<small>${timeID(x.check_out || x.check_in)}</small></div>${badge(x.status)}</div>`)).join('') : empty('Belum ada presensi masuk hari ini.')}` +
        `</section></div>`);
}

function attendanceRows() {
    if (dateFilter)
        return data.attendance.filter(a => a.date === dateFilter);
    return data.attendance.filter(a => a.date === data.date || a.check_out?.startsWith(data.date) || (!a.check_out && a.date === data.previous_date));
}

function locationCell(loc) {
    return loc ? (`<a href="${mapLink(loc)}" target="_blank" rel="noopener">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)} ↗</a>` +
        `<small class="block muted">±${esc(loc.accuracy)} m</small>`) : '—';
}

function attendance() {
    const rows = attendanceRows();
    return (`${
        header(
        'Monitoring Presensi & GPS',
        'Lokasi absen masuk dan pulang, diperbarui otomatis setiap 10 detik.',
        `<button class="secondary" data-action="refresh">${icon('clock')} Refresh</button>`
    )
    }` +
        `${metrics()}<section class="card"><div class="section-heading wrap">` +
        `<div><h2>Peta lokasi presensi</h2><p>Marker menunjukkan lokasi terakhir yang dikirim saat absen, bukan pelacakan terus-menerus.</p>` +
        `</div><label class="inline-label">Tanggal<input type="date" id="date-filter" value="${esc(dateFilter || data.date)}">` +
        `</label></div><div class="map-layout"><div id="map" class="map" aria-label="Peta lokasi presensi">` +
        `<div class="map-fallback">${icon('pin')}<p>Memuat peta. Jika tidak tersedia, buka tautan koordinat di tabel.</p>` +
        `</div></div><aside class="map-side"><h3>Lokasi tercatat (${rows.length})</h3>` +
        `<div class="map-people">${rows.length ? rows.map(x => (`<button class="map-person" data-marker="${x.id}">${avatar(person(x.user_id), 'small')}<span>` +
            `<strong>${esc(person(x.user_id).name)}</strong><small>${timeID(x.check_out || x.check_in)} · ${x.check_out ? 'Pulang' : 'Masuk'}</small>` +
            `</span></button>`)).join('') : empty('Belum ada lokasi.')}` +
        `</div><p class="small muted">${
            data.settings.enabled ? `Geofence aktif · ${esc(data.settings.radius)} m` : 'Geofence belum aktif'
        }</p>` +
        `</aside></div></section><section class="card"><div class="section-heading">` +
        `<h2>Daftar presensi · ${dateID(dateFilter || data.date)}</h2><span class="badge blue">${rows.length} catatan</span>` +
        `</div>${table(['Karyawan', 'Masuk', 'Pulang', 'Status', 'GPS masuk', 'GPS pulang'], rows.map(x => [
            employeeCell(person(x.user_id)),
            timeID(x.check_in),
            timeID(x.check_out),
            badge(x.status),
            locationCell(x.in_location),
            locationCell(x.out_location)
        ]))}` +
        `</section>`);
}

function initMap() {
    if (!window.L)
        return;
    const s = data.settings, rows = attendanceRows();
    try {
        map = L.map('map').setView([s.lat, s.lng], 13);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(map);
        markers = L.layerGroup().addTo(map);
        const bounds = [];
        if (s.enabled) {
            L.circle([s.lat, s.lng], {
                radius: s.radius, color: '#1e40af', fillOpacity: .13
            }).addTo(markers).bindTooltip('Radius kantor');
            bounds.push([s.lat, s.lng]);
        }
        rows.forEach(r => {
            const loc = r.out_location || r.in_location;
            if (!loc)
                return;
            const u = person(r.user_id);
            const marker = L.circleMarker([loc.lat, loc.lng], {
                radius: 9,
                color: '#fff',
                weight: 2,
                fillColor: r.check_out ? '#1e40af' : '#0d9488',
                fillOpacity: 1
            }).addTo(markers);
            marker.bindPopup(`<strong>${esc(u.name)}</strong><br>${esc(u.nik)}<br>${timeID(r.check_out || r.check_in)} · ${r.check_out ? 'Pulang' : 'Masuk'}<br>Akurasi ±${loc.accuracy} m`);
            marker.recordId = r.id;
            bounds.push([loc.lat, loc.lng]);
        });
        if (bounds.length === 1)
            map.setView(bounds[0], 16);
        if (bounds.length > 1)
            map.fitBounds(bounds, {
                padding: [35, 35], maxZoom: 16
            });
        $('#map .map-fallback')?.remove();
    }
    catch (e) {
        console.warn('Peta tidak dapat dimuat', e);
    }
}

function employees() {
    const d = data.departments;
    return (`${
        header(
        'Data & Direktori Karyawan',
        'Kelola identitas, departemen, akun, dan skor setiap karyawan.',
        `<button class="primary" data-action="employee-add">${icon('plus')} Tambah Karyawan</button>`
    )
    }` +
        `${metrics()}<section class="card"><div class="section-heading"><h2>Daftar karyawan aktif</h2>` +
        `<span class="badge blue">${active().length} karyawan</span></div><div class="filters">` +
        `<label>Cari karyawan<input type="search" id="employee-search" placeholder="Nama atau NIK" value="${esc(filter)}">` +
        `</label><label>Departemen<select id="dep-filter"><option value="">Semua departemen</option>` +
        `${d.map(x => `<option value="${x.id}" ${String(x.id) === depFilter ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}` +
        `</select></label></div><div id="employee-table">${employeeTable()}</div>` +
        `</section>`);
}

function employeeTable() {
    const q = filter.toLowerCase(),
        rows = active().filter(u => (!depFilter || String(u.department_id) === depFilter) && `${u.name} ${u.nik}`.toLowerCase().includes(q));
    return table(['Karyawan', 'Departemen / jabatan', 'Shift', 'Absensi', 'Kaizen', 'Aksi'], rows.map(u => [
        employeeCell(u),
        `<strong>${esc(u.department)}</strong><small class="block muted">${esc(u.position)}</small>`,
        `${esc(u.shift.name)}<small class="block muted">${esc(u.shift.start)}–${esc(u.shift.end)}</small>`,
        `<strong>${u.scores.attendance.total}%</strong>`,
        `<strong>${u.scores.kaizen.total}%</strong>`, (`<div class="actions"><button class="secondary compact" data-detail="${u.id}">Profil</button>` +
            `<button class="secondary compact" data-edit="${u.id}">Edit</button>` +
            `<button class="danger compact" data-delete="${u.id}">Hapus</button>` +
            `</div>`)
    ]));
}

function employeeForm(u) {
    dialog(u ? 'Edit karyawan' : 'Tambah karyawan', (`<form id="employee-form" data-api="employee_save" data-record-id="${u?.id || ''}">` +
        `<div class="two"><label>NIK<input name="nik" required maxlength="50" value="${esc(u?.nik || '')}">` +
        `</label><label>Nama lengkap<input name="name" required maxlength="120" value="${esc(u?.name || '')}">` +
        `</label></div><label>Departemen<select name="department_id" required>` +
        `<option value="">Pilih departemen</option>` +
        `${
            data.departments.map(x => `<option value="${x.id}" ${u?.department_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')
        }` +
        `</select></label><label>Jabatan<select name="position_id" ${!u || data.positions.length ? 'required' : ''}>` +
        `<option value="">${data.positions.length ? 'Pilih jabatan' : 'Belum ada jabatan — buat di menu Jabatan'}</option>` +
        `${data.positions.map(x => `<option value="${x.id}" ${u?.position_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}` +
        `</select></label><label>Jadwal kerja<select name="shift_override">${shiftOptions(u?.shift_override || '', true)}</select>` +
        `</label><p class="small muted">Ikuti departemen agar perubahan shift departemen berlaku otomatis.</p>` +
        `<label>${
            u ? 'Kata sandi baru (opsional)' : 'Kata sandi awal'
        }<input name="password" type="password" minlength="8" maxlength="72" ${u ? '' : 'required'} autocomplete="new-password" placeholder="Minimal 8 karakter">` +
        `</label><button type="submit" class="primary full">${u ? 'Simpan perubahan' : 'Buat akun karyawan'}</button>` +
        `</form>`));
}

function employeeDetail(u) {
    const a = data.attendance.filter(x => x.user_id === u.id),
        l = data.leaves.filter(x => x.user_id === u.id),
        k = data.kaizen.filter(x => x.user_id === u.id);
    dialog('Profil karyawan', (`<div class="profile-top">${avatar(u, 'xl')}<h2>${esc(u.name)}</h2><p class="muted">${esc(u.nik)} · ${esc(u.department)} · ${esc(u.position)}</p>` +
        `<p>${esc(u.shift.name)} · ${esc(u.shift.start)}–${esc(u.shift.end)}</p>${badge(u.active ? 'Aktif' : 'Nonaktif')}</div>` +
        `<div class="card score-card"><h3>Skor bulanan</h3>${scoresHTML(u)}<button class="secondary full" data-score="${u.id}">Sesuaikan skor</button>` +
        `<h3>Riwayat penyesuaian</h3>${
            table(['Bulan', 'Jenis', 'Poin', 'Alasan'], data.score_adjustments.filter(x => x.user_id === u.id).slice().reverse().map(x => [esc(x.month), x.kind === 'attendance' ? 'Absensi' : 'Kaizen', esc(x.points), esc(x.reason)]))
        }` +
        `</div><div class="stats-grid detail-stats">${
            stat('Presensi', a.length, 'Total catatan')
        }${stat('Cuti', l.length, 'Pengajuan')}${stat('Kaizen', k.length, 'Usulan')}</div>` +
        `<h3>Riwayat presensi</h3>${
            table(['Tanggal', 'Masuk', 'Pulang', 'Status'], a.slice().reverse().map(x => [dateID(x.date), timeID(x.check_in), timeID(x.check_out), badge(x.status)]))
        }` +
        `<h3>Riwayat cuti</h3>${
            table(['Jenis', 'Tanggal', 'Status'], l.slice().reverse().map(x => [esc(x.type), dateID(x.start), badge(x.status)]))
        }` +
        `<h3>Riwayat Kaizen</h3>${
            table(['Judul', 'Kategori', 'Status'], k.slice().reverse().map(x => [esc(x.title), esc(x.category), badge(x.status)]))
        }` +
        `${u.active ? `<button class="primary full" data-edit="${u.id}">Edit identitas & skor</button>` : ''}`));
}

function departments() {
    return (`${
        header(
        'Kategori Departemen',
        'Kelola departemen dan jadwal kerja default.',
        `<button class="primary" data-action="department-add">${icon('plus')} Tambah Departemen</button>`
    )
    }` +
        `<section class="card"><h2>Daftar departemen</h2>` +
        `${table(['Nama departemen', 'Shift default', 'Karyawan aktif', 'Aksi'], data.departments.map(x => [
            `<strong>${esc(x.name)}</strong>`,
            `${esc(data.shifts[x.shift].name)} · ${esc(data.shifts[x.shift].start)}–${esc(data.shifts[x.shift].end)}`,
            active().filter(u => u.department_id === x.id).length, (`<div class="actions"><button class="secondary compact" data-category-edit="departments:${x.id}">Edit</button>` +
                `<button class="danger compact" data-category-delete="departments:${x.id}">Hapus</button>` +
                `</div>`)
        ]))}` +
        `</section>`);
}

function positions() {
    return (`${
        header(
        'Master Jabatan',
        'Kelola jabatan yang dapat dipilih untuk karyawan.',
        `<button class="primary" data-action="position-add">${icon('plus')} Tambah Jabatan</button>`
    )
    }` +
        `<section class="card"><h2>Daftar jabatan</h2>` +
        `${table(['Jabatan', 'Level approval', 'Karyawan aktif', 'Aksi'], data.positions.map(x => [
            esc(x.name),
            esc(approvalLabels[x.approval_level]),
            active().filter(u => u.position_id === x.id).length, (`<div class="actions"><button class="secondary compact" data-category-edit="positions:${x.id}">Edit</button>` +
                `<button class="danger compact" data-category-delete="positions:${x.id}">Hapus</button>` +
                `</div>`)
        ]))}` +
        `</section>`);
}

function categoryForm(kind, row) {
    const dep = kind === 'departments', label = dep ? 'departemen' : 'jabatan';
    dialog(`${row ? 'Edit' : 'Tambah'} ${label}`, (`<form data-api="${dep ? 'department_save' : 'position_save'}" data-record-id="${row?.id || ''}">` +
        `<label>Nama ${label}<input name="name" maxlength="100" required value="${esc(row?.name || '')}">` +
        `</label>${dep ? (`<label>Shift departemen<select name="shift" data-original-shift="${esc(row?.shift || 'non_shift')}">${shiftOptions(row?.shift || 'non_shift')}</select>` +
            `</label>${
                row
                ? `<label class="check-label"><input type="checkbox" name="apply_all"> Terapkan shift ini ke semua karyawan (hapus pengaturan shift individu)</label>`
                : ''
            }`) : (`<label>Level approval<select name="approval_level">` +
            `${
                Object.entries(approvalLabels).filter(([k]) => k !== 'hr').map(([k, v]) => `<option value="${k}" ${k === (row?.approval_level || 'employee') ? 'selected' : ''}>${esc(v)}</option>`).join('')
            }` +
            `</select></label><p class="small muted">Leader, Supervisor, dan Manager menerima approval dari departemen yang sama.</p>`)}` +
        `<button type="submit" class="primary full">Simpan ${label}</button>` +
        `</form>`));
}

function scoreForm(u) {
    dialog('Penyesuaian skor · ' + u.name, (`<form data-api="score_adjust"><input type="hidden" name="user_id" value="${u.id}">` +
        `<input type="hidden" name="month" value="${esc(u.scores.month)}"><label>Jenis skor<select name="kind">` +
        `<option value="attendance">Absensi</option><option value="kaizen">Kaizen</option>` +
        `</select></label><label>Poin tambahan / pengurangan<input type="number" name="points" min="-100" max="100" step="0.01" required placeholder="Contoh: 5 atau -5">` +
        `</label><label>Alasan<textarea name="reason" required maxlength="500" rows="3">` +
        `</textarea></label><p class="small muted">Berlaku bulan ${esc(u.scores.month)}. Skor akhir dibatasi 0–100%.</p>` +
        `<button class="primary full" type="submit">Simpan penyesuaian</button>` +
        `</form>`));
}

function hrProfile() {
    const u = data.user;
    return (`${
        header('Profil HR', 'Kelola identitas dan keamanan akun sendiri.')
    }<section class="card settings-card profile-top">${avatar(u, 'xl')}<h2>${esc(u.name)}</h2>` +
        `<p>${esc(u.nik)} · HR Administrator</p><button class="secondary" data-action="hr-photo">${icon('camera')} Ubah foto profil</button>` +
        `<input id="hr-photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden>` +
        `</section><section class="card settings-card"><h2>Identitas HR</h2>` +
        `<form data-api="hr_profile"><label>Nama lengkap<input name="name" maxlength="120" required value="${esc(u.name)}">` +
        `</label><label>NIK<input readonly value="${esc(u.nik)}"></label><button class="primary" type="submit">Simpan profil</button>` +
        `</form></section><section class="card settings-card"><h2>Keamanan akun</h2>` +
        `<button class="secondary" data-action="password">Ubah kata sandi</button>` +
        `</section>`);
}

function requests(kind) {
    const isLeave = kind === 'leaves',
        all = data[kind],
        rows = all.filter(x => requestFilter === 'all' || x.status === requestFilter).slice().reverse();
    return (`${
        header(
        isLeave ? 'Pengajuan & Persetujuan Cuti' : 'Digital Kaizen Teian',
        isLeave ? 'Cuti muncul setelah seluruh tahap sebelum HR menyetujui.' : 'Tinjau ide perbaikan dari seluruh departemen.',
        `<button class="secondary" data-action="refresh">${icon('clock')} Refresh</button>`
    )
    }` +
        `<div class="stats-grid three">${
            stat('Menunggu', all.filter(x => x.status === 'Menunggu').length, 'Perlu ditinjau', 'clock', 'amber')
        }${
            stat('Disetujui', all.filter(x => x.status === 'Disetujui').length, 'Sudah diproses', 'check', 'green')
        }${
            stat('Ditolak', all.filter(x => x.status === 'Ditolak').length, 'Sudah diproses', 'grid', 'red')
        }</div>` +
        `<section class="card"><div class="section-heading"><h2>Daftar pengajuan</h2>` +
        `<label class="inline-label">Status<select id="request-filter"><option value="all">Semua</option>` +
        `${['Menunggu', 'Disetujui', 'Ditolak'].map(s => `<option ${s === requestFilter ? 'selected' : ''}>${s}</option>`).join('')}` +
        `</select></label></div>${table(['Karyawan', isLeave ? 'Jenis / tanggal' : 'Judul / kategori', 'Diajukan', 'Status', 'Aksi'], rows.map(x => [
            employeeCell(person(x.user_id)),
            isLeave
                ? `<strong>${esc(x.type)}</strong><small class="block">${dateID(x.start)} – ${dateID(x.end)} · ${x.days} hari</small>`
                : `<strong>${esc(x.title)}</strong><small class="block muted">${esc(x.category)}</small>`,
            dateID(x.created_at),
            badge(x.status),
            `<button class="secondary compact" data-review="${kind}:${x.id}">${
                (isLeave ? x.can_review : x.status === 'Menunggu') ? 'Tinjau' : 'Detail'
            }</button>`
        ]))}` +
        `</section>`);
}

function review(kind, id) {
    const x = data[kind].find(r => r.id === id);
    if (!x)
        return;
    const l = kind === 'leaves';
    dialog(l ? 'Detail pengajuan cuti' : 'Detail Kaizen Teian', (`<div class="person-cell">${avatar(person(x.user_id))}<div><strong>${esc(person(x.user_id).name)}</strong>` +
        `<small>${esc(person(x.user_id).nik)}</small></div>${badge(x.status)}</div>` +
        `<div class="review-content">${l ? `<h3>${esc(x.type)}</h3><p>${dateID(x.start)} – ${dateID(x.end)} · ${x.days} hari</p><h3>Alasan</h3><p>${esc(x.reason)}</p>` : (`<h3>${esc(x.title)}</h3><p class="muted">${esc(x.category)}</p><h3>Permasalahan</h3>` +
            `<p>${esc(x.problem)}</p>${kaizenPhotoHTML(x)}<h3>Usulan perbaikan</h3>` +
            `<p>${esc(x.solution)}</p>`)}` +
        `</div>${l ? approvalTimeline(x) : ''}${(l ? x.can_review : x.status === 'Menunggu') ? (`<form id="review-form" data-api="review" data-record-id="${id}"><input type="hidden" name="kind" value="${kind}">` +
            `<label>Catatan HR (opsional)<textarea name="note" maxlength="500" rows="3">` +
            `</textarea></label><div class="two"><button type="submit" class="danger" name="status" value="Ditolak">Tolak</button>` +
            `<button type="submit" class="primary" name="status" value="Disetujui">Setujui</button>` +
            `</div></form>`) : `<div class="info">Catatan HR: ${esc(x.note || '—')}</div>`}`));
}

function settings() {
    const s = data.settings;
    return (`${header('Pengaturan Sistem', 'Atur radius kantor dan keamanan akun HR.')}<section class="card settings-card">` +
        `<h2>Geofencing presensi</h2><p class="muted">Koordinat awal adalah contoh Cikarang. Masukkan lokasi kantor yang sebenarnya sebelum mengaktifkan radius.</p>` +
        `<form id="settings-form" data-api="settings"><label class="check-label">` +
        `<input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> Aktifkan pembatasan radius kantor</label>` +
        `<div class="two"><label>Latitude<input name="lat" type="number" min="-90" max="90" step="any" required value="${s.lat}">` +
        `</label><label>Longitude<input name="lng" type="number" min="-180" max="180" step="any" required value="${s.lng}">` +
        `</label></div><label>Radius (meter)<input name="radius" type="number" min="20" max="10000" required value="${s.radius}">` +
        `</label><button class="primary">Simpan pengaturan</button></form><p class="small muted">Jika aktif, presensi di luar radius atau akurasi GPS lebih dari 100 m ditolak. GPS browser tidak membuktikan lokasi fisik secara mutlak.</p>` +
        `</section><section class="card settings-card"><h2>Keamanan akun</h2>` +
        `<button class="secondary" data-action="password">Ubah kata sandi HR</button>` +
        `</section>`);
}
document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b)
        return;
    if (b.dataset.page) {
        requestFilter = 'all';
        nav(b.dataset.page);
    }
    if (b.id === 'menu-toggle') {
        const open = $('#sidebar').classList.toggle('open');
        b.setAttribute('aria-expanded', String(open));
    }
    if (b.id === 'logout')
        logout();
    if (b.dataset.action === 'report') {
        // Export data already authorized by the HR dashboard API. No changes to Supabase.
        const currentPage = page, snapshot = data;
        const filters = {filter, depFilter, dateFilter, requestFilter};
        b.disabled = true;
        HRReport.download(currentPage, snapshot, filters)
            .then(() => toast('Report PDF berhasil diunduh.'))
            .catch(e => toast(e.message || 'Report PDF gagal dibuat.', true))
            .finally(() => { b.disabled = false; });
        return;
    }
    if (b.dataset.action === 'refresh')
        busy(b, () => refresh());
    if (b.dataset.action === 'employee-add')
        employeeForm();
    if (b.dataset.action === 'announcement-add')
        announcementForm();
    if (b.dataset.announcementEdit)
        announcementForm(data.announcements.find(x => x.id === Number(b.dataset.announcementEdit)));
    if (b.dataset.announcementDelete) {
        const x = data.announcements.find(x => x.id === Number(b.dataset.announcementDelete));
        dialog('Hapus pengumuman', (`<p>Hapus ${esc(x.title)}?</p><div class="two"><button class="secondary" data-close>Batal</button>` +
            `<button class="danger" data-announcement-confirm="${x.id}">Hapus</button>` +
            `</div>`));
    }
    if (b.dataset.announcementConfirm)
        busy(b, async () => {
            await api('announcement_delete', { id: Number(b.dataset.announcementConfirm) });
            closeDialog();
            await refresh();
            toast('Pengumuman dihapus.');
        });
    if (b.dataset.edit)
        employeeForm(person(Number(b.dataset.edit)));
    if (b.dataset.detail)
        employeeDetail(person(Number(b.dataset.detail)));
    if (b.dataset.delete) {
        const u = person(Number(b.dataset.delete));
        dialog('Hapus akun karyawan', (`<p>Nonaktifkan akun <strong>${esc(u.name)}</strong>? Karyawan tidak bisa masuk lagi. Riwayat tetap disimpan.</p>` +
            `<div class="two"><button class="secondary" data-close>Batal</button>` +
            `<button class="danger" data-confirm-delete="${u.id}">Hapus akun</button>` +
            `</div>`));
    }
    if (b.dataset.confirmDelete)
        busy(b, async () => {
            await api('employee_delete', {
                id: Number(b.dataset.confirmDelete)
            });
            closeDialog();
            await refresh();
            toast('Akun karyawan dinonaktifkan.');
        });
    if (b.dataset.action === 'department-add')
        categoryForm('departments');
    if (b.dataset.action === 'position-add')
        categoryForm('positions');
    if (b.dataset.categoryEdit) {
        const [kind, id] = b.dataset.categoryEdit.split(':');
        categoryForm(kind, data[kind].find(x => x.id === Number(id)));
    }
    if (b.dataset.categoryDelete) {
        const [kind, id] = b.dataset.categoryDelete.split(':');
        const row = data[kind].find(x => x.id === Number(id));
        dialog('Hapus kategori', (`<p>Hapus <strong>${esc(row.name)}</strong>? Kategori yang masih digunakan karyawan aktif tidak dapat dihapus.</p>` +
            `<div class="two"><button class="secondary" data-close>Batal</button>` +
            `<button class="danger" data-confirm-category="${kind}:${id}">Hapus</button>` +
            `</div>`));
    }
    if (b.dataset.confirmCategory)
        busy(b, async () => {
            const [kind, id] = b.dataset.confirmCategory.split(':');
            await api(kind === 'departments' ? 'department_delete' : 'position_delete', {
                id: Number(id)
            });
            closeDialog();
            await refresh();
            toast('Kategori dihapus.');
        });
    if (b.dataset.score)
        scoreForm(person(Number(b.dataset.score)));
    if (b.dataset.action === 'hr-photo')
        $('#hr-photo-file').click();
    if (b.dataset.review) {
        const [kind, id] = b.dataset.review.split(':');
        review(kind, Number(id));
    }
    if (b.dataset.marker) {
        const r = attendanceRows().find(x => x.id === Number(b.dataset.marker)), loc = r?.out_location || r?.in_location;
        if (loc) {
            if (map && markers) {
                map.setView([loc.lat, loc.lng], 17);
                markers.eachLayer(m => {
                    if (m.recordId === r.id)
                        m.openPopup();
                });
            }
            else
                window.open(mapLink(loc), '_blank', 'noopener');
        }
    }
    if (b.dataset.action === 'password')
        passwordDialog();
});
document.addEventListener('input', e => {
    if (e.target.id === 'employee-search') {
        filter = e.target.value;
        $('#employee-table').innerHTML = employeeTable();
    }
});
document.addEventListener('change', e => {
    if (e.target.name === 'shift' && e.target.form?.elements.apply_all) {
        e.target.form.elements.apply_all.checked = e.target.value !== e.target.dataset.originalShift;
    }
    if (e.target.id === 'dep-filter') {
        depFilter = e.target.value;
        $('#employee-table').innerHTML = employeeTable();
    }
    if (e.target.id === 'date-filter') {
        dateFilter = e.target.value;
        render();
    }
    if (e.target.id === 'request-filter') {
        requestFilter = e.target.value;
        render();
    }
});
// Explicit data-api + data-record-id: form field names never shadow DOM identifiers.
document.addEventListener('submit', e => {
    const form = e.target, a = form.dataset.api;
    if (!a)
        return;
    e.preventDefault();
    if (form.dataset.processing === 'true')
        return;
    const body = formData(form), button = e.submitter || form.querySelector('button[type=submit],button');
    if ('recordId' in form.dataset)
        body.id = form.dataset.recordId;
    if (a === 'review') {
        if (!['Disetujui', 'Ditolak'].includes(e.submitter?.value)) {
            toast('Pilih Setujui atau Tolak.', true);
            return;
        }
        body.status = e.submitter.value;
    }
    if (a === 'settings')
        body.enabled = form.elements.enabled.checked;
    if (a === 'department_save')
        body.apply_all = !!form.elements.apply_all?.checked;
    form.dataset.processing = 'true';
    const others = $$('button[type=submit]', form).filter(b => b !== button && !b.disabled);
    others.forEach(b => b.disabled = true);
    busy(button, async () => {
        try {
            if (a === 'announcement_save') {
                body.image = await readImage(form.elements.image_file.files[0]);
                delete body.image_file;
            }
            await api(a, body);
            if ($('#dialog').open)
                closeDialog();
            await refresh();
            toast(a === 'review' ? `Pengajuan berhasil ${body.status.toLowerCase()}.` : 'Data berhasil disimpan.');
        }
        finally {
            others.forEach(b => b.disabled = false);
            delete form.dataset.processing;
        }
    });
});
document.addEventListener('change', async (e) => {
    if (e.target.id === 'hr-photo-file' && e.target.files[0]) {
        try {
            await uploadPhoto(e.target.files[0]);
            await refresh();
            toast('Foto profil diperbarui.');
        }
        catch (err) {
            toast(err.message, true);
        }
    }
});
window.addEventListener('hashchange', render);
bindCommon();
auth('hr').then(ok => {
    if (ok)
        return refresh();
}).catch(e => main.innerHTML = `<div class="card error-text">${esc(e.message)} <a href="index.html">Masuk kembali</a></div>`);
setInterval(() => {
    if (data && !document.hidden && !$('#dialog').open && ['dashboard', 'attendance', 'leave', 'kaizen'].includes(page) && !loading) {
        const current = page,
            key = current === 'leave' ? 'leaves' : current === 'kaizen' ? 'kaizen' : 'attendance',
            old = JSON.stringify(data[key]);
        refresh(false).then(() => {
            if (!$('#dialog').open && page === current && (page === 'dashboard' || old !== JSON.stringify(data[key])))
                render();
        }).catch(e => $('#refresh-status').textContent = 'Koneksi terganggu');
    }
}, 10000);

function announcements() {
    return (`${
        header(
        'Informasi & Pengumuman HR',
        'Terbitkan pengumuman bergambar untuk seluruh karyawan.',
        `<button class="primary" data-action="announcement-add">${icon('plus')} Tambah pengumuman</button>`
    )
    }` +
        `<div class="announcement-admin-grid">` +
        `${data.announcements.length ? data.announcements.slice().reverse().map(x => (`<article class="card"><img class="announcement-detail-image" src="${esc(x.image)}" alt="">` +
            `<small class="muted">${dateID(x.created_at)} · ${esc(x.author)}</small>` +
            `<h2>${esc(x.title)}</h2><p>${esc(x.summary)}</p><div class="actions">` +
            `<button class="secondary compact" data-announcement-edit="${x.id}">Edit / Detail</button>` +
            `<button class="danger compact" data-announcement-delete="${x.id}">Hapus</button>` +
            `</div></article>`)).join('') : empty('Belum ada pengumuman. Tambahkan pengumuman pertama.')}` +
        `</div>`);
}

function announcementForm(x) {
    dialog(x ? 'Edit pengumuman' : 'Tambah pengumuman', (`<form data-api="announcement_save" data-record-id="${x?.id || ''}"><label>Judul<input name="title" required maxlength="120" value="${esc(x?.title || '')}">` +
        `</label><label>Pengumuman singkat<textarea name="summary" maxlength="250" required rows="2">${esc(x?.summary || '')}</textarea>` +
        `</label><label>Detail lengkap<textarea name="detail" maxlength="8000" required rows="6">${esc(x?.detail || '')}</textarea>` +
        `</label>${
            x ? `<img class="announcement-detail-image" src="${esc(x.image)}" alt="Foto saat ini">` : ''
        }<label>${
            x ? 'Ganti foto (opsional)' : 'Foto pengumuman'
        }<input name="image_file" type="file" accept="image/jpeg,image/png,image/webp" ${x ? '' : 'required'}>` +
        `</label><p class="small muted">JPG, PNG, WebP · maksimal 2 MB.</p>` +
        `<button class="primary full" type="submit">${x ? 'Simpan perubahan' : 'Terbitkan pengumuman'}</button>` +
        `</form>`));
}
