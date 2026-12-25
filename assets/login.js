'use strict';
const form = $('#login-form');
const msg = $('#login-message');
let ready = api('session').then(s => {
    if (s.user)
        location.replace(rolePage(s.user.role));
    return true;
}).catch(e => {
    msg.textContent = e.message;
    return false;
});
form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;
    msg.textContent = '';
    try {
        if (!await ready) {
            await api('session');
            ready = Promise.resolve(true);
        }
        const s = await api('login', formData(form));
        location.replace(rolePage(s.user.role));
    }
    catch (err) {
        msg.textContent = err.message;
    }
    finally {
        btn.disabled = false;
    }
});
