# Kinetic ESS – Railway + Supabase
Versi persiapan deployment dari Kinetic ESS V3.2.1.

## Isi paket dan cara kerja

- HTML/CSS, halaman karyawan, HR, IT, serta aturan fitur PHP dipertahankan.
- PostgreSQL Supabase menyimpan keadaan aplikasi dalam satu dokumen JSONB privat. Ini dipilih agar aturan approval, ID, shift, histori, dan counter asli dapat digunakan tanpa menulis ulang backend. Penulisan dilindungi transaksi dan row lock. Ini rancangan awal untuk jumlah pengguna kecil; bila data membesar, pecah tabel dan paginasi dashboard.
- Tiga tabel privat: app_state (data bisnis), sessions (sesi), login_limits (pembatasan login). Supabase Storage bucket ess-private menyimpan foto, dan backend memeriksa hak akses sebelum menampilkan foto. Tidak ada bucket publik.
- Kode ini tidak berisi database pribadi atau password lama. Gunakan file storage/data.php dari ZIP asli yang disimpan di komputer. Import tidak menimpa database yang sudah berisi data. Password dan hash lama tetap dipertahankan.
- Kode ini disiapkan dan dicek secara statis. Build Docker, koneksi Supabase, dan pengujian PHP lengkap belum dijalankan di Railway. Uji sebelum penggunaan sungguhan.

## A. Buat project Supabase

1. Buka https://supabase.com/dashboard dan klik New Project. Pilih nama kinetic-ess, region Singapore jika tersedia, dan simpan database password secara privat.
2. Buka SQL Editor > New query. Salin isi file supabase/schema.sql, lalu klik Run. Query membuat schema dan tabel privat serta bucket ess-private. Jangan menjalankan SQL di project yang berisi database lain tanpa memeriksa isinya.
3. Buka Connect > Session pooler. Salin connection string port 5432 (bukan Transaction pooler port 6543 karena penyimpanan session memakai PostgreSQL advisory lock).
4. Ganti placeholder password dengan database password. Jika password mengandung karakter yang dicadangkan URI seperti @, #, :, % atau spasi, lakukan percent-encoding pada password saja. Simpan connection string secara privat.
5. Di Project Settings > API Keys, salin Secret key (sb_secret_...), atau legacy service_role bila tersedia. Salin juga Project URL, misalnya https://PROJECT_REF.supabase.co. Jangan kirim nilai-nilai ini lewat chat atau commit ke GitHub.

## B. Import data lama dari komputer (sebelum deploy)

1. Ekstrak ZIP kode baru, dan ekstrak ZIP lama di folder lain. Pastikan file storage/data.php yang dipakai adalah data terbaru yang ingin dipindah.
2. Buka Terminal Laragon atau PowerShell, pindah ke folder kode baru (yang berisi Dockerfile).
3. Jalankan `php -m`. Pastikan daftar berisi pdo_pgsql, curl, session. Jika pdo_pgsql belum aktif, buka PHP php.ini dari Laragon, aktifkan ekstensi pdo_pgsql (hapus titik koma pada extension=pdo_pgsql), simpan, buka terminal baru. Jika curl belum aktif, aktifkan extension=curl. Gunakan PHP 8.1+.
4. Jalankan, dengan path file asli sesuai lokasi komputer:

       php tools/import_legacy.php "C:\path\kinetic-ess-resp\storage\data.php"

5. Terminal meminta DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY. Tempel masing-masing nilai secara privat. Input dapat tampak di terminal, jadi jangan screen-share. Tidak ada file .env yang dibuat. Alternatif: set environment variables sendiri sebelum menjalankan script.
6. Hasil import dari ZIP yang dikirim: total 57 akun (40 karyawan aktif, 15 nonaktif, 1 HR, 1 IT), 6 departemen, 13 jabatan, 1 presensi, 4 cuti, 2 Kaizen, 2 pengumuman. Foto lama dipindah ke Storage, data bisnis ke PostgreSQL. Jika sumber lokal lebih baru, jumlah dapat berbeda.
7. Script menolak menimpa state yang sudah ada. Untuk migrasi ulang, hubungi administrator; jangan hapus state secara sembarang. Jika import sebelumnya gagal, file gambar yang telah terunggah mungkin tertinggal di bucket privat; script memakai hash isi dan upsert sehingga aman untuk dicoba lagi selama app_state belum ada.

