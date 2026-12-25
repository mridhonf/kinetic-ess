'use strict';

async function showIT() {
    const d = await api('dashboard');
    $('#it-login').hidden = true;
    $('#it-panel').hidden = false;
    $('#it-user').textContent = d.user.name + ' · ' + d.user.nik;
    $('#hr-accounts').innerHTML = table(['NIK', 'Nama', 'Status'], d.hr_accounts.map(x => [esc(x.nik), esc(x.name), badge(x.active ? 'Aktif' : 'Nonaktif')]));
}
const readyIT = api('session').then(async (s) => {
    if (s.user?.role === 'it')
        await showIT();
    else if (s.user) {
        location.replace(rolePage(s.user.role));
    }
}).catch(e => $('#it-login-error').textContent = e.message);
$('#it-login-form').addEventListener('submit', e => {
    e.preventDefault();
    busy(e.submitter, async () => {
        await readyIT;
        const s = await api('login', formData(e.target));
        if (s.user.role !== 'it') {
            location.replace(rolePage(s.user.role));
            return;
        }
        await showIT();
    });
});
$('#hr-create-form').addEventListener('submit', e => {
    e.preventDefault();
    busy(e.submitter, async () => {
        await api('hr_create', formData(e.target));
        e.target.reset();
        await showIT();
        toast('Akun HR berhasil dibuat.');
    });
});
$('#it-logout').addEventListener('click', () => logout());
$('#it-password').addEventListener('click', passwordDialog);
bindCommon();
