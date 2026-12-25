'use strict';
let data, page = 'home', position = null, getting = false;
const main = $('#employee-main');
const pages = ['home', 'attendance', 'leave', 'kaizen', 'profile', 'approvals'];

function todayRecord() {
    return data.punch_record;
}

function period() {
    return data.date.slice(0, 7);
}

function head(title, sub) {
    return `<div class="page-intro"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`;
}

function nav(p) {
    if (!pages.includes(p))
        p = 'home';
    if (location.hash !== `#${p}`)
        location.hash = p;
    else {
        page = p;
        render();
    }
}

async function refresh() {
    data = await api('dashboard');
    render();
}

function render() {
    if (!data)
        return;
    page = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
    $$('.bottom-nav button').forEach(b => {
        b.classList.toggle('active', b.dataset.page === page);
        b.setAttribute('aria-current', b.dataset.page === page ? 'page' : 'false');
    });
    $('#header-avatar').innerHTML = avatar(data.user);
    const approver = ['leader', 'supervisor', 'manager'].includes(data.user.approval_level);
    const inbox = data.approval_inbox || [], count = inbox.filter(x => x.can_review).length;
    const approvalNav = $('#approval-nav');
    approvalNav.hidden = !approver && !inbox.length;
    $('.bottom-nav').classList.toggle('has-approval', !approvalNav.hidden);
    $('#approval-count').textContent = count || '';
    if (page === 'approvals' && approvalNav.hidden)
        page = 'home';
    main.dataset.view = page;
    const scroll = $('#announcement-track')?.scrollLeft || 0;
    main.innerHTML = ({ home, attendance, leave, kaizen, profile, approvals }[page])();
    if ($('#announcement-track'))
        $('#announcement-track').scrollLeft = scroll;
    updateClock();
}

function home() {
    const u = data.user,
        r = todayRecord(),
        m = data.attendance.filter(a => a.date.startsWith(period())),
        late = m.filter(a => a.status === 'Terlambat').length,
        k = data.kaizen.filter(a => a.status === 'Disetujui' && a.created_at.startsWith(period())).length;
    return (`<div class="greeting"><div><span class="eyebrow blue">EMPLOYEE DASHBOARD</span>` +
        `<h1>Halo, ${esc(u.name)} 👋</h1><p class="muted">${esc(u.nik)} · ${esc(u.department)} · ${esc(u.position)}</p>${badge('Aktif')}</div>${avatar(u, 'large')}</div>${approvalBanner()}<section class="card punch-summary">` +
        `<div class="section-heading"><div><h2>Presensi hari ini</h2><p>${dateID(data.date)}</p>` +
        `</div>${badge(r ? r.status : 'Belum Absen')}</div><div class="two"><div class="mini">` +
        `<small>Absen masuk</small><strong>${timeID(r?.check_in)}</strong></div>` +
        `<div class="mini"><small>Absen pulang</small><strong>${timeID(r?.check_out)}</strong>` +
        `</div></div><button class="primary full" data-page="attendance">${icon('pin')} Buka Live Presensi</button>` +
        `</section><div class="desktop-quick-group"><h2 class="section-title">Aksi cepat</h2><div class="quick-grid">` +
        `${[
            ['attendance', 'pin', 'Absen'],
            ['leave', 'calendar', 'Ajukan Cuti'],
            ['kaizen', 'bulb', 'Kaizen Teian'],
            ['profile', 'user', 'Profil']
        ].map(([p, i, t]) => `<button class="quick card" data-page="${p}"><span class="metric-icon blue">${icon(i)}</span>${t}</button>`).join('')}` +
        `</div></div><div class="section-heading"><h2>Rekap presensi</h2><small>${esc(period())}</small>` +
        `</div><div class="two desktop-recap">${
            stat('Hadir', m.length, 'Bulan ini', 'check', 'green')
        }${
            stat('Terlambat', late, 'Bulan ini', 'clock', 'amber')
        }${
            stat('Sisa cuti', data.leave_remaining, 'Hari kalender', 'calendar')
        }${
            stat('Kaizen diterima', k, 'Bulan ini', 'bulb', 'green')
        }</div>` +
        `<section class="card"><h2>Capaian & performa</h2>${scoresHTML(u)}<p class="muted small">Skor absensi mulai 100% setiap bulan, berkurang untuk hari kerja yang terlewat. Skor Kaizen mengikuti target pengajuan.</p>` +
        `</section>${announcementSection()}<section class="card"><div class="section-heading">` +
        `<h2>Aktivitas terakhir</h2><button class="text-button" data-page="attendance">Lihat semua</button>` +
        `</div>${data.attendance.length ? data.attendance.slice(-3).reverse().map(a => (`<div class="feed"><span class="metric-icon green">${icon('check')}</span>` +
            `<div><strong>Presensi ${dateID(a.date)}</strong><small>${timeID(a.check_in)} · ${timeID(a.check_out)}</small>` +
            `</div>${badge(a.status)}</div>`)).join('') : empty('Belum ada aktivitas presensi.')}` +
        `</section>`);
}

