"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ASAJ_UNIQUE_DIGIT_CYCLE = void 0;
exports.normalizeGender = normalizeGender;
exports.parseKelas = parseKelas;
exports.validateKelasForEvent = validateKelasForEvent;
exports.compareKelas = compareKelas;
exports.parseTargetKelas = parseTargetKelas;
exports.formatTargetLabel = formatTargetLabel;
exports.doesTargetApplyToStudent = doesTargetApplyToStudent;
exports.deriveHariFromTanggal = deriveHariFromTanggal;
exports.normalizeHari = normalizeHari;
exports.calculateEndTime = calculateEndTime;
exports.generateParticipantNumbers = generateParticipantNumbers;
exports.generateAsajParticipantNumbers = generateAsajParticipantNumbers;
exports.formatTanggalIndoLong = formatTanggalIndoLong;
exports.formatTanggalIndoShort3 = formatTanggalIndoShort3;
exports.normalizeBirthDateText = normalizeBirthDateText;
exports.formatTempatTanggalLahir = formatTempatTanggalLahir;
exports.formatKepsekIdLabel = formatKepsekIdLabel;
exports.formatHariTanggalLong = formatHariTanggalLong;
exports.formatHariTanggalKartu = formatHariTanggalKartu;
exports.formatRoomCodeTwoDigits = formatRoomCodeTwoDigits;
exports.formatRoomNameTwoDigits = formatRoomNameTwoDigits;
exports.normalizePraktikSubjectTarget = normalizePraktikSubjectTarget;
exports.normalizePraktikSubjectItems = normalizePraktikSubjectItems;
exports.filterPraktikSubjectsForStudent = filterPraktikSubjectsForStudent;
function normalizeGender(raw) {
    if (raw === null || raw === undefined)
        return null;
    const s = String(raw).trim().toUpperCase();
    if (s === 'L' || s === 'LAKI-LAKI' || s === 'LAKI - LAKI' || s === 'LAKI' || s === 'LK' || s === 'M' || s === 'PRIA') {
        return 'L';
    }
    if (s === 'P' || s === 'PEREMPUAN' || s === 'PR' || s === 'WANITA' || s === 'F') {
        return 'P';
    }
    return null;
}
function parseKelas(raw) {
    if (raw === null || raw === undefined)
        return { kelas: '', tingkat: null };
    const cleaned = String(raw).trim().toUpperCase().replace(/\s+/g, '');
    const match = cleaned.match(/^([789])([A-Z0-9]{1,3})$/);
    if (!match) {
        return { kelas: cleaned, tingkat: null };
    }
    const tingkat = Number(match[1]);
    return { kelas: `${tingkat}${match[2]}`, tingkat };
}
function validateKelasForEvent(tingkat, jenis) {
    if (!tingkat) {
        return 'Format KELAS harus tingkat 7/8/9 diikuti paralel huruf (contoh: 7A, 8D, 9C).';
    }
    if (jenis === 'ASAJ' && tingkat !== 9) {
        return `Event ASAJ hanya untuk peserta tingkat 9 (ditemukan tingkat ${tingkat}).`;
    }
    return null;
}
function compareKelas(a, b) {
    const pa = parseKelas(a);
    const pb = parseKelas(b);
    if (pa.tingkat !== pb.tingkat) {
        return (pa.tingkat ?? 99) - (pb.tingkat ?? 99);
    }
    return a.localeCompare(b, 'id', { numeric: true });
}
function parseTargetKelas(raw) {
    if (!raw)
        return [];
    const items = String(raw)
        .split(/[,;]+/)
        .map((item) => parseKelas(item).kelas)
        .filter(Boolean);
    return Array.from(new Set(items)).sort(compareKelas);
}
function formatTargetLabel(targetGrup, targetKelas) {
    const grup = targetGrup || 'SEMUA';
    if (grup === 'REGULER')
        return 'Reguler';
    if (grup === 'KHUSUS')
        return 'Santri';
    if (grup === 'CUSTOM') {
        const list = parseTargetKelas(targetKelas);
        return list.length > 0 ? list.join(', ') : 'Kelas Tertentu';
    }
    return 'Semua Kelas';
}
function doesTargetApplyToStudent(targetGrup, targetKelas, scheduleTingkat, student, specialClasses) {
    if (scheduleTingkat !== student.tingkat)
        return false;
    const grup = targetGrup || 'SEMUA';
    if (grup === 'SEMUA')
        return true;
    if (grup === 'REGULER')
        return !specialClasses.has(student.kelas);
    if (grup === 'KHUSUS')
        return specialClasses.has(student.kelas);
    if (grup === 'CUSTOM') {
        return parseTargetKelas(targetKelas).includes(student.kelas);
    }
    return true;
}
const DAY_INDEX_TO_HARI = {
    1: 'Senin',
    2: 'Selasa',
    3: 'Rabu',
    4: 'Kamis',
    5: 'Jumat',
    6: 'Sabtu',
};
function deriveHariFromTanggal(tanggal) {
    const match = tanggal.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match)
        return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() !== year ||
        dt.getUTCMonth() !== month - 1 ||
        dt.getUTCDate() !== day) {
        return null;
    }
    return DAY_INDEX_TO_HARI[dt.getUTCDay()] ?? null;
}
function normalizeHari(raw) {
    if (raw === null || raw === undefined)
        return null;
    const s = String(raw).trim().toUpperCase();
    const map = {
        SENIN: 'Senin',
        SELASA: 'Selasa',
        RABU: 'Rabu',
        KAMIS: 'Kamis',
        JUMAT: 'Jumat',
        "JUM'AT": 'Jumat',
        SABTU: 'Sabtu',
    };
    return map[s] ?? null;
}
function calculateEndTime(startTime, durationMinutes) {
    const match = startTime.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match)
        return startTime;
    const hours = parseInt(match[1], 10);
    const mins = parseInt(match[2], 10);
    const total = hours * 60 + mins + Math.max(0, durationMinutes);
    const endH = Math.floor(total / 60) % 24;
    const endM = total % 60;
    return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}
