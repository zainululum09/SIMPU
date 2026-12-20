"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.suggestRoomLayout = suggestRoomLayout;
exports.buildGenderPairs = buildGenderPairs;
exports.buildRoomSeatingPlan = buildRoomSeatingPlan;
exports.extractSeatAssignments = extractSeatAssignments;
const validation_1 = require("./validation");
/**
 * Compute suggested dynamic grid layout (rows x cols) where cols is EVEN (2 seats per desk)
 * so desks (pairs of adjacent seats) never split across row bends!
 *
 * Examples matching specification:
 * - kapasitas 20 -> rows = 5, cols = 4 (4x5 = 20 seats, 2 desks/row x 5 rows = 10 desks)
 * - kapasitas 34 -> rows = 9, cols = 4 (4x9 = 36 seats, 2 desks/row x 9 rows = 18 desks)
 * - kapasitas 40 -> rows = 5, cols = 8 (5x8 = 40 seats, 4 desks/row x 5 rows = 20 desks)
 */
function suggestRoomLayout(kapasitas, singlePerDesk = false) {
    if (singlePerDesk) {
        const deskCount = Math.max(1, kapasitas);
        const candidateCols = deskCount >= 24 ? [5, 4, 6] : [4, 5, 3];
        let bestRows = Math.ceil(deskCount / 4);
        let bestCols = 4;
        let bestScore = Number.POSITIVE_INFINITY;
        for (const cols of candidateCols) {
            const rows = Math.ceil(deskCount / cols);
            const totalDesks = rows * cols;
            const waste = totalDesks - deskCount;
            const aspectPenalty = Math.abs(rows - cols) * 0.4;
            const score = waste * 2 + aspectPenalty;
            if (score < bestScore) {
                bestScore = score;
                bestRows = rows;
                bestCols = cols;
            }
        }
        return { rows: bestRows, cols: bestCols };
    }
    const cap = Math.max(2, kapasitas);
    const deskCount = Math.ceil(cap / 2);
    // Typical classroom width in desks: 2, 3, or 4 desks wide (i.e. 4, 6, or 8 seats wide)
    const candidateCols = cap >= 38 ? [8, 6, 4] : cap >= 26 ? [4, 6, 8] : [4, 6];
    let bestRows = Math.ceil(deskCount / 2);
    let bestCols = 4;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const cols of candidateCols) {
        const desksPerRow = cols / 2;
        const rows = Math.ceil(deskCount / desksPerRow);
        const totalSeats = rows * cols;
        const waste = totalSeats - cap;
        // Prefer low wasted empty slots and balanced aspect ratio
        const aspectPenalty = Math.abs(rows - cols) * 0.4;
        const score = waste * 2 + aspectPenalty;
        if (score < bestScore) {
            bestScore = score;
            bestRows = rows;
            bestCols = cols;
        }
    }
    return { rows: bestRows, cols: bestCols };
}
function buildPairsForGender(list, gender) {
    const sortFn = (a, b) => (a.nomor_peserta ?? '').localeCompare(b.nomor_peserta ?? '') ||
        a.nama.localeCompare(b.nama, 'id') ||
        a.id - b.id;
    const bucketMap = new Map();
    for (const s of list) {
        let bucket = bucketMap.get(s.kelas);
        if (!bucket) {
            bucket = { kelas: s.kelas, students: [], idx: 0 };
            bucketMap.set(s.kelas, bucket);
        }
        bucket.students.push(s);
    }
    for (const bucket of bucketMap.values()) {
        bucket.students.sort(sortFn);
    }
    const buckets = [...bucketMap.values()];
    const crossPairs = [];
    // Repeatedly pair 1 student from the class with the most remaining students of this gender
    // with 1 student from the class with the second-most remaining students of this gender.
    // This maximizes cross-class desks while strictly preserving same gender (L-L / P-P).
    while (true) {
        const active = buckets
            .filter((b) => b.idx < b.students.length)
            .sort((a, b) => {
            const remDiff = (b.students.length - b.idx) - (a.students.length - a.idx);
            if (remDiff !== 0)
                return remDiff;
            return (0, validation_1.compareKelas)(a.kelas, b.kelas);
        });
        if (active.length < 2)
            break;
        const sA = active[0].students[active[0].idx++];
        const sB = active[1].students[active[1].idx++];
        // Put smaller class/tingkat in Kursi 1 (first) and larger class/tingkat in Kursi 2 (second)
        // so LTR/RTL zigzag rows form a clean alternating seating pattern.
        const [first, second] = (0, validation_1.compareKelas)(sA.kelas, sB.kelas) <= 0 ? [sA, sB] : [sB, sA];
        crossPairs.push({ first, second, gender });
    }
    // Fallback: only when other classes of this gender are exhausted, pair remaining same-class students
    const samePairs = [];
    let single = null;
    const remaining = buckets.flatMap((b) => b.students.slice(b.idx));
    for (let i = 0; i + 1 < remaining.length; i += 2) {
        samePairs.push({ first: remaining[i], second: remaining[i + 1], gender });
    }
    if (remaining.length % 2 === 1) {
        single = { first: remaining[remaining.length - 1], second: null, gender };
    }
    return { crossPairs, samePairs, single };
}
/**
 * Pair students into desks with SAME gender (L-L or P-P) and DIFFERENT classes whenever possible.
 * Same-class pairing only happens if one class runs out of students of that gender.
 * At most 1 single-occupant desk when total students in room is odd.
 */
