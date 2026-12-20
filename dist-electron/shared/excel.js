"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateExcelTemplateBuffer = generateExcelTemplateBuffer;
exports.parseAndValidateExcel = parseAndValidateExcel;
exports.exportEventDataToExcel = exportEventDataToExcel;
exports.exportSkenarioMatrixToExcel = exportSkenarioMatrixToExcel;
exports.exportArchiveWorkbookToExcel = exportArchiveWorkbookToExcel;
exports.generateScheduleExcelTemplateBuffer = generateScheduleExcelTemplateBuffer;
exports.parseAndValidateScheduleExcel = parseAndValidateScheduleExcel;
const XLSX = __importStar(require("xlsx"));
const xlsxLib = (XLSX.default?.utils
    ? XLSX.default
    : XLSX);
const validation_1 = require("./validation");
const TEMPLATE_HEADERS_BASE = [
    'Nomor',
    'Nomor Peserta',
    'NISN',
    'NIPD',
    'NAMA PESERTA',
    'JK',
    'KELAS',
];
const TEMPLATE_HEADERS_ASAJ = [
    ...TEMPLATE_HEADERS_BASE,
    'Tempat Lahir',
    'Tanggal Lahir',
];
/**
 * Generate a clean .xlsx Excel template buffer with sample rows.
 * Tempat Lahir & Tanggal Lahir columns are included only for ASAJ events.
 */
function generateExcelTemplateBuffer(eventJenis) {
    const wb = xlsxLib.utils.book_new();
    const isAsaj = eventJenis === 'ASAJ';
    const rows = isAsaj
        ? [
            TEMPLATE_HEADERS_ASAJ,
            [1, '02-13-0207-001-8', '0115429114', '232407137', 'Ahmad Pratama', 'L', '9A', 'Bogor', '2011-03-30'],
            [2, '', '0115429115', '232407138', 'Aisyah Rahma', 'P', '9A', 'Jakarta', '2011-08-21'],
            [3, '', '0115429116', '232407139', 'Citra Lestari', 'P', '9B', 'Depok', '2011-05-14'],
        ]
        : [
            TEMPLATE_HEADERS_BASE,
            [1, '7001', '0071234501', '260001', 'Ahmad Pratama', 'L', '7A'],
            [2, '7002', '0071234502', '260002', 'Aisyah Rahma', 'P', '7A'],
            [3, '', '0081234503', '250001', 'Bagas Wijaya', 'L', '8B'],
            [4, '', '0091234504', '240001', 'Citra Lestari', 'P', '9C'],
        ];
    const ws = xlsxLib.utils.aoa_to_sheet(rows);
    ws['!cols'] = isAsaj
        ? [
            { wch: 8 },
            { wch: 20 },
            { wch: 15 },
            { wch: 12 },
            { wch: 30 },
            { wch: 8 },
            { wch: 10 },
            { wch: 18 },
            { wch: 15 },
        ]
        : [
            { wch: 8 },
            { wch: 18 },
            { wch: 15 },
            { wch: 12 },
            { wch: 30 },
            { wch: 8 },
            { wch: 10 },
        ];
    xlsxLib.utils.book_append_sheet(wb, ws, 'Peserta');
    const out = xlsxLib.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new Uint8Array(out);
}
/**
 * Parse and validate an uploaded Excel buffer (.xlsx / .xls)
 */
