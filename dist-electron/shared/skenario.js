"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatRoomCode = formatRoomCode;
exports.buildSkenarioMatrix = buildSkenarioMatrix;
const validation_1 = require("./validation");
function formatRoomCode(room, fallbackIndex) {
    const match = room.nama.match(/(\d+)\s*$/);
    if (match) {
        return match[1].padStart(2, '0');
    }
    return String(fallbackIndex + 1).padStart(2, '0');
}
/**
 * Build the complete Room x Class recap matrix matching the Skenario PDFs
 * (both Detail L/P and Ringkas modes).
 */
function buildSkenarioMatrix(params) {
    const { students, rooms, distribution, specialClasses } = params;
    const classMap = new Map();
    for (const s of students) {
        const entry = classMap.get(s.kelas) ?? {
            kelas: s.kelas,
            tingkat: s.tingkat,
            isKhusus: specialClasses.has(s.kelas),
            total: 0,
            totalL: 0,
            totalP: 0,
            distributedTotal: 0,
            distributedL: 0,
            distributedP: 0,
        };
        entry.total++;
        if (s.jk === 'L')
            entry.totalL++;
        else
            entry.totalP++;
        classMap.set(s.kelas, entry);
    }
    const studentById = new Map(students.map((s) => [s.id, s]));
    const roomStudentsMap = new Map();
    if (distribution) {
        for (const a of distribution.assignments) {
            const stu = studentById.get(a.student_id);
            if (!stu)
                continue;
            const list = roomStudentsMap.get(a.room_id) ?? [];
            list.push(stu);
            roomStudentsMap.set(a.room_id, list);
            const cls = classMap.get(stu.kelas);
            if (cls) {
                cls.distributedTotal++;
                if (stu.jk === 'L')
                    cls.distributedL++;
                else
                    cls.distributedP++;
            }
        }
    }
    const classes = Array.from(classMap.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
    const sortedRooms = [...rooms].sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    const reportByRoomId = new Map((distribution?.roomReports ?? []).map((r) => [r.roomId, r]));
    const rows = [];
    sortedRooms.forEach((room, idx) => {
        const occupants = roomStudentsMap.get(room.id) ?? [];
        if (occupants.length === 0 && !reportByRoomId.has(room.id)) {
            return;
        }
        const cells = {};
        let totalL = 0;
        let totalP = 0;
        for (const stu of occupants) {
            const cell = cells[stu.kelas] ?? { count: 0, countL: 0, countP: 0 };
            cell.count++;
            if (stu.jk === 'L') {
                cell.countL++;
                totalL++;
            }
            else {
                cell.countP++;
                totalP++;
            }
            cells[stu.kelas] = cell;
        }
        const totalPeserta = occupants.length;
        const report = reportByRoomId.get(room.id);
        const hasKhusus = occupants.some((s) => specialClasses.has(s.kelas));
        const grup = report?.grup ?? (hasKhusus ? 'KHUSUS' : 'REGULER');
        rows.push({
            roomId: room.id,
            roomCode: formatRoomCode(room, idx),
            roomName: room.nama,
            kapasitas: room.kapasitas,
            grup,
            totalPeserta,
            totalL,
            totalP,
            isParityValid: report?.isParityValid ?? !(totalL % 2 === 1 && totalP % 2 === 1),
            isOddTotalWarning: report?.isOddTotalWarning ?? totalPeserta % 2 === 1,
            cells,
        });
    });
    const grandTotalStudents = students.length;
    const grandTotalDistributed = rows.reduce((sum, r) => sum + r.totalPeserta, 0);
    const grandTotalL = students.filter((s) => s.jk === 'L').length;
    const grandTotalP = students.filter((s) => s.jk === 'P').length;
    return {
        classes,
        rows,
        grandTotalStudents,
        grandTotalDistributed,
        grandTotalL,
        grandTotalP,
        unassignedCount: Math.max(0, grandTotalStudents - grandTotalDistributed),
    };
}