function buildGenderPairs(students) {
    const resL = buildPairsForGender(students.filter((s) => s.jk === 'L'), 'L');
    const resP = buildPairsForGender(students.filter((s) => s.jk === 'P'), 'P');
    const interleave = (a, b) => {
        const out = [];
        const maxLen = Math.max(a.length, b.length);
        for (let i = 0; i < maxLen; i++) {
            if (i < a.length)
                out.push(a[i]);
            if (i < b.length)
                out.push(b[i]);
        }
        return out;
    };
    // Place any single-occupant desk in the front row (row 1, Meja 01) nearest the Pengawas,
    // followed by cross-class pairs (interleaved L-L and P-P) and exhausted-class fallback pairs.
    const singles = [];
    if (resL.single)
        singles.push(resL.single);
    if (resP.single)
        singles.push(resP.single);
    const merged = [
        ...singles,
        ...interleave(resL.crossPairs, resP.crossPairs),
        ...interleave(resL.samePairs, resP.samePairs),
    ];
    return merged;
}
/**
 * Generate Zigzag (Snake) Desk & Seat Plan for a room.
 * Baris 1: left-to-right (deskCol 1 -> desksPerRow)
 * Baris 2: right-to-left (deskCol desksPerRow -> 1)
 * Baris 3: left-to-right ...
 */