function parseAndValidateExcel(buffer, eventJenis, existingStudents, replaceExisting) {
    const wb = xlsxLib.read(buffer, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
        return {
            rows: [],
            validCount: 0,
            errorCount: 0,
            duplicateInFileCount: 0,
            duplicateInDbCount: 0,
        };
    }
    const ws = wb.Sheets[firstSheetName];
    const matrix = xlsxLib.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (matrix.length === 0) {
        return {
            rows: [],
            validCount: 0,
            errorCount: 0,
            duplicateInFileCount: 0,
            duplicateInDbCount: 0,
        };
    }
    // Locate header columns case-insensitively on row 1
    const headerRow = (matrix[0] ?? []).map((h) => String(h ?? '').trim().toUpperCase());
    const findCol = (aliases) => headerRow.findIndex((h) => aliases.includes(h));
    const idxNomor = findCol(['NOMOR', 'NO', 'NO.']);
    const idxNomorPeserta = findCol(['NOMOR PESERTA', 'NO PESERTA', 'NO. PESERTA', 'NOMOR_PESERTA']);
    const idxNisn = findCol(['NISN']);
    const idxNipd = findCol(['NIPD', 'NIS']);
    const idxNama = findCol(['NAMA PESERTA', 'NAMA', 'NAMA SISWA']);
    const idxJk = findCol(['JK', 'JENIS KELAMIN', 'L/P']);
    const idxKelas = findCol(['KELAS', 'KLS']);
    const idxTempatLahir = findCol(['TEMPAT LAHIR', 'TEMPAT_LAHIR', 'TMP LAHIR', 'TMP_LAHIR', 'KOTA LAHIR']);
    const idxTanggalLahir = findCol(['TANGGAL LAHIR', 'TANGGAL_LAHIR', 'TGL LAHIR', 'TGL_LAHIR']);
    const missingHeaders = [];
    if (idxNomor === -1)
        missingHeaders.push('Nomor');
    if (idxNisn === -1)
        missingHeaders.push('NISN');
    if (idxNipd === -1)
        missingHeaders.push('NIPD');
    if (idxNama === -1)
        missingHeaders.push('NAMA PESERTA');
    if (idxJk === -1)
        missingHeaders.push('JK');
    if (idxKelas === -1)
        missingHeaders.push('KELAS');
    if (missingHeaders.length > 0) {
        return {
            rows: [
                {
                    rowNumber: 1,
                    nomor_urut_excel: 0,
                    nisn: '',
                    nipd: '',
                    nama: '',
                    jk: null,
                    kelas: '',
                    tingkat: null,
                    nomor_peserta: null,
                    errors: [
                        `Header baris 1 wajib memuat kolom: Nomor | NISN | NIPD | NAMA PESERTA | JK | KELAS (opsional: Nomor Peserta). Kolom tidak ditemukan: ${missingHeaders.join(', ')}`,
                    ],
                    isValid: false,
                },
            ],
            validCount: 0,
            errorCount: 1,
            duplicateInFileCount: 0,
            duplicateInDbCount: 0,
        };
    }
    const seenNisnInFile = new Map();
    const seenNipdInFile = new Map();
    const seenNoPesertaInFile = new Map();
    const dbNisnSet = new Set(replaceExisting ? [] : existingStudents.map((s) => s.nisn.trim()).filter(Boolean));
    const dbNipdSet = new Set(replaceExisting ? [] : existingStudents.map((s) => s.nipd.trim()).filter(Boolean));
    const dbNoPesertaSet = new Set(replaceExisting ? [] : existingStudents.map((s) => (s.nomor_peserta ?? '').trim()).filter(Boolean));
    const rows = [];
    let validCount = 0;
    let errorCount = 0;
    let duplicateInFileCount = 0;
    let duplicateInDbCount = 0;
    for (let i = 1; i < matrix.length; i++) {
        const raw = matrix[i] ?? [];
        const isBlank = raw.every((cell) => String(cell ?? '').trim() === '');
        if (isBlank)
            continue;
        const rowNumber = i + 1;
        const rawNomor = String(raw[idxNomor] ?? '').trim();
        const rawNoPeserta = idxNomorPeserta !== -1 ? String(raw[idxNomorPeserta] ?? '').trim() : '';
        const nisn = String(raw[idxNisn] ?? '').trim();
        const nipd = String(raw[idxNipd] ?? '').trim();
        const nama = String(raw[idxNama] ?? '').trim();
        const jk = (0, validation_1.normalizeGender)(raw[idxJk]);
        const parsedKelas = (0, validation_1.parseKelas)(raw[idxKelas]);
        const tempatLahir = idxTempatLahir !== -1 ? String(raw[idxTempatLahir] ?? '').trim() : '';
        const rawTglLahir = idxTanggalLahir !== -1 ? raw[idxTanggalLahir] : '';
        const tanggalLahir = parseExcelDateIso(rawTglLahir) ?? (0, validation_1.normalizeBirthDateText)(rawTglLahir);
        const errors = [];
        if (!nama) {
            errors.push('NAMA PESERTA kosong.');
        }
        if (!jk) {
            errors.push(`JK tidak valid ("${String(raw[idxJk] ?? '')}"). Gunakan L/P atau Laki-laki/Perempuan.`);
        }
        const kelasErr = (0, validation_1.validateKelasForEvent)(parsedKelas.tingkat, eventJenis);
        if (kelasErr) {
            errors.push(kelasErr);
        }
        if (!nisn && !nipd) {
            errors.push('NISN dan NIPD keduanya kosong.');
        }
        if (rawNoPeserta) {
            if (seenNoPesertaInFile.has(rawNoPeserta)) {
                errors.push(`Duplikat Nomor Peserta "${rawNoPeserta}" dalam file (sama dengan baris ${seenNoPesertaInFile.get(rawNoPeserta)}).`);
                duplicateInFileCount++;
            }
            else {
                seenNoPesertaInFile.set(rawNoPeserta, rowNumber);
            }
            if (dbNoPesertaSet.has(rawNoPeserta)) {
                errors.push(`Nomor Peserta "${rawNoPeserta}" sudah terdaftar di event ini.`);
                duplicateInDbCount++;
            }
        }
        if (nisn) {
            if (seenNisnInFile.has(nisn)) {
                errors.push(`Duplikat NISN "${nisn}" dalam file (sama dengan baris ${seenNisnInFile.get(nisn)}).`);
                duplicateInFileCount++;
            }
            else {
                seenNisnInFile.set(nisn, rowNumber);
            }
            if (dbNisnSet.has(nisn)) {
                errors.push(`NISN "${nisn}" sudah terdaftar di event ini.`);
                duplicateInDbCount++;
            }
        }
        if (nipd) {
            if (seenNipdInFile.has(nipd)) {
                errors.push(`Duplikat NIPD "${nipd}" dalam file (sama dengan baris ${seenNipdInFile.get(nipd)}).`);
                duplicateInFileCount++;
            }
            else {
                seenNipdInFile.set(nipd, rowNumber);
            }
            if (dbNipdSet.has(nipd)) {
                errors.push(`NIPD "${nipd}" sudah terdaftar di event ini.`);
                duplicateInDbCount++;
            }
        }
        const isValid = errors.length === 0;
        if (isValid)
            validCount++;
        else
            errorCount++;
        rows.push({
            rowNumber,
            nomor_urut_excel: parseInt(rawNomor, 10) || i,
            nisn,
            nipd,
            nama,
            jk,
            kelas: parsedKelas.kelas || String(raw[idxKelas] ?? '').trim(),
            tingkat: parsedKelas.tingkat,
            nomor_peserta: rawNoPeserta || null,
            tempat_lahir: tempatLahir,
            tanggal_lahir: tanggalLahir,
            errors,
            isValid,
        });
    }
    return {
        rows,
        validCount,
        errorCount,
        duplicateInFileCount,
        duplicateInDbCount,
    };
}
/**
 * Export full student + room assignment data to Excel (.xlsx)
 */
