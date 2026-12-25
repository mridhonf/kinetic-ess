'use strict';
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => Array.from(r.querySelectorAll(q));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const paths = {
    home: 'M3 10 12 3l9 7v10h-6v-6H9v6H3z',
    pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    calendar: 'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4',
    bulb: 'M9 18h6 M9 22h6 M8 15a7 7 0 1 1 8 0l-1 3H9z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-2a8 6 0 0 1 16 0v2',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21v-2a7 6 0 0 1 14 0v2 M17 4a4 4 0 0 1 0 7 M18 15c3 1 4 3 4 6',
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
    logout: 'M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4',
    menu: 'M3 5h18 M3 12h18 M3 19h18',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2',
    check: 'M4 12l5 5L20 6',
    arrow: 'M4 12h16 M14 6l6 6-6 6',
    plus: 'M12 4v16 M4 12h16',
    download: 'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
    camera: 'M3 7h5l2-3h4l2 3h5v13H3z M12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'
};

function icon(name) {
    return (`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="${paths[name] || paths.grid}"/></svg>`);
}

function hydrateIcons() {
    $$('[data-icon]').forEach(x => x.innerHTML = icon(x.dataset.icon));
}
let csrf = '';

async function api(action, body) {
    let r;
    try {
        r = await fetch(`api/index.php?action=${encodeURIComponent(action)}`, {
            method: body === undefined ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: body === undefined ? {} : {
                'Content-Type': 'application/json', 'X-CSRF-Token': csrf
            },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    }
    catch {
        throw new Error('Koneksi terputus. Periksa jaringan dan server aplikasi.');
    }
    let j;
    try {
        j = await r.json();
    }
    catch {
        throw new Error('Server tidak memberikan respons yang valid.');
    }
    if (!r.ok || !j.ok) {
        if (r.status === 401 && action !== 'login' && action !== 'session')
            location.replace('index.html');
        throw new Error(j.message || 'Permintaan gagal.');
    }
    if (j.data?.csrf)
        csrf = j.data.csrf;
    return j.data;
}

function rolePage(role) {
    return role === 'hr' ? 'hr.html' : role === 'it' ? 'it.html' : 'employee.html';
}

async function auth(role) {
    const s = await api('session');
    if (!s.user) {
        location.replace('index.html');
        return false;
    }
    if (s.user.role !== role) {
        location.replace(rolePage(s.user.role));
        return false;
    }
    return true;
}

function avatar(u, extra = '') {
    return (`<span class="avatar ${extra}">${
        u?.photo
        ? `<img alt="Foto profil" src="${esc(u.photo)}">`
        : esc((u?.name || 'K').split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase())
    }` +
        `</span>`);
}

function badge(s) {
    const c = ['Disetujui', 'Tepat Waktu', 'Aktif', 'Selesai'].includes(s)
        ? 'green'
        : ['Ditolak', 'Nonaktif'].includes(s) ? 'red' : ['Menunggu', 'Terlambat', 'Belum Absen'].includes(s) ? 'amber' : 'blue';
    return `<span class="badge ${c}">${esc(s)}</span>`;
}

function dateID(v) {
    if (!v)
        return '—';
    return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta'
    }).format(new Date(v.slice(0, 10) + 'T00:00:00+07:00'));
}

function timeID(v) {
    return v ? v.slice(11, 16) + ' WIB' : '—';
}

function empty(t = 'Belum ada data.') {
    return `<div class="empty">${icon('grid')}<p>${esc(t)}</p></div>`;
}

function toast(t, error = false) {
    const el = $('#toast');
    if (!el)
        return;
    el.textContent = t;
    el.className = error ? 'toast error' : 'toast';
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.hidden = true, 4800);
}

function dialog(title, html) {
    const d = $('#dialog');
    $('#dialog-content').innerHTML = (`<div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-button" data-close aria-label="Tutup">×</button>` +
        `</div>${html}`);
    if (!d.open)
        d.showModal();
}