/**
 * Generates 4-digit participant numbers per event:
 * Format: [1 digit tingkat][3 digit nomor urut], reset per tingkat (001, 002, ...).
 * Order per tingkat:
 *   1. Regular classes A -> B -> C ..., followed by Special classes (is_khusus = 1) A -> B -> C ...
 *   2. Within each class: NAMA PESERTA A-Z
 */
function generateParticipantNumbers(students, specialClassSet) {
    const result = [];
    const levels = [7, 8, 9];
    for (const tingkat of levels) {
        const levelStudents = students.filter((s) => s.tingkat === tingkat);
        const sorted = [...levelStudents].sort((a, b) => {
            const aKhusus = specialClassSet.has(a.kelas) ? 1 : 0;
            const bKhusus = specialClassSet.has(b.kelas) ? 1 : 0;
            if (aKhusus !== bKhusus)
                return aKhusus - bKhusus;
            const kelasCmp = compareKelas(a.kelas, b.kelas);
            if (kelasCmp !== 0)
                return kelasCmp;
            const namaCmp = a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' });
            if (namaCmp !== 0)
                return namaCmp;
            return a.id - b.id;
        });
        sorted.forEach((student, idx) => {
            const seq = String(idx + 1).padStart(3, '0');
            result.push({
                id: student.id,
                nomor_peserta: `${tingkat}${seq}`,
            });
        });
    }
    return result;
}
exports.ASAJ_UNIQUE_DIGIT_CYCLE = ['8', '7', '6', '5', '4', '3', '2', '1', '9'];
/**
 * Generates ASAJ participant numbers:
 * Format: [kodeProvinsi]-[kodeKabupaten]-[kodeSekolah]-[3 digit urut]-[kodeUnik]
 * Contoh: 02-13-0207-001-8
 * Kode unik berurutan menurun mulai dari 8,7,6,5,4,3,2,1,9 dan mengulang.
 */