function exportEventDataToExcel(eventName, students, assignments, rooms, eventJenis) {
    const wb = xlsxLib.utils.book_new();
    const roomMap = new Map(rooms.map((r) => [r.id, r.nama]));
    const assignMap = new Map(assignments.map((a) => [a.student_id, a]));
    const isAsaj = eventJenis === 'ASAJ';
    const sheetRows = isAsaj
        ? [
            ['No', 'Nomor Peserta', 'NISN', 'NIPD', 'Nama Peserta', 'JK', 'Kelas', 'Tingkat', 'Tempat Lahir', 'Tanggal Lahir', 'Ruang', 'No Meja', 'Kursi'],
            ...students.map((s, idx) => {
                const a = assignMap.get(s.id);
                return [
                    idx + 1,
                    s.nomor_peserta ?? '-',
                    s.nisn,
                    s.nipd,
                    s.nama,
                    s.jk,
                    s.kelas,
                    s.tingkat,
                    s.tempat_lahir ?? '',
                    s.tanggal_lahir ?? '',
                    a ? (roomMap.get(a.room_id) ?? '-') : 'Belum didistribusi',
                    a?.meja_no ?? '-',
                    a?.kursi_no ?? '-',
                ];
            }),
        ]
        : [
            ['No', 'Nomor Peserta', 'NISN', 'NIPD', 'Nama Peserta', 'JK', 'Kelas', 'Tingkat', 'Ruang', 'No Meja', 'Kursi'],
            ...students.map((s, idx) => {
                const a = assignMap.get(s.id);
                return [
                    idx + 1,
                    s.nomor_peserta ?? '-',
                    s.nisn,
                    s.nipd,
                    s.nama,
                    s.jk,
                    s.kelas,
                    s.tingkat,
                    a ? (roomMap.get(a.room_id) ?? '-') : 'Belum didistribusi',
                    a?.meja_no ?? '-',
                    a?.kursi_no ?? '-',
                ];
            }),
        ];
    const ws = xlsxLib.utils.aoa_to_sheet(sheetRows);
    ws['!cols'] = isAsaj
        ? [
            { wch: 6 },
            { wch: 20 },
            { wch: 14 },
            { wch: 12 },
            { wch: 30 },
            { wch: 6 },
            { wch: 8 },
            { wch: 8 },
            { wch: 16 },
            { wch: 14 },
            { wch: 14 },
            { wch: 9 },
            { wch: 8 },
        ]
        : [
            { wch: 6 },
            { wch: 18 },
            { wch: 14 },
            { wch: 12 },
            { wch: 30 },
            { wch: 6 },
            { wch: 8 },
            { wch: 8 },
            { wch: 14 },
            { wch: 9 },
            { wch: 8 },
        ];
    xlsxLib.utils.book_append_sheet(wb, ws, 'Peserta & Ruangan');
    const safeTitle = eventName.replace(/[^\w\s-]/g, '').slice(0, 28) || 'Event';
    wb.Props = { Title: `Data Peserta ${safeTitle}` };
    const out = xlsxLib.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new Uint8Array(out);
}
function buildSkenarioDetailWorksheet(title, matrix) {
    const numClasses = matrix.classes.length;
    const numRooms = matrix.rows.length;
    const detailTotalCols = 1 + numClasses * 2 + 2;
    const detailRows = [];
    const detailMerges = [];
    const titleRowDetail = new Array(detailTotalCols).fill('');
    titleRowDetail[0] = title;
    detailRows.push(titleRowDetail);
    detailMerges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: detailTotalCols - 1 } });
    const hdr1 = new Array(detailTotalCols).fill('');
    hdr1[0] = 'RUANG';
    if (numClasses > 0) {
        hdr1[1] = 'KELAS';
        detailMerges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: numClasses * 2 } });
    }
    hdr1[1 + numClasses * 2] = 'JUMLAH';
    detailMerges.push({ s: { r: 1, c: 0 }, e: { r: 5, c: 0 } });
    detailMerges.push({
        s: { r: 1, c: 1 + numClasses * 2 },
        e: { r: 2, c: 1 + numClasses * 2 + 1 },
    });
    detailRows.push(hdr1);
    const hdr2 = new Array(detailTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        const col = 1 + idx * 2;
        hdr2[col] = cls.kelas;
        detailMerges.push({ s: { r: 2, c: col }, e: { r: 2, c: col + 1 } });
    });
    detailRows.push(hdr2);
    const hdr3 = new Array(detailTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        const col = 1 + idx * 2;
        hdr3[col] = cls.total;
        detailMerges.push({ s: { r: 3, c: col }, e: { r: 3, c: col + 1 } });
    });
    hdr3[1 + numClasses * 2] = matrix.grandTotalStudents;
    detailMerges.push({
        s: { r: 3, c: 1 + numClasses * 2 },
        e: { r: 3, c: 1 + numClasses * 2 + 1 },
    });
    detailRows.push(hdr3);
    const hdr4 = new Array(detailTotalCols).fill('');
    matrix.classes.forEach((_, idx) => {
        const col = 1 + idx * 2;
        hdr4[col] = 'L';
        hdr4[col + 1] = 'P';
    });
    detailMerges.push({
        s: { r: 4, c: 1 + numClasses * 2 },
        e: { r: 4, c: 1 + numClasses * 2 + 1 },
    });
    detailRows.push(hdr4);
    const hdr5 = new Array(detailTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        const col = 1 + idx * 2;
        hdr5[col] = cls.totalL;
        hdr5[col + 1] = cls.totalP;
    });
    hdr5[1 + numClasses * 2] = matrix.grandTotalStudents;
    detailMerges.push({
        s: { r: 5, c: 1 + numClasses * 2 },
        e: { r: 5, c: 1 + numClasses * 2 + 1 },
    });
    detailRows.push(hdr5);
    matrix.rows.forEach((row, rIdx) => {
        const r = new Array(detailTotalCols).fill('');
        r[0] = row.roomCode;
        matrix.classes.forEach((cls, cIdx) => {
            const cell = row.cells[cls.kelas];
            if (cell && cell.count > 0) {
                r[1 + cIdx * 2] = cell.countL;
                r[1 + cIdx * 2 + 1] = cell.countP;
            }
        });
        r[1 + numClasses * 2] = row.totalPeserta;
        if (rIdx === 0) {
            r[1 + numClasses * 2 + 1] = matrix.grandTotalDistributed;
        }
        detailRows.push(r);
    });
    if (numRooms > 0) {
        detailMerges.push({
            s: { r: 6, c: 1 + numClasses * 2 + 1 },
            e: { r: 6 + numRooms - 1, c: 1 + numClasses * 2 + 1 },
        });
    }
    const wsDetail = xlsxLib.utils.aoa_to_sheet(detailRows);
    wsDetail['!merges'] = detailMerges;
    wsDetail['!cols'] = [
        { wch: 8 },
        ...Array.from({ length: numClasses * 2 }, () => ({ wch: 4 })),
        { wch: 7 },
        { wch: 9 },
    ];
    return wsDetail;
}
function buildSkenarioRingkasWorksheet(title, matrix) {
    const numClasses = matrix.classes.length;
    const numRooms = matrix.rows.length;
    const ringkasTotalCols = 1 + numClasses + 2;
    const ringkasRows = [];
    const ringkasMerges = [];
    const titleRowRingkas = new Array(ringkasTotalCols).fill('');
    titleRowRingkas[0] = title;
    ringkasRows.push(titleRowRingkas);
    ringkasMerges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: ringkasTotalCols - 1 } });
    const rh1 = new Array(ringkasTotalCols).fill('');
    rh1[0] = 'RUANG';
    if (numClasses > 0) {
        rh1[1] = 'KELAS';
        ringkasMerges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: numClasses } });
    }
    rh1[1 + numClasses] = 'JUMLAH';
    ringkasMerges.push({ s: { r: 1, c: 0 }, e: { r: 4, c: 0 } });
    ringkasMerges.push({
        s: { r: 1, c: 1 + numClasses },
        e: { r: 2, c: 1 + numClasses + 1 },
    });
    ringkasRows.push(rh1);
    const rh2 = new Array(ringkasTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        rh2[1 + idx] = cls.kelas;
    });
    ringkasRows.push(rh2);
    const rh3 = new Array(ringkasTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        rh3[1 + idx] = cls.total;
    });
    rh3[1 + numClasses] = matrix.grandTotalStudents;
    ringkasMerges.push({
        s: { r: 3, c: 1 + numClasses },
        e: { r: 3, c: 1 + numClasses + 1 },
    });
    ringkasRows.push(rh3);
    const rh4 = new Array(ringkasTotalCols).fill('');
    matrix.classes.forEach((cls, idx) => {
        rh4[1 + idx] = cls.distributedTotal;
    });
    rh4[1 + numClasses] = matrix.grandTotalDistributed;
    ringkasMerges.push({
        s: { r: 4, c: 1 + numClasses },
        e: { r: 4, c: 1 + numClasses + 1 },
    });
    ringkasRows.push(rh4);
    matrix.rows.forEach((row, rIdx) => {
        const r = new Array(ringkasTotalCols).fill('');
        r[0] = row.roomCode;
        matrix.classes.forEach((cls, cIdx) => {
            const cell = row.cells[cls.kelas];
            if (cell && cell.count > 0) {
                r[1 + cIdx] = cell.count;
            }
        });
        r[1 + numClasses] = row.totalPeserta;
        if (rIdx === 0) {
            r[1 + numClasses + 1] = matrix.grandTotalDistributed;
        }
        ringkasRows.push(r);
    });
    if (numRooms > 0) {
        ringkasMerges.push({
            s: { r: 5, c: 1 + numClasses + 1 },
            e: { r: 5 + numRooms - 1, c: 1 + numClasses + 1 },
        });
    }
    const wsRingkas = xlsxLib.utils.aoa_to_sheet(ringkasRows);
    wsRingkas['!merges'] = ringkasMerges;
    wsRingkas['!cols'] = [
        { wch: 8 },
        ...Array.from({ length: numClasses }, () => ({ wch: 6 })),
        { wch: 7 },
        { wch: 9 },
    ];
    return wsRingkas;
}
/**
 * Export Skenario Pembagian Ruang matrix to Excel (.xlsx) with two sheets:
 * 1) Skenario Detail L-P (matching 00._Skenario_2)
 * 2) Skenario Ringkas (matching 00._Skenario_507bcb56)
 */