function closeDialog() {
    $('#dialog').close();
}

function formData(form) {
    return Object.fromEntries(new FormData(form));
}

async function busy(button, fn) {
    if (button?.disabled)
        return;
    const label = button?.textContent;
    if (button) {
        button.disabled = true;
        button.textContent = 'Memproses…';
    }
    try {
        await fn();
    }
    catch (e) {
        const d = $('#dialog');
        if (d?.open) {
            let error = $('#dialog-error');
            if (!error) {
                error = document.createElement('p');
                error.id = 'dialog-error';
                error.className = 'inline-error';
                error.setAttribute('role', 'alert');
                $('#dialog-content').append(error);
            }
            error.textContent = e.message;
        }
        else
            toast(e.message, true);
    }
    finally {
        if (button) {
            button.disabled = false;
            button.textContent = label;
        }
    }
}

async function logout() {
    try {
        await api('logout', {});
        location.replace('index.html');
    }
    catch (e) {
        toast(e.message, true);
    }
}

function passwordDialog() {
    dialog('Ubah kata sandi', (`<form id="password-form"><label>Kata sandi lama<input type="password" name="old_password" required autocomplete="current-password">` +
        `</label><label>Kata sandi baru<input type="password" name="password" minlength="8" maxlength="72" required autocomplete="new-password">` +
        `</label><button class="primary full">Simpan kata sandi</button></form>`));
}

function mapLink(loc) {
    return loc
        ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(loc.lat)}&mlon=${encodeURIComponent(loc.lng)}#map=17/${encodeURIComponent(loc.lat)}/${encodeURIComponent(loc.lng)}`
        : '#';
}

function progress(n) {
    return (`<div class="progress" role="progressbar" aria-valuenow="${Math.round(n)}" aria-valuemin="0" aria-valuemax="100">` +
        `<span style="width:${Math.max(0, Math.min(100, n))}%"></span></div>`);
}

function table(headers, rows) {
    return rows.length ? (`<div class="table-scroll" tabindex="0"><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>` +
        `</thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>` +
        `</table></div>`) : empty();
}

function stat(label, value, detail = '', ico = 'grid', color = 'blue') {
    return (`<article class="stat card"><div class="stat-top"><span>${esc(label)}</span>` +
        `<span class="metric-icon ${color}">${icon(ico)}</span></div><strong>${esc(value)}</strong>` +
        `<small>${esc(detail)}</small></article>`);
}

function bindCommon() {
    hydrateIcons();
    document.addEventListener('click', e => {
        if (e.target.closest('[data-close]'))
            closeDialog();
    });
    document.addEventListener('submit', e => {
        if (e.target.getAttribute('id') === 'password-form') {
            e.preventDefault();
            busy(e.submitter, async () => {
                await api('change_password', formData(e.target));
                closeDialog();
                toast('Kata sandi berhasil diubah.');
            });
        }
    });
}