function generateAsajParticipantNumbers(students, specialClassSet, config) {
    const prov = ((config?.kodeProvinsi ?? '02').trim() || '02').replace(/\s+/g, '');
    const kab = ((config?.kodeKabupaten ?? '13').trim() || '13').replace(/\s+/g, '');
    const sek = ((config?.kodeSekolah ?? '0207').trim() || '0207').replace(/\s+/g, '');
    const sorted = [...students].sort((a, b) => {
        const aKhusus = specialClassSet.has(a.kelas) ? 1 : 0;
        const bKhusus = specialClassSet.has(b.kelas) ? 1 : 0;
        if (aKhusus !== bKhusus)
            return aKhusus - bKhusus;
        const kelasCmp = compareKelas(a.kelas, b.kelas);
        if (kelasCmp !== 0)
            return kelasCmp;
        const namaCmp = a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' });
        if (namaCmp !== 0)
            return namaCmp;
        return a.id - b.id;
    });
    return sorted.map((student, idx) => {
        const seq = String(idx + 1).padStart(3, '0');
        const unik = exports.ASAJ_UNIQUE_DIGIT_CYCLE[idx % exports.ASAJ_UNIQUE_DIGIT_CYCLE.length];
        return {
            id: student.id,
            nomor_peserta: `${prov}-${kab}-${sek}-${seq}-${unik}`,
        };
    });
}
const INDO_MONTHS = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
];
const INDO_MONTHS_SHORT = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
];
function formatTanggalIndoLong(tanggal) {
    const clean = (tanggal ?? '').trim();
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match)
        return clean;
    const year = match[1];
    const monthIdx = Number(match[2]) - 1;
    const day = String(Number(match[3])).padStart(2, '0');
    const monthName = INDO_MONTHS[monthIdx] ?? match[2];
    return `${day} ${monthName} ${year}`;
}
function formatTanggalIndoShort3(tanggal) {
    const clean = (tanggal ?? '').trim();
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match)
        return clean;
    const year = match[1];
    const monthIdx = Number(match[2]) - 1;
    const day = String(Number(match[3])).padStart(2, '0');
    const monthName = INDO_MONTHS_SHORT[monthIdx] ?? match[2];
    return `${day} ${monthName} ${year}`;
}
function normalizeBirthDateText(raw) {
    if (raw === null || raw === undefined)
        return '';
    const s = String(raw).trim();
    if (!s)
        return '';
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) {
        return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}-${String(Number(iso[3])).padStart(2, '0')}`;
    }
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
        return `${dmy[3]}-${String(Number(dmy[2])).padStart(2, '0')}-${String(Number(dmy[1])).padStart(2, '0')}`;
    }
    return s;
}
function formatTempatTanggalLahir(tempat, tanggal) {
    const tmp = (tempat ?? '').trim();
    const tglRaw = (tanggal ?? '').trim();
    const tglFmt = tglRaw ? formatTanggalIndoLong(normalizeBirthDateText(tglRaw)) : '';
    const combined = [tmp, tglFmt].filter(Boolean).join(', ');
    return combined ? combined.toUpperCase() : '-';
}
function formatKepsekIdLabel(nipRaw, nuptkRaw) {
    const nip = (nipRaw ?? '').trim();
    if (nip) {
        if (/^(NIP|NUPTK|NRKS|NIY|NBM)\b/i.test(nip)) {
            return nip;
        }
        return `NIP. ${nip}`;
    }
    const nuptk = (nuptkRaw ?? '').trim();
    if (nuptk) {
        if (/^NUPTK\b/i.test(nuptk)) {
            return nuptk;
        }
        return `NUPTK. ${nuptk}`;
    }
    return 'NIP. -';
}
function formatHariTanggalLong(hari, tanggal) {
    const h = (hari ?? '').trim().toUpperCase();
    const t = tanggal?.trim() ? formatTanggalIndoLong(tanggal) : '';
    return [h, t].filter(Boolean).join(', ');
}
function formatHariTanggalKartu(hari, tanggal) {
    const h = (hari ?? '').trim().toUpperCase();
    const t = tanggal?.trim() ? formatTanggalIndoShort3(tanggal) : '';
    return [h, t].filter(Boolean).join(', ');
}
function formatRoomCodeTwoDigits(roomName) {
    const trimmed = (roomName ?? '').trim();
    const match = trimmed.match(/\d+/);
    if (match) {
        return match[0].padStart(2, '0');
    }
    return trimmed.toUpperCase();
}
function formatRoomNameTwoDigits(roomName) {
    const trimmed = (roomName ?? '').trim();
    if (!trimmed || trimmed.toLowerCase() === 'belum diatur') {
        return trimmed || 'Belum Diatur';
    }
    return trimmed.replace(/\d+/g, (digits) => digits.padStart(2, '0'));
}
function normalizePraktikSubjectTarget(raw) {
    const up = String(raw ?? '').trim().toUpperCase();
    if (up === 'REGULER')
        return 'REGULER';
    if (up === 'SANTRI' || up === 'KHUSUS')
        return 'SANTRI';
    return 'SEMUA';
}
function normalizePraktikSubjectItems(input) {
    if (!Array.isArray(input))
        return [];
    const out = [];
    for (const item of input) {
        if (typeof item === 'string') {
            const nama = item.trim();
            if (nama)
                out.push({ nama, target: 'SEMUA' });
        }
        else if (item && typeof item === 'object') {
            const nama = String(item.nama ?? '').trim();
            if (nama) {
                out.push({ nama, target: normalizePraktikSubjectTarget(item.target) });
            }
        }
    }
    return out;
}
function filterPraktikSubjectsForStudent(items, isKhusus) {
    return items
        .filter((item) => {
        if (item.target === 'SEMUA')
            return true;
        if (item.target === 'REGULER')
            return !isKhusus;
        if (item.target === 'SANTRI')
            return isKhusus;
        return true;
    })
        .map((item) => item.nama.trim())
        .filter(Boolean);
}