function exportSkenarioMatrixToExcel(eventName, title, matrix) {
    const wb = xlsxLib.utils.book_new();
    xlsxLib.utils.book_append_sheet(wb, buildSkenarioDetailWorksheet(title, matrix), 'Skenario Detail L-P');
    xlsxLib.utils.book_append_sheet(wb, buildSkenarioRingkasWorksheet(title, matrix), 'Skenario Ringkas');
    const safeTitle = eventName.replace(/[^\w\s-]/g, '').slice(0, 28) || 'Event';
    wb.Props = { Title: `Skenario Pembagian Ruang ${safeTitle}` };
    const out = xlsxLib.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new Uint8Array(out);
}
/**
 * Export raw archive Excel workbook for "Unduh Semua" ZIP:
 * 1) Data Peserta (No. | Nomor Peserta | NIPD | NISN | Nama Lengkap | JK | Rombel | Ruang)
 * 2) Skenario Detail L+P
 * 3) Skenario Ringkas
 */
function exportArchiveWorkbookToExcel(params) {
    const { eventName, skenarioTitle, students, rooms, assignments, matrix } = params;
    const wb = xlsxLib.utils.book_new();
    const roomMap = new Map(rooms.map((r) => [r.id, r.nama]));
    const assignMap = new Map(assignments.map((a) => [a.student_id, a]));
    const sortedStudents = [...students].sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas) ||
        a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
        a.id - b.id);
    const pesertaRows = [
        ['No.', 'Nomor Peserta', 'NIPD', 'NISN', 'Nama Lengkap', 'JK', 'Rombel', 'Ruang'],
        ...sortedStudents.map((s, idx) => {
            const a = assignMap.get(s.id);
            return [
                idx + 1,
                s.nomor_peserta ?? '-',
                s.nipd || '-',
                s.nisn || '-',
                s.nama,
                s.jk,
                s.kelas,
                a ? (roomMap.get(a.room_id) ?? '-') : 'Belum Diatur',
            ];
        }),
    ];
    const wsPeserta = xlsxLib.utils.aoa_to_sheet(pesertaRows);
    wsPeserta['!cols'] = [
        { wch: 6 },
        { wch: 20 },
        { wch: 14 },
        { wch: 15 },
        { wch: 34 },
        { wch: 6 },
        { wch: 10 },
        { wch: 16 },
    ];
    xlsxLib.utils.book_append_sheet(wb, wsPeserta, 'Data Peserta');
    xlsxLib.utils.book_append_sheet(wb, buildSkenarioDetailWorksheet(skenarioTitle, matrix), 'Skenario Detail L+P');
    xlsxLib.utils.book_append_sheet(wb, buildSkenarioRingkasWorksheet(skenarioTitle, matrix), 'Skenario Ringkas');
    const safeTitle = eventName.replace(/[^\w\s-]/g, '').slice(0, 28) || 'Event';
    wb.Props = { Title: `Arsip Data Peserta & Skenario ${safeTitle}` };
    const out = xlsxLib.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new Uint8Array(out);
}
const SCHEDULE_TEMPLATE_HEADERS = [
    'Tanggal',
    'Hari',
    'Jam Ke',
    'Waktu Mulai',
    'Durasi (Menit)',
    'Tingkat',
    'Mata Pelajaran',
    'Berlaku Untuk',
];
/**
 * Generate an Excel template (.xlsx) for importing exam schedules & subject class applicability.
 */