function shiftOptions(selected = '', inherit = false) {
    return (inherit ? `<option value="" ${!selected ? 'selected' : ''}>Ikuti departemen</option>` : '') + Object.entries({
        non_shift: ['Non Shift', '08:00–17:00'],
        shift1: ['Shift 1', '08:00–17:00'],
        shift2: ['Shift 2', '17:00–01:00'],
        shift3: ['Shift 3', '01:00–08:00']
    }).map(([k, [n, t]]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${n} (${t})</option>`).join('');
}

function scoresHTML(u) {
    const s = u.scores;
    return (`<div class="score-panel"><p class="muted small">Periode ${esc(s.month)} · target bulanan</p>` +
        `${[['attendance', 'Absensi', 'hari hadir'], ['kaizen', 'Kaizen', 'pengajuan']].map(([k, n, unit]) => {
            const x = s[k];
            return (`<div class="score-item"><div class="score-line"><strong>${n}</strong>` +
                `<strong>${esc(x.total)}%</strong></div>${progress(x.total)}<small class="muted">` +
                `${
                    k === 'attendance'
                    ? `${x.count} hari hadir · ${x.absent} hari tidak hadir · potongan 100/22 poin per hari`
                    : `${x.count} / ${x.target} ${unit}`
                }` +
                ` · Otomatis ${x.base}% · HR ${x.adjustment >= 0 ? '+' : ''}${x.adjustment} poin</small>` +
                `</div>`);
        }).join('')}` +
        `</div>`);
}

async function uploadPhoto(file) {
    if (!file)
        return;
    if (file.size > 2000000)
        throw new Error('Foto maksimal 2 MB.');
    const photo = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('Gagal membaca foto.'));
        r.readAsDataURL(file);
    });
    return api('photo', {
        photo
    });
}
const approvalLabels = {
    employee: 'Karyawan / Operator',
    leader: 'Leader',
    supervisor: 'Supervisor',
    manager: 'Manager',
    executive: 'General Manager / Direksi',
    hr: 'HR'
};

function approvalStatus(r) {
    return r.status === 'Menunggu' && r.current_stage ? `Menunggu ${approvalLabels[r.current_stage]}` : r.status;
}

function approvalTimeline(r) {
    const history = r.approval_history || [];
    if (r.legacy_review)
        return (`<div class="approval-trail"><small>Data lama — diproses sebelum sistem approval bertingkat.</small>` +
            `${
                history.map(h => `<p>${
                h.status === 'Disetujui' ? 'Approved' : 'Rejected'
            } by ${esc(approvalLabels[h.stage])} (${esc(h.name)})${h.note ? ` · ${esc(h.note)}` : ''}</p>`).join('')
            }` +
            `</div>`);
    return (`<div class="approval-trail"><h3>Alur persetujuan</h3>` +
        `${(r.approval_chain || []).map((stage, i) => {
            const h = history.find(x => x.stage === stage), current = r.current_stage === stage;
            const status = h
                ? `${h.status === 'Disetujui' ? 'Approved' : 'Rejected'} by ${approvalLabels[stage]} (${h.name})`
                : r.status === 'Ditolak'
                ? `${approvalLabels[stage]} · Tidak dilanjutkan`
                : current ? `Menunggu ${approvalLabels[stage]}` : `${approvalLabels[stage]} · Belum giliran`;
            return (`<div class="approval-step ${h?.status === 'Disetujui' ? 'done' : h ? 'rejected' : current ? 'current' : ''}">` +
                `<span class="approval-number">${i + 1}</span><div><strong>${esc(status)}</strong>${
                    h ? `<small>${dateID(h.at)} ${timeID(h.at)}${h.note ? ` · ${esc(h.note)}` : ''}</small>` : ''
                }</div>` +
                `</div>`);
        }).join('')}` +
        `</div>`);
}

async function readImage(file) {
    if (!file)
        return '';
    if (file.size > 2000000)
        throw new Error('Foto maksimal 2 MB.');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Gagal membaca foto.'));
        reader.readAsDataURL(file);
    });
}
// Read the optional Kaizen attachment without sending a File object as JSON.

function readKaizenPhoto(file) {
    if (!file || !file.size)
        return Promise.resolve(null);
    if (file.size > 5000000)
        throw new Error('Foto Kaizen maksimal 5 MB.');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('Gunakan foto JPG, PNG, atau WebP.');
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Gagal membaca foto Kaizen.'));
        reader.readAsDataURL(file);
    });
}

function kaizenPhotoHTML(row) {
    if (!row.photo || (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(row.photo) && !/^api\/media\.php\?key=[a-f0-9]{64}\.(jpg|png|webp)$/.test(row.photo)))
        return '';
    return (`<div class="kaizen-attachment"><h3>Foto kondisi / permasalahan</h3>` +
        `<img class="kaizen-photo" src="${esc(row.photo)}" alt="Foto kondisi Kaizen">` +
        `</div>`);
}