function buildRoomSeatingPlan(room, students, overrideRows, overrideCols, singlePerDesk = false) {
    if (singlePerDesk) {
        const suggested = suggestRoomLayout(Math.max(room.kapasitas, students.length), true);
        const orderedStudents = [...students].sort((a, b) => {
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
        const cols = Math.max(1, overrideCols && overrideCols >= 1 ? overrideCols : (room.layout_cols ?? suggested.cols));
        const desksPerRow = cols;
        let rows = overrideRows && overrideRows >= 1 ? overrideRows : (room.layout_rows ?? suggested.rows);
        const minRowsNeeded = Math.max(1, Math.ceil(orderedStudents.length / desksPerRow));
        if (rows < minRowsNeeded) {
            rows = minRowsNeeded;
        }
        const desks = [];
        let deskIndex = 0;
        for (let r = 1; r <= rows; r++) {
            const isLTR = r % 2 === 1;
            const colOrder = isLTR
                ? Array.from({ length: desksPerRow }, (_, i) => i + 1)
                : Array.from({ length: desksPerRow }, (_, i) => desksPerRow - i);
            for (const dCol of colOrder) {
                if (deskIndex >= orderedStudents.length)
                    break;
                const student = orderedStudents[deskIndex];
                const mejaNo = deskIndex + 1;
                const seat1 = {
                    mejaNo,
                    kursiNo: 1,
                    row: r,
                    col: dCol,
                    student,
                    isEmptySeat: false,
                };
                const seat2 = {
                    mejaNo,
                    kursiNo: 2,
                    row: r,
                    col: dCol,
                    student: null,
                    isEmptySeat: true,
                };
                desks.push({
                    mejaNo,
                    row: r,
                    deskCol: dCol,
                    direction: isLTR ? 'LTR' : 'RTL',
                    seats: [seat1, seat2],
                    isSingleOccupant: true,
                    pairGender: student.jk,
                    isGenderValid: true,
                });
                deskIndex++;
            }
        }
        return {
            roomId: room.id,
            roomName: room.nama,
            kapasitas: room.kapasitas,
            totalPeserta: students.length,
            rows,
            cols,
            desksPerRow,
            suggestedRows: suggested.rows,
            suggestedCols: suggested.cols,
            desks,
            hasSingleDesk: false,
            allSameGenderPerDesk: true,
            singlePerDesk: true,
        };
    }
    const suggested = suggestRoomLayout(Math.max(room.kapasitas, students.length), false);
    const pairs = buildGenderPairs(students);
    // Normalize cols to even >= 2
    let cols = overrideCols && overrideCols >= 2 ? overrideCols : (room.layout_cols ?? suggested.cols);
    if (cols % 2 !== 0)
        cols += 1;
    const desksPerRow = Math.max(1, cols / 2);
    let rows = overrideRows && overrideRows >= 1 ? overrideRows : (room.layout_rows ?? suggested.rows);
    const minRowsNeeded = Math.max(1, Math.ceil(pairs.length / desksPerRow));
    if (rows < minRowsNeeded) {
        rows = minRowsNeeded;
    }
    const desks = [];
    let deskIndex = 0;
    // Generate desk coordinates in ZIGZAG snake order:
    // Row 1: deskCol 1 -> desksPerRow (LTR)
    // Row 2: deskCol desksPerRow -> 1 (RTL)
    // ...
    for (let r = 1; r <= rows; r++) {
        const isLTR = r % 2 === 1;
        const colOrder = isLTR
            ? Array.from({ length: desksPerRow }, (_, i) => i + 1)
            : Array.from({ length: desksPerRow }, (_, i) => desksPerRow - i);
        for (const dCol of colOrder) {
            if (deskIndex >= pairs.length)
                break;
            const pair = pairs[deskIndex];
            const mejaNo = deskIndex + 1;
            const seatColLeft = (dCol - 1) * 2 + 1;
            const seatColRight = (dCol - 1) * 2 + 2;
            // On LTR rows, seat 1 is left, seat 2 is right.
            // On RTL rows, snake enters from right, so seat 1 is right, seat 2 is left!
            const s1Col = isLTR ? seatColLeft : seatColRight;
            const s2Col = isLTR ? seatColRight : seatColLeft;
            const seat1 = {
                mejaNo,
                kursiNo: 1,
                row: r,
                col: s1Col,
                student: pair.first,
                isEmptySeat: false,
            };
            const seat2 = {
                mejaNo,
                kursiNo: 2,
                row: r,
                col: s2Col,
                student: pair.second,
                isEmptySeat: pair.second === null,
            };
            const isSingleOccupant = pair.second === null;
            const isGenderValid = isSingleOccupant || pair.first.jk === pair.second.jk;
            desks.push({
                mejaNo,
                row: r,
                deskCol: dCol,
                direction: isLTR ? 'LTR' : 'RTL',
                seats: [seat1, seat2],
                isSingleOccupant,
                pairGender: pair.gender,
                isGenderValid,
            });
            deskIndex++;
        }
    }
    return {
        roomId: room.id,
        roomName: room.nama,
        kapasitas: room.kapasitas,
        totalPeserta: students.length,
        rows,
        cols,
        desksPerRow,
        suggestedRows: suggested.rows,
        suggestedCols: suggested.cols,
        desks,
        hasSingleDesk: desks.some((d) => d.isSingleOccupant),
        allSameGenderPerDesk: desks.every((d) => d.isGenderValid),
        singlePerDesk: false,
    };
}
/**
 * Convert a RoomSeatingPlan into assignment updates (student_id, meja_no, kursi_no)
 */
function extractSeatAssignments(plan) {
    const updates = [];
    for (const desk of plan.desks) {
        for (const seat of desk.seats) {
            if (seat.student) {
                updates.push({
                    student_id: seat.student.id,
                    meja_no: desk.mejaNo,
                    kursi_no: seat.kursiNo,
                });
            }
        }
    }
    return updates;
}