function generateScheduleExcelTemplateBuffer() {
    const wb = xlsxLib.utils.book_new();
    const rows = [
        SCHEDULE_TEMPLATE_HEADERS,
        ['2026-12-07', 'Senin', 1, '07:30', 90, 7, 'Bahasa Indonesia', 'SEMUA'],
        ['2026-12-07', 'Senin', 1, '07:30', 90, 8, 'Bahasa Indonesia', 'SEMUA'],
        ['2026-12-07', 'Senin', 1, '07:30', 90, 9, 'Bahasa Indonesia', 'SEMUA'],
        ['2026-12-07', 'Senin', 2, '09:30', 90, 7, 'Pendidikan Agama', 'REGULER'],
        ['2026-12-07', 'Senin', 2, '09:30', 90, 7, 'Bahasa Arab', 'KHUSUS'],
        ['2026-12-08', 'Selasa', 1, '07:30', 120, 'SEMUA', 'Matematika', 'SEMUA'],
        ['2026-12-08', 'Selasa', 2, '10:00', 90, 7, 'Tahfidz', '7H, 7I'],
    ];
    const ws = xlsxLib.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
        { wch: 13 },
        { wch: 10 },
        { wch: 8 },
        { wch: 13 },
        { wch: 15 },
        { wch: 10 },
        { wch: 24 },
        { wch: 18 },
    ];
    xlsxLib.utils.book_append_sheet(wb, ws, 'Jadwal Ujian');
    const guideRows = [
        ['Kolom', 'Keterangan & Contoh Format'],
        ['Tanggal', 'Format YYYY-MM-DD (contoh: 2026-12-07) atau DD/MM/YYYY (contoh: 07/12/2026)'],
        ['Hari', 'Senin, Selasa, Rabu, Kamis, Jumat, atau Sabtu (opsional, otomatis dari Tanggal jika kosong)'],
        ['Jam Ke', 'Angka sesi jam ujian per hari (1, 2, 3, dst)'],
        ['Waktu Mulai', 'Format JJ:MM 24 jam (contoh: 07:30)'],
        ['Durasi (Menit)', 'Durasi ujian dalam menit (contoh: 90 atau 120)'],
        ['Tingkat', 'Isi 7, 8, 9, atau SEMUA (otomatis untuk tingkat 7, 8, dan 9)'],
        ['Mata Pelajaran', 'Nama mata ujian / mata pelajaran'],
        ['Berlaku Untuk', 'Isi SEMUA, REGULER (hanya Reguler), KHUSUS (hanya Santri), atau daftar kelas dipisah koma (contoh: 7A, 7B)'],
    ];
    const wsGuide = xlsxLib.utils.aoa_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 18 }, { wch: 80 }];
    xlsxLib.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');
    const out = xlsxLib.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new Uint8Array(out);
}
function parseExcelDateIso(raw) {
    if (raw === null || raw === undefined || raw === '')
        return null;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
        const y = raw.getFullYear();
        const m = raw.getMonth() + 1;
        const d = raw.getDate();
        return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 200000) {
        const ssf = xlsxLib?.SSF;
        if (ssf && typeof ssf.parse_date_code === 'function') {
            const parsed = ssf.parse_date_code(raw);
            if (parsed && parsed.y && parsed.m && parsed.d) {
                return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
            }
        }
        const serial = Math.floor(raw);
        const adjusted = serial < 60 ? serial + 1 : serial;
        const dt = new Date(Date.UTC(1899, 11, 30) + adjusted * 86400000);
        if (!Number.isNaN(dt.getTime())) {
            const y = dt.getUTCFullYear();
            const m = dt.getUTCMonth() + 1;
            const d = dt.getUTCDate();
            return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
    }
    const s = String(raw).trim();
    const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoMatch) {
        const y = Number(isoMatch[1]);
        const m = Number(isoMatch[2]);
        const d = Number(isoMatch[3]);
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
            return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
        return null;
    }
    const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
        const d = Number(dmyMatch[1]);
        const m = Number(dmyMatch[2]);
        const y = Number(dmyMatch[3]);
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
            return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
        return null;
    }
    return null;
}
function parseExcelTimeHHMM(raw) {
    if (raw === null || raw === undefined || raw === '')
        return null;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw < 1) {
        const totalMins = Math.round(raw * 24 * 60);
        const hh = Math.floor(totalMins / 60) % 24;
        const mm = totalMins % 60;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    const s = String(raw).trim().replace('.', ':');
    const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!m)
        return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59)
        return null;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function parseTargetInput(raw) {
    const str = String(raw ?? '').trim();
    if (!str) {
        return { specified: false, target_grup: 'SEMUA', classes: [], invalidTokens: [] };
    }
    const upper = str.toUpperCase();
    if (['SEMUA', 'ALL', 'SEMUA KELAS', 'UMUM'].includes(upper)) {
        return { specified: true, target_grup: 'SEMUA', classes: [], invalidTokens: [] };
    }
    if (['REGULER', 'KELAS REGULER', 'REG'].includes(upper)) {
        return { specified: true, target_grup: 'REGULER', classes: [], invalidTokens: [] };
    }
    if (['KHUSUS', 'KELAS KHUSUS', 'KHS'].includes(upper)) {
        return { specified: true, target_grup: 'KHUSUS', classes: [], invalidTokens: [] };
    }
    const tokens = str
        .split(/[,;]+/)
        .map((t) => t.trim())
        .filter(Boolean);
    const classes = [];
    const invalidTokens = [];
    for (const tok of tokens) {
        const parsed = (0, validation_1.parseKelas)(tok);
        if (!parsed.tingkat) {
            invalidTokens.push(tok);
        }
        else {
            classes.push(parsed.kelas);
        }
    }
    return {
        specified: true,
        target_grup: 'CUSTOM',
        classes: Array.from(new Set(classes)).sort(validation_1.compareKelas),
        invalidTokens,
    };
}
/**
 * Parse and validate an uploaded Schedule Excel buffer (.xlsx / .xls).
 */