function attendance() {
    const r = todayRecord(), s = data.settings, loc = position;
    return (`${head('Live Attendance', 'Presensi masuk dan pulang dengan GPS.')}<section class="blue-card">` +
        `<div class="section-heading"><span class="eyebrow">WAKTU SEKARANG · WIB</span>` +
        `<span class="badge pale">${esc(data.user.shift.name)}</span></div>` +
        `<strong class="clock" id="clock">--:--:--</strong><p>${dateID(data.date)}</p>` +
        `<div class="blue-sub">${icon('clock')} ${esc(data.user.shift.start)}–${esc(data.user.shift.end)} WIB</div>` +
        `</section><section class="card desktop-gps"><div class="section-heading"><h2>Lokasi presensi</h2>${
            badge(loc ? 'GPS terdeteksi' : 'Menunggu GPS')
        }</div>` +
        `<div class="gps-panel"><span class="pin-ring">${icon('pin')}</span>` +
        `<strong>${loc ? 'Lokasi siap dikirim' : 'Aktifkan lokasi perangkat'}</strong>` +
        `<small>${
            loc
            ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)} · ±${Math.round(loc.accuracy)} m`
            : 'Izin GPS diperlukan untuk presensi.'
        }` +
        `</small>${loc ? `<a href="${mapLink(loc)}" target="_blank" rel="noopener">Lihat lokasi di peta ↗</a>` : ''}</div>` +
        `<p class="muted small">${
            s.enabled
            ? `Radius kantor aktif: ${esc(s.radius)} meter. Akurasi maksimal 200 m.`
            : 'Radius kantor belum diaktifkan HR. Lokasi tetap disimpan saat absen.'
        }` +
        `</p><button class="secondary full" id="get-gps" ${getting ? 'disabled' : ''}>${
            getting ? 'Mencari lokasi…' : 'Perbarui lokasi GPS'
        }</button>` +
        `</section><section class="card desktop-punch"><h2>Presensi ${dateID(r?.date || data.work_date)}</h2>` +
        `<div class="two"><div class="mini"><small>Masuk</small><strong>${timeID(r?.check_in)}</strong>` +
        `</div><div class="mini"><small>Pulang</small><strong>${timeID(r?.check_out)}</strong>` +
        `</div></div><button class="primary full" data-punch="in" ${r ? 'disabled' : ''}>${icon('arrow')} Absen Masuk (Clock In)</button>` +
        `<button class="secondary full" data-punch="out" ${!r || r.check_out ? 'disabled' : ''}>${icon('logout')} Absen Pulang (Clock Out)</button>` +
        `<p class="muted small">GPS hanya diambil saat kamu meminta lokasi atau melakukan presensi. Tidak melacak di latar belakang.</p>` +
        `</section><section class="card desktop-history"><h2>Riwayat presensi</h2>` +
        `${data.attendance.length ? data.attendance.slice().reverse().map(a => (`<div class="feed"><span class="metric-icon green">${icon('clock')}</span>` +
            `<div><strong>${dateID(a.date)}</strong><small>Masuk ${timeID(a.check_in)} · Pulang ${timeID(a.check_out)}</small>` +
            `</div>${badge(a.status)}</div>`)).join('') : empty('Belum ada riwayat.')}` +
        `</section>`);
}

function leave() {
    const pending = data.leaves.filter(a => a.status === 'Menunggu').length, approved = data.leaves.filter(a => a.status === 'Disetujui').length;
    return (`${head('Cuti & Izin', 'Ajukan cuti dan pantau status persetujuan.')}<section class="card desktop-leave-balance">` +
        `<div class="section-heading"><div><span class="eyebrow blue">JATAH CUTI ${data.date.slice(0, 4)}</span>` +
        `<div class="big-number">${data.leave_remaining} <small>/ 12 hari</small>` +
        `</div></div><span class="metric-icon blue">${icon('calendar')}</span>` +
        `</div>${progress(data.leave_remaining / 12 * 100)}<div class="two"><div class="mini">` +
        `<small>Menunggu</small><strong>${pending}</strong></div><div class="mini">` +
        `<small>Disetujui</small><strong>${approved}</strong></div></div></section>` +
        `<div class="desktop-request-actions"><button class="primary full" data-action="leave-add">${icon('plus')} Ajukan Cuti Baru</button>` +
        `<div class="info">${icon('calendar')} Cuti dihitung berdasarkan hari kalender. Pengajuan diproses berurutan sesuai jabatan hingga HR.</div></div>` +
        `<h2 class="section-title">Riwayat & status cuti</h2>` +
        `${data.leaves.length ? data.leaves.slice().reverse().map(a => (`<article class="card request"><div class="section-heading"><h2>${esc(a.type)}</h2>${badge(approvalStatus(a))}</div>` +
            `<p>${dateID(a.start)} – ${dateID(a.end)} · ${a.days} hari</p><p class="muted">${esc(a.reason)}</p>${approvalTimeline(a)}</article>`)).join('') : empty('Belum ada pengajuan cuti.')}`);
}

function kaizen() {
    const a = data.kaizen, ok = a.filter(x => x.status === 'Disetujui').length;
    return (`${head('Digital Kaizen Teian', 'Sampaikan ide perbaikan berkelanjutan.')}<section class="blue-card">` +
        `<span class="eyebrow">KONTRIBUSI PERBAIKAN</span><h2>Ide kecil, dampak besar.</h2>` +
        `<div class="two"><div class="blue-sub"><small>Total usulan</small>` +
        `<strong>${a.length}</strong></div><div class="blue-sub"><small>Disetujui</small>` +
        `<strong>${ok}</strong></div></div></section><button class="primary full" data-action="kaizen-add">${icon('plus')} Ajukan Ide Kaizen</button>` +
        `<h2 class="section-title">Riwayat Kaizen saya</h2>` +
        `${a.length ? a.slice().reverse().map(x => (`<article class="card request kaizen-summary">` +
            `<h2 class="kaizen-preview">${esc(x.title)}</h2>` +
            `<h3>Permasalahan</h3><p class="kaizen-preview">${esc(x.problem)}</p>` +
            `<button type="button" class="secondary full" data-kaizen-detail="${x.id}">Detail</button>` +
            `</article>`)).join('') : empty('Belum ada ide Kaizen.')}`);
}

function kaizenDetail(id) {
    const x = data.kaizen.find(row => row.id === id);
    if (!x)
        return;
    dialog('Detail Kaizen', (`<div class="review-content kaizen-detail">` +
        `<div class="section-heading"><h2>${esc(x.title)}</h2>${badge(x.status)}</div>` +
        `<p class="muted">${esc(x.category)} · ${dateID(x.created_at)}</p>` +
        `<h3>Permasalahan</h3><p>${esc(x.problem)}</p>` +
        `${kaizenPhotoHTML(x)}<h3>Usulan perbaikan</h3><p>${esc(x.solution)}</p>` +
        `<div class="info">Catatan HR: ${esc(x.note || '—')}</div>` +
        `</div>`));
}

function profile() {
    const u = data.user;
    return (`${
        head('Employee Profile', 'Informasi pribadi dan akun karyawan.')
    }<section class="card profile-top">${avatar(u, 'xl')}<h1>${esc(u.name)}</h1>` +
        `<p class="muted">${esc(u.department)}</p>${badge('Aktif')}<button class="secondary" data-action="photo">${icon('camera')} Ubah foto profil</button>` +
        `<input type="file" id="photo-file" accept="image/jpeg,image/png,image/webp" hidden>` +
        `</section><section class="blue-card"><span class="eyebrow">ID DIGITAL KARYAWAN</span>` +
        `<h2>${esc(u.nik)}</h2><p>${esc(u.name)} · ${esc(u.department)}</p>` +
        `</section><section class="card desktop-identity"><h2>Identitas karyawan</h2><label>Nama lengkap<input readonly value="${esc(u.name)}">` +
        `</label><label>NIK<input readonly value="${esc(u.nik)}"></label><label>Departemen<input readonly value="${esc(u.department)}">` +
        `</label><label>Jabatan<input readonly value="${esc(u.position)}"></label>` +
        `<label>Shift<input readonly value="${esc(u.shift.name)} · ${esc(u.shift.start)}–${esc(u.shift.end)}">` +
        `</label><div class="info">Perubahan identitas, jabatan, dan shift hanya dapat dilakukan oleh HR.</div>` +
        `</section><div class="desktop-profile-actions"><section class="card"><h2>Skor bulanan</h2>${scoresHTML(u)}</section>` +
        `<section class="card"><h2>Akun & keamanan</h2><button class="secondary full" data-action="password">Ubah kata sandi</button>` +
        `<button class="danger full" data-action="logout">${icon('logout')} Keluar dari akun</button>` +
        `</section></div>`);
}

function updateClock() {
    const el = $('#clock');
    if (el)
        el.textContent = new Intl.DateTimeFormat('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hourCycle: 'h23',
            timeZone: 'Asia/Jakarta'
        }).format(new Date()).replaceAll('.', ':');
}

function getGPS() {
    return new Promise((resolve, reject) => {
        if (!window.isSecureContext || !navigator.geolocation) {
            reject(new Error('GPS memerlukan HTTPS atau localhost.'));
            return;
        }
        navigator.geolocation.getCurrentPosition(p => resolve({
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            accuracy: p.coords.accuracy
        }), e => reject(new Error(e.code === 1
            ? 'Izin GPS ditolak. Izinkan lokasi di pengaturan browser.'
            : e.code === 3 ? 'GPS terlalu lama merespons. Coba lagi.' : 'Lokasi tidak tersedia. Aktifkan GPS.')), {
            enableHighAccuracy: true, timeout: 15000, maximumAge: 0
        });
    });
}

function requestDialog(kind) {
    if (kind === 'leave-add')
        dialog('Ajukan cuti baru', (`<form id="leave-form"><label>Jenis cuti<select name="type"><option>Cuti Tahunan</option>` +
            `<option>Cuti Sakit</option><option>Cuti Khusus</option></select></label>` +
            `<div class="date-fields"><label>Tanggal mulai<input type="date" name="start" min="${data.date}" required>` +
            `</label><label>Tanggal selesai<input type="date" name="end" min="${data.date}" required>` +
            `</label></div><label>Alasan<textarea name="reason" required maxlength="1000" rows="4">` +
            `</textarea></label><button type="submit" class="primary full">Kirim pengajuan</button>` +
            `</form>`));
    else
        dialog('Ajukan ide Kaizen', (`<form id="kaizen-form"><label>Judul usulan<input name="title" maxlength="120" required>` +
            `</label><label>Kategori<select name="category"><option>Produktivitas</option>` +
            `<option>Kualitas</option><option>Keselamatan</option><option>Efisiensi biaya</option>` +
            `<option>5S / Lingkungan</option><option>Lainnya</option></select></label>` +
            `<label>Permasalahan<textarea name="problem" maxlength="1500" rows="3" required>` +
            `</textarea></label><label>Usulan perbaikan<textarea name="solution" maxlength="1500" rows="4" required>` +
            `</textarea></label><label>Foto kondisi / permasalahan (opsional)<input type="file" name="photo_file" accept="image/jpeg,image/png,image/webp">` +
            `<small class="muted">JPG, PNG, atau WebP · Maksimal 5 MB</small></label>` +
            `<button type="submit" class="primary full">Kirim usulan</button></form>`));
}
document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b)
        return;
    if (b.dataset.page)
        nav(b.dataset.page);
    if (b.dataset.kaizenDetail)
        kaizenDetail(Number(b.dataset.kaizenDetail));
    if (b.dataset.approvalReview)
        approvalDialog(Number(b.dataset.approvalReview));
    if (b.dataset.announcement)
        announcementDialog(Number(b.dataset.announcement));
    if (b.dataset.announcementScroll) {
        const track = $('#announcement-track');
        if (track)
            track.scrollBy({ left: Number(b.dataset.announcementScroll) * track.clientWidth * .82, behavior: 'smooth' });
    }
    if (b.id === 'get-gps' && !getting) {
        getting = true;
        b.disabled = true;
        b.textContent = 'Mencari lokasi…';
        getGPS().then(p => {
            position = p;
            toast('Lokasi ditemukan.');
        }).catch(err => toast(err.message, true)).finally(() => {
            getting = false;
            if (page === 'attendance')
                render();
        });
    }
    if (b.dataset.punch)
        busy(b, async () => {
            const p = await getGPS();
            position = p;
            const result = await api('attendance', {
                ...p, type: b.dataset.punch
            });
            await refresh();
            if (result.warning)
                toast(result.warning, true);
            else
                toast('Presensi berhasil disimpan.');
        });
    if (b.dataset.action === 'photo')
        $('#photo-file').click();
    if (b.dataset.action === 'password')
        passwordDialog();
    if (b.dataset.action === 'logout')
        logout();
    if (['leave-add', 'kaizen-add'].includes(b.dataset.action))
        requestDialog(b.dataset.action);
});
document.addEventListener('change', e => {
    if (e.target.name === 'start' && e.target.closest('#leave-form')) {
        const end = e.target.form.elements.end;
        end.min = e.target.value || data.date;
        if (end.value && end.value < end.min)
            end.value = end.min;
    }
    if (e.target.id === 'photo-file' && e.target.files[0]) {
        const f = e.target.files[0];
        if (f.size > 2000000) {
            toast('Foto maksimal 2 MB.', true);
            return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                await api('photo', {
                    photo: reader.result
                });
                await refresh();
                toast('Foto profil berhasil diperbarui.');
            }
            catch (err) {
                toast(err.message, true);
            }
        };
        reader.onerror = () => toast('Gagal membaca foto.', true);
        reader.readAsDataURL(f);
    }
});
document.addEventListener('submit', e => {
    if (e.target.id === 'approval-form') {
        e.preventDefault();
        const form = e.target, button = e.submitter;
        if (form.dataset.processing || !['Disetujui', 'Ditolak'].includes(button?.value))
            return;
        form.dataset.processing = 'true';
        const others = $$('button[type=submit]', form).filter(x => x !== button);
        others.forEach(x => x.disabled = true);
        busy(button, async () => {
            try {
                await api('review', { ...formData(form), id: Number(form.dataset.id), kind: 'leaves', status: button.value });
                closeDialog();
                await refresh();
                toast('Keputusan cuti berhasil disimpan.');
            }
            finally {
                delete form.dataset.processing;
                others.forEach(x => x.disabled = false);
            }
        });
        return;
    }
    const a = {
        'leave-form': 'leave_add', 'kaizen-form': 'kaizen_add'
    }[e.target.getAttribute('id')];
    if (!a)
        return;
    e.preventDefault();
    busy(e.submitter, async () => {
        const body = formData(e.target);
        if (a === 'kaizen_add') {
            delete body.photo_file;
            body.photo = await readKaizenPhoto(e.target.elements.photo_file.files[0]);
        }
        await api(a, body);
        closeDialog();
        await refresh();
        toast('Pengajuan berhasil dikirim.');
    });
});
window.addEventListener('hashchange', render);
bindCommon();
setInterval(updateClock, 1000);
auth('employee').then(ok => {
    if (ok)
        return refresh();
}).catch(e => main.innerHTML = `<div class="card error-text">${esc(e.message)} <a href="index.html">Masuk kembali</a></div>`);
setInterval(() => {
    if (data && !$('#dialog').open && !document.hidden && !getting)
        refresh().catch(() => {
        });
}, 30000);

function approvalBanner() {
    const n = (data.approval_inbox || []).filter(x => x.can_review).length;
    if (!['leader', 'supervisor', 'manager'].includes(data.user.approval_level) && !n)
        return '';
    return (`<section class="card approval-banner"><div class="section-heading">` +
        `<div><h2>Persetujuan Cuti</h2><p>${n ? `${n} pengajuan baru menunggu keputusan Anda.` : 'Tidak ada pengajuan menunggu.'}</p>` +
        `</div>${n ? badge(`${n} baru`) : ''}</div><button class="secondary full" data-page="approvals">${icon('calendar')} Buka persetujuan</button>` +
        `</section>`);
}

function approvals() {
    const list = (data.approval_inbox || []).slice().reverse(),
        pending = list.filter(x => x.can_review),
        history = list.filter(x => !x.can_review);
    const cards = rows => rows.length ? rows.map(r => (`<article class="card request"><div class="section-heading"><div><h2>${esc(r.employee_name)}</h2>` +
        `<small>${esc(r.employee_nik)} · ${esc(r.type)}</small></div>${badge(r.can_review ? 'Menunggu' : approvalStatus(r))}</div>` +
        `<p>${dateID(r.start)} – ${dateID(r.end)} · ${r.days} hari</p>${approvalTimeline(r)}<button class="${r.can_review ? 'primary' : 'secondary'} full" data-approval-review="${r.id}">${
            r.can_review ? 'Tinjau & approve' : 'Lihat detail'
        }</button>` +
        `</article>`)).join('') : empty('Tidak ada pengajuan.');
    return `${
        head('Persetujuan Cuti', 'Notifikasi masuk setelah tahap sebelumnya menyetujui.')
    }<h2 class="section-title">Menunggu keputusan (${pending.length})</h2>${cards(pending)}<h2 class="section-title">Riwayat persetujuan</h2>${cards(history)}`;
}

function approvalDialog(id) {
    const r = data.approval_inbox.find(x => x.id === id);
    if (!r)
        return;
    dialog('Detail persetujuan cuti', (`<h3>${esc(r.employee_name)} · ${esc(r.employee_nik)}</h3><p>${esc(r.type)} · ${dateID(r.start)} – ${dateID(r.end)} · ${r.days} hari</p>` +
        `<h3>Alasan</h3><p class="preserve-lines">${esc(r.reason)}</p>${approvalTimeline(r)}` +
        `${r.can_review ? (`<form id="approval-form" data-id="${r.id}"><label>Catatan (opsional)<textarea name="note" maxlength="500" rows="3">` +
            `</textarea></label><div class="two"><button type="submit" class="danger" value="Ditolak">Tolak</button>` +
            `<button type="submit" class="primary" value="Disetujui">Setujui</button>` +
            `</div></form>`) : ''}`));
}

function announcementSection() {
    const items = (data.announcements || []).slice().reverse();
    return (`<section class="card announcements"><div class="section-heading"><div>` +
        `<h2>Informasi & pengumuman HR</h2><p>Geser ke kiri untuk melihat pengumuman lainnya.</p>` +
        `</div>${items.length > 1 ? (`<div class="slide-controls"><button class="icon-button" data-announcement-scroll="-1" aria-label="Sebelumnya">‹</button>` +
            `<button class="icon-button" data-announcement-scroll="1" aria-label="Berikutnya">›</button>` +
            `</div>`) : ''}` +
        `</div>${items.length ? (`<div id="announcement-track" class="announcement-track" tabindex="0" aria-label="Daftar pengumuman">` +
            `${items.map(x => (`<button class="announcement-tile" data-announcement="${x.id}"><img src="${esc(x.image)}" alt="">` +
                `<div><small>${dateID(x.created_at)} · HR</small><strong>${esc(x.title)}</strong>` +
                `<p>${esc(x.summary)}</p><span>Baca selengkapnya →</span></div></button>`)).join('')}` +
            `</div>`) : empty('Belum ada pengumuman dari HR.')}` +
        `</section>`);
}

function announcementDialog(id) {
    const x = data.announcements.find(a => a.id === id);
    if (!x)
        return;
    dialog(x.title, (`<img class="announcement-detail-image" src="${esc(x.image)}" alt="Foto pengumuman">` +
        `<p class="muted small">${dateID(x.created_at)} · ${esc(x.author)}</p>` +
        `<p><strong>${esc(x.summary)}</strong></p><p class="preserve-lines">${esc(x.detail)}</p>`));
}
