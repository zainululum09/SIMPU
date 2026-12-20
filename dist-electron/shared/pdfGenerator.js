"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateKartuPesertaPdf = generateKartuPesertaPdf;
exports.generateKartuPraktikPdf = generateKartuPraktikPdf;
exports.generateLabelSoalPdf = generateLabelSoalPdf;
exports.generateLabelLjkPdf = generateLabelLjkPdf;
exports.generateDaftarPesertaPdf = generateDaftarPesertaPdf;
exports.generateDaftarHadirPdf = generateDaftarHadirPdf;
exports.generateNomorMejaPdf = generateNomorMejaPdf;
exports.generateDenahRuanganPdf = generateDenahRuanganPdf;
exports.generatePanduanPanitiaPdf = generatePanduanPanitiaPdf;
exports.generateSkenarioPdf = generateSkenarioPdf;
exports.generateBeritaAcaraPdf = generateBeritaAcaraPdf;
exports.getLjkEventTitle = getLjkEventTitle;
exports.generateLjkPdf = generateLjkPdf;
const fontkit_1 = __importDefault(require("@pdf-lib/fontkit"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const pdf_lib_1 = require("pdf-lib");
const validation_1 = require("./validation");
const MM = 2.83464567;
const A4_WIDTH = 210 * MM; // 595.28 pt
const A4_HEIGHT = 297 * MM; // 841.89 pt
const A4_LAND_WIDTH = A4_HEIGHT; // 841.89 pt
const A4_LAND_HEIGHT = A4_WIDTH; // 595.28 pt
const LABEL_LAND_WIDTH = 190 * MM; // 19 cm = 538.58 pt
const LABEL_LAND_HEIGHT = 85 * MM; // 8.5 cm = 240.94 pt
let cachedTahomaPair;
function loadTahomaFontBytes() {
    if (cachedTahomaPair !== undefined)
        return cachedTahomaPair;
    const winFontsDir = process.env.WINDIR ? path_1.default.join(process.env.WINDIR, 'Fonts') : 'C:\\Windows\\Fonts';
    const resourcesPath = process.resourcesPath;
    const execDir = path_1.default.dirname(process.execPath);
    const candidates = [
        ...(resourcesPath
            ? [[path_1.default.join(resourcesPath, 'assets', 'fonts', 'tahoma.ttf'), path_1.default.join(resourcesPath, 'assets', 'fonts', 'tahomabd.ttf')]]
            : []),
        [path_1.default.join(execDir, 'resources', 'assets', 'fonts', 'tahoma.ttf'), path_1.default.join(execDir, 'resources', 'assets', 'fonts', 'tahomabd.ttf')],
        ...(typeof __dirname !== 'undefined'
            ? [[path_1.default.join(__dirname, '..', '..', 'assets', 'fonts', 'tahoma.ttf'), path_1.default.join(__dirname, '..', '..', 'assets', 'fonts', 'tahomabd.ttf')]]
            : []),
        [path_1.default.join(process.cwd(), 'assets', 'fonts', 'tahoma.ttf'), path_1.default.join(process.cwd(), 'assets', 'fonts', 'tahomabd.ttf')],
        [path_1.default.join(process.cwd(), 'public', 'fonts', 'tahoma.ttf'), path_1.default.join(process.cwd(), 'public', 'fonts', 'tahomabd.ttf')],
        [path_1.default.join(winFontsDir, 'tahoma.ttf'), path_1.default.join(winFontsDir, 'tahomabd.ttf')],
        ['/usr/share/fonts/truetype/tahoma/tahoma.ttf', '/usr/share/fonts/truetype/tahoma/tahomabd.ttf'],
        [
            '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
            '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
        ],
    ];
    for (const [regPath, boldPath] of candidates) {
        try {
            if (fs_1.default.existsSync(regPath) && fs_1.default.existsSync(boldPath)) {
                cachedTahomaPair = {
                    reg: new Uint8Array(fs_1.default.readFileSync(regPath)),
                    bold: new Uint8Array(fs_1.default.readFileSync(boldPath)),
                };
                return cachedTahomaPair;
            }
        }
        catch {
            // try next candidate
        }
    }
    cachedTahomaPair = null;
    return null;
}
async function embedTahomaFonts(pdfDoc) {
    const pair = loadTahomaFontBytes();
    if (pair) {
        try {
            pdfDoc.registerFontkit(fontkit_1.default);
            const fontRegular = await pdfDoc.embedFont(pair.reg, { subset: true });
            const fontBold = await pdfDoc.embedFont(pair.bold, { subset: true });
            return { fontRegular, fontBold };
        }
        catch {
            // fallback below
        }
    }
    const fontRegular = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.HelveticaBold);
    return { fontRegular, fontBold };
}
function sanitizePdfText(text) {
    if (text === null || text === undefined)
        return '';
    return String(text)
        .replace(/→/g, '->')
        .replace(/←/g, '<-')
        .replace(/[—–]/g, '-')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}
function truncateText(text, font, size, maxWidth) {
    const clean = sanitizePdfText(text);
    if (font.widthOfTextAtSize(clean, size) <= maxWidth)
        return clean;
    let trimmed = clean;
    while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}...`, size) > maxWidth) {
        trimmed = trimmed.slice(0, -1);
    }
    if (font.widthOfTextAtSize(`${trimmed}...`, size) <= maxWidth) {
        return `${trimmed}...`;
    }
    let fit = clean;
    while (fit.length > 1 && font.widthOfTextAtSize(fit, size) > maxWidth) {
        fit = fit.slice(0, -1);
    }
    return fit;
}
function wrapTextLines(text, font, size, maxWidth, maxLines = 4) {
    const clean = sanitizePdfText(text).trim().replace(/\s+/g, ' ');
    if (!clean)
        return [];
    const words = clean.split(' ');
    const lines = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
            current = candidate;
        }
        else if (current) {
            lines.push(current);
            current = word;
            if (lines.length >= maxLines)
                break;
        }
        else {
            lines.push(truncateText(word, font, size, maxWidth));
            current = '';
            if (lines.length >= maxLines)
                break;
        }
    }
    if (current && lines.length < maxLines) {
        lines.push(truncateText(current, font, size, maxWidth));
    }
    return lines;
}
function parseHexColorWithContrast(hex, fallbackHex) {
    const raw = (hex && /^#[0-9A-Fa-f]{6}$/.test(hex.trim()) ? hex.trim() : fallbackHex).slice(1);
    const r = parseInt(raw.slice(0, 2), 16) / 255;
    const g = parseInt(raw.slice(2, 4), 16) / 255;
    const b = parseInt(raw.slice(4, 6), 16) / 255;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    return {
        fill: (0, pdf_lib_1.rgb)(r, g, b),
        text: luminance < 0.45 ? (0, pdf_lib_1.rgb)(1, 1, 1) : (0, pdf_lib_1.rgb)(0.05, 0.05, 0.08),
    };
}
async function tryEmbedImage(pdfDoc, bytes) {
    if (!bytes || bytes.length < 8)
        return null;
    try {
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
            return await pdfDoc.embedPng(bytes);
        }
        if (bytes[0] === 0xff && bytes[1] === 0xd8) {
            return await pdfDoc.embedJpg(bytes);
        }
        return await pdfDoc.embedPng(bytes);
    }
    catch {
        return null;
    }
}
function drawDummyPortrait(page, x, y, w, h) {
    const cx = x + w / 2;
    // Soft cool neutral portrait background
    page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: (0, pdf_lib_1.rgb)(0.91, 0.94, 0.97),
    });
    // Lower torso + rounded shoulders strictly bounded inside [x, x+w] x [y, y+h]
    const torsoCol = (0, pdf_lib_1.rgb)(0.45, 0.52, 0.62);
    page.drawRectangle({
        x: x + w * 0.14,
        y,
        width: w * 0.72,
        height: h * 0.24,
        color: torsoCol,
    });
    page.drawEllipse({
        x: cx,
        y: y + h * 0.23,
        xScale: w * 0.36,
        yScale: h * 0.15,
        color: torsoCol,
    });
    // Crisp inner white shirt V-collar accent
    page.drawEllipse({
        x: cx,
        y: y + h * 0.33,
        xScale: w * 0.12,
        yScale: h * 0.09,
        color: (0, pdf_lib_1.rgb)(0.97, 0.98, 1),
    });
    // Neck
    const skinSilhouette = (0, pdf_lib_1.rgb)(0.64, 0.7, 0.79);
    page.drawRectangle({
        x: cx - w * 0.09,
        y: y + h * 0.33,
        width: w * 0.18,
        height: h * 0.13,
        color: skinSilhouette,
    });
    // Head
    page.drawEllipse({
        x: cx,
        y: y + h * 0.62,
        xScale: w * 0.21,
        yScale: h * 0.18,
        color: skinSilhouette,
    });
}
function formatTanggalIndoLong(tanggal) {
    const clean = (tanggal ?? '').trim();
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match)
        return clean;
    const months = [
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
    const year = match[1];
    const monthIdx = Number(match[2]) - 1;
    const day = String(Number(match[3])).padStart(2, '0');
    const monthName = months[monthIdx] ?? match[2];
    return `${day} ${monthName} ${year}`;
}
function formatTanggalIndoPartsShort3(tanggal) {
    const full = (0, validation_1.formatTanggalIndoShort3)(tanggal);
    const parts = full.trim().split(/\s+/);
    if (parts.length >= 3) {
        return {
            dayMonth: `${parts[0]} ${parts[1]}`,
            year: parts.slice(2).join(' '),
            full,
        };
    }
    return { dayMonth: full, year: '', full };
}
function formatHariTanggalLong(hari, tanggal) {
    const h = sanitizePdfText(hari).trim().toUpperCase();
    const t = tanggal?.trim() ? formatTanggalIndoLong(tanggal) : '';
    return [h, t].filter(Boolean).join(', ');
}
async function drawAsajFrontCardPanel(params) {
    const { pdfDoc, page, x, y, w, h, event, school, student, roomName, photoBytes, fontRegular, fontBold, logoKiriImg, logoImg, ttdImg, pengesahanLine, } = params;
    const borderColor = (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14);
    const darkText = (0, pdf_lib_1.rgb)(0.04, 0.06, 0.1);
    page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 1,
        borderColor,
    });
    // Header Kop ASAJ: Left logo (Tut Wuri/Dinas) + Center Title (TAHUN AJARAN) + Right School Logo
    const logoMax = 29;
    const headerTopY = y + h - 4;
    if (logoKiriImg) {
        const dims = logoKiriImg.scaleToFit(logoMax, logoMax);
        page.drawImage(logoKiriImg, {
            x: x + 5,
            y: headerTopY - dims.height,
            width: dims.width,
            height: dims.height,
        });
    }
    if (logoImg) {
        const dims = logoImg.scaleToFit(logoMax, logoMax);
        page.drawImage(logoImg, {
            x: x + w - 5 - dims.width,
            y: headerTopY - dims.height,
            width: dims.width,
            height: dims.height,
        });
    }
    const hdrTextLeft = x + (logoKiriImg ? 37 : 8);
    const hdrTextRight = x + w - (logoImg ? 37 : 8);
    const hdrTextMaxW = Math.max(80, hdrTextRight - hdrTextLeft);
    const hdrCenterX = (hdrTextLeft + hdrTextRight) / 2;
    const fitSize = (text, maxSz, minSz) => {
        let sz = maxSz;
        while (sz > minSz && fontBold.widthOfTextAtSize(sanitizePdfText(text), sz) > hdrTextMaxW) {
            sz -= 0.2;
        }
        return sz;
    };
    const titleLine1 = 'KARTU PESERTA ASESMEN SUMATIF AKHIR JENJANG';
    const sz1 = fitSize(titleLine1, 7.6, 5.8);
    const txt1 = truncateText(titleLine1, fontBold, sz1, hdrTextMaxW);
    page.drawText(txt1, {
        x: hdrCenterX - fontBold.widthOfTextAtSize(txt1, sz1) / 2,
        y: headerTopY - 9,
        size: sz1,
        font: fontBold,
        color: darkText,
    });
    const titleLine2 = school.nama_sekolah.toUpperCase();
    const sz2 = fitSize(titleLine2, 9.5, 7);
    const txt2 = truncateText(titleLine2, fontBold, sz2, hdrTextMaxW);
    page.drawText(txt2, {
        x: hdrCenterX - fontBold.widthOfTextAtSize(txt2, sz2) / 2,
        y: headerTopY - 20.5,
        size: sz2,
        font: fontBold,
        color: darkText,
    });
    const titleLine3 = `TAHUN AJARAN ${event.tahun_ajaran}`;
    const sz3 = fitSize(titleLine3, 7.6, 6);
    const txt3 = truncateText(titleLine3, fontBold, sz3, hdrTextMaxW);
    page.drawText(txt3, {
        x: hdrCenterX - fontBold.widthOfTextAtSize(txt3, sz3) / 2,
        y: headerTopY - 30.5,
        size: sz3,
        font: fontBold,
        color: darkText,
    });
    // Double horizontal line under Kop
    const divY = y + h - 38;
    page.drawLine({
        start: { x, y: divY },
        end: { x: x + w, y: divY },
        thickness: 1.4,
        color: borderColor,
    });
    page.drawLine({
        start: { x, y: divY - 2 },
        end: { x: x + w, y: divY - 2 },
        thickness: 0.6,
        color: borderColor,
    });
    // Identity rows (No. Peserta, Nama Peserta, NIPD/NISN, Tempat Tanggal Lahir, Kelas/Ruang)
    const badge = extractRoomBadgeCode(roomName);
    const isAssigned = roomName && roomName !== 'Belum Diatur';
    const roomDisplay = isAssigned
        ? badge.isNumeric
            ? badge.code
            : (0, validation_1.formatRoomNameTwoDigits)(roomName)
        : 'Belum Diatur';
    const idRows = [
        { label: 'No. Peserta', value: student.nomor_peserta ?? '-', bold: true },
        { label: 'Nama Peserta', value: (student.nama || '-').toUpperCase(), bold: true },
        { label: 'NIPD / NISN', value: `${student.nipd || '-'}  /  ${student.nisn || '-'}`, bold: false },
        {
            label: 'Tempat, Tanggal Lahir',
            value: (0, validation_1.formatTempatTanggalLahir)(student.tempat_lahir, student.tanggal_lahir),
            bold: false,
        },
        { label: 'Kelas / Ruang', value: `${student.kelas}  /  ${roomDisplay}`, bold: false },
    ];
    const labelX = x + 6;
    const colonX = x + 94;
    const valX = x + 99;
    const valMaxW = x + w - valX - 5;
    const rowStep = 11.4;
    let idY = divY - 11.5;
    for (const row of idRows) {
        const fSize = 7.4;
        page.drawText(row.label, {
            x: labelX,
            y: idY,
            size: fSize,
            font: fontRegular,
            color: darkText,
        });
        page.drawText(':', {
            x: colonX,
            y: idY,
            size: fSize,
            font: row.bold ? fontBold : fontRegular,
            color: darkText,
        });
        const valFont = row.bold ? fontBold : fontRegular;
        const valStr = truncateText(row.value, valFont, fSize, valMaxW);
        page.drawText(valStr, {
            x: valX,
            y: idY,
            size: fSize,
            font: valFont,
            color: darkText,
        });
        idY -= rowStep;
    }
    // Bottom-left: Pas Foto 2 x 3 cm (20 x 30 mm = 56.69 x 85.04 pt)
    const photoW = 20 * MM; // 56.69 pt
    const photoH = 30 * MM; // 85.04 pt
    const photoX = x + 9;
    const photoY = y + 5.5;
    page.drawRectangle({
        x: photoX,
        y: photoY,
        width: photoW,
        height: photoH,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 0.9,
        borderColor,
    });
    const stuImg = await tryEmbedImage(pdfDoc, photoBytes);
    const imgAreaX = photoX + 1.5;
    const imgAreaY = photoY + 1.5;
    const imgAreaW = photoW - 3;
    const imgAreaH = photoH - 3;
    if (stuImg) {
        const dims = stuImg.scaleToFit(imgAreaW, imgAreaH);
        page.drawImage(stuImg, {
            x: imgAreaX + (imgAreaW - dims.width) / 2,
            y: imgAreaY + (imgAreaH - dims.height) / 2,
            width: dims.width,
            height: dims.height,
        });
    }
    else {
        drawDummyPortrait(page, imgAreaX, imgAreaY, imgAreaW, imgAreaH);
    }
    // Bottom-right: Pengesahan & TTD Kepala Sekolah (underlined bold nama_kepsek)
    const sigX = x + 150;
    const sigMaxW = x + w - sigX - 5;
    const sigBaseY = y + 7;
    if (ttdImg) {
        const ttdDims = ttdImg.scaleToFit(94, 34);
        page.drawImage(ttdImg, {
            x: sigX + 4,
            y: sigBaseY + 34 - ttdDims.height / 2,
            width: ttdDims.width,
            height: ttdDims.height,
        });
    }
    if (pengesahanLine) {
        page.drawText(truncateText(pengesahanLine, fontRegular, 7.3, sigMaxW), {
            x: sigX,
            y: sigBaseY + 61,
            size: 7.3,
            font: fontRegular,
            color: darkText,
        });
    }
    page.drawText('Kepala Sekolah,', {
        x: sigX,
        y: sigBaseY + 52,
        size: 7.3,
        font: fontRegular,
        color: darkText,
    });
    const kepsekName = truncateText(school.nama_kepsek || '-', fontBold, 7.5, sigMaxW);
    const kepsekNameW = fontBold.widthOfTextAtSize(kepsekName, 7.5);
    page.drawText(kepsekName, {
        x: sigX,
        y: sigBaseY + 11,
        size: 7.5,
        font: fontBold,
        color: darkText,
    });
    page.drawLine({
        start: { x: sigX, y: sigBaseY + 9.2 },
        end: { x: sigX + Math.min(sigMaxW, kepsekNameW + 4), y: sigBaseY + 9.2 },
        thickness: 0.9,
        color: darkText,
    });
    page.drawText(truncateText((0, validation_1.formatKepsekIdLabel)(school.nip_kepsek, school.nuptk_kepsek), fontRegular, 7.1, sigMaxW), {
        x: sigX,
        y: sigBaseY,
        size: 7.1,
        font: fontRegular,
        color: (0, pdf_lib_1.rgb)(0.18, 0.22, 0.28),
    });
}
function drawAsajSchedulePanel(params) {
    const { page, x, y, w, h, event, school, student, schedules, specialClassSet, fontRegular, fontBold } = params;
    const borderColor = (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14);
    const darkText = (0, pdf_lib_1.rgb)(0.04, 0.06, 0.1);
    page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 1,
        borderColor,
    });
    // Top Header Box (TAHUN AJARAN, centered bold 3 lines)
    const hdrBoxH = 33;
    const hdrBoxY = y + h - hdrBoxH;
    page.drawLine({
        start: { x, y: hdrBoxY },
        end: { x: x + w, y: hdrBoxY },
        thickness: 1,
        color: borderColor,
    });
    const fitHdr = (txt, maxSz, minSz) => {
        let sz = maxSz;
        while (sz > minSz && fontBold.widthOfTextAtSize(sanitizePdfText(txt), sz) > w - 12) {
            sz -= 0.2;
        }
        return sz;
    };
    const l1 = 'JADWAL ASESMEN SUMATIF AKHIR JENJANG';
    const sz1 = fitHdr(l1, 7.8, 6.2);
    const t1 = truncateText(l1, fontBold, sz1, w - 10);
    page.drawText(t1, {
        x: x + (w - fontBold.widthOfTextAtSize(t1, sz1)) / 2,
        y: y + h - 10,
        size: sz1,
        font: fontBold,
        color: darkText,
    });
    const l2 = school.nama_sekolah.toUpperCase();
    const sz2 = fitHdr(l2, 8.6, 6.6);
    const t2 = truncateText(l2, fontBold, sz2, w - 10);
    page.drawText(t2, {
        x: x + (w - fontBold.widthOfTextAtSize(t2, sz2)) / 2,
        y: y + h - 20,
        size: sz2,
        font: fontBold,
        color: darkText,
    });
    const l3 = `TAHUN AJARAN ${event.tahun_ajaran}`;
    const sz3 = fitHdr(l3, 7.6, 6.0);
    const t3 = truncateText(l3, fontBold, sz3, w - 10);
    page.drawText(t3, {
        x: x + (w - fontBold.widthOfTextAtSize(t3, sz3)) / 2,
        y: y + h - 29.5,
        size: sz3,
        font: fontBold,
        color: darkText,
    });
    // Column Header Row: No | Hari/Tanggal | Jam | Waktu | Mata Uji
    const tblHdrH = 13;
    const tblHdrY = hdrBoxY - tblHdrH;
    const wNo = 18;
    const wHari = 66;
    const wJam = 21;
    const wWaktu = 54;
    const wMapel = w - wNo - wHari - wJam - wWaktu;
    const cols = [
        { label: 'No', w: wNo },
        { label: 'Hari/Tanggal', w: wHari },
        { label: 'Jam', w: wJam },
        { label: 'Waktu', w: wWaktu },
        { label: 'Mata Uji', w: wMapel },
    ];
    let cx = x;
    for (const c of cols) {
        page.drawRectangle({
            x: cx,
            y: tblHdrY,
            width: c.w,
            height: tblHdrH,
            borderWidth: 0.7,
            borderColor,
        });
        const txt = truncateText(c.label, fontBold, 7.5, c.w - 3);
        const tw = fontBold.widthOfTextAtSize(txt, 7.5);
        page.drawText(txt, {
            x: cx + (c.w - tw) / 2,
            y: tblHdrY + (tblHdrH - 7.5) / 2 + 1.4,
            size: 7.5,
            font: fontBold,
            color: darkText,
        });
        cx += c.w;
    }
    const levelSchedules = schedules
        .filter((s) => (0, validation_1.doesTargetApplyToStudent)(s.target_grup, s.target_kelas, s.tingkat, student, specialClassSet))
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.jam_ke - b.jam_ke);
    const availH = tblHdrY - y;
    if (levelSchedules.length === 0) {
        page.drawText('Jadwal ujian belum diatur.', {
            x: x + 8,
            y: tblHdrY - 16,
            size: 7.5,
            font: fontRegular,
            color: (0, pdf_lib_1.rgb)(0.45, 0.45, 0.5),
        });
        return;
    }
    const maxFitRows = Math.max(1, Math.floor(availH / 10.5));
    const visible = levelSchedules.slice(0, maxFitRows);
    const rowH = Math.min(20, availH / visible.length);
    const cellFontSize = rowH < 12.5 ? 6.6 : 7.2;
    const groups = [];
    for (const sc of visible) {
        const hariUpper = sanitizePdfText(sc.hari).trim().toUpperCase();
        const tanggal = (sc.tanggal ?? '').trim();
        const prev = groups[groups.length - 1];
        if (prev && prev.hariUpper === hariUpper && prev.tanggal === tanggal) {
            prev.rows.push(sc);
        }
        else {
            groups.push({ hariUpper, tanggal, rows: [sc] });
        }
    }
    let curY = tblHdrY;
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const grp = groups[gIdx];
        const groupH = grp.rows.length * rowH;
        const groupBottomY = curY - groupH;
        // Col 0: No (rowspan)
        page.drawRectangle({
            x,
            y: groupBottomY,
            width: wNo,
            height: groupH,
            borderWidth: 0.55,
            borderColor,
        });
        const noStr = String(gIdx + 1);
        page.drawText(noStr, {
            x: x + (wNo - fontRegular.widthOfTextAtSize(noStr, cellFontSize)) / 2,
            y: groupBottomY + (groupH - cellFontSize) / 2 + 1.3,
            size: cellFontSize,
            font: fontRegular,
            color: darkText,
        });
        // Col 1: Hari/Tanggal (rowspan)
        const hariX = x + wNo;
        page.drawRectangle({
            x: hariX,
            y: groupBottomY,
            width: wHari,
            height: groupH,
            borderWidth: 0.55,
            borderColor,
        });
        const line1 = truncateText(`${grp.hariUpper},`, fontBold, cellFontSize, wHari - 4);
        const line2 = grp.tanggal ? truncateText(formatTanggalIndoLong(grp.tanggal), fontRegular, cellFontSize - 0.3, wHari - 4) : '';
        if (!line2) {
            page.drawText(line1, {
                x: hariX + (wHari - fontBold.widthOfTextAtSize(line1, cellFontSize)) / 2,
                y: groupBottomY + (groupH - cellFontSize) / 2 + 1.3,
                size: cellFontSize,
                font: fontBold,
                color: darkText,
            });
        }
        else {
            const gapLn = cellFontSize + 1.6;
            const topLnY = groupBottomY + groupH / 2 + 0.8;
            page.drawText(line1, {
                x: hariX + (wHari - fontBold.widthOfTextAtSize(line1, cellFontSize)) / 2,
                y: topLnY,
                size: cellFontSize,
                font: fontBold,
                color: darkText,
            });
            page.drawText(line2, {
                x: hariX + (wHari - fontRegular.widthOfTextAtSize(line2, cellFontSize - 0.3)) / 2,
                y: topLnY - gapLn,
                size: cellFontSize - 0.3,
                font: fontRegular,
                color: darkText,
            });
        }
        // Individual session rows
        let rTop = curY;
        for (const sc of grp.rows) {
            const rBottom = rTop - rowH;
            const rightCells = [
                { text: String(sc.jam_ke), w: wJam, centered: true },
                { text: `${sc.waktu_mulai}-${sc.waktu_selesai}`, w: wWaktu, centered: true },
                { text: (sc.mata_ujian || '').toUpperCase(), w: wMapel, centered: false },
            ];
            let rx = x + wNo + wHari;
            for (const rc of rightCells) {
                page.drawRectangle({
                    x: rx,
                    y: rBottom,
                    width: rc.w,
                    height: rowH,
                    borderWidth: 0.55,
                    borderColor,
                });
                const fitted = truncateText(rc.text, fontRegular, cellFontSize, rc.w - 4);
                const tw = fontRegular.widthOfTextAtSize(fitted, cellFontSize);
                page.drawText(fitted, {
                    x: rc.centered ? rx + (rc.w - tw) / 2 : rx + 3,
                    y: rBottom + (rowH - cellFontSize) / 2 + 1.3,
                    size: cellFontSize,
                    font: fontRegular,
                    color: darkText,
                });
                rx += rc.w;
            }
            rTop = rBottom;
        }
        curY = groupBottomY;
    }
}
/**
 * MODUL 10: Kartu Peserta
 * - Non-ASAJ: A6 Portrait (105x148 mm), 4 kartu per lembar A4 (2x2 grid)
 * - ASAJ: Lipat 2 sisi 10x7 cm (kiri: identitas + Pas Foto 2x3 cm + TTD; kanan: Jadwal), 4 kartu per lembar A4 Portrait
 */
async function generateKartuPesertaPdf(params) {
    const { event, school, items, schedules, specialClasses, assets } = params;
    const specialClassSet = new Set(specialClasses ?? []);
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const logoKiriImg = await tryEmbedImage(pdfDoc, assets?.logoKiriBytes);
    const kopUtuhImg = school.kop_mode === 'utuh' ? await tryEmbedImage(pdfDoc, assets?.kopUtuhBytes) : null;
    const ttdImg = await tryEmbedImage(pdfDoc, assets?.ttdBytes);
    const lokasiPengesahan = sanitizePdfText(school.lokasi_pengesahan || '').trim();
    const tglPengesahan = school.tanggal_pengesahan ? formatTanggalIndoLong(school.tanggal_pengesahan) : '';
    const pengesahanLine = [lokasiPengesahan, tglPengesahan].filter(Boolean).join(', ');
    if (event.jenis === 'ASAJ') {
        const panelW = 100 * MM; // 10 cm
        const panelH = 70 * MM; // 7 cm
        const foldGap = 4 * MM;
        const rowGap = 3 * MM;
        const totalW = panelW * 2 + foldGap; // 204 mm
        const startX = (A4_WIDTH - totalW) / 2; // 3 mm
        const topMargin = (A4_HEIGHT - (panelH * 4 + rowGap * 3)) / 2; // 4 mm
        for (let i = 0; i < items.length; i += 4) {
            const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            // Fold center dashed vertical line
            const foldX = startX + panelW + foldGap / 2;
            page.drawLine({
                start: { x: foldX, y: 8 },
                end: { x: foldX, y: A4_HEIGHT - 8 },
                thickness: 0.35,
                dashArray: [3, 3],
                color: (0, pdf_lib_1.rgb)(0.7, 0.72, 0.78),
            });
            for (let slot = 0; slot < 4 && i + slot < items.length; slot++) {
                const { student, roomName, photoBytes } = items[i + slot];
                const cardBottomY = A4_HEIGHT - topMargin - (slot + 1) * panelH - slot * rowGap;
                if (slot > 0) {
                    const cutY = cardBottomY + panelH + rowGap / 2;
                    page.drawLine({
                        start: { x: 8, y: cutY },
                        end: { x: A4_WIDTH - 8, y: cutY },
                        thickness: 0.35,
                        dashArray: [3, 3],
                        color: (0, pdf_lib_1.rgb)(0.7, 0.72, 0.78),
                    });
                }
                await drawAsajFrontCardPanel({
                    pdfDoc,
                    page,
                    x: startX,
                    y: cardBottomY,
                    w: panelW,
                    h: panelH,
                    event,
                    school,
                    student,
                    roomName,
                    photoBytes,
                    fontRegular,
                    fontBold,
                    logoKiriImg,
                    logoImg,
                    ttdImg,
                    pengesahanLine,
                });
                drawAsajSchedulePanel({
                    page,
                    x: startX + panelW + foldGap,
                    y: cardBottomY,
                    w: panelW,
                    h: panelH,
                    event,
                    school,
                    student,
                    schedules,
                    specialClassSet,
                    fontRegular,
                    fontBold,
                });
            }
        }
        return pdfDoc.save();
    }
    const cardW = A4_WIDTH / 2; // 105 mm = 297.64 pt
    const cardH = A4_HEIGHT / 2; // 148.5 mm = 420.94 pt
    const drawCropMarks = (page) => {
        const c = (0, pdf_lib_1.rgb)(0.55, 0.55, 0.55);
        const len = 8;
        page.drawLine({ start: { x: cardW, y: 0 }, end: { x: cardW, y: len }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW, y: A4_HEIGHT - len }, end: { x: cardW, y: A4_HEIGHT }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW, y: cardH - len }, end: { x: cardW, y: cardH + len }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: 0, y: cardH }, end: { x: len, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: A4_WIDTH - len, y: cardH }, end: { x: A4_WIDTH, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW - len, y: cardH }, end: { x: cardW + len, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({
            start: { x: cardW, y: 8 },
            end: { x: cardW, y: A4_HEIGHT - 8 },
            thickness: 0.3,
            dashArray: [3, 3],
            color: (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75),
        });
        page.drawLine({
            start: { x: 8, y: cardH },
            end: { x: A4_WIDTH - 8, y: cardH },
            thickness: 0.3,
            dashArray: [3, 3],
            color: (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75),
        });
    };
    const baseFontSize = 8;
    const schedRowH = 5 * MM; // 0.5 cm = 14.1732 pt
    const isAsaj = false;
    for (let i = 0; i < items.length; i += 4) {
        const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
        drawCropMarks(page);
        for (let slot = 0; slot < 4 && i + slot < items.length; slot++) {
            const { student, roomName, photoBytes } = items[i + slot];
            const col = slot % 2;
            const row = Math.floor(slot / 2);
            const originX = col * cardW;
            const originY = row === 0 ? cardH : 0;
            const pad = 4;
            const boxX = originX + pad;
            const boxY = originY + pad;
            const boxW = cardW - pad * 2; // 289.64 pt
            const boxH = cardH - pad * 2; // 412.94 pt
            // Outer border of A6 card
            page.drawRectangle({
                x: boxX,
                y: boxY,
                width: boxW,
                height: boxH,
                borderWidth: 1,
                borderColor: (0, pdf_lib_1.rgb)(0.15, 0.22, 0.35),
            });
            // Header Kop Sekolah (Kop Utuh rata kiri proporsional)
            let cursorY = boxY + boxH - 11;
            if (kopUtuhImg) {
                const kopDims = kopUtuhImg.scaleToFit(boxW - 6, 18 * MM);
                const kopX = boxX + 3;
                const kopTop = boxY + boxH - 3;
                page.drawImage(kopUtuhImg, {
                    x: kopX,
                    y: kopTop - kopDims.height,
                    width: kopDims.width,
                    height: kopDims.height,
                });
                cursorY = kopTop - kopDims.height - 3;
            }
            else {
                const kopLeft = boxX + 6;
                if (logoImg) {
                    const logoDims = logoImg.scaleToFit(28, 28);
                    page.drawImage(logoImg, {
                        x: kopLeft,
                        y: cursorY - logoDims.height + 6,
                        width: logoDims.width,
                        height: logoDims.height,
                    });
                }
                const textCenterX = boxX + (logoImg ? 36 : 6) + (boxW - (logoImg ? 42 : 12)) / 2;
                const schoolMaxW = boxW - (logoImg ? 44 : 14);
                const schoolName = truncateText(school.nama_sekolah.toUpperCase(), fontBold, 9, schoolMaxW);
                const schoolW = fontBold.widthOfTextAtSize(schoolName, 9);
                page.drawText(schoolName, {
                    x: textCenterX - schoolW / 2,
                    y: cursorY,
                    size: 9,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.08, 0.14, 0.28),
                });
                cursorY -= 9.5;
                const addr = truncateText(school.alamat, fontRegular, baseFontSize, schoolMaxW);
                const addrW = fontRegular.widthOfTextAtSize(addr, baseFontSize);
                page.drawText(addr, {
                    x: textCenterX - addrW / 2,
                    y: cursorY,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.3, 0.35, 0.42),
                });
                cursorY -= 9.5;
                const npsnTxt = sanitizePdfText(`NPSN: ${school.npsn}`);
                const npsnW = fontRegular.widthOfTextAtSize(npsnTxt, baseFontSize);
                page.drawText(npsnTxt, {
                    x: textCenterX - npsnW / 2,
                    y: cursorY,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.3, 0.35, 0.42),
                });
                cursorY -= 4.5;
                page.drawLine({
                    start: { x: boxX + 4, y: cursorY },
                    end: { x: boxX + boxW - 4, y: cursorY },
                    thickness: 1.1,
                    color: (0, pdf_lib_1.rgb)(0.12, 0.2, 0.38),
                });
            }
            // Title Banner (3 lines centered)
            cursorY -= 8.5;
            const titleLines = [
                { text: isAsaj ? 'KARTU PESERTA UJIAN (ASAJ)' : 'KARTU TANDA PESERTA', size: 8.5 },
                { text: event.nama.toUpperCase(), size: 8 },
                { text: `TAHUN AJARAN ${event.tahun_ajaran}`, size: 8 },
            ];
            for (const tl of titleLines) {
                const fitted = truncateText(tl.text, fontBold, tl.size, boxW - 10);
                const tw = fontBold.widthOfTextAtSize(fitted, tl.size);
                page.drawText(fitted, {
                    x: boxX + (boxW - tw) / 2,
                    y: cursorY,
                    size: tl.size,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.05, 0.08, 0.14),
                });
                cursorY -= 9.2;
            }
            // Student Identity Boxed Table (taller rows; ASAJ includes 3x4 Pas Foto box on the left)
            cursorY += 4;
            const tblX = boxX + 4;
            const tblW = boxW - 8; // 281.64 pt
            const idRowH = 13.5;
            const borderColor = (0, pdf_lib_1.rgb)(0.25, 0.3, 0.38);
            const badge = extractRoomBadgeCode(roomName);
            const isAssigned = roomName && roomName !== 'Belum Diatur';
            const roomDisplay = isAssigned
                ? badge.isNumeric
                    ? badge.code
                    : (0, validation_1.formatRoomNameTwoDigits)(roomName)
                : 'Belum Diatur';
            const idRows = [
                ['NOMOR PESERTA', student.nomor_peserta ?? '-'],
                ['NAMA SISWA', (student.nama || '-').toUpperCase()],
                ['KELAS / RUANG', `${student.kelas} / ${roomDisplay}`],
                ['NIS / NISN', `${student.nipd || '-'} / ${student.nisn || '-'}`],
            ];
            const photoW = isAsaj ? 42 : 0;
            const photoGap = isAsaj ? 5 : 0;
            const photoH = idRowH * idRows.length; // 54 pt (~3:4 aspect ratio)
            if (isAsaj) {
                const photoBottomY = cursorY - photoH;
                page.drawRectangle({
                    x: tblX,
                    y: photoBottomY,
                    width: photoW,
                    height: photoH,
                    color: (0, pdf_lib_1.rgb)(0.98, 0.99, 1),
                    borderWidth: 0.65,
                    borderColor,
                });
                const stuImg = await tryEmbedImage(pdfDoc, photoBytes);
                if (stuImg) {
                    const padImg = 1.5;
                    const dims = stuImg.scaleToFit(photoW - padImg * 2, photoH - padImg * 2);
                    page.drawImage(stuImg, {
                        x: tblX + (photoW - dims.width) / 2,
                        y: photoBottomY + (photoH - dims.height) / 2,
                        width: dims.width,
                        height: dims.height,
                    });
                }
                else {
                    drawDummyPortrait(page, tblX + 1.5, photoBottomY + 1.5, photoW - 3, photoH - 3);
                }
            }
            const idTblX = tblX + photoW + photoGap;
            const idTblW = tblW - photoW - photoGap;
            const idLabelW = isAsaj ? 68 : 78;
            const idValW = idTblW - idLabelW;
            for (let r = 0; r < idRows.length; r++) {
                const [label, val] = idRows[r];
                const ry = cursorY - idRowH;
                page.drawRectangle({
                    x: idTblX,
                    y: ry,
                    width: idLabelW,
                    height: idRowH,
                    ...(isAsaj ? { color: (0, pdf_lib_1.rgb)(0.96, 0.97, 0.99) } : {}),
                    borderWidth: 0.55,
                    borderColor,
                });
                page.drawRectangle({
                    x: idTblX + idLabelW,
                    y: ry,
                    width: idValW,
                    height: idRowH,
                    borderWidth: 0.55,
                    borderColor,
                });
                page.drawText(truncateText(label, fontRegular, baseFontSize, idLabelW - 5), {
                    x: idTblX + 3,
                    y: ry + (idRowH - baseFontSize) / 2 + 1.4,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.12, 0.16, 0.24),
                });
                page.drawText(truncateText(val, fontBold, baseFontSize, idValW - 6), {
                    x: idTblX + idLabelW + 4,
                    y: ry + (idRowH - baseFontSize) / 2 + 1.4,
                    size: baseFontSize,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.04, 0.06, 0.12),
                });
                cursorY = ry;
            }
            // Section label: JADWAL <JENIS>
            cursorY -= 10;
            page.drawText(truncateText(`JADWAL ${event.jenis.toUpperCase()}`, fontBold, 8.5, tblW), {
                x: tblX,
                y: cursorY,
                size: 8.5,
                font: fontBold,
                color: (0, pdf_lib_1.rgb)(0.05, 0.08, 0.14),
            });
            // Schedule Table filtered by student's tingkat & class applicability
            cursorY -= 3;
            const levelSchedules = schedules
                .filter((s) => (0, validation_1.doesTargetApplyToStudent)(s.target_grup, s.target_kelas, s.tingkat, student, specialClassSet))
                .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.jam_ke - b.jam_ke);
            const wNo = 18;
            const wHariTgl = 46;
            const wJam = 22;
            const wWaktu = 50;
            const wParaf = 44;
            const wMapel = tblW - wNo - wHariTgl - wJam - wWaktu - wParaf; // 101.64 pt
            const cols = [
                { lines: ['NO.'], w: wNo },
                { lines: ['HARI /', 'TANGGAL'], w: wHariTgl },
                { lines: ['JAM'], w: wJam },
                { lines: ['WAKTU'], w: wWaktu },
                { lines: ['MATA PELAJARAN'], w: wMapel },
                { lines: ['PARAF', 'PENGAWAS'], w: wParaf },
            ];
            const headerH = 6.8 * MM; // ~19.28 pt taller header row for crisp uppercase wrapping
            const headerBottomY = cursorY - headerH;
            let cx = tblX;
            for (const c of cols) {
                page.drawRectangle({
                    x: cx,
                    y: headerBottomY,
                    width: c.w,
                    height: headerH,
                    color: isAsaj ? (0, pdf_lib_1.rgb)(0.91, 0.94, 0.98) : (0, pdf_lib_1.rgb)(0.95, 0.97, 0.99),
                    borderWidth: 0.65,
                    borderColor,
                });
                if (c.lines.length === 1) {
                    const hdrSize = 7.6;
                    const hdrTxt = truncateText(c.lines[0], fontBold, hdrSize, c.w - 3);
                    const tw = fontBold.widthOfTextAtSize(hdrTxt, hdrSize);
                    page.drawText(hdrTxt, {
                        x: cx + (c.w - tw) / 2,
                        y: headerBottomY + (headerH - hdrSize) / 2 + 1.4,
                        size: hdrSize,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.08, 0.14),
                    });
                }
                else {
                    const wrapHdrSize = 7;
                    const l1 = truncateText(c.lines[0], fontBold, wrapHdrSize, c.w - 3);
                    const l2 = truncateText(c.lines[1], fontBold, wrapHdrSize, c.w - 3);
                    const w1 = fontBold.widthOfTextAtSize(l1, wrapHdrSize);
                    const w2 = fontBold.widthOfTextAtSize(l2, wrapHdrSize);
                    page.drawText(l1, {
                        x: cx + (c.w - w1) / 2,
                        y: headerBottomY + headerH - 8.2,
                        size: wrapHdrSize,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.08, 0.14),
                    });
                    page.drawText(l2, {
                        x: cx + (c.w - w2) / 2,
                        y: headerBottomY + 2.8,
                        size: wrapHdrSize,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.08, 0.14),
                    });
                }
                cx += c.w;
            }
            cursorY = headerBottomY;
            // Reserve bottom signature area cleanly
            const sigReservedTopY = boxY + (pengesahanLine ? 56 : 46);
            const maxFitRows = Math.max(1, Math.floor((cursorY - sigReservedTopY) / schedRowH));
            const visibleSchedules = levelSchedules.slice(0, maxFitRows);
            // Group consecutive rows with same Hari & Tanggal for No. & Hari/Tanggal rowspan
            const groups = [];
            for (const sc of visibleSchedules) {
                const hariUpper = sanitizePdfText(sc.hari).trim().toUpperCase();
                const tanggal = (sc.tanggal ?? '').trim();
                const prev = groups[groups.length - 1];
                if (prev && prev.hariUpper === hariUpper && prev.tanggal === tanggal) {
                    prev.rows.push(sc);
                }
                else {
                    groups.push({ hariUpper, tanggal, rows: [sc] });
                }
            }
            let globalRowIdx = 0;
            for (let gIdx = 0; gIdx < groups.length; gIdx++) {
                const grp = groups[gIdx];
                const spanCount = grp.rows.length;
                const groupH = spanCount * schedRowH;
                const groupBottomY = cursorY - groupH;
                // Col 0: No. (merged vertically per day)
                page.drawRectangle({
                    x: tblX,
                    y: groupBottomY,
                    width: wNo,
                    height: groupH,
                    borderWidth: 0.45,
                    borderColor,
                });
                const noStr = String(gIdx + 1);
                const noW = fontRegular.widthOfTextAtSize(noStr, baseFontSize);
                page.drawText(noStr, {
                    x: tblX + (wNo - noW) / 2,
                    y: groupBottomY + (groupH - baseFontSize) / 2 + 1.4,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                });
                // Col 1: Hari / Tanggal (merged vertically per day, centered wrapped)
                const hariX = tblX + wNo;
                page.drawRectangle({
                    x: hariX,
                    y: groupBottomY,
                    width: wHariTgl,
                    height: groupH,
                    borderWidth: 0.45,
                    borderColor,
                });
                const lineHari = truncateText(`${grp.hariUpper},`, fontBold, baseFontSize, wHariTgl - 4);
                const dateParts = grp.tanggal ? formatTanggalIndoPartsShort3(grp.tanggal) : { dayMonth: '', year: '', full: '' };
                if (!dateParts.full) {
                    const hw = fontBold.widthOfTextAtSize(lineHari, baseFontSize);
                    page.drawText(lineHari, {
                        x: hariX + (wHariTgl - hw) / 2,
                        y: groupBottomY + (groupH - baseFontSize) / 2 + 1.4,
                        size: baseFontSize,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                    });
                }
                else if (groupH < 25) {
                    // Single-row 0.5 cm cell: 2 crisp centered lines
                    const l1 = lineHari;
                    const l2 = truncateText(dateParts.full, fontRegular, 7.2, wHariTgl - 3);
                    const w1 = fontBold.widthOfTextAtSize(l1, 7.5);
                    const w2 = fontRegular.widthOfTextAtSize(l2, 7.2);
                    page.drawText(l1, {
                        x: hariX + (wHariTgl - w1) / 2,
                        y: groupBottomY + 7.9,
                        size: 7.5,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                    });
                    page.drawText(l2, {
                        x: hariX + (wHariTgl - w2) / 2,
                        y: groupBottomY + 1.4,
                        size: 7.2,
                        font: fontRegular,
                        color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                    });
                }
                else {
                    // Multi-row spanned cell: 3 centered lines (HARI, / DD Mmm / YYYY)
                    const lines3 = [
                        { text: lineHari, font: fontBold },
                        { text: truncateText(dateParts.dayMonth, fontRegular, baseFontSize, wHariTgl - 4), font: fontRegular },
                        ...(dateParts.year ? [{ text: dateParts.year, font: fontRegular }] : []),
                    ];
                    const stepY = 9.2;
                    const blockH = (lines3.length - 1) * stepY + baseFontSize;
                    const topLineY = groupBottomY + (groupH + blockH) / 2 - baseFontSize + 1.2;
                    lines3.forEach((ln, li) => {
                        const tw = ln.font.widthOfTextAtSize(ln.text, baseFontSize);
                        page.drawText(ln.text, {
                            x: hariX + (wHariTgl - tw) / 2,
                            y: topLineY - li * stepY,
                            size: baseFontSize,
                            font: ln.font,
                            color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                        });
                    });
                }
                // Draw individual 0.5 cm rows for Jam, Waktu, Mata Pelajaran, Paraf Pengawas
                let rowTopY = cursorY;
                for (const sc of grp.rows) {
                    const rowY = rowTopY - schedRowH;
                    const rightCells = [
                        { text: String(sc.jam_ke), w: wJam, centered: true },
                        { text: `${sc.waktu_mulai}-${sc.waktu_selesai}`, w: wWaktu, centered: true },
                        { text: (sc.mata_ujian || '').toUpperCase(), w: wMapel, centered: false },
                        { text: '', w: wParaf, centered: true },
                    ];
                    let rx = tblX + wNo + wHariTgl;
                    for (const rc of rightCells) {
                        page.drawRectangle({
                            x: rx,
                            y: rowY,
                            width: rc.w,
                            height: schedRowH,
                            borderWidth: 0.45,
                            borderColor,
                        });
                        if (rc.text) {
                            const fitted = truncateText(rc.text, fontRegular, baseFontSize, rc.w - 4);
                            const tw = fontRegular.widthOfTextAtSize(fitted, baseFontSize);
                            page.drawText(fitted, {
                                x: rc.centered ? rx + (rc.w - tw) / 2 : rx + 3,
                                y: rowY + (schedRowH - baseFontSize) / 2 + 1.4,
                                size: baseFontSize,
                                font: fontRegular,
                                color: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.16),
                            });
                        }
                        rx += rc.w;
                    }
                    rowTopY = rowY;
                    globalRowIdx++;
                }
                cursorY = groupBottomY;
            }
            if (levelSchedules.length === 0) {
                page.drawText('Jadwal ujian belum diatur.', {
                    x: tblX + 4,
                    y: cursorY - 12,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.45, 0.45, 0.5),
                });
            }
            // Signature area right below schedule table (wider column so city + date fits cleanly)
            const sigX = boxX + boxW - 144;
            const sigMaxW = 138;
            const sigBlockH = pengesahanLine ? 58 : 48;
            const sigBottomY = Math.max(boxY + 4, cursorY - sigBlockH);
            if (ttdImg) {
                const ttdDims = ttdImg.scaleToFit(104, 38);
                page.drawImage(ttdImg, {
                    x: sigX + 4,
                    y: sigBottomY + 23 - ttdDims.height / 2,
                    width: ttdDims.width,
                    height: ttdDims.height,
                });
            }
            if (pengesahanLine) {
                page.drawText(truncateText(pengesahanLine, fontRegular, baseFontSize, sigMaxW), {
                    x: sigX,
                    y: sigBottomY + 46,
                    size: baseFontSize,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.12, 0.16, 0.24),
                });
            }
            page.drawText('Kepala Sekolah,', {
                x: sigX,
                y: sigBottomY + 37,
                size: baseFontSize,
                font: fontRegular,
                color: (0, pdf_lib_1.rgb)(0.14, 0.18, 0.26),
            });
            page.drawText(truncateText(school.nama_kepsek, fontBold, baseFontSize, sigMaxW), {
                x: sigX,
                y: sigBottomY + 9,
                size: baseFontSize,
                font: fontBold,
                color: (0, pdf_lib_1.rgb)(0.06, 0.1, 0.18),
            });
            page.drawText(truncateText((0, validation_1.formatKepsekIdLabel)(school.nip_kepsek, school.nuptk_kepsek), fontRegular, baseFontSize, sigMaxW), {
                x: sigX,
                y: sigBottomY,
                size: baseFontSize,
                font: fontRegular,
                color: (0, pdf_lib_1.rgb)(0.24, 0.28, 0.36),
            });
        }
    }
    return pdfDoc.save();
}
function formatNomorPesertaSpaced(raw) {
    const clean = sanitizePdfText(raw ?? '').trim();
    if (!clean)
        return '-';
    if (!clean.includes('-'))
        return clean;
    return clean
        .split('-')
        .map((part) => part
        .trim()
        .split('')
        .join(' '))
        .join('  -  ');
}
function formatKelasDisplay(kelas) {
    const clean = sanitizePdfText(kelas).trim().toUpperCase();
    const match = clean.match(/^([789])\s*([A-Z0-9]+)$/);
    if (match)
        return `${match[1]} ${match[2]}`;
    return clean || '-';
}
/**
 * MODUL BARU: Kartu Tanda Peserta Ujian Sekolah Praktik (A6 Portrait, 4 kartu per lembar A4 2x2)
 * Sesuai template resmi:
 * - Kop Sekolah
 * - Judul: KARTU TANDA PESERTA / UJIAN SEKOLAH PRAKTIK / TAHUN AJARAN <tahunAjaran>
 * - Identitas 4 baris: NOMOR PESERTA, NAMA SISWA, KELAS, NIS / NISN
 * - Subjudul: JADWAL US PRAKTIK
 * - Tabel 4 kolom: No. | Hari / Tanggal Pelaksanaan (KOSONG) | Mata Pelajaran | Paraf Penguji (KOSONG)
 * - Pengesahan Kepala Sekolah di kanan bawah dengan garis bawah nama
 */
async function generateKartuPraktikPdf(params) {
    const { tahunAjaran, lokasiPengesahan, tanggalPengesahan, school, students, subjects, subjectItems, assets, } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const kopUtuhImg = school.kop_mode === 'utuh' ? await tryEmbedImage(pdfDoc, assets?.kopUtuhBytes) : null;
    const ttdImg = await tryEmbedImage(pdfDoc, assets?.ttdBytes);
    const cleanLokasi = sanitizePdfText(lokasiPengesahan || school.lokasi_pengesahan || '').trim();
    const cleanTgl = tanggalPengesahan ? formatTanggalIndoLong(tanggalPengesahan) : '';
    const pengesahanLine = [cleanLokasi, cleanTgl].filter(Boolean).join(', ');
    const cleanTahun = sanitizePdfText(tahunAjaran || '').trim().replace(/\//g, ' - ') || '2025 - 2026';
    const normalizedSubjectItems = (0, validation_1.normalizePraktikSubjectItems)(subjectItems && subjectItems.length > 0 ? subjectItems : subjects).map((item) => ({
        nama: sanitizePdfText(item.nama).trim(),
        target: item.target,
    })).filter((item) => Boolean(item.nama));
    const cardW = A4_WIDTH / 2; // 105 mm = 297.64 pt
    const cardH = A4_HEIGHT / 2; // 148.5 mm = 420.94 pt
    const drawCropMarks = (page) => {
        const c = (0, pdf_lib_1.rgb)(0.55, 0.55, 0.55);
        const len = 8;
        page.drawLine({ start: { x: cardW, y: 0 }, end: { x: cardW, y: len }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW, y: A4_HEIGHT - len }, end: { x: cardW, y: A4_HEIGHT }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW, y: cardH - len }, end: { x: cardW, y: cardH + len }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: 0, y: cardH }, end: { x: len, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: A4_WIDTH - len, y: cardH }, end: { x: A4_WIDTH, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({ start: { x: cardW - len, y: cardH }, end: { x: cardW + len, y: cardH }, thickness: 0.5, color: c });
        page.drawLine({
            start: { x: cardW, y: 8 },
            end: { x: cardW, y: A4_HEIGHT - 8 },
            thickness: 0.3,
            dashArray: [3, 3],
            color: (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75),
        });
        page.drawLine({
            start: { x: 8, y: cardH },
            end: { x: A4_WIDTH - 8, y: cardH },
            thickness: 0.3,
            dashArray: [3, 3],
            color: (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75),
        });
    };
    const borderColor = (0, pdf_lib_1.rgb)(0.18, 0.22, 0.28);
    const textDark = (0, pdf_lib_1.rgb)(0.04, 0.06, 0.12);
    const baseFontSize = 8;
    for (let i = 0; i < students.length; i += 4) {
        const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
        drawCropMarks(page);
        for (let slot = 0; slot < 4 && i + slot < students.length; slot++) {
            const student = students[i + slot];
            const col = slot % 2;
            const row = Math.floor(slot / 2);
            const originX = col * cardW;
            const originY = row === 0 ? cardH : 0;
            const pad = 4;
            const boxX = originX + pad;
            const boxY = originY + pad;
            const boxW = cardW - pad * 2; // 289.64 pt
            const boxH = cardH - pad * 2; // 412.94 pt
            // Subtle card border along A6 bounds
            page.drawRectangle({
                x: boxX,
                y: boxY,
                width: boxW,
                height: boxH,
                borderWidth: 0.65,
                borderColor: (0, pdf_lib_1.rgb)(0.72, 0.76, 0.82),
            });
            // Header Kop Sekolah
            let cursorY = boxY + boxH - 11;
            if (kopUtuhImg) {
                const kopDims = kopUtuhImg.scaleToFit(boxW - 10, 18 * MM);
                const kopTop = boxY + boxH - 4;
                page.drawImage(kopUtuhImg, {
                    x: boxX + (boxW - kopDims.width) / 2,
                    y: kopTop - kopDims.height,
                    width: kopDims.width,
                    height: kopDims.height,
                });
                cursorY = kopTop - kopDims.height - 2;
            }
            else {
                const kopLeft = boxX + 8;
                if (logoImg) {
                    const logoDims = logoImg.scaleToFit(28, 28);
                    page.drawImage(logoImg, {
                        x: kopLeft,
                        y: cursorY - logoDims.height + 6,
                        width: logoDims.width,
                        height: logoDims.height,
                    });
                }
                const textCenterX = boxX + (logoImg ? 38 : 8) + (boxW - (logoImg ? 46 : 16)) / 2;
                const schoolMaxW = boxW - (logoImg ? 48 : 18);
                const schoolName = truncateText(school.nama_sekolah.toUpperCase(), fontBold, 9.5, schoolMaxW);
                const schoolW = fontBold.widthOfTextAtSize(schoolName, 9.5);
                page.drawText(schoolName, {
                    x: textCenterX - schoolW / 2,
                    y: cursorY,
                    size: 9.5,
                    font: fontBold,
                    color: textDark,
                });
                cursorY -= 9.5;
                const addr = truncateText(school.alamat, fontRegular, 7.2, schoolMaxW);
                const addrW = fontRegular.widthOfTextAtSize(addr, 7.2);
                page.drawText(addr, {
                    x: textCenterX - addrW / 2,
                    y: cursorY,
                    size: 7.2,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.25, 0.28, 0.34),
                });
                cursorY -= 9;
                const npsnTxt = sanitizePdfText(`NPSN: ${school.npsn}`);
                const npsnW = fontRegular.widthOfTextAtSize(npsnTxt, 7.2);
                page.drawText(npsnTxt, {
                    x: textCenterX - npsnW / 2,
                    y: cursorY,
                    size: 7.2,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.25, 0.28, 0.34),
                });
                cursorY -= 4.5;
                page.drawLine({
                    start: { x: boxX + 6, y: cursorY },
                    end: { x: boxX + boxW - 6, y: cursorY },
                    thickness: 1.1,
                    color: textDark,
                });
            }
            // Title Banner (3 centered bold lines)
            cursorY -= 9.5;
            const titleLines = [
                { text: 'KARTU TANDA PESERTA', size: 9 },
                { text: 'UJIAN SEKOLAH PRAKTIK', size: 9 },
                { text: `TAHUN AJARAN ${cleanTahun}`, size: 9 },
            ];
            for (const tl of titleLines) {
                const fitted = truncateText(tl.text, fontBold, tl.size, boxW - 14);
                const tw = fontBold.widthOfTextAtSize(fitted, tl.size);
                page.drawText(fitted, {
                    x: boxX + (boxW - tw) / 2,
                    y: cursorY,
                    size: tl.size,
                    font: fontBold,
                    color: textDark,
                });
                cursorY -= 10.2;
            }
            // 4-Row Identity Table
            cursorY += 5;
            const tblX = boxX + 10;
            const tblW = boxW - 20; // 269.64 pt
            const idRowH = 13.5;
            const idLabelW = 78;
            const idValW = tblW - idLabelW;
            const idRows = [
                ['NOMOR PESERTA', formatNomorPesertaSpaced(student.nomor_peserta)],
                ['NAMA SISWA', sanitizePdfText(student.nama || '-').toUpperCase()],
                ['KELAS', formatKelasDisplay(student.kelas)],
                ['NIS / NISN', `${student.nipd || '-'} / ${student.nisn || '-'}`],
            ];
            for (const [label, val] of idRows) {
                const ry = cursorY - idRowH;
                page.drawRectangle({
                    x: tblX,
                    y: ry,
                    width: idLabelW,
                    height: idRowH,
                    borderWidth: 0.55,
                    borderColor,
                });
                page.drawRectangle({
                    x: tblX + idLabelW,
                    y: ry,
                    width: idValW,
                    height: idRowH,
                    borderWidth: 0.55,
                    borderColor,
                });
                page.drawText(truncateText(label, fontRegular, baseFontSize, idLabelW - 6), {
                    x: tblX + 4,
                    y: ry + (idRowH - baseFontSize) / 2 + 1.4,
                    size: baseFontSize,
                    font: fontRegular,
                    color: textDark,
                });
                page.drawText(truncateText(val, fontBold, baseFontSize, idValW - 8), {
                    x: tblX + idLabelW + 4,
                    y: ry + (idRowH - baseFontSize) / 2 + 1.4,
                    size: baseFontSize,
                    font: fontBold,
                    color: textDark,
                });
                cursorY = ry;
            }
            // Section label: JADWAL US PRAKTIK
            cursorY -= 12.5;
            page.drawText('JADWAL US PRAKTIK', {
                x: tblX - 2,
                y: cursorY,
                size: 8.8,
                font: fontBold,
                color: textDark,
            });
            // 4-Column Schedule Table: No. | Hari / Tanggal Pelaksanaan | Mata Pelajaran | Paraf Penguji
            cursorY -= 4;
            const wNo = 22;
            const wHariTgl = 74;
            const wParaf = 56;
            const wMapel = tblW - wNo - wHariTgl - wParaf; // 117.64 pt
            const cols = [
                { lines: ['No.'], w: wNo },
                { lines: ['Hari / Tanggal', 'Pelaksanaan'], w: wHariTgl },
                { lines: ['Mata Pelajaran'], w: wMapel },
                { lines: ['Paraf Penguji'], w: wParaf },
            ];
            const headerH = 24;
            const headerBottomY = cursorY - headerH;
            let cx = tblX;
            for (const c of cols) {
                page.drawRectangle({
                    x: cx,
                    y: headerBottomY,
                    width: c.w,
                    height: headerH,
                    borderWidth: 0.6,
                    borderColor,
                });
                if (c.lines.length === 1) {
                    const hdrTxt = truncateText(c.lines[0], fontBold, 8, c.w - 4);
                    const tw = fontBold.widthOfTextAtSize(hdrTxt, 8);
                    page.drawText(hdrTxt, {
                        x: cx + (c.w - tw) / 2,
                        y: headerBottomY + (headerH - 8) / 2 + 1.4,
                        size: 8,
                        font: fontBold,
                        color: textDark,
                    });
                }
                else {
                    const l1 = truncateText(c.lines[0], fontBold, 7.6, c.w - 4);
                    const l2 = truncateText(c.lines[1], fontBold, 7.6, c.w - 4);
                    const w1 = fontBold.widthOfTextAtSize(l1, 7.6);
                    const w2 = fontBold.widthOfTextAtSize(l2, 7.6);
                    page.drawText(l1, {
                        x: cx + (c.w - w1) / 2,
                        y: headerBottomY + headerH - 10.2,
                        size: 7.6,
                        font: fontBold,
                        color: textDark,
                    });
                    page.drawText(l2, {
                        x: cx + (c.w - w2) / 2,
                        y: headerBottomY + 4.2,
                        size: 7.6,
                        font: fontBold,
                        color: textDark,
                    });
                }
                cx += c.w;
            }
            cursorY = headerBottomY;
            // Reserve space for bottom-right signature block
            const sigBlockReservedH = pengesahanLine ? 62 : 52;
            const sigReservedTopY = boxY + 5 + sigBlockReservedH;
            const availableTableH = Math.max(20, cursorY - sigReservedTopY);
            const studentSubjects = (0, validation_1.filterPraktikSubjectsForStudent)(normalizedSubjectItems, Boolean(student.isKhusus));
            const count = studentSubjects.length;
            if (count > 0) {
                const rawRowH = availableTableH / count;
                const rowH = Math.min(16, Math.max(10.2, rawRowH));
                const maxFitRows = Math.max(1, Math.floor(availableTableH / rowH));
                const visibleSubjects = studentSubjects.slice(0, maxFitRows);
                const rowFontSize = rowH < 12.5 ? 7 : 7.8;
                for (let rIdx = 0; rIdx < visibleSubjects.length; rIdx++) {
                    const subjectName = visibleSubjects[rIdx];
                    const ry = cursorY - rowH;
                    const cells = [
                        { text: String(rIdx + 1), w: wNo, centered: true },
                        { text: '', w: wHariTgl, centered: true }, // Kosong per kelas punya jadwal berbeda
                        { text: subjectName, w: wMapel, centered: false },
                        { text: '', w: wParaf, centered: true }, // Kosong untuk paraf penguji
                    ];
                    let rx = tblX;
                    for (const cell of cells) {
                        page.drawRectangle({
                            x: rx,
                            y: ry,
                            width: cell.w,
                            height: rowH,
                            borderWidth: 0.48,
                            borderColor,
                        });
                        if (cell.text) {
                            const fitted = truncateText(cell.text, fontRegular, rowFontSize, cell.w - 6);
                            const tw = fontRegular.widthOfTextAtSize(fitted, rowFontSize);
                            page.drawText(fitted, {
                                x: cell.centered ? rx + (cell.w - tw) / 2 : rx + 4,
                                y: ry + (rowH - rowFontSize) / 2 + 1.2,
                                size: rowFontSize,
                                font: fontRegular,
                                color: textDark,
                            });
                        }
                        rx += cell.w;
                    }
                    cursorY = ry;
                }
            }
            else {
                page.drawText('Daftar mata pelajaran praktik belum diatur.', {
                    x: tblX + 4,
                    y: cursorY - 12,
                    size: 7.5,
                    font: fontRegular,
                    color: (0, pdf_lib_1.rgb)(0.45, 0.45, 0.5),
                });
            }
            // Bottom-Right Pengesahan / Signature Block
            const sigX = boxX + boxW - 116;
            const sigMaxW = 108;
            const sigBottomY = Math.max(boxY + 6, Math.min(boxY + 10, cursorY - sigBlockReservedH));
            if (ttdImg) {
                const ttdDims = ttdImg.scaleToFit(94, 34);
                page.drawImage(ttdImg, {
                    x: sigX + 4,
                    y: sigBottomY + 23 - ttdDims.height / 2,
                    width: ttdDims.width,
                    height: ttdDims.height,
                });
            }
            if (pengesahanLine) {
                page.drawText(truncateText(pengesahanLine, fontRegular, baseFontSize, sigMaxW), {
                    x: sigX,
                    y: sigBottomY + 46,
                    size: baseFontSize,
                    font: fontRegular,
                    color: textDark,
                });
            }
            page.drawText('Kepala Sekolah,', {
                x: sigX,
                y: sigBottomY + 37,
                size: baseFontSize,
                font: fontRegular,
                color: textDark,
            });
            const kepsekText = truncateText(school.nama_kepsek || '-', fontBold, baseFontSize, sigMaxW);
            const kepsekTextW = fontBold.widthOfTextAtSize(kepsekText, baseFontSize);
            page.drawText(kepsekText, {
                x: sigX,
                y: sigBottomY + 10,
                size: baseFontSize,
                font: fontBold,
                color: textDark,
            });
            page.drawLine({
                start: { x: sigX, y: sigBottomY + 8.5 },
                end: { x: sigX + kepsekTextW, y: sigBottomY + 8.5 },
                thickness: 0.6,
                color: textDark,
            });
            page.drawText(truncateText((0, validation_1.formatKepsekIdLabel)(school.nip_kepsek, school.nuptk_kepsek), fontRegular, baseFontSize, sigMaxW), {
                x: sigX,
                y: sigBottomY,
                size: baseFontSize,
                font: fontRegular,
                color: textDark,
            });
        }
    }
    return pdfDoc.save();
}
/**
 * MODUL 11A: Label Amplop Soal Landscape 19 cm x 8,5 cm (538.58 x 240.94 pt)
 * Font Times New Roman size 12, Nomor Ruang font size 64.
 * Memuat box RUANG + Kop Amplop, tabel rincian KELAS & JUMLAH SISWA,
 * serta tabel HARI/TANGGAL, JAM KE, WAKTU, MATA PELAJARAN dengan warna kustom.
 */
async function generateLabelSoalPdf(params) {
    const { event, school, items } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const fontRegular = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.TimesRoman);
    const fontBold = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.TimesRomanBold);
    const fontItalic = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.TimesRomanItalic);
    const pageW = LABEL_LAND_WIDTH;
    const pageH = LABEL_LAND_HEIGHT;
    const bodySize = 12;
    const borderColor = (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14);
    const bgHeader = parseHexColorWithContrast(school.label_bg_header, '#FFFF00');
    const bgAccent = parseHexColorWithContrast(school.label_bg_accent, '#9BC2E6');
    const drawCenteredCell = (page, x, y, w, h, text, font, size, fillColor, textColor) => {
        page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            ...(fillColor ? { color: fillColor } : { color: (0, pdf_lib_1.rgb)(1, 1, 1) }),
            borderWidth: 0.9,
            borderColor,
        });
        const fitted = truncateText(text, font, size, w - 6);
        const tw = font.widthOfTextAtSize(fitted, size);
        page.drawText(fitted, {
            x: x + (w - tw) / 2,
            y: y + (h - size) / 2 + 2.2,
            size,
            font,
            color: textColor,
        });
    };
    for (const item of items) {
        const page = pdfDoc.addPage([pageW, pageH]);
        const pad = 6;
        const bx = pad;
        const by = pad;
        const bw = pageW - pad * 2; // 526.58 pt
        const bh = pageH - pad * 2; // 228.94 pt
        const leftColW = 172;
        const rightColW = bw - leftColW;
        // 1. TOP BOX (RUANG + Title Header)
        const topH = 92;
        const topY = by + bh - topH;
        page.drawRectangle({
            x: bx,
            y: topY,
            width: bw,
            height: topH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 1,
            borderColor,
        });
        page.drawLine({
            start: { x: bx + leftColW, y: topY },
            end: { x: bx + leftColW, y: topY + topH },
            thickness: 1,
            color: borderColor,
        });
        // Left: RUANG + 64pt room code
        const ruangLbl = 'RUANG';
        const ruangLblW = fontBold.widthOfTextAtSize(ruangLbl, bodySize);
        page.drawText(ruangLbl, {
            x: bx + (leftColW - ruangLblW) / 2,
            y: topY + topH - 18,
            size: bodySize,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.05, 0.06, 0.09),
        });
        const badge = extractRoomBadgeCode(item.room.nama);
        let roomNumSize = 64;
        const roomStr = badge.code;
        while (roomNumSize > 24 && fontBold.widthOfTextAtSize(roomStr, roomNumSize) > leftColW - 14) {
            roomNumSize -= 4;
        }
        const roomNumW = fontBold.widthOfTextAtSize(roomStr, roomNumSize);
        page.drawText(roomStr, {
            x: bx + (leftColW - roomNumW) / 2,
            y: topY + 14,
            size: roomNumSize,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.02, 0.03, 0.06),
        });
        // Right: 4 centered header lines
        const rx = bx + leftColW;
        const headerLines = [
            { text: 'AMPLOP SOAL DAN LEMBAR JAWABAN', font: fontBold, y: topY + 70 },
            { text: event.nama.toUpperCase(), font: fontBold, y: topY + 52 },
            { text: school.nama_sekolah.toUpperCase(), font: fontBold, y: topY + 34 },
            { text: `Tahun Ajaran ${event.tahun_ajaran}`, font: fontItalic, y: topY + 16 },
        ];
        for (const hl of headerLines) {
            const fitted = truncateText(hl.text, hl.font, bodySize, rightColW - 14);
            const tw = hl.font.widthOfTextAtSize(fitted, bodySize);
            page.drawText(fitted, {
                x: rx + (rightColW - tw) / 2,
                y: hl.y,
                size: bodySize,
                font: hl.font,
                color: (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08),
            });
        }
        // 2. MIDDLE CLASS BREAKDOWN TABLE (2 rows x 24 pt = 48 pt)
        const gap = 5;
        const clsRowH = 24;
        const clsTopY = topY - gap;
        const clsRow1Y = clsTopY - clsRowH;
        const clsRow2Y = clsRow1Y - clsRowH;
        const classItems = item.classCounts.length > 0 ? item.classCounts : [{ kelas: '-', count: 0 }];
        const numRightCols = classItems.length + 1;
        const perClassW = rightColW / numRightCols;
        const clsFontSize = numRightCols > 5 ? 10 : bodySize;
        // Row 1: KELAS | class1 | class2 ... | JUMLAH
        drawCenteredCell(page, bx, clsRow1Y, leftColW, clsRowH, 'KELAS', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        classItems.forEach((cc, idx) => {
            drawCenteredCell(page, rx + idx * perClassW, clsRow1Y, perClassW, clsRowH, cc.kelas.toUpperCase(), fontBold, clsFontSize, bgHeader.fill, bgHeader.text);
        });
        drawCenteredCell(page, rx + classItems.length * perClassW, clsRow1Y, perClassW, clsRowH, 'JUMLAH', fontBold, clsFontSize, bgHeader.fill, bgHeader.text);
        // Row 2: JUMLAH SISWA | count1 | count2 ... | totalPeserta
        drawCenteredCell(page, bx, clsRow2Y, leftColW, clsRowH, 'JUMLAH SISWA', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        classItems.forEach((cc, idx) => {
            drawCenteredCell(page, rx + idx * perClassW, clsRow2Y, perClassW, clsRowH, String(cc.count), fontBold, clsFontSize, bgAccent.fill, bgAccent.text);
        });
        drawCenteredCell(page, rx + classItems.length * perClassW, clsRow2Y, perClassW, clsRowH, String(item.totalPeserta), fontBold, clsFontSize, bgAccent.fill, bgAccent.text);
        // 3. BOTTOM SCHEDULE TABLE
        const botTopY = clsRow2Y - gap;
        const botHdrH = 22;
        const botHdrY = botTopY - botHdrH;
        const botValY = by;
        const botValH = Math.max(36, botHdrY - botValY);
        const wHariTgl = leftColW; // 172
        const wJam = 78;
        const wWaktu = 104;
        const wMapel = bw - wHariTgl - wJam - wWaktu; // 172.58
        drawCenteredCell(page, bx, botHdrY, wHariTgl, botHdrH, 'HARI / TANGGAL', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        drawCenteredCell(page, bx + wHariTgl, botHdrY, wJam, botHdrH, 'JAM KE', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        drawCenteredCell(page, bx + wHariTgl + wJam, botHdrY, wWaktu, botHdrH, 'WAKTU', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        drawCenteredCell(page, bx + wHariTgl + wJam + wWaktu, botHdrY, wMapel, botHdrH, 'MATA PELAJARAN', fontBold, bodySize, bgHeader.fill, bgHeader.text);
        // Value cells
        // Col 0: HARI / TANGGAL (white bg, 2 centered lines)
        page.drawRectangle({
            x: bx,
            y: botValY,
            width: wHariTgl,
            height: botValH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 0.9,
            borderColor,
        });
        const hariUpper = sanitizePdfText(item.hari).trim().toUpperCase();
        const longTglUpper = item.tanggal ? formatTanggalIndoLong(item.tanggal).toUpperCase() : '';
        const dateLine2 = longTglUpper ? `${hariUpper}, ${longTglUpper}` : hariUpper;
        const dateLines = [hariUpper, dateLine2].filter((v, idx, a) => Boolean(v) && (idx === 0 || a[0] !== v));
        const dateFontSize = fontBold.widthOfTextAtSize(dateLines[dateLines.length - 1] || '', bodySize) > wHariTgl - 10 ? 10.5 : bodySize;
        if (dateLines.length === 1) {
            const tw = fontBold.widthOfTextAtSize(dateLines[0], dateFontSize);
            page.drawText(dateLines[0], {
                x: bx + (wHariTgl - tw) / 2,
                y: botValY + (botValH - dateFontSize) / 2 + 2,
                size: dateFontSize,
                font: fontBold,
                color: (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08),
            });
        }
        else {
            const lineStep = 16;
            const startY = botValY + botValH / 2 + (lineStep - dateFontSize) / 2 + 1;
            dateLines.forEach((dl, di) => {
                const fitted = truncateText(dl, fontBold, dateFontSize, wHariTgl - 8);
                const tw = fontBold.widthOfTextAtSize(fitted, dateFontSize);
                page.drawText(fitted, {
                    x: bx + (wHariTgl - tw) / 2,
                    y: startY - di * lineStep,
                    size: dateFontSize,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08),
                });
            });
        }
        // Col 1: JAM KE (white bg)
        drawCenteredCell(page, bx + wHariTgl, botValY, wJam, botValH, String(item.jamKe), fontBold, bodySize, null, (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08));
        // Col 2: WAKTU (white bg)
        drawCenteredCell(page, bx + wHariTgl + wJam, botValY, wWaktu, botValH, item.waktu, fontBold, bodySize, null, (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08));
        // Col 3: MATA PELAJARAN (bgAccent fill, wrapped bold centered)
        const mapelX = bx + wHariTgl + wJam + wWaktu;
        page.drawRectangle({
            x: mapelX,
            y: botValY,
            width: wMapel,
            height: botValH,
            color: bgAccent.fill,
            borderWidth: 0.9,
            borderColor,
        });
        const uniqueSubjectNames = Array.from(new Set(item.subjectsByTingkat.map((s) => s.mataUjian.trim().toUpperCase())));
        let subjectLines;
        let mapelFontSize = bodySize;
        if (uniqueSubjectNames.length <= 1) {
            const single = uniqueSubjectNames[0] || '-';
            subjectLines = wrapTextLines(single, fontBold, mapelFontSize, wMapel - 10, 3);
            if (subjectLines.length > 3) {
                mapelFontSize = 10;
                subjectLines = wrapTextLines(single, fontBold, mapelFontSize, wMapel - 10, 4);
            }
        }
        else {
            const combined = item.subjectsByTingkat.map((s) => {
                const tag = s.targetLabel ? `${s.tingkat} ${s.targetLabel}` : `Kls ${s.tingkat}`;
                return `${tag}: ${s.mataUjian.toUpperCase()}`;
            });
            if (combined.length > 3)
                mapelFontSize = 10;
            subjectLines = combined.slice(0, 4).map((line) => truncateText(line, fontBold, mapelFontSize, wMapel - 10));
        }
        const lineStep = mapelFontSize + 3.5;
        const totalTextH = (subjectLines.length - 1) * lineStep + mapelFontSize;
        const firstLineY = botValY + (botValH + totalTextH) / 2 - mapelFontSize + 1.5;
        subjectLines.forEach((line, li) => {
            const tw = fontBold.widthOfTextAtSize(line, mapelFontSize);
            page.drawText(line, {
                x: mapelX + (wMapel - tw) / 2,
                y: firstLineY - li * lineStep,
                size: mapelFontSize,
                font: fontBold,
                color: bgAccent.text,
            });
        });
    }
    return pdfDoc.save();
}
/**
 * MODUL 11B: Label Amplop LJK Landscape 19 cm x 8,5 cm (538.58 x 240.94 pt)
 * Font Times New Roman diperbesar (header 15pt, label tabel 18pt, kelas 22pt, jumlah 24pt, Nomor Ruang 64pt).
 * Desain ringkas sesuai lampiran: box RUANG + Kop Amplop LJK dan tabel rincian KELAS & JUMLAH SISWA.
 */
async function generateLabelLjkPdf(params) {
    const { event, school, items } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const fontBold = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.TimesRomanBold);
    const fontItalic = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.TimesRomanItalic);
    const pageW = LABEL_LAND_WIDTH;
    const pageH = LABEL_LAND_HEIGHT;
    const borderColor = (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14);
    const bgHeader = parseHexColorWithContrast(school.label_bg_header, '#FFFF00');
    const bgAccent = parseHexColorWithContrast(school.label_bg_accent, '#9BC2E6');
    const fitFontSize = (text, font, maxSize, minSize, maxWidth) => {
        const clean = sanitizePdfText(text);
        let size = maxSize;
        while (size > minSize && font.widthOfTextAtSize(clean, size) > maxWidth) {
            size -= 0.5;
        }
        return size;
    };
    const drawCenteredCell = (page, x, y, w, h, text, font, size, fillColor, textColor) => {
        page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            ...(fillColor ? { color: fillColor } : { color: (0, pdf_lib_1.rgb)(1, 1, 1) }),
            borderWidth: 1,
            borderColor,
        });
        if (text) {
            const fitted = truncateText(text, font, size, w - 8);
            const tw = font.widthOfTextAtSize(fitted, size);
            page.drawText(fitted, {
                x: x + (w - tw) / 2,
                y: y + (h - size * 0.68) / 2,
                size,
                font,
                color: textColor,
            });
        }
    };
    for (const item of items) {
        const page = pdfDoc.addPage([pageW, pageH]);
        const pad = 8;
        const bx = pad;
        const by = pad;
        const bw = pageW - pad * 2; // 522.58 pt
        const bh = pageH - pad * 2; // 224.94 pt
        const leftColW = 166;
        const rightColW = bw - leftColW;
        // 1. TOP BOX (RUANG 2-digit + Identitas Amplop LJK)
        const topH = 128;
        const topY = by + bh - topH;
        page.drawRectangle({
            x: bx,
            y: topY,
            width: bw,
            height: topH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 1,
            borderColor,
        });
        page.drawLine({
            start: { x: bx + leftColW, y: topY },
            end: { x: bx + leftColW, y: topY + topH },
            thickness: 1,
            color: borderColor,
        });
        const ruangLbl = 'RUANG';
        const ruangLblSize = 18;
        const ruangLblW = fontBold.widthOfTextAtSize(ruangLbl, ruangLblSize);
        page.drawText(ruangLbl, {
            x: bx + (leftColW - ruangLblW) / 2,
            y: topY + topH - 25,
            size: ruangLblSize,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.05, 0.06, 0.09),
        });
        const badge = extractRoomBadgeCode(item.room.nama);
        let roomNumSize = 64;
        const roomStr = badge.code;
        while (roomNumSize > 24 && fontBold.widthOfTextAtSize(roomStr, roomNumSize) > leftColW - 14) {
            roomNumSize -= 4;
        }
        const roomNumW = fontBold.widthOfTextAtSize(roomStr, roomNumSize);
        page.drawText(roomStr, {
            x: bx + (leftColW - roomNumW) / 2,
            y: topY + 24,
            size: roomNumSize,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.02, 0.03, 0.06),
        });
        const rx = bx + leftColW;
        const headerLines = [
            { text: 'AMPLOP LEMBAR JAWABAN (LJK)', font: fontBold, y: topY + 97, maxSize: 15 },
            { text: event.nama.toUpperCase(), font: fontBold, y: topY + 73, maxSize: 14.5 },
            { text: school.nama_sekolah.toUpperCase(), font: fontBold, y: topY + 49, maxSize: 14.5 },
            { text: `Tahun Ajaran ${event.tahun_ajaran}`, font: fontItalic, y: topY + 25, maxSize: 14 },
        ];
        for (const hl of headerLines) {
            const sz = fitFontSize(hl.text, hl.font, hl.maxSize, 10.5, rightColW - 14);
            const fitted = truncateText(hl.text, hl.font, sz, rightColW - 14);
            const tw = hl.font.widthOfTextAtSize(fitted, sz);
            page.drawText(fitted, {
                x: rx + (rightColW - tw) / 2,
                y: hl.y,
                size: sz,
                font: hl.font,
                color: (0, pdf_lib_1.rgb)(0.04, 0.05, 0.08),
            });
        }
        // 2. CLASS BREAKDOWN TABLE (2 baris proporsional memenuhi sisa tinggi 8,5 cm, font besar & jelas)
        const gap = 8;
        const clsTopY = topY - gap;
        const clsRowH = (clsTopY - by) / 2;
        const clsRow1Y = clsTopY - clsRowH;
        const clsRow2Y = by;
        const classItems = item.classCounts.length > 0 ? item.classCounts : [{ kelas: '-', count: 0 }];
        const numRightCols = classItems.length + 1;
        const perClassW = rightColW / numRightCols;
        const leftLabelSize = fitFontSize('JUMLAH SISWA', fontBold, 18, 12, leftColW - 12);
        const jumlahHdrSize = fitFontSize('JUMLAH', fontBold, 18, 11, perClassW - 8);
        const kelasHdrSize = Math.min(...classItems.map((cc) => fitFontSize(cc.kelas.toUpperCase(), fontBold, 22, 12, perClassW - 8)));
        const countNumSize = Math.min(fitFontSize(String(item.totalPeserta), fontBold, 24, 13, perClassW - 8), ...classItems.map((cc) => fitFontSize(String(cc.count), fontBold, 24, 13, perClassW - 8)));
        drawCenteredCell(page, bx, clsRow1Y, leftColW, clsRowH, 'KELAS', fontBold, leftLabelSize, bgHeader.fill, bgHeader.text);
        classItems.forEach((cc, idx) => {
            drawCenteredCell(page, rx + idx * perClassW, clsRow1Y, perClassW, clsRowH, cc.kelas.toUpperCase(), fontBold, kelasHdrSize, bgHeader.fill, bgHeader.text);
        });
        drawCenteredCell(page, rx + classItems.length * perClassW, clsRow1Y, perClassW, clsRowH, 'JUMLAH', fontBold, jumlahHdrSize, bgHeader.fill, bgHeader.text);
        drawCenteredCell(page, bx, clsRow2Y, leftColW, clsRowH, 'JUMLAH SISWA', fontBold, leftLabelSize, bgHeader.fill, bgHeader.text);
        classItems.forEach((cc, idx) => {
            drawCenteredCell(page, rx + idx * perClassW, clsRow2Y, perClassW, clsRowH, String(cc.count), fontBold, countNumSize, bgAccent.fill, bgAccent.text);
        });
        drawCenteredCell(page, rx + classItems.length * perClassW, clsRow2Y, perClassW, clsRowH, String(item.totalPeserta), fontBold, countNumSize, bgAccent.fill, bgAccent.text);
    }
    return pdfDoc.save();
}
function sortRoomRosterStudents(students) {
    return [...students].sort((a, b) => {
        const jkOrder = a.jk === b.jk ? 0 : a.jk === 'L' ? -1 : 1;
        if (jkOrder !== 0)
            return jkOrder;
        const clsOrder = (0, validation_1.compareKelas)(a.kelas, b.kelas);
        if (clsOrder !== 0)
            return clsOrder;
        const npA = (a.nomor_peserta ?? '').trim();
        const npB = (b.nomor_peserta ?? '').trim();
        const numA = /^\d+$/.test(npA) ? Number(npA) : Number.NaN;
        const numB = /^\d+$/.test(npB) ? Number(npB) : Number.NaN;
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
            return numA - numB;
        }
        if (npA !== npB)
            return npA.localeCompare(npB);
        return a.nama.localeCompare(b.nama, 'id');
    });
}
function sortAsajRoomRosterStudents(students) {
    return [...students].sort((a, b) => {
        const npA = (a.nomor_peserta ?? '').trim();
        const npB = (b.nomor_peserta ?? '').trim();
        if (npA && !npB)
            return -1;
        if (!npA && npB)
            return 1;
        if (npA && npB) {
            const cmp = npA.localeCompare(npB, undefined, { numeric: true, sensitivity: 'base' });
            if (cmp !== 0)
                return cmp;
        }
        return ((0, validation_1.compareKelas)(a.kelas, b.kelas) ||
            a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
            a.id - b.id);
    });
}
function drawRoundedRectBox(page, x, yBottom, w, h, radius, opts) {
    const r = Math.min(radius, w / 2, h / 2);
    const svgPath = [
        `M ${r} 0`,
        `H ${w - r}`,
        `A ${r} ${r} 0 0 1 ${w} ${r}`,
        `V ${h - r}`,
        `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
        `H ${r}`,
        `A ${r} ${r} 0 0 1 0 ${h - r}`,
        `V ${r}`,
        `A ${r} ${r} 0 0 1 ${r} 0`,
        'Z',
    ].join(' ');
    page.drawSvgPath(svgPath, {
        x,
        y: yBottom + h,
        color: opts.fill ?? (0, pdf_lib_1.rgb)(1, 1, 1),
        borderColor: opts.borderColor ?? (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
        borderWidth: opts.borderWidth ?? 1.6,
    });
}
function drawAsajRoomBadge(page, x, yBottom, w, h, roomName, fontBold) {
    drawRoundedRectBox(page, x, yBottom, w, h, 8, {
        fill: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderColor: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
        borderWidth: 1.8,
    });
    const badge = extractRoomBadgeCode(roomName);
    const label = badge.isNumeric ? `R. ${badge.code}` : truncateText(badge.code, fontBold, 14, w - 10);
    let size = badge.isNumeric ? 24 : 14;
    while (size > 9 && fontBold.widthOfTextAtSize(label, size) > w - 12) {
        size -= 1;
    }
    drawCenteredTextInCell(page, label, x, yBottom, w, h, fontBold, size, (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05));
}
function extractRoomBadgeCode(roomName) {
    const match = roomName.match(/\d+/);
    if (match) {
        return { code: match[0].padStart(2, '0'), isNumeric: true };
    }
    return { code: sanitizePdfText(roomName.trim().toUpperCase()), isNumeric: false };
}
function formatTanggalIndo(tanggal) {
    return formatTanggalIndoLong(tanggal);
}
function drawCenteredTextInCell(page, text, x, yBottom, w, h, font, size, color = (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05)) {
    const clean = sanitizePdfText(text);
    if (!clean)
        return;
    const fitted = truncateText(clean, font, size, Math.max(4, w - 4));
    const tw = font.widthOfTextAtSize(fitted, size);
    page.drawText(fitted, {
        x: x + (w - tw) / 2,
        y: yBottom + (h - size) / 2 + size * 0.16,
        size,
        font,
        color,
    });
}
function drawTwoLineHeaderInCell(page, line1, line2, x, yBottom, w, h, font, size, color = (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05)) {
    const l1 = truncateText(line1, font, size, Math.max(4, w - 4));
    const l2 = truncateText(line2, font, size, Math.max(4, w - 4));
    const w1 = font.widthOfTextAtSize(l1, size);
    const w2 = font.widthOfTextAtSize(l2, size);
    const gap = size + 1.5;
    const topY = yBottom + h / 2 + 1.5;
    const botY = topY - gap;
    page.drawText(l1, { x: x + (w - w1) / 2, y: topY, size, font, color });
    page.drawText(l2, { x: x + (w - w2) / 2, y: botY, size, font, color });
}
function drawRoomSheetHeader(params) {
    const { page, marginX, tblW, fontRegular, fontBold, school, event, roomName, docTitle, logoImg, kopUtuhImg } = params;
    const kopTopY = A4_HEIGHT - 10;
    let kopBottomY = kopTopY - 41;
    if (kopUtuhImg) {
        // Kop Sekolah rata kiri, tinggi 3 cm (30 mm), lebar mengikuti proporsi (batas maksimal lebar halaman tblW)
        const kopDims = kopUtuhImg.scaleToFit(tblW, 30 * MM);
        page.drawImage(kopUtuhImg, {
            x: marginX,
            y: kopTopY - kopDims.height,
            width: kopDims.width,
            height: kopDims.height,
        });
        kopBottomY = kopTopY - kopDims.height - 4;
    }
    else {
        let textStartX = marginX;
        if (logoImg) {
            const dims = logoImg.scaleToFit(38, 34);
            page.drawImage(logoImg, {
                x: marginX,
                y: kopTopY - dims.height,
                width: dims.width,
                height: dims.height,
            });
            textStartX = marginX + dims.width + 8;
        }
        const textMaxW = Math.max(80, marginX + tblW - textStartX);
        const schoolNameStr = truncateText(school.nama_sekolah.toUpperCase(), fontBold, 12, textMaxW);
        page.drawText(schoolNameStr, {
            x: textStartX,
            y: kopTopY - 11,
            size: 12,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.05, 0.25, 0.12),
        });
        const addrLine = truncateText(school.alamat || '-', fontRegular, 10, textMaxW);
        page.drawText(addrLine, {
            x: textStartX,
            y: kopTopY - 22,
            size: 10,
            font: fontRegular,
            color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
        });
        if (school.npsn) {
            const npsnLine = truncateText(`NPSN: ${school.npsn}`, fontRegular, 10, textMaxW);
            page.drawText(npsnLine, {
                x: textStartX,
                y: kopTopY - 33,
                size: 10,
                font: fontRegular,
                color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
            });
        }
        const lineY = kopTopY - 37;
        page.drawLine({
            start: { x: marginX, y: lineY },
            end: { x: marginX + tblW, y: lineY },
            thickness: 1.3,
            color: (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08),
        });
        page.drawLine({
            start: { x: marginX, y: lineY - 2 },
            end: { x: marginX + tblW, y: lineY - 2 },
            thickness: 0.5,
            color: (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08),
        });
        kopBottomY = lineY - 5;
    }
    // RUANG oval badge below Kop on the right, aligned alongside the 3 title lines
    const badgeRx = 39;
    const badgeRy = 20;
    const badgeCx = marginX + tblW - 41;
    const badgeCy = kopBottomY - badgeRy - 2;
    page.drawEllipse({
        x: badgeCx,
        y: badgeCy,
        xScale: badgeRx,
        yScale: badgeRy,
        color: (0, pdf_lib_1.rgb)(0.91, 0.91, 0.91),
        borderWidth: 1.6,
        borderColor: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    const ruangLabel = 'RUANG';
    const ruangLabelW = fontBold.widthOfTextAtSize(ruangLabel, 10);
    page.drawText(ruangLabel, {
        x: badgeCx - ruangLabelW / 2,
        y: badgeCy + 4,
        size: 10,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    const badge = extractRoomBadgeCode(roomName);
    const codeSize = badge.isNumeric ? 20 : 10;
    const codeStr = badge.isNumeric
        ? badge.code
        : truncateText(badge.code, fontBold, codeSize, badgeRx * 1.7);
    const codeW = fontBold.widthOfTextAtSize(codeStr, codeSize);
    page.drawText(codeStr, {
        x: badgeCx - codeW / 2,
        y: badge.isNumeric ? badgeCy - 14 : badgeCy - 9,
        size: codeSize,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    // Document title lines below Kop (Tahoma size 10)
    const titleMaxW = badgeCx - badgeRx - 10 - marginX;
    let curY = kopBottomY - 10;
    page.drawText(sanitizePdfText(docTitle), {
        x: marginX,
        y: curY,
        size: 10,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    curY -= 11;
    page.drawText(truncateText(event.nama.toUpperCase(), fontBold, 10, titleMaxW), {
        x: marginX,
        y: curY,
        size: 10,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    curY -= 11;
    page.drawText(truncateText(`${school.nama_sekolah.toUpperCase()} TAHUN AJARAN ${event.tahun_ajaran}`, fontBold, 10, titleMaxW), {
        x: marginX,
        y: curY,
        size: 10,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    return Math.min(curY, badgeCy - badgeRy);
}
function drawAsajRoomSheetHeader(params) {
    const { page, marginX, tblW, fontRegular, fontBold, school, event, roomName, docTitle, logoImg, kopUtuhImg } = params;
    const kopTopY = A4_HEIGHT - 16;
    let kopBottomY = kopTopY - 46;
    if (kopUtuhImg) {
        // Kop Sekolah rata kiri, tinggi 3 cm (30 mm), lebar mengikuti proporsi (batas maksimal tblW)
        const kopDims = kopUtuhImg.scaleToFit(tblW, 30 * MM);
        page.drawImage(kopUtuhImg, {
            x: marginX,
            y: kopTopY - kopDims.height,
            width: kopDims.width,
            height: kopDims.height,
        });
        kopBottomY = kopTopY - kopDims.height - 4;
    }
    else {
        let textStartX = marginX;
        if (logoImg) {
            const dims = logoImg.scaleToFit(40, 38);
            page.drawImage(logoImg, {
                x: marginX,
                y: kopTopY - dims.height,
                width: dims.width,
                height: dims.height,
            });
            textStartX = marginX + dims.width + 10;
        }
        const textMaxW = tblW - (textStartX - marginX);
        page.drawText(truncateText(school.nama_sekolah.toUpperCase(), fontBold, 13, textMaxW), {
            x: textStartX,
            y: kopTopY - 12,
            size: 13,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.05, 0.25, 0.12),
        });
        page.drawText(truncateText(school.alamat || '-', fontRegular, 9.5, textMaxW), {
            x: textStartX,
            y: kopTopY - 24,
            size: 9.5,
            font: fontRegular,
            color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
        });
        if (school.npsn) {
            page.drawText(truncateText(`NPSN: ${school.npsn}`, fontRegular, 9.5, textMaxW), {
                x: textStartX,
                y: kopTopY - 35,
                size: 9.5,
                font: fontRegular,
                color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
            });
        }
        const lineY = kopTopY - 41;
        page.drawLine({
            start: { x: marginX, y: lineY },
            end: { x: marginX + tblW, y: lineY },
            thickness: 1.4,
            color: (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08),
        });
        page.drawLine({
            start: { x: marginX, y: lineY - 2.2 },
            end: { x: marginX + tblW, y: lineY - 2.2 },
            thickness: 0.55,
            color: (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08),
        });
        kopBottomY = lineY - 8;
    }
    const badgeW = 114;
    const badgeH = 38;
    const badgeX = marginX + tblW - badgeW;
    const badgeTopY = kopBottomY - 4;
    drawAsajRoomBadge(page, badgeX, badgeTopY - badgeH, badgeW, badgeH, roomName, fontBold);
    const titleMaxW = tblW - badgeW - 14;
    let curY = badgeTopY - 9;
    page.drawText(sanitizePdfText(docTitle), {
        x: marginX,
        y: curY,
        size: 10.5,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    curY -= 14;
    page.drawText(truncateText(event.nama.toUpperCase(), fontBold, 10.5, titleMaxW), {
        x: marginX,
        y: curY,
        size: 10.5,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    curY -= 14;
    page.drawText(truncateText(`${school.nama_sekolah.toUpperCase()} TAHUN AJARAN ${event.tahun_ajaran}`, fontBold, 10.5, titleMaxW), {
        x: marginX,
        y: curY,
        size: 10.5,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
    });
    return Math.min(curY, badgeTopY - badgeH);
}
/**
 * MODUL 12A: Daftar Nama Peserta per Ruangan (A4 Portrait)
 * Font Tahoma 10 pt, margin minimal (16 pt), nama peserta UPPERCASE.
 */
async function generateDaftarPesertaPdf(params) {
    const { event, school, rooms, assets } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const kopUtuhImg = school.kop_mode === 'utuh' ? await tryEmbedImage(pdfDoc, assets?.kopUtuhBytes) : null;
    const ttdImg = await tryEmbedImage(pdfDoc, assets?.ttdBytes);
    if (event.jenis === 'ASAJ') {
        const marginX = 24;
        const tblW = A4_WIDTH - marginX * 2; // 547.28 pt
        const wUrt = 26;
        const wPeserta = 90;
        const wInduk = 60;
        const wNisn = 66;
        const wJk = 24;
        const wKelas = 40;
        const wNama = tblW - wUrt - wPeserta - wInduk - wNisn - wJk - wKelas; // 241.28 pt
        const hdrFill = (0, pdf_lib_1.rgb)(0.84, 0.84, 0.84);
        const borderCol = (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08);
        const textSize = 9.5;
        const lokasiPengesahan = sanitizePdfText(school.lokasi_pengesahan || '').trim();
        const tglPengesahan = school.tanggal_pengesahan ? formatTanggalIndoLong(school.tanggal_pengesahan) : '';
        const pengesahanLine = [lokasiPengesahan, tglPengesahan].filter(Boolean).join(', ');
        for (const rItem of rooms) {
            const sorted = sortAsajRoomRosterStudents(rItem.students);
            const rowsPerPage = sorted.length <= 20 ? 20 : 26;
            const totalRowsForRoom = sorted.length <= 20 ? 20 : Math.max(20, Math.ceil(sorted.length / 2) * 2);
            const totalPages = Math.max(1, Math.ceil(totalRowsForRoom / rowsPerPage));
            for (let p = 0; p < totalPages; p++) {
                const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
                const titleBottomY = drawAsajRoomSheetHeader({
                    page,
                    marginX,
                    tblW,
                    fontRegular,
                    fontBold,
                    school,
                    event,
                    roomName: rItem.room.nama,
                    docTitle: 'DAFTAR NAMA PESERTA',
                    logoImg,
                    kopUtuhImg,
                });
                let y = titleBottomY - 12;
                const hdrH = 26;
                const hdrBottomY = y - hdrH;
                const cols = [
                    { label: 'No.', sub: 'Urt', w: wUrt },
                    { label: 'No. PESERTA', sub: '', w: wPeserta },
                    { label: 'NIPD', sub: '', w: wInduk },
                    { label: 'NISN', sub: '', w: wNisn },
                    { label: 'NAMA PESERTA', sub: '', w: wNama },
                    { label: 'JK', sub: '', w: wJk },
                    { label: 'KELAS', sub: '', w: wKelas },
                ];
                let sx = marginX;
                for (const col of cols) {
                    page.drawRectangle({
                        x: sx,
                        y: hdrBottomY,
                        width: col.w,
                        height: hdrH,
                        color: hdrFill,
                        borderWidth: 0.75,
                        borderColor: borderCol,
                    });
                    if (col.sub) {
                        drawTwoLineHeaderInCell(page, col.label, col.sub, sx, hdrBottomY, col.w, hdrH, fontBold, 9);
                    }
                    else {
                        drawCenteredTextInCell(page, col.label, sx, hdrBottomY, col.w, hdrH, fontBold, 9.5);
                    }
                    sx += col.w;
                }
                // Double horizontal line under header
                page.drawLine({
                    start: { x: marginX, y: hdrBottomY - 2 },
                    end: { x: marginX + tblW, y: hdrBottomY - 2 },
                    thickness: 0.7,
                    color: borderCol,
                });
                y = hdrBottomY - 2;
                const startIdx = p * rowsPerPage;
                const targetRowCount = Math.min(rowsPerPage, totalRowsForRoom - startIdx);
                const sliceStudents = sorted.slice(startIdx, startIdx + targetRowCount);
                const rowH = sorted.length <= 20 ? 21.5 : 17.5;
                const colWidths = [wUrt, wPeserta, wInduk, wNisn, wNama, wJk, wKelas];
                for (let idx = 0; idx < targetRowCount; idx++) {
                    const globalIdx = startIdx + idx + 1;
                    const st = sliceStudents[idx] ?? null;
                    const ry = y - rowH;
                    const vals = st
                        ? [
                            String(globalIdx),
                            st.nomor_peserta ?? '-',
                            st.nipd || '-',
                            st.nisn || '-',
                            (st.nama || '').toUpperCase(),
                            st.jk,
                            st.kelas,
                        ]
                        : [String(globalIdx), '', '', '', '', '', ''];
                    let rx = marginX;
                    colWidths.forEach((cw, ci) => {
                        page.drawRectangle({
                            x: rx,
                            y: ry,
                            width: cw,
                            height: rowH,
                            borderWidth: 0.6,
                            borderColor: borderCol,
                        });
                        if (ci === 4) {
                            if (vals[ci]) {
                                page.drawText(truncateText(vals[ci], fontRegular, textSize, cw - 8), {
                                    x: rx + 4,
                                    y: ry + (rowH - textSize) / 2 + 1.5,
                                    size: textSize,
                                    font: fontRegular,
                                    color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                                });
                            }
                        }
                        else if (vals[ci]) {
                            drawCenteredTextInCell(page, vals[ci], rx, ry, cw, rowH, fontRegular, textSize);
                        }
                        rx += cw;
                    });
                    y = ry;
                }
                page.drawRectangle({
                    x: marginX,
                    y,
                    width: tblW,
                    height: hdrBottomY + hdrH - y,
                    borderWidth: 1.2,
                    borderColor: borderCol,
                });
                // Kepala Sekolah signature on last page of room
                if (p === totalPages - 1) {
                    const sigX = marginX + tblW - 165;
                    const sigTopY = Math.max(95, y - 20);
                    let curSigY = sigTopY;
                    if (pengesahanLine) {
                        page.drawText(truncateText(pengesahanLine, fontRegular, 10, 160), {
                            x: sigX,
                            y: curSigY,
                            size: 10,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                        });
                        curSigY -= 13;
                    }
                    page.drawText('Kepala Sekolah,', {
                        x: sigX,
                        y: curSigY,
                        size: 10,
                        font: fontRegular,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                    const nameY = Math.max(24, curSigY - 58);
                    if (ttdImg) {
                        const ttdDims = ttdImg.scaleToFit(108, 48);
                        page.drawImage(ttdImg, {
                            x: sigX - 8,
                            y: nameY + 5,
                            width: ttdDims.width,
                            height: ttdDims.height,
                        });
                    }
                    const kepsekStr = truncateText(sanitizePdfText(school.nama_kepsek || '-'), fontBold, 10, 162);
                    page.drawText(kepsekStr, {
                        x: sigX,
                        y: nameY,
                        size: 10,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                    const kepsekW = fontBold.widthOfTextAtSize(kepsekStr, 10);
                    page.drawLine({
                        start: { x: sigX, y: nameY - 2 },
                        end: { x: sigX + kepsekW, y: nameY - 2 },
                        thickness: 0.75,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                }
            }
        }
        return pdfDoc.save();
    }
    const marginX = 16;
    const tblW = A4_WIDTH - marginX * 2; // 563.28 pt
    const wUrt = 26;
    const wPeserta = 46;
    const wInduk = 64;
    const wNisn = 68;
    const wJk = 24;
    const wKelas = 42;
    const wNama = tblW - wUrt - wPeserta - wInduk - wNisn - wJk - wKelas; // 293.28 pt
    const noGroupW = wUrt + wPeserta + wInduk + wNisn;
    const hdrFill = (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75);
    const borderCol = (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08);
    const textSize = 10;
    for (const rItem of rooms) {
        const sorted = sortRoomRosterStudents(rItem.students);
        const rowsPerPage = 40;
        const totalRowsForRoom = Math.max(2, Math.ceil(sorted.length / 2) * 2);
        const totalPages = Math.max(1, Math.ceil(totalRowsForRoom / rowsPerPage));
        for (let p = 0; p < totalPages; p++) {
            const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            const titleBottomY = drawRoomSheetHeader({
                page,
                marginX,
                tblW,
                fontRegular,
                fontBold,
                school,
                event,
                roomName: rItem.room.nama,
                docTitle: 'DAFTAR NAMA PESERTA',
                logoImg,
                kopUtuhImg,
            });
            let y = titleBottomY - 6;
            // Two-tier Table Header
            const topHdrH = 14;
            const botHdrH = 22;
            const fullHdrH = topHdrH + botHdrH;
            const hdrBottomY = y - fullHdrH;
            page.drawRectangle({
                x: marginX,
                y: y - topHdrH,
                width: noGroupW,
                height: topHdrH,
                color: hdrFill,
                borderWidth: 0.7,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'No', marginX, y - topHdrH, noGroupW, topHdrH, fontBold, textSize);
            let sx = marginX;
            page.drawRectangle({
                x: sx,
                y: hdrBottomY,
                width: wUrt,
                height: botHdrH,
                color: hdrFill,
                borderWidth: 0.7,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'Urt', sx, hdrBottomY, wUrt, botHdrH, fontBold, textSize);
            sx += wUrt;
            page.drawRectangle({
                x: sx,
                y: hdrBottomY,
                width: wPeserta,
                height: botHdrH,
                color: hdrFill,
                borderWidth: 0.7,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'Peserta', sx, hdrBottomY, wPeserta, botHdrH, fontBold, textSize);
            sx += wPeserta;
            page.drawRectangle({
                x: sx,
                y: hdrBottomY,
                width: wInduk,
                height: botHdrH,
                color: hdrFill,
                borderWidth: 0.7,
                borderColor: borderCol,
            });
            drawTwoLineHeaderInCell(page, 'Induk', 'Sekolah', sx, hdrBottomY, wInduk, botHdrH, fontBold, textSize);
            sx += wInduk;
            page.drawRectangle({
                x: sx,
                y: hdrBottomY,
                width: wNisn,
                height: botHdrH,
                color: hdrFill,
                borderWidth: 0.7,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'NISN', sx, hdrBottomY, wNisn, botHdrH, fontBold, textSize);
            sx += wNisn;
            const fullCols = [
                { label: 'Nama Peserta', w: wNama },
                { label: 'JK', w: wJk },
                { label: 'KELAS', w: wKelas },
            ];
            for (const fc of fullCols) {
                page.drawRectangle({
                    x: sx,
                    y: hdrBottomY,
                    width: fc.w,
                    height: fullHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawCenteredTextInCell(page, fc.label, sx, hdrBottomY, fc.w, fullHdrH, fontBold, textSize);
                sx += fc.w;
            }
            y = hdrBottomY;
            const startIdx = p * rowsPerPage;
            const targetRowCount = Math.min(rowsPerPage, totalRowsForRoom - startIdx);
            const sliceStudents = sorted.slice(startIdx, startIdx + targetRowCount);
            const rowH = 16.4;
            const colWidths = [wUrt, wPeserta, wInduk, wNisn, wNama, wJk, wKelas];
            for (let idx = 0; idx < targetRowCount; idx++) {
                const globalIdx = p * rowsPerPage + idx + 1;
                const st = sliceStudents[idx] ?? null;
                const ry = y - rowH;
                const vals = st
                    ? [
                        String(globalIdx),
                        st.nomor_peserta ?? '-',
                        st.nipd || '-',
                        st.nisn || '-',
                        (st.nama || '').toUpperCase(),
                        st.jk,
                        st.kelas,
                    ]
                    : [String(globalIdx), '-', '-', '-', '', '-', '-'];
                let rx = marginX;
                colWidths.forEach((cw, ci) => {
                    page.drawRectangle({
                        x: rx,
                        y: ry,
                        width: cw,
                        height: rowH,
                        borderWidth: 0.55,
                        borderColor: borderCol,
                    });
                    if (ci === 4) {
                        if (vals[ci]) {
                            page.drawText(truncateText(vals[ci], fontRegular, textSize, cw - 6), {
                                x: rx + 3,
                                y: ry + (rowH - textSize) / 2 + 1.5,
                                size: textSize,
                                font: fontRegular,
                                color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                            });
                        }
                    }
                    else {
                        drawCenteredTextInCell(page, vals[ci], rx, ry, cw, rowH, fontRegular, textSize);
                    }
                    rx += cw;
                });
                y = ry;
            }
            page.drawRectangle({
                x: marginX,
                y,
                width: tblW,
                height: hdrBottomY + fullHdrH - y,
                borderWidth: 1.1,
                borderColor: borderCol,
            });
        }
    }
    return pdfDoc.save();
}
/**
 * MODUL 12B: Daftar Hadir Peserta per Ruangan (A4 Portrait)
 * Font Tahoma 10 pt, margin minimal (16 pt), nama peserta, hari & mapel UPPERCASE.
 */
async function generateDaftarHadirPdf(params) {
    const { event, school, rooms = [], hari = '', tanggal = '', jamKe, waktu, mataUjianLabel, sessions, assets } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const kopUtuhImg = school.kop_mode === 'utuh' ? await tryEmbedImage(pdfDoc, assets?.kopUtuhBytes) : null;
    const sessionList = sessions && sessions.length > 0
        ? sessions
        : [
            {
                hari,
                tanggal,
                jamKe,
                waktu,
                mataUjianLabel,
                rooms,
            },
        ];
    const marginX = 16;
    const tblW = A4_WIDTH - marginX * 2; // 563.28 pt
    const wUrt = 25;
    const wPeserta = 44;
    const wInduk = 60;
    const wNisn = 66;
    const wJk = 24;
    const wKls = 34;
    const wParaf = 104;
    const wNama = tblW - wUrt - wPeserta - wInduk - wNisn - wJk - wKls - wParaf; // 206.28 pt
    const noGroupW = wUrt + wPeserta + wInduk + wNisn;
    const hdrFill = (0, pdf_lib_1.rgb)(0.75, 0.75, 0.75);
    const borderCol = (0, pdf_lib_1.rgb)(0.08, 0.08, 0.08);
    const textSize = 10;
    if (event.jenis === 'ASAJ') {
        const asajMarginX = 24;
        const asajTblW = A4_WIDTH - asajMarginX * 2; // 547.28 pt
        const awUrt = 26;
        const awPeserta = 90;
        const awJk = 24;
        const awKls = 40;
        const awParaf = 164;
        const awNama = asajTblW - awUrt - awPeserta - awJk - awKls - awParaf; // 203.28 pt
        const emptyGrayFill = (0, pdf_lib_1.rgb)(0.84, 0.84, 0.84);
        const lokasiPengesahan = sanitizePdfText(school.lokasi_pengesahan || '').trim();
        const pengesahanMonthYear = (() => {
            if (!school.tanggal_pengesahan)
                return '';
            const formatted = formatTanggalIndoLong(school.tanggal_pengesahan);
            const parts = formatted.split(/\s+/);
            return parts.length >= 3 ? parts.slice(1).join(' ') : formatted;
        })();
        for (const sess of sessionList) {
            const hasDateInfo = Boolean((sess.hari && sess.hari.trim()) || (sess.tanggal && sess.tanggal.trim()));
            const baseHariTanggal = hasDateInfo ? formatHariTanggalLong(sess.hari, sess.tanggal) : '';
            const jamSuffix = hasDateInfo && sess.jamKe
                ? ` (Jam ke-${sess.jamKe}${sess.waktu ? ` · ${sess.waktu}` : ''})`
                : '';
            const hariTanggalVal = `${baseHariTanggal}${jamSuffix}`;
            const rightSigDateLine = hasDateInfo && sess.tanggal
                ? [lokasiPengesahan, formatTanggalIndoLong(sess.tanggal)].filter(Boolean).join(', ')
                : lokasiPengesahan && pengesahanMonthYear
                    ? `${lokasiPengesahan},        ${pengesahanMonthYear}`
                    : lokasiPengesahan
                        ? `${lokasiPengesahan},`
                        : pengesahanMonthYear;
            for (const rItem of sess.rooms) {
                const mapelUpper = (rItem.mataUjianLabel ?? sess.mataUjianLabel ?? '').trim().toUpperCase();
                const sorted = sortAsajRoomRosterStudents(rItem.students);
                const rowsPerPage = sorted.length <= 20 ? 20 : 26;
                const totalRowsForRoom = sorted.length <= 20 ? 20 : Math.max(20, Math.ceil(sorted.length / 2) * 2);
                const totalPages = Math.max(1, Math.ceil(totalRowsForRoom / rowsPerPage));
                for (let p = 0; p < totalPages; p++) {
                    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
                    const titleBottomY = drawAsajRoomSheetHeader({
                        page,
                        marginX: asajMarginX,
                        tblW: asajTblW,
                        fontRegular,
                        fontBold,
                        school,
                        event,
                        roomName: rItem.room.nama,
                        docTitle: 'DAFTAR HADIR PESERTA',
                        logoImg,
                        kopUtuhImg,
                    });
                    let infoY = titleBottomY - 12;
                    const colonX = asajMarginX + 112;
                    const maxInfoW = asajTblW - 122;
                    page.drawText('Hari / Tanggal', {
                        x: asajMarginX,
                        y: infoY,
                        size: 10,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                    page.drawText(':', { x: colonX, y: infoY, size: 10, font: fontBold, color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05) });
                    if (hariTanggalVal) {
                        page.drawText(truncateText(hariTanggalVal, fontRegular, 10, maxInfoW), {
                            x: colonX + 8,
                            y: infoY,
                            size: 10,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                        });
                    }
                    infoY -= 16;
                    page.drawText('Mata Pelajaran', {
                        x: asajMarginX,
                        y: infoY,
                        size: 10,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                    page.drawText(':', { x: colonX, y: infoY, size: 10, font: fontBold, color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05) });
                    if (mapelUpper) {
                        page.drawText(truncateText(mapelUpper, fontRegular, 10, maxInfoW), {
                            x: colonX + 8,
                            y: infoY,
                            size: 10,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                        });
                    }
                    let y = infoY - 10;
                    const hdrH = 26;
                    const hdrBottomY = y - hdrH;
                    const cols = [
                        { label: 'No.', sub: 'Urt', w: awUrt },
                        { label: 'No. PESERTA', sub: '', w: awPeserta },
                        { label: 'NAMA PESERTA', sub: '', w: awNama },
                        { label: 'JK', sub: '', w: awJk },
                        { label: 'KELAS', sub: '', w: awKls },
                        { label: 'TANDA TANGAN', sub: '', w: awParaf },
                    ];
                    let sx = asajMarginX;
                    for (const col of cols) {
                        page.drawRectangle({
                            x: sx,
                            y: hdrBottomY,
                            width: col.w,
                            height: hdrH,
                            color: hdrFill,
                            borderWidth: 0.75,
                            borderColor: borderCol,
                        });
                        if (col.sub) {
                            drawTwoLineHeaderInCell(page, col.label, col.sub, sx, hdrBottomY, col.w, hdrH, fontBold, 9);
                        }
                        else {
                            drawCenteredTextInCell(page, col.label, sx, hdrBottomY, col.w, hdrH, fontBold, 9.5);
                        }
                        sx += col.w;
                    }
                    // Double line under header
                    page.drawLine({
                        start: { x: asajMarginX, y: hdrBottomY - 2 },
                        end: { x: asajMarginX + asajTblW, y: hdrBottomY - 2 },
                        thickness: 0.7,
                        color: borderCol,
                    });
                    y = hdrBottomY - 2;
                    const dataTopY = y;
                    const startIdx = p * rowsPerPage;
                    const targetRowCount = Math.min(rowsPerPage, totalRowsForRoom - startIdx);
                    const sliceStudents = sorted.slice(startIdx, startIdx + targetRowCount);
                    const rowH = sorted.length <= 20 ? 19.8 : 16.4;
                    const dataCols = [awUrt, awPeserta, awNama, awJk, awKls];
                    const parafX = asajMarginX + asajTblW - awParaf;
                    const parafMidX = parafX + awParaf / 2;
                    const asajTextSize = 9.5;
                    for (let idx = 0; idx < targetRowCount; idx++) {
                        const globalIdx = startIdx + idx + 1;
                        const st = sliceStudents[idx] ?? null;
                        const ry = y - rowH;
                        const vals = st
                            ? [
                                String(globalIdx),
                                st.nomor_peserta ?? '-',
                                (st.nama || '').toUpperCase(),
                                st.jk,
                                st.kelas,
                            ]
                            : [String(globalIdx), '', '', '', ''];
                        let rx = asajMarginX;
                        dataCols.forEach((cw, ci) => {
                            const isEmptyDataCell = st === null && ci > 0;
                            page.drawRectangle({
                                x: rx,
                                y: ry,
                                width: cw,
                                height: rowH,
                                ...(isEmptyDataCell ? { color: emptyGrayFill } : {}),
                                borderWidth: 0.6,
                                borderColor: borderCol,
                            });
                            if (ci === 2) {
                                if (vals[ci]) {
                                    page.drawText(truncateText(vals[ci], fontRegular, asajTextSize, cw - 8), {
                                        x: rx + 4,
                                        y: ry + (rowH - asajTextSize) / 2 + 1.5,
                                        size: asajTextSize,
                                        font: fontRegular,
                                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                                    });
                                }
                            }
                            else if (vals[ci]) {
                                drawCenteredTextInCell(page, vals[ci], rx, ry, cw, rowH, fontRegular, asajTextSize);
                            }
                            rx += cw;
                        });
                        // Zig-zag 2-row merged signature cells (left half odd, right half even)
                        if (idx % 2 === 1 || idx === targetRowCount - 1) {
                            page.drawLine({
                                start: { x: parafX, y: ry },
                                end: { x: parafX + awParaf, y: ry },
                                thickness: 0.55,
                                color: borderCol,
                            });
                        }
                        if (idx % 2 === 0) {
                            page.drawText(String(globalIdx), {
                                x: parafX + 3,
                                y: ry + rowH - 9.5,
                                size: 8.5,
                                font: fontRegular,
                                color: (0, pdf_lib_1.rgb)(0.1, 0.1, 0.1),
                            });
                        }
                        else {
                            page.drawText(String(globalIdx), {
                                x: parafMidX + 3,
                                y: ry + 3,
                                size: 8.5,
                                font: fontRegular,
                                color: (0, pdf_lib_1.rgb)(0.1, 0.1, 0.1),
                            });
                        }
                        y = ry;
                    }
                    // Vertical lines for TANDA TANGAN column (outer + center divider)
                    page.drawLine({
                        start: { x: parafX, y },
                        end: { x: parafX, y: dataTopY },
                        thickness: 0.6,
                        color: borderCol,
                    });
                    page.drawLine({
                        start: { x: parafMidX, y },
                        end: { x: parafMidX, y: dataTopY },
                        thickness: 0.55,
                        color: borderCol,
                    });
                    page.drawLine({
                        start: { x: parafX + awParaf, y },
                        end: { x: parafX + awParaf, y: dataTopY },
                        thickness: 0.6,
                        color: borderCol,
                    });
                    // Outer table border
                    page.drawRectangle({
                        x: asajMarginX,
                        y,
                        width: asajTblW,
                        height: hdrBottomY + hdrH - y,
                        borderWidth: 1.2,
                        borderColor: borderCol,
                    });
                    // Dual Pengawas Ruang signature block on last page with generous vertical space & underline
                    if (p === totalPages - 1) {
                        const sigGap = 60; // ~2.12 cm ruang tanda tangan pengawas
                        const sigDateY = Math.max(24 + sigGap + 15, y - 24);
                        const sigLabelY = sigDateY - 14;
                        const sigLineY = sigLabelY - sigGap;
                        const leftSigX = asajMarginX + 24;
                        const sigLineW = 148;
                        page.drawText('Pengawas Ruang,', {
                            x: leftSigX,
                            y: sigLabelY,
                            size: 10,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                        });
                        page.drawLine({
                            start: { x: leftSigX, y: sigLineY },
                            end: { x: leftSigX + sigLineW, y: sigLineY },
                            thickness: 0.9,
                            color: borderCol,
                        });
                        if (rightSigDateLine) {
                            page.drawText(truncateText(rightSigDateLine, fontRegular, 10, awParaf + 10), {
                                x: parafX,
                                y: sigDateY,
                                size: 10,
                                font: fontRegular,
                                color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                            });
                        }
                        page.drawText('Pengawas Ruang,', {
                            x: parafX,
                            y: sigLabelY,
                            size: 10,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                        });
                        page.drawLine({
                            start: { x: parafX, y: sigLineY },
                            end: { x: parafX + sigLineW, y: sigLineY },
                            thickness: 0.9,
                            color: borderCol,
                        });
                    }
                }
            }
        }
        return pdfDoc.save();
    }
    for (const sess of sessionList) {
        const hasDateInfo = Boolean((sess.hari && sess.hari.trim()) || (sess.tanggal && sess.tanggal.trim()));
        const baseHariTanggal = hasDateInfo ? formatHariTanggalLong(sess.hari, sess.tanggal) : '';
        const jamSuffix = hasDateInfo && sess.jamKe
            ? ` (Jam ke-${sess.jamKe}${sess.waktu ? ` · ${sess.waktu}` : ''})`
            : '';
        const hariTanggalVal = `${baseHariTanggal}${jamSuffix}`;
        for (const rItem of sess.rooms) {
            const mapelUpper = (rItem.mataUjianLabel ?? sess.mataUjianLabel ?? '').trim().toUpperCase();
            const sorted = sortRoomRosterStudents(rItem.students);
            const rowsPerPage = 40;
            const totalRowsForRoom = Math.max(2, Math.ceil(sorted.length / 2) * 2);
            const totalPages = Math.max(1, Math.ceil(totalRowsForRoom / rowsPerPage));
            for (let p = 0; p < totalPages; p++) {
                const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
                const titleBottomY = drawRoomSheetHeader({
                    page,
                    marginX,
                    tblW,
                    fontRegular,
                    fontBold,
                    school,
                    event,
                    roomName: rItem.room.nama,
                    docTitle: 'DAFTAR HADIR PESERTA',
                    logoImg,
                    kopUtuhImg,
                });
                // Hari / Tanggal & Mata Pelajaran lines (Tahoma 10 pt)
                let infoY = titleBottomY - 11;
                const colonX = marginX + 106;
                const lineEndX = marginX + 410;
                page.drawText('Hari / Tanggal', {
                    x: marginX,
                    y: infoY,
                    size: textSize,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                });
                page.drawText(':', { x: colonX, y: infoY, size: textSize, font: fontBold, color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05) });
                if (hariTanggalVal) {
                    page.drawText(truncateText(hariTanggalVal, fontRegular, textSize, lineEndX - colonX - 8), {
                        x: colonX + 6,
                        y: infoY,
                        size: textSize,
                        font: fontRegular,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                }
                page.drawLine({
                    start: { x: colonX, y: infoY - 3 },
                    end: { x: lineEndX, y: infoY - 3 },
                    thickness: 0.7,
                    color: borderCol,
                });
                infoY -= 12.5;
                page.drawText('Mata Pelajaran', {
                    x: marginX,
                    y: infoY,
                    size: textSize,
                    font: fontBold,
                    color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                });
                page.drawText(':', { x: colonX, y: infoY, size: textSize, font: fontBold, color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05) });
                if (mapelUpper) {
                    page.drawText(truncateText(mapelUpper, fontRegular, textSize, lineEndX - colonX - 8), {
                        x: colonX + 6,
                        y: infoY,
                        size: textSize,
                        font: fontRegular,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                }
                page.drawLine({
                    start: { x: colonX, y: infoY - 3 },
                    end: { x: lineEndX, y: infoY - 3 },
                    thickness: 0.7,
                    color: borderCol,
                });
                let y = infoY - 5;
                // Two-tier Table Header
                const topHdrH = 12;
                const botHdrH = 20;
                const fullHdrH = topHdrH + botHdrH;
                const hdrBottomY = y - fullHdrH;
                page.drawRectangle({
                    x: marginX,
                    y: y - topHdrH,
                    width: noGroupW,
                    height: topHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawCenteredTextInCell(page, 'No', marginX, y - topHdrH, noGroupW, topHdrH, fontBold, textSize);
                let sx = marginX;
                page.drawRectangle({
                    x: sx,
                    y: hdrBottomY,
                    width: wUrt,
                    height: botHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawCenteredTextInCell(page, 'Urt', sx, hdrBottomY, wUrt, botHdrH, fontBold, textSize);
                sx += wUrt;
                page.drawRectangle({
                    x: sx,
                    y: hdrBottomY,
                    width: wPeserta,
                    height: botHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawCenteredTextInCell(page, 'Peserta', sx, hdrBottomY, wPeserta, botHdrH, fontBold, textSize);
                sx += wPeserta;
                page.drawRectangle({
                    x: sx,
                    y: hdrBottomY,
                    width: wInduk,
                    height: botHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawTwoLineHeaderInCell(page, 'Induk', 'Sekolah', sx, hdrBottomY, wInduk, botHdrH, fontBold, 9.5);
                sx += wInduk;
                page.drawRectangle({
                    x: sx,
                    y: hdrBottomY,
                    width: wNisn,
                    height: botHdrH,
                    color: hdrFill,
                    borderWidth: 0.7,
                    borderColor: borderCol,
                });
                drawCenteredTextInCell(page, 'NISN', sx, hdrBottomY, wNisn, botHdrH, fontBold, textSize);
                sx += wNisn;
                const fullCols = [
                    { label: 'Nama Peserta', w: wNama },
                    { label: 'JK', w: wJk },
                    { label: 'KLS', w: wKls },
                    { label: 'Paraf', w: wParaf },
                ];
                for (const fc of fullCols) {
                    page.drawRectangle({
                        x: sx,
                        y: hdrBottomY,
                        width: fc.w,
                        height: fullHdrH,
                        color: hdrFill,
                        borderWidth: 0.7,
                        borderColor: borderCol,
                    });
                    drawCenteredTextInCell(page, fc.label, sx, hdrBottomY, fc.w, fullHdrH, fontBold, textSize);
                    sx += fc.w;
                }
                y = hdrBottomY;
                const startIdx = p * rowsPerPage;
                const targetRowCount = Math.min(rowsPerPage, totalRowsForRoom - startIdx);
                const sliceStudents = sorted.slice(startIdx, startIdx + targetRowCount);
                const rowH = targetRowCount > 35 ? 13.0 : 14.3;
                const dataCols = [wUrt, wPeserta, wInduk, wNisn, wNama, wJk, wKls];
                const parafX = marginX + tblW - wParaf;
                for (let idx = 0; idx < targetRowCount; idx++) {
                    const globalIdx = p * rowsPerPage + idx + 1;
                    const st = sliceStudents[idx] ?? null;
                    const ry = y - rowH;
                    const vals = st
                        ? [
                            String(globalIdx),
                            st.nomor_peserta ?? '-',
                            st.nipd || '-',
                            st.nisn || '-',
                            (st.nama || '').toUpperCase(),
                            st.jk,
                            st.kelas,
                        ]
                        : [String(globalIdx), '-', '-', '-', '', '-', '-'];
                    let rx = marginX;
                    dataCols.forEach((cw, ci) => {
                        page.drawRectangle({
                            x: rx,
                            y: ry,
                            width: cw,
                            height: rowH,
                            borderWidth: 0.55,
                            borderColor: borderCol,
                        });
                        if (ci === 4) {
                            if (vals[ci]) {
                                page.drawText(truncateText(vals[ci], fontRegular, textSize, cw - 6), {
                                    x: rx + 3,
                                    y: ry + (rowH - textSize) / 2 + 1.5,
                                    size: textSize,
                                    font: fontRegular,
                                    color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                                });
                            }
                        }
                        else {
                            drawCenteredTextInCell(page, vals[ci], rx, ry, cw, rowH, fontRegular, textSize);
                        }
                        rx += cw;
                    });
                    page.drawLine({
                        start: { x: parafX, y: ry },
                        end: { x: parafX, y: ry + rowH },
                        thickness: 0.55,
                        color: borderCol,
                    });
                    page.drawLine({
                        start: { x: parafX + wParaf, y: ry },
                        end: { x: parafX + wParaf, y: ry + rowH },
                        thickness: 0.55,
                        color: borderCol,
                    });
                    if (idx % 2 === 0) {
                        page.drawLine({
                            start: { x: parafX, y: ry + rowH },
                            end: { x: parafX + wParaf, y: ry + rowH },
                            thickness: 0.55,
                            color: borderCol,
                        });
                    }
                    if (idx % 2 === 1 || idx === targetRowCount - 1) {
                        page.drawLine({
                            start: { x: parafX, y: ry },
                            end: { x: parafX + wParaf, y: ry },
                            thickness: 0.55,
                            color: borderCol,
                        });
                    }
                    if (idx % 2 === 0) {
                        page.drawText(String(globalIdx), {
                            x: parafX + 3,
                            y: ry + rowH - 10,
                            size: 9,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.15, 0.15, 0.15),
                        });
                    }
                    else {
                        page.drawText(String(globalIdx), {
                            x: parafX + wParaf * 0.48,
                            y: ry + 3,
                            size: 9,
                            font: fontRegular,
                            color: (0, pdf_lib_1.rgb)(0.15, 0.15, 0.15),
                        });
                    }
                    y = ry;
                }
                page.drawRectangle({
                    x: marginX,
                    y,
                    width: tblW,
                    height: hdrBottomY + fullHdrH - y,
                    borderWidth: 1.1,
                    borderColor: borderCol,
                });
                if (p === totalPages - 1) {
                    const sigGap = 60; // ~2.12 cm ruang tanda tangan pengawas
                    const footerLabelY = Math.max(18 + sigGap, y - 14);
                    page.drawText('Paraf Pengawas,', {
                        x: parafX,
                        y: footerLabelY,
                        size: textSize,
                        font: fontBold,
                        color: (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05),
                    });
                    page.drawLine({
                        start: { x: parafX, y: footerLabelY - sigGap },
                        end: { x: marginX + tblW, y: footerLabelY - sigGap },
                        thickness: 0.9,
                        color: borderCol,
                    });
                }
            }
        }
    }
    return pdfDoc.save();
}
/**
 * MODUL 12C: Label Nomor Meja
 * - Non-ASAJ: Simpel & Besar (20 label per halaman A4: 2 kolom x 10 baris, Tahoma Bold)
 * - ASAJ: 10 x 7 cm (identik Kartu Peserta ASAJ tanpa tabel Jadwal, 8 label per halaman A4: 2 kolom x 4 baris)
 */
async function generateNomorMejaPdf(params) {
    const { event, plans, school, assets, photoMap } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    if (event.jenis === 'ASAJ') {
        const fallbackSchool = school ?? {
            id: 1,
            nama_sekolah: 'SEKOLAH',
            alamat: '',
            npsn: '',
            logo_path: '',
            logo_kiri_path: '',
            kop_utuh_path: '',
            kop_mode: 'otomatis',
            ttd_kepsek_path: '',
            nama_kepsek: '-',
            nip_kepsek: '-',
        };
        const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
        const logoKiriImg = await tryEmbedImage(pdfDoc, assets?.logoKiriBytes);
        const ttdImg = await tryEmbedImage(pdfDoc, assets?.ttdBytes);
        const lokasiPengesahan = sanitizePdfText(fallbackSchool.lokasi_pengesahan || '').trim();
        const tglPengesahan = fallbackSchool.tanggal_pengesahan
            ? formatTanggalIndoLong(fallbackSchool.tanggal_pengesahan)
            : '';
        const pengesahanLine = [lokasiPengesahan, tglPengesahan].filter(Boolean).join(', ');
        const entries = [];
        for (const plan of plans) {
            const sortedDesks = [...plan.desks].sort((a, b) => a.mejaNo - b.mejaNo);
            for (const desk of sortedDesks) {
                const seat = [...desk.seats].sort((a, b) => a.col - b.col)[0];
                if (seat?.student) {
                    entries.push({ student: seat.student, roomName: plan.roomName });
                }
            }
        }
        const panelW = 100 * MM; // 10 cm
        const panelH = 70 * MM; // 7 cm
        const colGap = 4 * MM;
        const rowGap = 3 * MM;
        const totalW = panelW * 2 + colGap; // 204 mm
        const startX = (A4_WIDTH - totalW) / 2;
        const topMargin = (A4_HEIGHT - (panelH * 4 + rowGap * 3)) / 2;
        for (let i = 0; i < entries.length; i += 8) {
            const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            // Dashed cut lines
            const midX = startX + panelW + colGap / 2;
            page.drawLine({
                start: { x: midX, y: 8 },
                end: { x: midX, y: A4_HEIGHT - 8 },
                thickness: 0.35,
                dashArray: [3, 3],
                color: (0, pdf_lib_1.rgb)(0.7, 0.72, 0.78),
            });
            for (let slot = 0; slot < 8 && i + slot < entries.length; slot++) {
                const { student, roomName } = entries[i + slot];
                const col = slot % 2;
                const row = Math.floor(slot / 2);
                const cardX = startX + col * (panelW + colGap);
                const cardY = A4_HEIGHT - topMargin - (row + 1) * panelH - row * rowGap;
                if (col === 0 && row > 0) {
                    const cutY = cardY + panelH + rowGap / 2;
                    page.drawLine({
                        start: { x: 8, y: cutY },
                        end: { x: A4_WIDTH - 8, y: cutY },
                        thickness: 0.35,
                        dashArray: [3, 3],
                        color: (0, pdf_lib_1.rgb)(0.7, 0.72, 0.78),
                    });
                }
                await drawAsajFrontCardPanel({
                    pdfDoc,
                    page,
                    x: cardX,
                    y: cardY,
                    w: panelW,
                    h: panelH,
                    event,
                    school: fallbackSchool,
                    student,
                    roomName,
                    photoBytes: photoMap?.get(student.id) ?? null,
                    fontRegular,
                    fontBold,
                    logoKiriImg,
                    logoImg,
                    ttdImg,
                    pengesahanLine,
                });
            }
        }
        return pdfDoc.save();
    }
    const marginX = 18;
    const marginY = 16;
    const cols = 2;
    const rows = 10;
    const perPage = cols * rows;
    const colGap = 10;
    const rowGap = 7;
    const cardW = (A4_WIDTH - marginX * 2 - colGap) / cols;
    const cardH = (A4_HEIGHT - marginY * 2 - rowGap * (rows - 1)) / rows;
    const hdrH = 24;
    const bodyH = cardH - hdrH;
    const halfW = cardW / 2;
    const hdrFill = (0, pdf_lib_1.rgb)(0.84, 0.84, 0.84);
    const borderCol = (0, pdf_lib_1.rgb)(0.06, 0.06, 0.06);
    const textCol = (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05);
    for (const plan of plans) {
        if (plan.desks.length === 0)
            continue;
        const isSingleDesk = Boolean(plan.singlePerDesk);
        const badge = extractRoomBadgeCode(plan.roomName);
        const roomPrefix = badge.isNumeric ? `R. ${badge.code}` : sanitizePdfText(plan.roomName.toUpperCase());
        for (let start = 0; start < plan.desks.length; start += perPage) {
            const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            const pageDesks = plan.desks.slice(start, start + perPage);
            for (let slot = 0; slot < pageDesks.length; slot++) {
                const desk = pageDesks[slot];
                const col = Math.floor(slot / rows);
                const row = slot % rows;
                const x = marginX + col * (cardW + colGap);
                const y = A4_HEIGHT - marginY - (row + 1) * cardH - row * rowGap;
                page.drawRectangle({
                    x,
                    y: y + bodyH,
                    width: cardW,
                    height: hdrH,
                    color: hdrFill,
                    borderWidth: 1.2,
                    borderColor: borderCol,
                });
                const deskLabel = `${roomPrefix} - ${desk.mejaNo}`;
                drawCenteredTextInCell(page, deskLabel, x, y + bodyH, cardW, hdrH, fontBold, 15.5, textCol);
                const orderedSeats = [...desk.seats].sort((a, b) => a.col - b.col);
                if (isSingleDesk) {
                    const seat = orderedSeats[0];
                    page.drawRectangle({
                        x,
                        y,
                        width: cardW,
                        height: bodyH,
                        borderWidth: 1.2,
                        borderColor: borderCol,
                    });
                    const numText = seat?.student?.nomor_peserta ? sanitizePdfText(seat.student.nomor_peserta) : '-';
                    let numSize = 34;
                    const maxNumW = cardW - 14;
                    while (numSize > 16 && fontBold.widthOfTextAtSize(numText, numSize) > maxNumW) {
                        numSize -= 2;
                    }
                    drawCenteredTextInCell(page, numText, x, y, cardW, bodyH, fontBold, numSize, textCol);
                }
                else {
                    for (let si = 0; si < 2; si++) {
                        const seat = orderedSeats[si];
                        const sx = x + si * halfW;
                        page.drawRectangle({
                            x: sx,
                            y,
                            width: halfW,
                            height: bodyH,
                            borderWidth: 1.2,
                            borderColor: borderCol,
                        });
                        const numText = seat?.student?.nomor_peserta ? sanitizePdfText(seat.student.nomor_peserta) : '-';
                        let numSize = 32;
                        const maxNumW = halfW - 10;
                        while (numSize > 14 && fontBold.widthOfTextAtSize(numText, numSize) > maxNumW) {
                            numSize -= 2;
                        }
                        drawCenteredTextInCell(page, numText, sx, y, halfW, bodyH, fontBold, numSize, textCol);
                    }
                }
            }
        }
    }
    return pdfDoc.save();
}
/**
 * MODUL 12D: Denah Tempat Duduk Zigzag per Ruangan
 * - Regular/Umum (A4 Landscape): header abu-abu bold "R. XX - Y" dan 2 sel nomor peserta besar.
 * - Khusus ASAJ (A4 Portrait): 1 meja = 1 kartu peserta dengan Pas Foto, Nomor Peserta, Nama Peserta UPPERCASE, badge R. XX, serta 2 kotak PENGAWAS.
 */
async function generateDenahRuanganPdf(params) {
    const { event, school, plans, photoMap } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontBold } = await embedTahomaFonts(pdfDoc);
    const hdrFill = (0, pdf_lib_1.rgb)(0.84, 0.84, 0.84);
    const borderCol = (0, pdf_lib_1.rgb)(0.06, 0.06, 0.06);
    const textCol = (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05);
    if (event.jenis === 'ASAJ') {
        const embeddedPhotos = new Map();
        const getEmbeddedPhoto = async (studentId) => {
            if (embeddedPhotos.has(studentId))
                return embeddedPhotos.get(studentId) ?? null;
            const bytes = photoMap?.get(studentId) ?? null;
            const img = await tryEmbedImage(pdfDoc, bytes);
            embeddedPhotos.set(studentId, img);
            return img;
        };
        for (const plan of plans) {
            const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            const margin = 24;
            const areaW = A4_WIDTH - margin * 2; // 547.28 pt
            // Top-right rounded room badge R. XX
            const badgeW = 104;
            const badgeH = 32;
            const badgeX = A4_WIDTH - margin - badgeW;
            const badgeBottomY = A4_HEIGHT - 66;
            drawAsajRoomBadge(page, badgeX, badgeBottomY, badgeW, badgeH, plan.roomName, fontBold);
            // Centered Title lines
            const titleMaxW = areaW - (badgeW + 14) * 2;
            const titleLines = [
                { text: 'DENAH TEMPAT DUDUK', size: 11, y: A4_HEIGHT - 36 },
                { text: event.nama.toUpperCase(), size: 10.5, y: A4_HEIGHT - 50 },
                { text: school.nama_sekolah.toUpperCase(), size: 10.5, y: A4_HEIGHT - 64 },
                { text: `TAHUN AJARAN ${event.tahun_ajaran}`, size: 10.5, y: A4_HEIGHT - 78 },
            ];
            for (const tl of titleLines) {
                const fitted = truncateText(tl.text, fontBold, tl.size, titleMaxW);
                const tw = fontBold.widthOfTextAtSize(fitted, tl.size);
                page.drawText(fitted, {
                    x: A4_WIDTH / 2 - tw / 2,
                    y: tl.y,
                    size: tl.size,
                    font: fontBold,
                    color: textCol,
                });
            }
            // Left and right gray PENGAWAS boxes below title/badge
            const pengawasW = 104;
            const pengawasH = 20;
            const pengawasY = A4_HEIGHT - 102;
            page.drawRectangle({
                x: margin,
                y: pengawasY,
                width: pengawasW,
                height: pengawasH,
                color: hdrFill,
                borderWidth: 1.4,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'PENGAWAS', margin, pengawasY, pengawasW, pengawasH, fontBold, 11, textCol);
            const rightPengawasX = A4_WIDTH - margin - pengawasW;
            page.drawRectangle({
                x: rightPengawasX,
                y: pengawasY,
                width: pengawasW,
                height: pengawasH,
                color: hdrFill,
                borderWidth: 1.4,
                borderColor: borderCol,
            });
            drawCenteredTextInCell(page, 'PENGAWAS', rightPengawasX, pengawasY, pengawasW, pengawasH, fontBold, 11, textCol);
            // Grid of student cards (photo + nomor_peserta + uppercase name)
            const gridTopY = pengawasY - 22;
            const gridBottomY = 24;
            const gridH = gridTopY - gridBottomY;
            const desksPerRow = Math.max(1, plan.desksPerRow);
            const totalRows = Math.max(1, plan.rows);
            const gapX = 16;
            const gapY = 10;
            const cardW = (areaW - gapX * (desksPerRow - 1)) / desksPerRow;
            const cardH = Math.min(132, (gridH - gapY * (totalRows - 1)) / totalRows);
            const nameAreaH = Math.max(24, cardH * 0.27);
            const numBandH = Math.max(14, cardH * 0.14);
            const photoAreaH = cardH - nameAreaH - numBandH;
            for (const desk of plan.desks) {
                const orderedSeats = [...desk.seats].sort((a, b) => a.col - b.col);
                const student = orderedSeats[0]?.student ?? null;
                const dx = margin + (desk.deskCol - 1) * (cardW + gapX);
                const dy = gridTopY - desk.row * cardH - (desk.row - 1) * gapY;
                // Outer card box
                page.drawRectangle({
                    x: dx,
                    y: dy,
                    width: cardW,
                    height: cardH,
                    color: (0, pdf_lib_1.rgb)(1, 1, 1),
                    borderWidth: 1,
                    borderColor: borderCol,
                });
                // Horizontal dividers
                page.drawLine({
                    start: { x: dx, y: dy + nameAreaH },
                    end: { x: dx + cardW, y: dy + nameAreaH },
                    thickness: 0.9,
                    color: borderCol,
                });
                page.drawLine({
                    start: { x: dx, y: dy + nameAreaH + numBandH },
                    end: { x: dx + cardW, y: dy + nameAreaH + numBandH },
                    thickness: 0.9,
                    color: borderCol,
                });
                if (student) {
                    // Top: Pas Foto centered (atau dummy portrait jika belum upload foto)
                    const img = await getEmbeddedPhoto(student.id);
                    const maxPhotoH = Math.max(16, photoAreaH - 6);
                    const maxPhotoW = Math.min(cardW - 10, maxPhotoH * 0.72);
                    if (img) {
                        const dims = img.scaleToFit(maxPhotoW, maxPhotoH);
                        page.drawImage(img, {
                            x: dx + (cardW - dims.width) / 2,
                            y: dy + nameAreaH + numBandH + (photoAreaH - dims.height) / 2,
                            width: dims.width,
                            height: dims.height,
                        });
                    }
                    else {
                        const px = dx + (cardW - maxPhotoW) / 2;
                        const py = dy + nameAreaH + numBandH + (photoAreaH - maxPhotoH) / 2;
                        drawDummyPortrait(page, px, py, maxPhotoW, maxPhotoH);
                        page.drawRectangle({
                            x: px,
                            y: py,
                            width: maxPhotoW,
                            height: maxPhotoH,
                            borderWidth: 0.55,
                            borderColor: (0, pdf_lib_1.rgb)(0.68, 0.73, 0.8),
                        });
                    }
                    // Middle: Nomor Peserta bold centered
                    const numText = student.nomor_peserta ? sanitizePdfText(student.nomor_peserta) : '-';
                    let numSize = Math.min(9.5, Math.max(7, numBandH * 0.56));
                    while (numSize > 6.5 && fontBold.widthOfTextAtSize(numText, numSize) > cardW - 6) {
                        numSize -= 0.4;
                    }
                    drawCenteredTextInCell(page, numText, dx, dy + nameAreaH, cardW, numBandH, fontBold, numSize, textCol);
                    // Bottom: Nama Peserta bold uppercase wrapped up to 2 lines centered
                    const nameSize = Math.min(8.5, Math.max(6.8, nameAreaH * 0.25));
                    const nameLines = wrapTextLines(student.nama.toUpperCase(), fontBold, nameSize, cardW - 8, 2);
                    const lineStep = nameSize + 2.5;
                    const totalTextH = nameLines.length * lineStep - 2.5;
                    let lineY = dy + (nameAreaH + totalTextH) / 2 - nameSize + 1;
                    for (const line of nameLines) {
                        const lw = fontBold.widthOfTextAtSize(line, nameSize);
                        page.drawText(line, {
                            x: dx + (cardW - lw) / 2,
                            y: lineY,
                            size: nameSize,
                            font: fontBold,
                            color: textCol,
                        });
                        lineY -= lineStep;
                    }
                }
            }
        }
        return pdfDoc.save();
    }
    for (const plan of plans) {
        const isSingleDesk = Boolean(plan.singlePerDesk);
        const page = pdfDoc.addPage([A4_LAND_WIDTH, A4_LAND_HEIGHT]);
        const margin = 16;
        const areaW = A4_LAND_WIDTH - margin * 2;
        const badge = extractRoomBadgeCode(plan.roomName);
        const roomPrefix = badge.isNumeric ? `R. ${badge.code}` : sanitizePdfText(plan.roomName.toUpperCase());
        // Top row: PENGAWAS (left) | Centered Title (middle) | PENGAWAS (right)
        const topH = 44;
        const topBoxY = A4_LAND_HEIGHT - margin - topH;
        const pengawasW = 185;
        page.drawRectangle({
            x: margin,
            y: topBoxY,
            width: pengawasW,
            height: topH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 1.2,
            borderColor: borderCol,
        });
        drawCenteredTextInCell(page, 'PENGAWAS', margin, topBoxY, pengawasW, topH, fontBold, 13, textCol);
        const rightPengawasX = A4_LAND_WIDTH - margin - pengawasW;
        page.drawRectangle({
            x: rightPengawasX,
            y: topBoxY,
            width: pengawasW,
            height: topH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 1.2,
            borderColor: borderCol,
        });
        drawCenteredTextInCell(page, 'PENGAWAS', rightPengawasX, topBoxY, pengawasW, topH, fontBold, 13, textCol);
        const titleMaxW = areaW - pengawasW * 2 - 20;
        const titleLines = [
            { text: 'DENAH TEMPAT DUDUK', size: 11.5, y: topBoxY + 31 },
            { text: event.nama.toUpperCase(), size: 11, y: topBoxY + 17.5 },
            { text: `TA. ${event.tahun_ajaran}`, size: 10.5, y: topBoxY + 4.5 },
        ];
        for (const tl of titleLines) {
            const fitted = truncateText(tl.text, fontBold, tl.size, titleMaxW);
            const tw = fontBold.widthOfTextAtSize(fitted, tl.size);
            page.drawText(fitted, {
                x: A4_LAND_WIDTH / 2 - tw / 2,
                y: tl.y,
                size: tl.size,
                font: fontBold,
                color: textCol,
            });
        }
        const gridTopY = topBoxY - 12;
        const gridBottomY = 16;
        const gridH = gridTopY - gridBottomY;
        const desksPerRow = Math.max(1, plan.desksPerRow);
        const totalRows = Math.max(1, plan.rows);
        const gapX = 10;
        const gapY = 8;
        const deskW = (areaW - gapX * (desksPerRow - 1)) / desksPerRow;
        const deskH = Math.min(92, (gridH - gapY * (totalRows - 1)) / totalRows);
        const hdrH = Math.min(24, Math.max(16, deskH * 0.28));
        const bodyH = deskH - hdrH;
        const halfW = deskW / 2;
        const deskHdrSize = Math.min(15, Math.max(10, hdrH * 0.65));
        for (const desk of plan.desks) {
            const dx = margin + (desk.deskCol - 1) * (deskW + gapX);
            const dy = gridTopY - desk.row * deskH - (desk.row - 1) * gapY;
            page.drawRectangle({
                x: dx,
                y: dy + bodyH,
                width: deskW,
                height: hdrH,
                color: hdrFill,
                borderWidth: 1.2,
                borderColor: borderCol,
            });
            const deskLabel = `${roomPrefix} - ${desk.mejaNo}`;
            drawCenteredTextInCell(page, deskLabel, dx, dy + bodyH, deskW, hdrH, fontBold, deskHdrSize, textCol);
            const orderedSeats = [...desk.seats].sort((a, b) => a.col - b.col);
            if (isSingleDesk) {
                const seat = orderedSeats[0];
                page.drawRectangle({
                    x: dx,
                    y: dy,
                    width: deskW,
                    height: bodyH,
                    color: (0, pdf_lib_1.rgb)(1, 1, 1),
                    borderWidth: 1.2,
                    borderColor: borderCol,
                });
                const numText = seat?.student?.nomor_peserta ? sanitizePdfText(seat.student.nomor_peserta) : '-';
                let numSize = Math.min(32, Math.max(14, bodyH * 0.6));
                const maxNumW = deskW - 12;
                while (numSize > 12 && fontBold.widthOfTextAtSize(numText, numSize) > maxNumW) {
                    numSize -= 2;
                }
                drawCenteredTextInCell(page, numText, dx, dy, deskW, bodyH, fontBold, numSize, textCol);
            }
            else {
                for (let si = 0; si < 2; si++) {
                    const seat = orderedSeats[si];
                    const sx = dx + si * halfW;
                    page.drawRectangle({
                        x: sx,
                        y: dy,
                        width: halfW,
                        height: bodyH,
                        color: (0, pdf_lib_1.rgb)(1, 1, 1),
                        borderWidth: 1.2,
                        borderColor: borderCol,
                    });
                    const numText = seat?.student?.nomor_peserta ? sanitizePdfText(seat.student.nomor_peserta) : '-';
                    let numSize = Math.min(30, Math.max(12, bodyH * 0.56));
                    const maxNumW = halfW - 10;
                    while (numSize > 11 && fontBold.widthOfTextAtSize(numText, numSize) > maxNumW) {
                        numSize -= 2;
                    }
                    drawCenteredTextInCell(page, numText, sx, dy, halfW, bodyH, fontBold, numSize, textCol);
                }
            }
        }
    }
    return pdfDoc.save();
}
/**
 * Generate embedded User Guide PDF (Menu Bantuan Panitia) — Tahoma 10 pt
 */
async function generatePanduanPanitiaPdf() {
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    let page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const margin = 22;
    const maxW = A4_WIDTH - margin * 2;
    let y = A4_HEIGHT - 28;
    page.drawText('PANDUAN PENGGUNAAN SIMPU - PANITIA UJIAN SEKOLAH', {
        x: margin,
        y,
        size: 13,
        font: fontBold,
        color: (0, pdf_lib_1.rgb)(0.08, 0.14, 0.28),
    });
    y -= 16;
    page.drawText('Panduan Langkah demi Langkah untuk Staf Panitia (Offline Desktop)', {
        x: margin,
        y,
        size: 10,
        font: fontRegular,
        color: (0, pdf_lib_1.rgb)(0.35, 0.4, 0.48),
    });
    y -= 12;
    page.drawLine({
        start: { x: margin, y },
        end: { x: A4_WIDTH - margin, y },
        thickness: 1,
        color: (0, pdf_lib_1.rgb)(0.12, 0.22, 0.42),
    });
    y -= 20;
    const steps = [
        ['Data Induk: Master Siswa Tahunan', 'Impor Excel siswa cukup 1x per tahun ajaran (Kelas 7, 8, 9), atur status Santri/Reguler, kelola mutasi masuk/keluar, dan simpan pas foto (.zip nisn.jpg).'],
        ['Alur 1: Event Ujian', 'Buat event ujian baru (ASTS, ASAS, ASAJ, atau ASAT) beserta tahun ajaran, semester, dan tanggal. Khusus ASAJ membatasi peserta Kelas 9 dengan aturan 1 meja 1 peserta.'],
        ['Alur 2: Peserta Event', 'Tarik atau sinkronkan peserta dari Master Siswa (ASAJ otomatis filter Kelas 9), impor Excel event, edit data, atau hapus massal lewat ceklis kiri.'],
        ['Alur 3: Nomor Peserta', 'ASTS/ASAS/ASAT menghasilkan 4 digit ([Tingkat][001..]). Khusus ASAJ menghasilkan pola 02-13-0207-001-8 dengan kode wilayah/sekolah yang dapat diatur.'],
        ['Alur 4: Ruangan & Kapasitas', 'Gunakan pemetaan otomatis Kelas <-> Ruang untuk mengambil kapasitas langsung dari jumlah siswa hasil import, lalu kapasitas tetap bebas diubah.'],
        ['Alur 5: Reguler & Santri', 'Tandai kelas tertentu sebagai Santri jika perlu dipisahkan dari Reguler pada event non-ASAJ.'],
        ['Alur 6: Distribusi & Denah', 'ASTS/ASAS/ASAT memasangkan 2 kelas beda tingkat (2 peserta/meja, L-L & P-P, ganjil di meja depan). ASAJ dibagi berurutan Nomor Peserta (1 meja 1 peserta).'],
        ['Alur 7: Jadwal Ujian', 'Atur jam mulai, durasi, daftar mata pelajaran, dan jadwal per tanggal (manual atau impor Excel).'],
        ['Alur 8: Cetak Dokumen & Arsip ZIP', 'Cetak seluruh PDF (Kartu, Label, Daftar Hadir, Denah Zigzag, Berita Acara, LJK) atau unduh Paket Lengkap (.zip) berisi PDF dan Excel Arsip 3 Sheet.'],
        ['Output Tambahan & Penyimpanan Data', 'Tersedia Rekap Skenario Ruang (Excel/PDF) dan Kartu Ujian Praktik A6 (dengan pilihan mapel untuk Semua, Reguler, atau Santri). Aplikasi dimulai kosong tanpa data dummy; seluruh data tersimpan di SIMPU_Data dengan backup manual (.db).'],
    ];
    for (const [title, body] of steps) {
        if (y < 60) {
            page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
            y = A4_HEIGHT - 28;
        }
        page.drawText(title, {
            x: margin,
            y,
            size: 10.5,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.12, 0.22, 0.42),
        });
        y -= 15;
        const words = body.split(' ');
        let line = '';
        for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (fontRegular.widthOfTextAtSize(test, 10) > maxW - 8) {
                if (y < 30) {
                    page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
                    y = A4_HEIGHT - 28;
                }
                page.drawText(line, { x: margin + 8, y, size: 10, font: fontRegular, color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.25) });
                y -= 14;
                line = w;
            }
            else {
                line = test;
            }
        }
        if (line) {
            if (y < 30) {
                page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
                y = A4_HEIGHT - 28;
            }
            page.drawText(line, { x: margin + 8, y, size: 10, font: fontRegular, color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.25) });
            y -= 18;
        }
    }
    return pdfDoc.save();
}
/**
 * MODUL 13: Rekap Skenario Pembagian Ruang (A4 Landscape)
 * Mendukung 2 format persis seperti dokumen Skenario:
 * - 'detail-lp': Setiap kelas dipecah sub-kolom L & P (seperti Skenario 2)
 * - 'ringkas'  : Ringkasan jumlah peserta per kelas per ruang (seperti Skenario 1)
 */
async function generateSkenarioPdf(params) {
    const { event, school, matrix, mode } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const marginX = 14;
    const marginTop = 16;
    const marginBottom = 14;
    const tableW = A4_LAND_WIDTH - marginX * 2;
    const numClasses = Math.max(1, matrix.classes.length);
    const ruangW = 34;
    const roomTotW = 28;
    const grandTotW = 38;
    const classesAreaW = tableW - ruangW - roomTotW - grandTotW;
    const isDetail = mode === 'detail-lp';
    const subColCount = isDetail ? numClasses * 2 : numClasses;
    const subColW = classesAreaW / Math.max(1, subColCount);
    const classColW = isDetail ? subColW * 2 : subColW;
    const headerRowH = isDetail ? 13 : 14;
    const headerRowsCount = isDetail ? 5 : 4;
    const totalHeaderH = headerRowH * headerRowsCount;
    const titleText = sanitizePdfText(`SKENARIO PEMBAGIAN RUANG ${event.jenis} ${event.semester.toUpperCase()} T.P ${event.tahun_ajaran}`);
    const drawCenteredText = (page, text, x, yBottom, w, h, font, size, color = (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14)) => {
        const clean = sanitizePdfText(text);
        if (!clean)
            return;
        const fitted = truncateText(clean, font, size, Math.max(4, w - 2));
        const tw = font.widthOfTextAtSize(fitted, size);
        page.drawText(fitted, {
            x: x + (w - tw) / 2,
            y: yBottom + (h - size) / 2 + size * 0.14,
            size,
            font,
            color,
        });
    };
    const drawCell = (page, x, yBottom, w, h, options) => {
        if (options?.fill) {
            page.drawRectangle({
                x,
                y: yBottom,
                width: w,
                height: h,
                color: options.fill,
            });
        }
        page.drawRectangle({
            x,
            y: yBottom,
            width: w,
            height: h,
            borderWidth: options?.borderWidth ?? 0.45,
            borderColor: options?.borderColor ?? (0, pdf_lib_1.rgb)(0.18, 0.22, 0.28),
        });
    };
    const maxDataRowsPerPage = 27;
    const totalPages = Math.max(1, Math.ceil(Math.max(1, matrix.rows.length) / maxDataRowsPerPage));
    const headerFontSize = isDetail
        ? numClasses > 28
            ? 5.2
            : numClasses > 22
                ? 6.2
                : 7
        : numClasses > 28
            ? 6.4
            : 7.4;
    const cellFontSize = isDetail
        ? numClasses > 28
            ? 5.2
            : numClasses > 22
                ? 6.2
                : 7.2
        : numClasses > 28
            ? 6.5
            : 7.5;
    for (let p = 0; p < totalPages; p++) {
        const page = pdfDoc.addPage([A4_LAND_WIDTH, A4_LAND_HEIGHT]);
        const pageRows = matrix.rows.slice(p * maxDataRowsPerPage, (p + 1) * maxDataRowsPerPage);
        // Top Title
        const titleY = A4_LAND_HEIGHT - marginTop - 6;
        const titleW = fontBold.widthOfTextAtSize(titleText, 12.5);
        page.drawText(titleText, {
            x: A4_LAND_WIDTH / 2 - titleW / 2,
            y: titleY,
            size: 12.5,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.06, 0.09, 0.14),
        });
        const tblTopY = titleY - 14;
        const availH = tblTopY - marginBottom - 14;
        const dataCount = Math.max(1, pageRows.length);
        const bodyRowH = Math.min(18, Math.max(12, (availH - totalHeaderH) / dataCount));
        const kelasStartX = marginX + ruangW;
        const jumlahStartX = kelasStartX + classesAreaW;
        const jumlahTotalW = roomTotW + grandTotW;
        // 1. RUANG merged header
        const hdrBottomY = tblTopY - totalHeaderH;
        drawCell(page, marginX, hdrBottomY, ruangW, totalHeaderH, {
            fill: (0, pdf_lib_1.rgb)(0.97, 0.98, 0.99),
            borderWidth: 0.7,
        });
        drawCenteredText(page, 'RUANG', marginX, hdrBottomY, ruangW, totalHeaderH, fontBold, 7.5);
        // 2. KELAS top header
        const r1Y = tblTopY - headerRowH;
        drawCell(page, kelasStartX, r1Y, classesAreaW, headerRowH, {
            fill: (0, pdf_lib_1.rgb)(0.97, 0.98, 0.99),
            borderWidth: 0.7,
        });
        drawCenteredText(page, 'KELAS', kelasStartX, r1Y, classesAreaW, headerRowH, fontBold, 7.5);
        // 3. JUMLAH header (rows 1..2)
        const r2Y = tblTopY - headerRowH * 2;
        drawCell(page, jumlahStartX, r2Y, jumlahTotalW, headerRowH * 2, {
            fill: (0, pdf_lib_1.rgb)(0.97, 0.98, 0.99),
            borderWidth: 0.7,
        });
        drawCenteredText(page, 'JUMLAH', jumlahStartX, r2Y, jumlahTotalW, headerRowH * 2, fontBold, 7.5);
        // 4. Class headers & sub-headers
        const r3Y = tblTopY - headerRowH * 3;
        const r4Y = tblTopY - headerRowH * 4;
        const r5Y = tblTopY - headerRowH * 5;
        matrix.classes.forEach((cls, idx) => {
            const cx = kelasStartX + idx * classColW;
            const fillTint = cls.isKhusus ? (0, pdf_lib_1.rgb)(0.94, 0.93, 0.98) : (0, pdf_lib_1.rgb)(1, 1, 1);
            // Row 2: Class label
            drawCell(page, cx, r2Y, classColW, headerRowH, { fill: fillTint });
            drawCenteredText(page, cls.kelas, cx, r2Y, classColW, headerRowH, fontBold, headerFontSize);
            // Row 3: Class total
            drawCell(page, cx, r3Y, classColW, headerRowH, { fill: fillTint });
            drawCenteredText(page, String(cls.total), cx, r3Y, classColW, headerRowH, fontBold, headerFontSize);
            if (isDetail) {
                // Row 4: L | P
                drawCell(page, cx, r4Y, subColW, headerRowH, { fill: (0, pdf_lib_1.rgb)(0.98, 0.98, 0.99) });
                drawCenteredText(page, 'L', cx, r4Y, subColW, headerRowH, fontBold, headerFontSize);
                drawCell(page, cx + subColW, r4Y, subColW, headerRowH, { fill: (0, pdf_lib_1.rgb)(0.98, 0.98, 0.99) });
                drawCenteredText(page, 'P', cx + subColW, r4Y, subColW, headerRowH, fontBold, headerFontSize);
                // Row 5: totalL | totalP
                drawCell(page, cx, r5Y, subColW, headerRowH, { fill: fillTint });
                drawCenteredText(page, String(cls.totalL), cx, r5Y, subColW, headerRowH, fontBold, headerFontSize);
                drawCell(page, cx + subColW, r5Y, subColW, headerRowH, { fill: fillTint });
                drawCenteredText(page, String(cls.totalP), cx + subColW, r5Y, subColW, headerRowH, fontBold, headerFontSize);
            }
            else {
                // Row 4: Distributed verification count per class
                drawCell(page, cx, r4Y, classColW, headerRowH, { fill: fillTint });
                drawCenteredText(page, String(cls.distributedTotal), cx, r4Y, classColW, headerRowH, fontBold, headerFontSize);
            }
        });
        // Right header totals under JUMLAH
        drawCell(page, jumlahStartX, r3Y, jumlahTotalW, headerRowH);
        drawCenteredText(page, String(matrix.grandTotalStudents), jumlahStartX, r3Y, jumlahTotalW, headerRowH, fontBold, 7.5);
        if (isDetail) {
            drawCell(page, jumlahStartX, r4Y, jumlahTotalW, headerRowH);
            drawCell(page, jumlahStartX, r5Y, jumlahTotalW, headerRowH);
            drawCenteredText(page, String(matrix.grandTotalDistributed), jumlahStartX, r5Y, jumlahTotalW, headerRowH, fontBold, 7.5);
        }
        else {
            drawCell(page, jumlahStartX, r4Y, jumlahTotalW, headerRowH);
            drawCenteredText(page, String(matrix.grandTotalDistributed), jumlahStartX, r4Y, jumlahTotalW, headerRowH, fontBold, 7.5);
        }
        // Double separator line below header
        page.drawLine({
            start: { x: marginX, y: hdrBottomY + 1.4 },
            end: { x: marginX + tableW, y: hdrBottomY + 1.4 },
            thickness: 0.7,
            color: (0, pdf_lib_1.rgb)(0.12, 0.16, 0.22),
        });
        // Body rows
        let curY = hdrBottomY;
        pageRows.forEach((row) => {
            const rowBottomY = curY - bodyRowH;
            // RUANG col
            drawCell(page, marginX, rowBottomY, ruangW, bodyRowH, {
                fill: row.grup === 'KHUSUS' ? (0, pdf_lib_1.rgb)(0.96, 0.95, 0.99) : (0, pdf_lib_1.rgb)(1, 1, 1),
            });
            drawCenteredText(page, row.roomCode, marginX, rowBottomY, ruangW, bodyRowH, fontBold, 7.5);
            // Class cells
            matrix.classes.forEach((cls, cIdx) => {
                const cx = kelasStartX + cIdx * classColW;
                const cell = row.cells[cls.kelas];
                const hasVal = Boolean(cell && cell.count > 0);
                if (isDetail) {
                    drawCell(page, cx, rowBottomY, subColW, bodyRowH);
                    drawCell(page, cx + subColW, rowBottomY, subColW, bodyRowH);
                    if (hasVal && cell) {
                        drawCenteredText(page, String(cell.countL), cx, rowBottomY, subColW, bodyRowH, fontRegular, cellFontSize);
                        drawCenteredText(page, String(cell.countP), cx + subColW, rowBottomY, subColW, bodyRowH, fontRegular, cellFontSize);
                    }
                }
                else {
                    drawCell(page, cx, rowBottomY, classColW, bodyRowH);
                    if (hasVal && cell) {
                        drawCenteredText(page, String(cell.count), cx, rowBottomY, classColW, bodyRowH, fontRegular, cellFontSize);
                    }
                }
            });
            // Room total column (warm peach tint like Skenario PDF)
            drawCell(page, jumlahStartX, rowBottomY, roomTotW, bodyRowH, {
                fill: (0, pdf_lib_1.rgb)(0.98, 0.89, 0.8),
            });
            drawCenteredText(page, String(row.totalPeserta), jumlahStartX, rowBottomY, roomTotW, bodyRowH, fontBold, 7.5);
            curY = rowBottomY;
        });
        // Merged Grand Total column on far right (warm amber/terracotta like Skenario PDF)
        const bodyHeight = hdrBottomY - curY;
        if (bodyHeight > 0) {
            drawCell(page, jumlahStartX + roomTotW, curY, grandTotW, bodyHeight, {
                fill: (0, pdf_lib_1.rgb)(0.95, 0.72, 0.56),
                borderWidth: 0.7,
            });
            drawCenteredText(page, String(matrix.grandTotalDistributed), jumlahStartX + roomTotW, curY, grandTotW, bodyHeight, fontBold, 14);
        }
        // Thick outer border matching Skenario PDF
        page.drawRectangle({
            x: marginX,
            y: curY,
            width: tableW,
            height: tblTopY - curY,
            borderWidth: 1.4,
            borderColor: (0, pdf_lib_1.rgb)(0.08, 0.1, 0.14),
        });
        // Subtle footer
        page.drawText(truncateText(`${school.nama_sekolah} · ${event.nama} · Format ${isDetail ? 'Detail L/P' : 'Ringkas per Kelas'} · Hal. ${p + 1}/${totalPages}`, fontRegular, 6.8, tableW), {
            x: marginX,
            y: Math.max(10, curY - 12),
            size: 6.8,
            font: fontRegular,
            color: (0, pdf_lib_1.rgb)(0.45, 0.5, 0.56),
        });
    }
    return pdfDoc.save();
}
function getEventFullTitle(jenis) {
    switch (jenis) {
        case 'ASTS':
            return 'Asesmen Sumatif Tengah Semester (ASTS)';
        case 'ASAS':
            return 'Asesmen Sumatif Akhir Semester (ASAS)';
        case 'ASAJ':
            return 'Asesmen Sumatif Akhir Jenjang (ASAJ)';
        case 'ASAT':
            return 'Asesmen Sumatif Akhir Tahun (ASAT)';
        default:
            return String(jenis);
    }
}
function makeDotsForWidth(font, size, targetWidth) {
    const dotW = Math.max(1, font.widthOfTextAtSize('.', size));
    const count = Math.max(3, Math.floor(targetWidth / dotW));
    let s = '.'.repeat(count);
    while (s.length > 1 && font.widthOfTextAtSize(s, size) > targetWidth) {
        s = s.slice(0, -1);
    }
    return s;
}
/**
 * MODUL 14: Berita Acara Penyelenggaraan Ujian (A4 Portrait)
 * Hanya Judul Event, Tahun Ajaran, Kop & Identitas Sekolah yang diisi otomatis;
 * seluruh isian pelaksanaan (hari/tanggal, waktu, mapel, ruang, jumlah peserta, catatan, pengawas)
 * dibiarkan kosong berupa garis titik-titik untuk ditulis tangan oleh Pengawas Ruang.
 */
async function generateBeritaAcaraPdf(params) {
    const { event, school, assets } = params;
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const kopUtuhImg = school.kop_mode === 'utuh' ? await tryEmbedImage(pdfDoc, assets?.kopUtuhBytes) : null;
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const textCol = (0, pdf_lib_1.rgb)(0.05, 0.05, 0.05);
    const kopMarginX = 36;
    const kopW = A4_WIDTH - kopMarginX * 2;
    const kopTopY = A4_HEIGHT - 18;
    let kopBottomY = kopTopY - 54;
    if (kopUtuhImg) {
        const kopDims = kopUtuhImg.scaleToFit(kopW, 30 * MM);
        page.drawImage(kopUtuhImg, {
            x: kopMarginX,
            y: kopTopY - kopDims.height,
            width: kopDims.width,
            height: kopDims.height,
        });
        kopBottomY = kopTopY - kopDims.height - 14;
    }
    else {
        let textStartX = kopMarginX;
        if (logoImg) {
            const dims = logoImg.scaleToFit(42, 38);
            page.drawImage(logoImg, {
                x: kopMarginX,
                y: kopTopY - dims.height,
                width: dims.width,
                height: dims.height,
            });
            textStartX = kopMarginX + dims.width + 10;
        }
        const textMaxW = Math.max(100, kopMarginX + kopW - textStartX);
        page.drawText(truncateText(school.nama_sekolah.toUpperCase(), fontBold, 13, textMaxW), {
            x: textStartX,
            y: kopTopY - 12,
            size: 13,
            font: fontBold,
            color: (0, pdf_lib_1.rgb)(0.05, 0.25, 0.12),
        });
        page.drawText(truncateText(school.alamat || '-', fontRegular, 10, textMaxW), {
            x: textStartX,
            y: kopTopY - 24,
            size: 10,
            font: fontRegular,
            color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
        });
        if (school.npsn) {
            page.drawText(truncateText(`NPSN: ${school.npsn}`, fontRegular, 10, textMaxW), {
                x: textStartX,
                y: kopTopY - 35,
                size: 10,
                font: fontRegular,
                color: (0, pdf_lib_1.rgb)(0.15, 0.18, 0.22),
            });
        }
        const lineY = kopTopY - 41;
        page.drawLine({
            start: { x: kopMarginX, y: lineY },
            end: { x: kopMarginX + kopW, y: lineY },
            thickness: 1.4,
            color: textCol,
        });
        page.drawLine({
            start: { x: kopMarginX, y: lineY - 2.2 },
            end: { x: kopMarginX + kopW, y: lineY - 2.2 },
            thickness: 0.5,
            color: textCol,
        });
        kopBottomY = lineY - 18;
    }
    const eventTitleCase = getEventFullTitle(event.jenis);
    const taText = sanitizePdfText(event.tahun_ajaran || '');
    // Judul terpusat
    const titleLines = [
        'BERITA ACARA',
        sanitizePdfText(eventTitleCase.toUpperCase()),
        `TA. ${taText}`,
    ];
    let curY = kopBottomY - 6;
    for (const line of titleLines) {
        const fitted = truncateText(line, fontBold, 11.5, kopW);
        const tw = fontBold.widthOfTextAtSize(fitted, 11.5);
        page.drawText(fitted, {
            x: (A4_WIDTH - tw) / 2,
            y: curY,
            size: 11.5,
            font: fontBold,
            color: textCol,
        });
        curY -= 16;
    }
    const bodyX = 48;
    const rightX = A4_WIDTH - 48;
    const fontSize = 10.5;
    const rowStep = 19;
    // Kalimat pembuka (kosong untuk ditulis Pengawas)
    curY -= 14;
    const openLine1Prefix = 'Pada hari ini ....................... tanggal ............................. bulan ';
    const openLine1Dots = makeDotsForWidth(fontRegular, fontSize, Math.max(30, rightX - bodyX - fontRegular.widthOfTextAtSize(openLine1Prefix, fontSize)));
    page.drawText(`${openLine1Prefix}${openLine1Dots}`, {
        x: bodyX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= 17;
    page.drawText('Tahun ................................................ .', {
        x: bodyX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    // Bagian a.
    curY -= 20;
    const aIndentX = bodyX + 14;
    const aMaxW = rightX - aIndentX;
    page.drawText('a.', {
        x: bodyX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    const aWrapped = wrapTextLines(`Telah diselenggarakan ${eventTitleCase} Tahun Ajaran ${taText}:`, fontRegular, fontSize, aMaxW, 2);
    for (let i = 0; i < aWrapped.length; i++) {
        page.drawText(aWrapped[i], {
            x: aIndentX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
        curY -= 17;
    }
    curY -= 2;
    const labelX = aIndentX;
    const colonX = labelX + 152;
    const valX = colonX + 8;
    const valW = rightX - valX;
    const drawFieldRow = (label, renderVal) => {
        page.drawText(label, { x: labelX, y: curY, size: fontSize, font: fontRegular, color: textCol });
        page.drawText(':', { x: colonX, y: curY, size: fontSize, font: fontRegular, color: textCol });
        renderVal();
        curY -= rowStep;
    };
    const drawCountRow = (label) => {
        drawFieldRow(label, () => {
            const leftDots = makeDotsForWidth(fontRegular, fontSize, 76);
            const openParen = '(';
            const closeParen = ')';
            const usedW = fontRegular.widthOfTextAtSize(leftDots, fontSize) +
                fontRegular.widthOfTextAtSize(openParen, fontSize) +
                fontRegular.widthOfTextAtSize(closeParen, fontSize);
            const innerDots = makeDotsForWidth(fontRegular, fontSize, Math.max(40, valW - usedW));
            page.drawText(`${leftDots}${openParen}${innerDots}${closeParen}`, {
                x: valX,
                y: curY,
                size: fontSize,
                font: fontRegular,
                color: textCol,
            });
        });
    };
    drawFieldRow('Pada Sekolah', () => {
        const schoolStr = truncateText(school.nama_sekolah.toUpperCase(), fontRegular, fontSize, valW);
        page.drawText(schoolStr, { x: valX, y: curY, size: fontSize, font: fontRegular, color: textCol });
    });
    drawFieldRow('Waktu', () => {
        const sdText = ' s.d. ';
        const leftDots = makeDotsForWidth(fontRegular, fontSize, 94);
        const sdW = fontRegular.widthOfTextAtSize(sdText, fontSize);
        const leftW = fontRegular.widthOfTextAtSize(leftDots, fontSize);
        const rightDots = makeDotsForWidth(fontRegular, fontSize, Math.max(40, valW - leftW - sdW));
        page.drawText(`${leftDots}${sdText}${rightDots}`, {
            x: valX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
    });
    drawFieldRow('Mata Pelajaran', () => {
        page.drawText(makeDotsForWidth(fontRegular, fontSize, valW), {
            x: valX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
    });
    drawFieldRow('Ruang', () => {
        page.drawText(makeDotsForWidth(fontRegular, fontSize, valW), {
            x: valX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
    });
    drawCountRow('Jumlah Peserta Seharusnya');
    drawCountRow('Yang Hadir');
    const yakniPrefix = 'Yakni Nomor';
    const yakniPrefixW = fontRegular.widthOfTextAtSize(yakniPrefix, fontSize);
    page.drawText(`${yakniPrefix}${makeDotsForWidth(fontRegular, fontSize, Math.max(40, valW - yakniPrefixW))}`, {
        x: valX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= rowStep;
    for (let i = 0; i < 3; i++) {
        page.drawText(makeDotsForWidth(fontRegular, fontSize, valW), {
            x: valX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
        curY -= rowStep;
    }
    curY -= 2;
    drawCountRow('Yang Tidak Hadir');
    page.drawText(`${yakniPrefix}${makeDotsForWidth(fontRegular, fontSize, Math.max(40, valW - yakniPrefixW))}`, {
        x: valX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= rowStep;
    // Bagian b.
    curY -= 12;
    page.drawText('b.', {
        x: bodyX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    page.drawText(truncateText(`Catatan selama ${eventTitleCase}.`, fontRegular, fontSize, aMaxW), {
        x: aIndentX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= rowStep + 2;
    for (let i = 0; i < 3; i++) {
        page.drawText(makeDotsForWidth(fontRegular, fontSize, aMaxW), {
            x: aIndentX,
            y: curY,
            size: fontSize,
            font: fontRegular,
            color: textCol,
        });
        curY -= rowStep + 1;
    }
    // Penutup & Tanda Tangan Pengawas I / II
    curY -= 16;
    page.drawText('Berita acara ini dibuat dengan sesungguhnya.', {
        x: aIndentX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= 18;
    const lokasiClean = sanitizePdfText(school.lokasi_pengesahan || '').trim();
    const dateLine = lokasiClean
        ? `${lokasiClean}, ........................... 20......`
        : '......................., ........................... 20......';
    page.drawText(dateLine, {
        x: aIndentX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= 18;
    page.drawText('Yang membuat berita acara', {
        x: aIndentX,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    curY -= 18;
    const p1X = aIndentX;
    const p2X = aIndentX + 260;
    page.drawText('Pengawas I', {
        x: p1X,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    page.drawText('Pengawas II', {
        x: p2X,
        y: curY,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    const sigLineY = Math.max(82, curY - 64);
    const sigLineW = 138;
    page.drawLine({
        start: { x: p1X, y: sigLineY },
        end: { x: p1X + sigLineW, y: sigLineY },
        thickness: 0.75,
        color: textCol,
    });
    page.drawLine({
        start: { x: p2X, y: sigLineY },
        end: { x: p2X + sigLineW, y: sigLineY },
        thickness: 0.75,
        color: textCol,
    });
    page.drawText('NIP', {
        x: p1X,
        y: sigLineY - 14,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    page.drawText('NIP', {
        x: p2X,
        y: sigLineY - 14,
        size: fontSize,
        font: fontRegular,
        color: textCol,
    });
    return pdfDoc.save();
}
function getLjkEventTitle(event) {
    const semesterUpper = sanitizePdfText(event.semester || '').trim().toUpperCase();
    switch (event.jenis) {
        case 'ASTS':
            return semesterUpper
                ? `ASESMEN SUMATIF TENGAH SEMESTER (ASTS) ${semesterUpper}`
                : 'ASESMEN SUMATIF TENGAH SEMESTER (ASTS)';
        case 'ASAS':
            return semesterUpper
                ? `ASESMEN SUMATIF AKHIR SEMESTER (ASAS) ${semesterUpper}`
                : 'ASESMEN SUMATIF AKHIR SEMESTER (ASAS)';
        case 'ASAT':
            return 'ASESMEN SUMATIF AKHIR TAHUN (ASAT)';
        case 'ASAJ':
            return 'ASESMEN SUMATIF AKHIR JENJANG (ASAJ)';
        default:
            return sanitizePdfText(String(event.jenis)).toUpperCase();
    }
}
function drawLjkHatchedBox(page, x, y, w, h, borderColor) {
    page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 0.65,
        borderColor,
    });
    const step = 3.1;
    const maxOffset = w + h;
    for (let d = step; d < maxOffset; d += step) {
        const x1 = d <= h ? x : x + (d - h);
        const y1 = d <= h ? y + d : y + h;
        const x2 = d <= w ? x + d : x + w;
        const y2 = d <= w ? y : y + (d - w);
        page.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: 0.4,
            color: (0, pdf_lib_1.rgb)(0.35, 0.35, 0.35),
        });
    }
}
/**
 * MODUL 15: Lembar Jawaban Komputer (LJK) Exam Reader (A4 Portrait)
 * - Judul event, nama sekolah, logo sekolah, dan tahun ajaran mengikuti Event aktif & Profil Sekolah.
 * - Mendukung 20 soal Pilihan Ganda (default ASTS) atau 40 soal Pilihan Ganda (default ASAS/ASAT/ASAJ).
 * - Posisi kotak fiducial hitam, kolom Nomor Peserta (4 digit: tingkat 7/8/9 + 0..9 x 3),
 *   dan gelembung A B C D mengikuti tata letak presisi LJK Exam Reader.
 */
async function generateLjkPdf(params) {
    const { event, school, assets } = params;
    const soalCount = params.soalCount ?? (event.jenis === 'ASTS' ? 20 : 40);
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const { fontRegular, fontBold } = await embedTahomaFonts(pdfDoc);
    const fontItalic = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.HelveticaOblique);
    const fontBoldItalic = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.HelveticaBoldOblique);
    const logoImg = await tryEmbedImage(pdfDoc, assets?.logoBytes);
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const blackCol = (0, pdf_lib_1.rgb)(0.02, 0.01, 0.01);
    const labelCol = (0, pdf_lib_1.rgb)(0.14, 0.12, 0.13);
    const borderCol = (0, pdf_lib_1.rgb)(0.12, 0.12, 0.14);
    // 1. Centered Logo at top
    if (logoImg) {
        const dims = logoImg.scaleToFit(102, 82);
        page.drawImage(logoImg, {
            x: (A4_WIDTH - dims.width) / 2,
            y: 747.7 + (82 - dims.height) / 2,
            width: dims.width,
            height: dims.height,
        });
    }
    // 2. Centered Header Titles (Event Title, School Name, Tahun Ajaran)
    const headerMaxW = A4_WIDTH - 48;
    const eventTitle = getLjkEventTitle(event);
    let titleFontSize = 13.8;
    while (titleFontSize > 10 && fontBold.widthOfTextAtSize(eventTitle, titleFontSize) > headerMaxW) {
        titleFontSize -= 0.3;
    }
    const fittedEventTitle = truncateText(eventTitle, fontBold, titleFontSize, headerMaxW);
    page.drawText(fittedEventTitle, {
        x: (A4_WIDTH - fontBold.widthOfTextAtSize(fittedEventTitle, titleFontSize)) / 2,
        y: 732.5,
        size: titleFontSize,
        font: fontBold,
        color: blackCol,
    });
    const schoolUpper = sanitizePdfText(school.nama_sekolah || '').toUpperCase();
    let schoolFontSize = 13.8;
    while (schoolFontSize > 10 && fontBold.widthOfTextAtSize(schoolUpper, schoolFontSize) > headerMaxW) {
        schoolFontSize -= 0.3;
    }
    const fittedSchool = truncateText(schoolUpper, fontBold, schoolFontSize, headerMaxW);
    page.drawText(fittedSchool, {
        x: (A4_WIDTH - fontBold.widthOfTextAtSize(fittedSchool, schoolFontSize)) / 2,
        y: 714.6,
        size: schoolFontSize,
        font: fontBold,
        color: blackCol,
    });
    const rawTa = sanitizePdfText(event.tahun_ajaran || '').trim();
    const formattedTa = rawTa.replace(/\s*\/\s*/g, ' / ');
    const taLine = formattedTa ? `TAHUN AJARAN ${formattedTa}` : 'TAHUN AJARAN';
    const fittedTa = truncateText(taLine, fontItalic, 12, headerMaxW);
    page.drawText(fittedTa, {
        x: (A4_WIDTH - fontItalic.widthOfTextAtSize(fittedTa, 12)) / 2,
        y: 701.2,
        size: 12,
        font: fontItalic,
        color: blackCol,
    });
    // Double horizontal rule beneath header
    page.drawLine({
        start: { x: 16.8, y: 695.1 },
        end: { x: 579.6, y: 695.1 },
        thickness: 2.9,
        color: blackCol,
    });
    page.drawLine({
        start: { x: 16.8, y: 691.3 },
        end: { x: 579.6, y: 691.3 },
        thickness: 1.45,
        color: blackCol,
    });
    // 3. Identity & Score Table
    const tblX = 31.8;
    const tblCol1W = 155.46;
    const tblCol2W = 269.52;
    const tblCol3W = 106.92;
    const tblTopY = 686.66;
    const tblRowH = 17.05;
    const idLabels = [
        'NAMA PESERTA',
        'KELAS / NOMOR INDUK',
        'RUANG / NOMOR PESERTA',
        'MATA PELAJARAN',
        'HARI / TANGGAL',
        'GURU MATA PELAJARAN',
    ];
    for (let r = 0; r < idLabels.length; r++) {
        const rowY = tblTopY - (r + 1) * tblRowH;
        // Label column
        page.drawRectangle({
            x: tblX,
            y: rowY,
            width: tblCol1W,
            height: tblRowH,
            borderWidth: 0.6,
            borderColor: borderCol,
        });
        page.drawText(idLabels[r], {
            x: tblX + 6,
            y: rowY + 5,
            size: 9.8,
            font: fontRegular,
            color: labelCol,
        });
        // Blank value column
        page.drawRectangle({
            x: tblX + tblCol1W,
            y: rowY,
            width: tblCol2W,
            height: tblRowH,
            borderWidth: 0.6,
            borderColor: borderCol,
        });
    }
    // Right NILAI box (header + merged writable cell)
    const nilaiX = tblX + tblCol1W + tblCol2W;
    const nilaiHeaderY = tblTopY - tblRowH;
    page.drawRectangle({
        x: nilaiX,
        y: nilaiHeaderY,
        width: tblCol3W,
        height: tblRowH,
        borderWidth: 0.6,
        borderColor: borderCol,
    });
    const nilaiTxt = 'NILAI';
    const nilaiTxtW = fontRegular.widthOfTextAtSize(nilaiTxt, 10.5);
    page.drawText(nilaiTxt, {
        x: nilaiX + (tblCol3W - nilaiTxtW) / 2,
        y: nilaiHeaderY + 4.8,
        size: 10.5,
        font: fontRegular,
        color: labelCol,
    });
    const nilaiBodyY = tblTopY - 6 * tblRowH;
    page.drawRectangle({
        x: nilaiX,
        y: nilaiBodyY,
        width: tblCol3W,
        height: 5 * tblRowH,
        borderWidth: 0.6,
        borderColor: borderCol,
    });
    // 4. Strip above OMR box: NOMOR PESERTA box, Benar/Salah legend, A. PILIHAN GANDA
    const stripBottomY = 559.16;
    const stripH = 19.14;
    page.drawRectangle({
        x: 18.93,
        y: stripBottomY,
        width: 114.0,
        height: stripH,
        borderWidth: 0.85,
        borderColor: blackCol,
    });
    const npHeader = 'NOMOR PESERTA';
    const npHeaderW = fontRegular.widthOfTextAtSize(npHeader, 9.8);
    page.drawText(npHeader, {
        x: 18.93 + (114.0 - npHeaderW) / 2,
        y: stripBottomY + 6.0,
        size: 9.8,
        font: fontRegular,
        color: blackCol,
    });
    // Right remainder of top strip (Benar/Salah legend + A. PILIHAN GANDA)
    page.drawRectangle({
        x: 18.93 + 114.0,
        y: stripBottomY,
        width: 557.64 - 114.0,
        height: stripH,
        borderWidth: 0.85,
        borderColor: blackCol,
    });
    // Legend: Benar (filled circle) & Salah (crossed + checked empty circles)
    const legendCy = stripBottomY + stripH / 2 + 0.5;
    const legendR = 4.9;
    page.drawCircle({
        x: 151.6,
        y: legendCy,
        size: legendR,
        color: blackCol,
        borderWidth: 1.5,
        borderColor: blackCol,
    });
    page.drawText('Benar', {
        x: 161.2,
        y: legendCy - 3.6,
        size: 9.8,
        font: fontRegular,
        color: blackCol,
    });
    // Salah icon 1: circle with X
    const s1x = 220.2;
    page.drawCircle({
        x: s1x,
        y: legendCy,
        size: legendR,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 0.9,
        borderColor: blackCol,
    });
    page.drawLine({
        start: { x: s1x - 5.2, y: legendCy - 5.2 },
        end: { x: s1x + 5.2, y: legendCy + 5.2 },
        thickness: 2.1,
        color: blackCol,
    });
    page.drawLine({
        start: { x: s1x - 5.2, y: legendCy + 5.2 },
        end: { x: s1x + 5.2, y: legendCy - 5.2 },
        thickness: 2.1,
        color: blackCol,
    });
    // Salah icon 2: circle with checkmark
    const s2x = 237.8;
    page.drawCircle({
        x: s2x,
        y: legendCy,
        size: legendR,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 0.9,
        borderColor: blackCol,
    });
    page.drawLine({
        start: { x: s2x - 4.4, y: legendCy - 0.6 },
        end: { x: s2x - 1.0, y: legendCy - 4.0 },
        thickness: 2.1,
        color: blackCol,
    });
    page.drawLine({
        start: { x: s2x - 1.4, y: legendCy - 4.0 },
        end: { x: s2x + 5.6, y: legendCy + 5.2 },
        thickness: 2.1,
        color: blackCol,
    });
    page.drawText('Salah', {
        x: 250.0,
        y: legendCy - 3.6,
        size: 9.8,
        font: fontRegular,
        color: blackCol,
    });
    page.drawText('A. PILIHAN GANDA', {
        x: 301.2,
        y: legendCy - 3.8,
        size: 10.5,
        font: fontBold,
        color: blackCol,
    });
    // 5. Main OMR Frame Box
    const omrX = 18.93;
    const omrY = 338.06;
    const omrW = 557.64;
    const omrH = stripBottomY - omrY; // 221.10 pt
    page.drawRectangle({
        x: omrX,
        y: omrY,
        width: omrW,
        height: omrH,
        color: (0, pdf_lib_1.rgb)(1, 1, 1),
        borderWidth: 0.85,
        borderColor: blackCol,
    });
    // 24 Black Square OMR Fiducial Markers (6 cols x 4 rows)
    const markerXs = [26.53, 132.90, 239.94, 346.64, 453.35, 559.72];
    const markerYs = [543.65, 476.99, 410.20, 343.35];
    const markerSize = 8.75;
    for (const mx of markerXs) {
        for (const my of markerYs) {
            page.drawRectangle({
                x: mx,
                y: my,
                width: markerSize,
                height: markerSize,
                color: blackCol,
            });
        }
    }
    // 6. NOMOR PESERTA 4-Digit Grid (left side inside OMR box)
    const npLabelColX = 44.7;
    const npLabelColW = 13.0;
    const npDigitColW = 13.25;
    const npTopBoxY = 532.3;
    const npTopBoxH = 20.4;
    const npRowPitch = 13.3;
    const npFirstRowCy = 521.0; // Row 0 center Y
    const npGridBottomY = 394.3;
    // Hatched box above the 0..9 index column + 4 white blank digit writing boxes above the bubble columns
    drawLjkHatchedBox(page, npLabelColX, npTopBoxY, npLabelColW, npTopBoxH, blackCol);
    for (let c = 0; c < 4; c++) {
        const cx = npLabelColX + npLabelColW + c * npDigitColW;
        page.drawRectangle({
            x: cx,
            y: npTopBoxY,
            width: npDigitColW,
            height: npTopBoxH,
            color: (0, pdf_lib_1.rgb)(1, 1, 1),
            borderWidth: 0.65,
            borderColor: blackCol,
        });
    }
    // Vertical column borders for rows 0..9 (left index column + 4 digit columns)
    const npRowsTopY = npTopBoxY;
    const npRowsH = npRowsTopY - npGridBottomY;
    page.drawRectangle({
        x: npLabelColX,
        y: npGridBottomY,
        width: npLabelColW,
        height: npRowsH,
        borderWidth: 0.65,
        borderColor: blackCol,
    });
    for (let c = 0; c < 4; c++) {
        const cx = npLabelColX + npLabelColW + c * npDigitColW;
        page.drawRectangle({
            x: cx,
            y: npGridBottomY,
            width: npDigitColW,
            height: npRowsH,
            borderWidth: 0.65,
            borderColor: blackCol,
        });
    }
    const bubbleRadius = 4.85;
    const bubbleFontSize = 6.2;
    const faintDigitCol = (0, pdf_lib_1.rgb)(0.66, 0.66, 0.68);
    const indexDigitCol = (0, pdf_lib_1.rgb)(0.15, 0.15, 0.15);
    for (let digit = 0; digit <= 9; digit++) {
        const cy = npFirstRowCy - digit * npRowPitch;
        const dStr = String(digit);
        // Left digit index (0..9)
        const idxW = fontRegular.widthOfTextAtSize(dStr, 8.2);
        page.drawText(dStr, {
            x: npLabelColX + (npLabelColW - idxW) / 2,
            y: cy - 2.8,
            size: 8.2,
            font: fontRegular,
            color: indexDigitCol,
        });
        // 4 Bubble columns: col 0 only shows 7, 8, 9 (SMP grade prefix); cols 1..3 show 0..9
        for (let c = 0; c < 4; c++) {
            if (c === 0 && digit < 7)
                continue;
            const bx = npLabelColX + npLabelColW + c * npDigitColW + npDigitColW / 2;
            page.drawCircle({
                x: bx,
                y: cy,
                size: bubbleRadius,
                color: (0, pdf_lib_1.rgb)(1, 1, 1),
                borderWidth: 0.65,
                borderColor: borderCol,
            });
            const dw = fontRegular.widthOfTextAtSize(dStr, bubbleFontSize);
            page.drawText(dStr, {
                x: bx - dw / 2,
                y: cy - 2.1,
                size: bubbleFontSize,
                font: fontRegular,
                color: faintDigitCol,
            });
        }
    }
    // 7. A. PILIHAN GANDA Bubbles (20 soal = 2 columns, 40 soal = 4 columns)
    const pgColCount = soalCount === 20 ? 2 : 4;
    const pgColStartXs = [171.0, 277.6, 384.5, 491.2];
    const pgOptPitch = 13.4;
    const pgOptions = ['A', 'B', 'C', 'D'];
    const pgNumFontSize = 9.0;
    const pgHeaderFontSize = 9.5;
    const drawPgFiveBlock = (startQ, firstBubbleCx, headerY, firstRowY) => {
        // Option headers A B C D
        for (let o = 0; o < 4; o++) {
            const optCx = firstBubbleCx + o * pgOptPitch;
            const letter = pgOptions[o];
            const lw = fontRegular.widthOfTextAtSize(letter, pgHeaderFontSize);
            page.drawText(letter, {
                x: optCx - lw / 2,
                y: headerY,
                size: pgHeaderFontSize,
                font: fontRegular,
                color: blackCol,
            });
        }
        // 5 Question rows
        for (let r = 0; r < 5; r++) {
            const qNum = startQ + r;
            const cy = firstRowY - r * npRowPitch;
            const qStr = String(qNum);
            const qW = fontRegular.widthOfTextAtSize(qStr, pgNumFontSize);
            page.drawText(qStr, {
                x: firstBubbleCx - 11.5 - qW,
                y: cy - 3.1,
                size: pgNumFontSize,
                font: fontRegular,
                color: blackCol,
            });
            for (let o = 0; o < 4; o++) {
                const bx = firstBubbleCx + o * pgOptPitch;
                page.drawCircle({
                    x: bx,
                    y: cy,
                    size: bubbleRadius,
                    color: (0, pdf_lib_1.rgb)(1, 1, 1),
                    borderWidth: 0.72,
                    borderColor: borderCol,
                });
            }
        }
    };
    for (let col = 0; col < pgColCount; col++) {
        const firstBubbleCx = pgColStartXs[col];
        const baseQ = col * 10 + 1;
        // Upper 5 questions (1..5, 11..15, 21..25, 31..35)
        drawPgFiveBlock(baseQ, firstBubbleCx, 533.0, 521.0);
        // Lower 5 questions (6..10, 16..20, 26..30, 36..40)
        drawPgFiveBlock(baseQ + 5, firstBubbleCx, 439.8, 428.0);
    }
    // 8. Bottom Section: B. URAIAN + 16 writing lines
    page.drawText('B. URAIAN', {
        x: 19.5,
        y: 305.2,
        size: 10,
        font: fontBoldItalic,
        color: blackCol,
    });
    const lineStartY = 285.14;
    const lineStepY = 17.5;
    for (let i = 0; i < 16; i++) {
        const ly = lineStartY - i * lineStepY;
        page.drawLine({
            start: { x: 14.1, y: ly },
            end: { x: 581.1, y: ly },
            thickness: 0.48,
            color: blackCol,
        });
    }
    return pdfDoc.save();
}
