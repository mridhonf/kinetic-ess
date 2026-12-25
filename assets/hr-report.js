/* Kinetic ESS — HR PDF reporting, generated from the authenticated dashboard data. */
'use strict';
const HRReport = (() => {
    const allowed = new Set(['dashboard', 'attendance', 'employees', 'departments', 'positions', 'leave', 'kaizen']);
    const missing = '—';
    const str = v => v == null || v === '' ? missing : String(v);
    const count = (rows, status) => rows.filter(x => x.status === status).length;
    const day = v => v ? String(v).slice(0, 10) : missing;
    const stamp = v => v ? String(v).replace('T', ' ').slice(0, 16) + ' WIB' : missing;
    const percent = v => v == null ? missing : v + '%';
    const approval = {
        employee: 'Karyawan / Operator', leader: 'Leader', supervisor: 'Supervisor',
        manager: 'Manager', executive: 'General Manager / Direksi', hr: 'HR'
    };
    const shiftLabel = s => s ? [s.name, s.start && s.end ? s.start + '–' + s.end : ''].filter(Boolean).join('\n') : missing;
    function gps(loc) {
        if (!loc || loc.lat == null || loc.lng == null || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng))) return missing;
        return Number(loc.lat).toFixed(5) + ', ' + Number(loc.lng).toFixed(5) +
            (loc.accuracy != null ? '\n±' + loc.accuracy + ' m' : '');
    }
    const section = (title, headers, weights, rows) => ({title, headers, weights, rows});
    function model(page, data, filters = {}) {
        if (!allowed.has(page)) throw new Error('Report tidak tersedia untuk menu ini.');
        if (!data || data.user?.role !== 'hr') throw new Error('Laporan hanya tersedia untuk HR.');
        const active = data.employees.filter(u => u.active);
        const employees = new Map(data.employees.map(u => [u.id, u]));
        const person = id => employees.get(id) || {name: 'Karyawan tidak tersedia', nik: missing, department: missing};
        const employee = id => {const u = person(id); return [str(u.name), str(u.nik), str(u.department)].join('\n');};
        const today = data.attendance.filter(r => r.date === data.date);
        const ids = new Set(active.map(u => u.id));
        const present = today.filter(r => ids.has(r.user_id));
        const month = data.date.slice(0, 7);
        const output = {
            page, title: '', scope: '', summary: [], sections: [], note: '',
            snapshot: stamp(data.server_time), operator: str(data.user.name)
        };
        if (page === 'dashboard') {
            const monthly = data.kaizen.filter(x => String(x.created_at).startsWith(month));
            const pending = data.leaves.filter(x => x.can_review);
            output.title = 'Laporan Monitoring HR';
            output.scope = 'Presensi ' + data.date + ' | Kaizen bulan ' + month;
            output.summary = [['Karyawan aktif', active.length], ['Hadir', present.length], ['Terlambat', count(present, 'Terlambat')],
                ['Belum absen', Math.max(0, active.length - present.length)], ['Kehadiran', (active.length ? Math.round(present.length / active.length * 100) : 0) + '%'],
                ['Cuti siap ditinjau', pending.length], ['Kaizen bulanan', monthly.length], ['Kaizen disetujui', count(monthly, 'Disetujui')]];
            output.sections.push(section('Rekap presensi per departemen', ['Departemen', 'Aktif', 'Hadir', 'Tepat waktu', 'Terlambat', 'Belum absen'],
                [3,1,1,1.3,1.2,1.3], data.departments.map(d => {
                    const us = active.filter(u => u.department_id === d.id), depIds = new Set(us.map(u => u.id));
                    const rs = present.filter(r => depIds.has(r.user_id));
                    return [d.name, us.length, rs.length, count(rs, 'Tepat Waktu'), count(rs, 'Terlambat'), Math.max(0, us.length - rs.length)];
                })));
            output.sections.push(section('Presensi tercatat hari ini', ['Karyawan / NIK / Departemen', 'Masuk', 'Pulang', 'Status'], [3.2,1.65,1.65,1.4],
                today.map(r => [employee(r.user_id), stamp(r.check_in), stamp(r.check_out), r.status])));
            output.sections.push(section('Cuti menunggu peninjauan HR', ['Karyawan / NIK / Departemen', 'Jenis', 'Periode', 'Hari'], [3,1.8,2.5,1],
                pending.map(r => [employee(r.user_id), r.type, day(r.start) + ' s.d. ' + day(r.end), r.days])));
            output.sections.push(section('Kaizen bulan ' + month, ['Karyawan / NIK / Departemen', 'Judul', 'Kategori', 'Status'], [3,3.2,1.5,1.3],
                monthly.map(r => [employee(r.user_id), r.title, r.category, r.status])));
            output.note = 'Kehadiran dihitung dari akun aktif dan presensi dengan tanggal kerja hari ini.';
        } else if (page === 'attendance') {
            const date = filters.dateFilter || data.date;
            const rows = filters.dateFilter ? data.attendance.filter(a => a.date === date)
                : data.attendance.filter(a => a.date === data.date || a.check_out?.startsWith(data.date) || (!a.check_out && a.date === data.previous_date));
            output.title = 'Laporan Presensi & GPS';
            output.scope = 'Tanggal ' + date + (filters.dateFilter ? ' (tanggal kerja)' : ' (monitoring live)');
            output.summary = [['Catatan presensi', rows.length], ['Tepat waktu', count(rows, 'Tepat Waktu')], ['Terlambat', count(rows, 'Terlambat')], ['Sudah pulang', rows.filter(r => r.check_out).length]];
            output.sections.push(section('Daftar presensi dan koordinat', ['Karyawan / NIK / Departemen', 'Tanggal kerja', 'Masuk', 'Pulang', 'Status', 'GPS masuk', 'GPS pulang'],
                [2.2,1.03,1.35,1.35,1,1.55,1.55], rows.map(r => [employee(r.user_id), day(r.date), stamp(r.check_in), stamp(r.check_out), r.status, gps(r.in_location), gps(r.out_location)])));
            output.note = 'Koordinat adalah lokasi pada saat absensi, bukan pelacakan langsung. Mode live juga memuat shift lintas hari.';
        } else if (page === 'employees') {
            const q = String(filters.filter || '').toLowerCase(), dep = String(filters.depFilter || '');
            const rows = active.filter(u => (!dep || String(u.department_id) === dep) && (u.name + ' ' + u.nik).toLowerCase().includes(q));
            const depName = dep ? data.departments.find(d => String(d.id) === dep)?.name || missing : 'Semua';
            output.title = 'Laporan Data Karyawan';
            output.scope = 'Akun aktif | Skor bulan ' + month + ' | Departemen: ' + depName + ' | Pencarian: ' + (filters.filter ? String(filters.filter).slice(0, 180) + (String(filters.filter).length > 180 ? '…' : '') : 'Semua');
            output.summary = [['Karyawan aktif', active.length], ['Hasil filter', rows.length], ['Departemen (hasil)', new Set(rows.map(u => u.department_id)).size]];
            output.sections.push(section('Direktori karyawan aktif', ['NIK', 'Nama', 'Departemen', 'Jabatan', 'Shift', 'Absensi', 'Kaizen'],
                [1.25,2.3,1.7,1.7,1.75,.8,.8], rows.map(u => [u.nik,u.name,u.department,u.position,shiftLabel(u.shift),percent(u.scores?.attendance?.total),percent(u.scores?.kaizen?.total)])));
            output.note = 'Skor absensi dan Kaizen merupakan skor bulan kalender berjalan. Kata sandi dan foto tidak disertakan.';
        } else if (page === 'departments') {
            output.title = 'Laporan Departemen';
            output.scope = 'Master departemen per ' + data.date;
            output.summary = [['Departemen', data.departments.length], ['Karyawan aktif', active.length]];
            output.sections.push(section('Master departemen', ['Nama departemen', 'Shift default', 'Karyawan aktif'], [3,2.5,1.5], data.departments.map(d => [d.name,shiftLabel(data.shifts[d.shift]),active.filter(u => u.department_id === d.id).length])));
        } else if (page === 'positions') {
            output.title = 'Laporan Jabatan';
            output.scope = 'Master jabatan per ' + data.date;
            output.summary = [['Jabatan', data.positions.length], ['Karyawan aktif', active.length]];
            output.sections.push(section('Master jabatan', ['Jabatan', 'Level approval', 'Karyawan aktif'], [3,3,1.5], data.positions.map(p => [p.name, approval[p.approval_level] || str(p.approval_level),active.filter(u => u.position_id === p.id).length])));
        } else {
            const leave = page === 'leave';
            const status = filters.requestFilter || 'all';
            const all = data[leave ? 'leaves' : 'kaizen'];
            const rows = all.filter(r => status === 'all' || r.status === status).slice().reverse();
            output.title = leave ? 'Laporan Pengajuan Cuti' : 'Laporan Kaizen Teian';
            output.scope = 'Seluruh periode yang tersedia | Status: ' + (status === 'all' ? 'Semua' : status);
            output.summary = [['Total hasil filter', rows.length], ['Menunggu', count(rows, 'Menunggu')], ['Disetujui', count(rows, 'Disetujui')], ['Ditolak', count(rows, 'Ditolak')]];
            output.sections.push(leave
                ? section('Daftar pengajuan cuti', ['Karyawan / NIK / Departemen', 'Jenis / periode', 'Hari', 'Diajukan', 'Status / tahap', 'Alasan / catatan HR'],
                    [2.1,1.85,.6,1.1,1.55,3], rows.map(r => [employee(r.user_id),str(r.type)+'\n'+day(r.start)+' s.d. '+day(r.end),r.days,day(r.created_at),
                        r.status === 'Menunggu' && r.current_stage ? 'Menunggu '+(approval[r.current_stage] || r.current_stage) : r.status,
                        'Alasan: '+str(r.reason)+'\nCatatan HR: '+str(r.note)]))
                : section('Daftar usulan Kaizen', ['Karyawan / NIK / Departemen', 'Judul / kategori', 'Diajukan', 'Status', 'Permasalahan / solusi / catatan HR'],
                    [2.1,2,1.1,1.1,4.1], rows.map(r => [employee(r.user_id),str(r.title)+'\n'+str(r.category),day(r.created_at),r.status,
                        'Masalah: '+str(r.problem)+'\nSolusi: '+str(r.solution)+'\nCatatan HR: '+str(r.note)])));
            if (leave) output.note = 'Daftar mengikuti hak akses dan status pengajuan yang tersedia pada portal HR.';
            else output.note = 'Laporan mencakup teks usulan, bukan foto lampiran.';
        }
        return output;
    }

    // A4 landscape, selectable text and vector shapes. No screenshots or external services.
    async function createPDF(report) {
        const {PDFDocument, StandardFonts, rgb} = globalThis.PDFLib;
        const doc = await PDFDocument.create();
        const regular = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        const supported = new Set(regular.getCharacterSet());
        // Standard PDF fonts cover Indonesian/Latin. Keep unsupported characters visible as code points.
        const clean = value => Array.from(str(value).normalize('NFC').replace(/\r\n?/g,'\n').replace(/\t/g,' '), ch => {
            if (ch === '\n' || supported.has(ch.codePointAt(0))) return ch;
            if (ch.codePointAt(0) < 32) return ' ';
            return '[U+' + ch.codePointAt(0).toString(16).toUpperCase() + ']';
        }).join('');
        const W=841.89,H=595.28,M=36,R=W-M, content=W-2*M;
        const navy=rgb(.09,.19,.35), blue=rgb(.12,.25,.69), ink=rgb(.13,.19,.27), muted=rgb(.34,.40,.49),
            white=rgb(1,1,1), pale=rgb(.94,.96,.99), border=rgb(.82,.86,.91);
        let p, y;
        const rect=(x,t,w,h,color)=>p.drawRectangle({x,y:H-t-h,width:w,height:h,color});
        const text=(s,x,t,size=10,font=regular,color=ink)=>p.drawText(clean(s).replace(/\n/g,' '),{x,y:H-t-size,size,font,color});
        function wrap(value,width,size=9,font=regular) {
            const result=[];
            for(const paragraph of clean(value).split('\n')){
                let line='';
                for (const word of paragraph.split(/ +/)) {
                    const next=line ? line+' '+word : word;
                    if(font.widthOfTextAtSize(next,size)<=width){line=next;continue;}
                    if(line)result.push(line);
                    line='';
                    for(const ch of word){
                        if(line && font.widthOfTextAtSize(line+ch,size)>width){result.push(line);line='';}
                        line+=ch;
                    }
                }
                result.push(line || ' ');
            }
            return result;
        }
        function block(value,x,t,w,size=10,font=regular,color=ink,leading=13) {
            const lines=wrap(value,w,size,font);
            lines.forEach((line,i)=>text(line,x,t+i*leading,size,font,color));
            return t+lines.length*leading;
        }
        function newPage(first=false){
            p=doc.addPage([W,H]);
            rect(0,0,W,6,blue);
            text('Kinetic ESS  /  HUMAN RESOURCES',M,22,10,bold,blue);
            text(report.title,M,39,22,bold,navy);
            y=block(report.scope,M,70,content,10,regular,muted,13);
            if(first){
                y=block('Data per: '+report.snapshot+'  |  Dicetak oleh: '+report.operator,M,y+4,content,9,regular,muted,12);
                const printed=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}).format(new Date())+' WIB';
                y=block('Tanggal cetak: '+printed,M,y+1,content,9,regular,muted,12);
            }
            y+=12;
        }
        const bottom=H-46;
        newPage(true);
        if(report.summary.length){
            const cols=Math.min(report.summary.length,4), tile=(content-8*(cols-1))/cols;
            for(let i=0;i<report.summary.length;i+=cols){
                if(y+54>bottom)newPage();
                report.summary.slice(i,i+cols).forEach(([label,value],j)=>{
                    const x=M+j*(tile+8);
                    rect(x,y,tile,48,pale);
                    text(label,x+10,y+6,9,regular,muted);
                    text(value,x+10,y+20,18,bold,navy);
                });
                y+=55;
            }
            y+=8;
        }
        for(const s of report.sections){
            const weights=[.45,...s.weights], sum=weights.reduce((a,b)=>a+b,0);
            const widths=weights.map(w=>content*w/sum);
            const headers=['No.',...s.headers];
            const headerLines=headers.map((v,i)=>wrap(v,widths[i]-12,9,bold));
            const headerHeight=Math.max(...headerLines.map(l=>l.length))*11+12;
            function tableHeader(continued=false){
                text(s.title+(continued?' (lanjutan)':'')+'  |  '+s.rows.length+' catatan',M,y,12,bold,navy);
                y+=21;
                rect(M,y,content,headerHeight,blue);
                let x=M;
                headerLines.forEach((lines,i)=>{
                    lines.forEach((line,j)=>text(line,x+6,y+6+j*11,9,bold,white));
                    x+=widths[i];
                });
                y+=headerHeight;
            }
            if(y+21+headerHeight+36>bottom)newPage();
            tableHeader();
            if(!s.rows.length){
                rect(M,y,content,28,pale);
                text('Tidak ada data untuk periode atau filter ini.',M+8,y+8,10,regular,muted);
                y+=28;
            }
            for(let i=0;i<s.rows.length;i++){
                const cells=[String(i+1),...s.rows[i]].map((v,j)=>wrap(v,widths[j]-12,9));
                const totalLines=Math.max(...cells.map(l=>l.length));
                let start=0;
                while(start<totalLines){
                    let capacity=Math.floor((bottom-y-12)/11);
                    if(capacity<1 || (start===0 && totalLines<=20 && totalLines>capacity)){
                        newPage();tableHeader(true);
                        capacity=Math.floor((bottom-y-12)/11);
                    }
                    const n=Math.min(totalLines-start,capacity);
                    if(n<1)throw new Error('Tata letak laporan tidak dapat dibuat.');
                    const h=n*11+12;
                    if(i%2===0)rect(M,y,content,h,pale);
                    let x=M;
                    cells.forEach((lines,j)=>{
                        const segment = j === 0 && start > 0 ? [String(i + 1)] : lines.slice(start,start+n);
                        segment.forEach((line,k)=>text(line,x+6,y+6+k*11,9));
                        x+=widths[j];
                    });
                    y+=h;
                    p.drawLine({start:{x:M,y:H-y},end:{x:R,y:H-y},color:border,thickness:.4});
                    start+=n;
                    if(start<totalLines){newPage();tableHeader(true);}
                }
            }
            y+=19;
        }
        if(report.note){
            const lines=wrap(report.note,content,9);
            if(y+lines.length*12+8>bottom)newPage();
            block(report.note,M,y,content,9,regular,muted,12);
        }
        const all=doc.getPages();
        all.forEach((pg,i)=>{
            p=pg;
            p.drawLine({start:{x:M,y:37},end:{x:R,y:37},color:border,thickness:.7});
            text('Kinetic ESS  •  Dokumen internal HR',M,H-28,9,regular,muted);
            const label='Halaman '+(i+1)+' / '+all.length;
            text(label,R-regular.widthOfTextAtSize(label,9),H-28,9,regular,muted);
        });
        doc.setTitle(report.title);
        doc.setAuthor('Kinetic ESS – Human Resources');
        doc.setSubject('Laporan internal HR');
        return doc.save();
    }
    async function download(page,data,filters){
        const report=model(page,data,filters);
        const bytes=await createPDF(report);
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        const link=document.createElement('a');
        link.href=url; link.download='Kinetic-ESS-Report-'+page+'-'+data.date+'.pdf';
        document.body.append(link);
        try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    }
    return Object.freeze({allowed: page=>allowed.has(page),model,createPDF,download});
})();