### Putar password sebelum akses publik

Password awal bersama dan akun administratif lama harus diganti. Setelah import dan sebelum deploy, jalankan opsi reset jika siap memberikan password baru ke karyawan secara privat. Misalnya:

    php tools/reset_passwords.php --confirm "C:\folder-pribadi\password-baru.csv"

Script meminta DATABASE_URL, mengganti password seluruh akun aktif dan menutup sesi lama. File CSV harus baru dan berada di luar repository. Jangan commit, bagikan massal, atau kirim file CSV ke chat. Berikan setiap password hanya kepada pemiliknya.

## C. GitHub

1. Buat repository PRIVATE bernama kinetic-ess di https://github.com/new.
2. Unggah isi folder kode baru (Dockerfile harus terlihat langsung di root repository). Sertakan railway.json, .gitignore, .dockerignore, direktori api, assets, supabase dan tools, serta file HTML.
3. Jangan unggah storage/data.php, ZIP asli, kredensial, data backup, atau hasil reset password.
4. Commit perubahan.

## D. Railway

1. Buka https://railway.com/dashboard, New Project -> Deploy from GitHub repo.
2. Pilih repository kinetic-ess. Railway mendeteksi Dockerfile; railway.json telah berisi konfigurasi health check.
3. Pada service, buka Variables dan isi tiga variabel berikut menggunakan nilai asli dari A. Tambahkan APP_ENV dan PORT.

       DATABASE_URL        (Session pooler port 5432)
       SUPABASE_URL        (Project URL HTTPS)
       SUPABASE_SECRET_KEY (Secret key atau legacy service_role)
       APP_ENV             production
       PORT                80

4. Deploy/redeploy. Tunggu build berhasil dan health check hijau. Jika tidak hijau, periksa log (jangan bagikan secret atau DATABASE_URL).
5. Service Settings > Networking > Public Networking > Generate Domain. Jika diminta target port, pilih 80. Buka URL HTTPS yang dibuat.
6. Pastikan paket Railway dapat mengakses host Supabase. Trial terbatas kadang memiliki batasan outbound; lakukan verifikasi akun GitHub bila diperlukan. Paket Free dapat berhenti saat kredit habis atau tidur ketika idle.

## E. Uji sebelum dibagikan

- Gunakan akun pengujian, baru gunakan data produksi setelah persetujuan pihak berwenang. Uji masing-masing role.
- Jalankan opsional: `python tools/smoke.py https://DOMAIN.up.railway.app` untuk cek readiness, login, logout dan pembatasan dashboard.
- Coba foto profil, pengumuman, Kaizen dengan dan tanpa foto (maks. 5 MB), GPS, clock-in/out, cuti dan rantai approval. Coba dari 2 browser terpisah. Pastikan URL media tidak bisa diakses anonim dan akun yang tidak berhak tidak bisa melihat foto Kaizen orang lain.
- Cek data setelah redeploy dan setelah container tidur. Jangan hapus project Supabase. Simpan backup state & bucket secara berkala. Uji akses peran dan muatan 40 pengguna. Password awal bersama harus diganti.

## Catatan dan batasan

Versi ini menggunakan JSONB berisi koleksi lama supaya perubahan bisnis minimal. Transaksi serialisasi menjaga konsistensi, tetapi dapat membatasi throughput jika jumlah data pengguna bertambah. Foto yang diganti/dihapus dapat menyisakan objek lama di bucket privat; bersihkan hanya melalui proses backup dan audit referensi. Koneksi DB menggunakan TLS (sslmode=require); untuk produksi yang lebih kuat, gunakan verifikasi sertifikat hostname/CA sesuai panduan Supabase. Jangan mengumumkan URL produksi hingga pengujian dan rotasi password selesai. Layanan Free Railway/Supabase memiliki kuota dan kebijakan yang dapat berubah.