function parseAndValidateScheduleExcel(buffer, eventJenis, existingSubjectConfigs = []) {
    const wb = xlsxLib.read(buffer, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
        return { rows: [], validCount: 0, errorCount: 0 };
    }
    const ws = wb.Sheets[firstSheetName];
    const matrix = xlsxLib.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (matrix.length === 0) {
        return { rows: [], validCount: 0, errorCount: 0 };
    }
    const headerRow = (matrix[0] ?? []).map((h) => String(h ?? '').trim().toUpperCase());
    const findCol = (aliases) => headerRow.findIndex((h) => aliases.includes(h));
    const idxTanggal = findCol(['TANGGAL', 'TGL', 'DATE']);
    const idxHari = findCol(['HARI', 'DAY']);
    const idxJamKe = findCol(['JAM KE', 'JAM', 'JAM_KE', 'SESI']);
    const idxWaktuMulai = findCol(['WAKTU MULAI', 'MULAI', 'JAM MULAI', 'WAKTU']);
    const idxDurasi = findCol(['DURASI (MENIT)', 'DURASI', 'DURASI MENIT', 'MENIT']);
    const idxTingkat = findCol(['TINGKAT', 'JENJANG']);
    const idxMapel = findCol(['MATA PELAJARAN', 'MATA UJIAN', 'MAPEL', 'PELAJARAN']);
    const idxBerlaku = findCol(['BERLAKU UNTUK', 'KELAS', 'TARGET KELAS', 'GRUP', 'KELOMPOK']);
    const missingHeaders = [];
    if (idxTanggal === -1)
        missingHeaders.push('Tanggal');
    if (idxJamKe === -1)
        missingHeaders.push('Jam Ke');
    if (idxWaktuMulai === -1)
        missingHeaders.push('Waktu Mulai');
    if (idxDurasi === -1)
        missingHeaders.push('Durasi (Menit)');
    if (idxTingkat === -1)
        missingHeaders.push('Tingkat');
    if (idxMapel === -1)
        missingHeaders.push('Mata Pelajaran');
    if (missingHeaders.length > 0) {
        return {
            rows: [
                {
                    rowNumber: 1,
                    tanggal: '',
                    hari: null,
                    jam_ke: 0,
                    waktu_mulai: '',
                    waktu_selesai: '',
                    durasi_menit: 0,
                    tingkat: null,
                    mata_ujian: '',
                    target_grup: 'SEMUA',
                    target_kelas: '',
                    errors: [
                        `Header baris 1 wajib memuat: Tanggal | Jam Ke | Waktu Mulai | Durasi (Menit) | Tingkat | Mata Pelajaran. Kolom belum ditemukan: ${missingHeaders.join(', ')}`,
                    ],
                    isValid: false,
                },
            ],
            validCount: 0,
            errorCount: 1,
        };
    }
    const rows = [];
    let validCount = 0;
    let errorCount = 0;
    for (let i = 1; i < matrix.length; i++) {
        const raw = matrix[i] ?? [];
        const isBlank = raw.every((cell) => String(cell ?? '').trim() === '');
        if (isBlank)
            continue;
        const rowNumber = i + 1;
        const tanggalIso = parseExcelDateIso(raw[idxTanggal]);
        const explicitHari = idxHari !== -1 ? (0, validation_1.normalizeHari)(raw[idxHari]) : null;
        const derivedHari = tanggalIso ? (0, validation_1.deriveHariFromTanggal)(tanggalIso) : null;
        const hari = explicitHari ?? derivedHari;
        const jamKeRaw = Number(raw[idxJamKe]);
        const jamKe = Number.isInteger(jamKeRaw) && jamKeRaw >= 1 ? jamKeRaw : 0;
        const waktuMulai = parseExcelTimeHHMM(raw[idxWaktuMulai]) ?? '';
        const durasiRaw = Number(raw[idxDurasi]);
        const durasiMenit = Number.isFinite(durasiRaw) && durasiRaw >= 10 && durasiRaw <= 360 ? Math.round(durasiRaw) : 0;
        const mapel = String(raw[idxMapel] ?? '').trim();
        const rawTingkat = String(raw[idxTingkat] ?? '').trim().toUpperCase();
        const parsedTarget = idxBerlaku !== -1
            ? parseTargetInput(raw[idxBerlaku])
            : { specified: false, target_grup: 'SEMUA', classes: [], invalidTokens: [] };
        let targetLevels = [];
        let tingkatError = null;
        if (['SEMUA', 'ALL', '7,8,9', '7, 8, 9'].includes(rawTingkat)) {
            targetLevels = eventJenis === 'ASAJ' ? [9] : [7, 8, 9];
        }
        else {
            const n = Number(rawTingkat);
            if (n === 7 || n === 8 || n === 9) {
                if (eventJenis === 'ASAJ' && n !== 9) {
                    tingkatError = `Event ASAJ hanya menerima Tingkat 9 (baris tertulis Tingkat ${n}).`;
                }
                else {
                    targetLevels = [n];
                }
            }
            else {
                tingkatError = `Tingkat "${String(raw[idxTingkat] ?? '')}" tidak valid (isi 7, 8, 9, atau SEMUA).`;
            }
        }
        const baseErrors = [];
        if (!tanggalIso) {
            baseErrors.push(`Tanggal "${String(raw[idxTanggal] ?? '')}" tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY).`);
        }
        if (!hari) {
            baseErrors.push(idxHari !== -1 && String(raw[idxHari] ?? '').trim() !== ''
                ? `Hari "${String(raw[idxHari] ?? '')}" tidak valid (Senin-Sabtu).`
                : 'Hari tidak dapat ditentukan dari tanggal (pastikan tanggal Senin-Sabtu).');
        }
        if (!jamKe) {
            baseErrors.push(`Jam Ke "${String(raw[idxJamKe] ?? '')}" harus berupa bilangan bulat >= 1.`);
        }
        if (!waktuMulai) {
            baseErrors.push(`Waktu Mulai "${String(raw[idxWaktuMulai] ?? '')}" tidak valid (format JJ:MM).`);
        }
        if (!durasiMenit) {
            baseErrors.push(`Durasi "${String(raw[idxDurasi] ?? '')}" harus antara 10–360 menit.`);
        }
        if (!mapel) {
            baseErrors.push('Mata Pelajaran kosong.');
        }
        if (tingkatError) {
            baseErrors.push(tingkatError);
        }
        if (parsedTarget.invalidTokens.length > 0) {
            baseErrors.push(`Format kelas di kolom Berlaku Untuk tidak valid: ${parsedTarget.invalidTokens.join(', ')}.`);
        }
        if (targetLevels.length === 0) {
            errorCount++;
            rows.push({
                rowNumber,
                tanggal: tanggalIso ?? String(raw[idxTanggal] ?? ''),
                hari,
                jam_ke: jamKe || 1,
                waktu_mulai: waktuMulai || String(raw[idxWaktuMulai] ?? ''),
                waktu_selesai: waktuMulai && durasiMenit ? (0, validation_1.calculateEndTime)(waktuMulai, durasiMenit) : '-',
                durasi_menit: durasiMenit || 90,
                tingkat: null,
                mata_ujian: mapel,
                target_grup: parsedTarget.target_grup,
                target_kelas: parsedTarget.classes.join(','),
                errors: baseErrors,
                isValid: false,
            });
            continue;
        }
        for (const lvl of targetLevels) {
            const rowErrors = [...baseErrors];
            let targetGrup = parsedTarget.target_grup;
            let targetKelas = '';
            if (parsedTarget.specified) {
                if (parsedTarget.target_grup === 'CUSTOM') {
                    const matchingForLvl = parsedTarget.classes.filter((c) => (0, validation_1.parseKelas)(c).tingkat === lvl);
                    if (targetLevels.length === 1 && matchingForLvl.length !== parsedTarget.classes.length) {
                        const wrong = parsedTarget.classes.filter((c) => (0, validation_1.parseKelas)(c).tingkat !== lvl);
                        rowErrors.push(`Kelas ${wrong.join(', ')} tidak sesuai dengan Tingkat ${lvl}.`);
                    }
                    if (matchingForLvl.length === 0) {
                        if (targetLevels.length > 1) {
                            // Skip tingkat with no matching classes when Tingkat = SEMUA & Berlaku Untuk lists specific classes
                            continue;
                        }
                        rowErrors.push(`Tidak ada kelas valid untuk Tingkat ${lvl} pada kolom Berlaku Untuk.`);
                    }
                    targetKelas = matchingForLvl.join(',');
                }
            }
            else if (mapel) {
                // Inherit applicability from existing SubjectConfig if available
                const cfg = existingSubjectConfigs.find((c) => c.tingkat === lvl && c.mata_ujian.toLowerCase() === mapel.toLowerCase());
                if (cfg) {
                    targetGrup = cfg.target_grup;
                    targetKelas = cfg.target_kelas;
                }
            }
            const isValid = rowErrors.length === 0;
            if (isValid)
                validCount++;
            else
                errorCount++;
            rows.push({
                rowNumber,
                tanggal: tanggalIso ?? String(raw[idxTanggal] ?? ''),
                hari,
                jam_ke: jamKe || 1,
                waktu_mulai: waktuMulai || String(raw[idxWaktuMulai] ?? ''),
                waktu_selesai: waktuMulai && durasiMenit ? (0, validation_1.calculateEndTime)(waktuMulai, durasiMenit) : '-',
                durasi_menit: durasiMenit || 90,
                tingkat: lvl,
                mata_ujian: mapel,
                target_grup: targetGrup,
                target_kelas: targetKelas,
                errors: rowErrors,
                isValid,
            });
        }
    }
    return {
        rows,
        validCount,
        errorCount,
    };
}
