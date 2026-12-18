"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSeededRng = createSeededRng;
exports.shuffleWithRng = shuffleWithRng;
exports.compareStudentsByNomorPeserta = compareStudentsByNomorPeserta;
exports.runDistribution = runDistribution;
const validation_1 = require("./validation");
/**
 * Deterministic seeded PRNG (Mulberry32)
 */
function createSeededRng(seed) {
    let state = seed >>> 0;
    return () => {
        state |= 0;
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffleWithRng(items, rng) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
/**
 * Build a 2-regular graph of class pairs where each edge connects two classes
 * of DIFFERENT tingkat, so every class appears in EXACTLY 2 rooms.
 */
function buildRoundRobinPairs(nodes, rng, allowFlexible, targetRoomCount) {
    if (nodes.length === 0) {
        return { success: true, edges: [] };
    }
    if (nodes.length === 1) {
        return {
            success: false,
            edges: [],
            error: `Grup hanya memiliki 1 kelas (${nodes[0].kelas}). Minimal 2 kelas berbeda tingkat dibutuhkan agar satu ruangan berisi 2 kelas berbeda tingkat.`,
            suggestion: 'Tambahkan/tandai minimal 1 kelas dari tingkat berbeda ke dalam grup ini, atau gabungkan kembali ke grup reguler.',
            needsFlexibleOption: false,
        };
    }
    const levelsPresent = new Set(nodes.map((n) => n.tingkat));
    if (levelsPresent.size < 2) {
        const levelVal = Array.from(levelsPresent)[0];
        return {
            success: false,
            edges: [],
            error: `Semua kelas di grup ini berasal dari tingkat yang sama (Tingkat ${levelVal}). Aturan mewajibkan 2 kelas berbeda tingkat per ruangan.`,
            suggestion: 'Tandai minimal 1 kelas dari tingkat lain ke grup ini, atau ubah penandaan kelas khusus.',
            needsFlexibleOption: false,
        };
    }
    const countByLevel = new Map();
    for (const node of nodes) {
        const arr = countByLevel.get(node.tingkat) ?? [];
        arr.push(node);
        countByLevel.set(node.tingkat, arr);
    }
    const totalClasses = nodes.length;
    let maxLevelCount = 0;
    let maxLevel = 7;
    for (const [lvl, list] of countByLevel.entries()) {
        if (list.length > maxLevelCount) {
            maxLevelCount = list.length;
            maxLevel = lvl;
        }
    }
    // Exact 2-regular condition with different levels per edge:
    // maxLevelCount <= floor(totalClasses / 2), AND room count == totalClasses (unless flexible)
    const canPerfectCycle = maxLevelCount <= Math.floor(totalClasses / 2);
    const desiredRooms = targetRoomCount ?? totalClasses;
    if (!canPerfectCycle && !allowFlexible) {
        return {
            success: false,
            edges: [],
            error: `Komposisi kelas tidak seimbang untuk pola round-robin sempurna: Tingkat ${maxLevel} memiliki ${maxLevelCount} kelas dari total ${totalClasses} kelas (melebihi separuh jumlah kelas grup).`,
            suggestion: 'Opsi (a): Aktifkan Mode Fleksibel agar sebagian kelas dapat muncul 1× atau 3×, atau Opsi (b): Ubah penandaan Santri / Reguler.',
            needsFlexibleOption: true,
        };
    }
    if (desiredRooms !== totalClasses && !allowFlexible) {
        return {
            success: false,
            edges: [],
            error: `Dibutuhkan tepat ${totalClasses} ruangan untuk grup ini agar setiap kelas muncul di tepat 2 ruangan, tetapi tersedia ${desiredRooms} ruangan.`,
            suggestion: 'Sesuaikan jumlah ruangan atau aktifkan Mode Fleksibel.',
            needsFlexibleOption: true,
        };
    }
    if (nodes.length === 2) {
        // 2 classes of different levels -> 2 rooms (each room has the same pair)
        const edges = [];
        for (let i = 0; i < desiredRooms; i++) {
            edges.push([nodes[0], nodes[1]]);
        }
        return { success: true, edges };
    }
    if (canPerfectCycle && desiredRooms === totalClasses) {
        // Shuffle within each level and sort levels descending by count
        const sortedGroups = Array.from(countByLevel.entries())
            .map(([lvl, list]) => ({ lvl, list: shuffleWithRng(list, rng) }))
            .sort((a, b) => b.list.length - a.list.length || (rng() - 0.5));
        const flattened = [];
        for (const g of sortedGroups) {
            flattened.push(...g.list);
        }
        // Place into circular array: even indices first, then odd indices
        // Guaranteed no two adjacent nodes share the same tingkat because maxLevelCount <= floor(C/2)
        const arranged = new Array(totalClasses);
        let idx = 0;
        for (let pos = 0; pos < totalClasses; pos += 2) {
            arranged[pos] = flattened[idx++];
        }
        for (let pos = 1; pos < totalClasses; pos += 2) {
            arranged[pos] = flattened[idx++];
        }
        const edges = [];
        for (let i = 0; i < totalClasses; i++) {
            const a = arranged[i];
            const b = arranged[(i + 1) % totalClasses];
            edges.push([a, b]);
        }
        // Optional randomized 2-opt edge swaps to diversify pairings across seeds
        // while keeping 2-regularity, no self-loops, no duplicate edges, and different levels!
        const edgeSetKey = (u, v) => (u < v ? `${u}|${v}` : `${v}|${u}`);
        const existingKeys = new Set(edges.map(([u, v]) => edgeSetKey(u.kelas, v.kelas)));
        // Helper to verify the edge list forms a single connected component
        const isConnectedGraph = (edgeList) => {
            const adj = new Map();
            for (const [u, v] of edgeList) {
                const lu = adj.get(u.kelas) ?? [];
                lu.push(v.kelas);
                adj.set(u.kelas, lu);
                const lv = adj.get(v.kelas) ?? [];
                lv.push(u.kelas);
                adj.set(v.kelas, lv);
            }
            const start = edgeList[0]?.[0].kelas;
            if (!start)
                return true;
            const seen = new Set([start]);
            const q = [start];
            while (q.length > 0) {
                const cur = q.shift();
                for (const nxt of adj.get(cur) ?? []) {
                    if (!seen.has(nxt)) {
                        seen.add(nxt);
                        q.push(nxt);
                    }
                }
            }
            return seen.size === totalClasses;
        };
        for (let step = 0; step < totalClasses * 3; step++) {
            const i = Math.floor(rng() * edges.length);
            const j = Math.floor(rng() * edges.length);
            if (i === j)
                continue;
            const [a, b] = edges[i];
            const [c, d] = edges[j];
            if (a.kelas === c.kelas || a.kelas === d.kelas || b.kelas === c.kelas || b.kelas === d.kelas)
                continue;
            // Try swap (a,c) + (b,d) while keeping different levels, no duplicate edges, and single connected cycle
            if (a.tingkat !== c.tingkat && b.tingkat !== d.tingkat) {
                const k1 = edgeSetKey(a.kelas, c.kelas);
                const k2 = edgeSetKey(b.kelas, d.kelas);
                if (!existingKeys.has(k1) && !existingKeys.has(k2) && k1 !== k2) {
                    const prevI = edges[i];
                    const prevJ = edges[j];
                    edges[i] = [a, c];
                    edges[j] = [b, d];
                    if (isConnectedGraph(edges)) {
                        existingKeys.delete(edgeSetKey(a.kelas, b.kelas));
                        existingKeys.delete(edgeSetKey(c.kelas, d.kelas));
                        existingKeys.add(k1);
                        existingKeys.add(k2);
                    }
                    else {
                        edges[i] = prevI;
                        edges[j] = prevJ;
                    }
                }
            }
        }
        return { success: true, edges };
    }
    // Flexible mode fallback: assign edges so every class gets >= 1 room and different levels per room
    const possiblePairs = [];
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            if (nodes[i].tingkat !== nodes[j].tingkat) {
                possiblePairs.push([nodes[i], nodes[j]]);
            }
        }
    }
    const degree = new Map(nodes.map((n) => [n.kelas, 0]));
    const edges = [];
    const usedPairCount = new Map();
    for (let r = 0; r < desiredRooms; r++) {
        const candidates = shuffleWithRng(possiblePairs, rng).sort((p1, p2) => {
            const k1 = `${p1[0].kelas}|${p1[1].kelas}`;
            const k2 = `${p2[0].kelas}|${p2[1].kelas}`;
            const dupDiff = (usedPairCount.get(k1) ?? 0) - (usedPairCount.get(k2) ?? 0);
            if (dupDiff !== 0)
                return dupDiff;
            const deg1 = (degree.get(p1[0].kelas) ?? 0) + (degree.get(p1[1].kelas) ?? 0);
            const deg2 = (degree.get(p2[0].kelas) ?? 0) + (degree.get(p2[1].kelas) ?? 0);
            return deg1 - deg2;
        });
        const chosen = candidates[0];
        if (!chosen)
            break;
        edges.push(chosen);
        degree.set(chosen[0].kelas, (degree.get(chosen[0].kelas) ?? 0) + 1);
        degree.set(chosen[1].kelas, (degree.get(chosen[1].kelas) ?? 0) + 1);
        const key = `${chosen[0].kelas}|${chosen[1].kelas}`;
        usedPairCount.set(key, (usedPairCount.get(key) ?? 0) + 1);
    }
    // Ensure every class appeared at least once if possible
    const missing = nodes.filter((n) => (degree.get(n.kelas) ?? 0) === 0);
    if (missing.length > 0) {
        return {
            success: false,
            edges: [],
            error: `Jumlah ruangan (${desiredRooms}) terlalu sedikit untuk menampung ${nodes.length} kelas (${missing.map((m) => m.kelas).join(', ')} tidak kebagian ruangan).`,
            suggestion: 'Tambahkan ruangan atau kurangi pemisahan kelompok Santri.',
        };
    }
    return { success: true, edges };
}
function getRoomGenderCounts(slot) {
    let L = 0;
    let P = 0;
    for (const s of slot.studentsA) {
        if (s.jk === 'L')
            L++;
        else
            P++;
    }
    for (const s of slot.studentsB) {
        if (s.jk === 'L')
            L++;
        else
            P++;
    }
    return { L, P, total: L + P };
}
function isSlotParityInvalid(slot) {
    const { L, P } = getRoomGenderCounts(slot);
    return L % 2 === 1 && P % 2 === 1;
}
/**
 * Allocate rooms proportionally between KHUSUS and REGULER groups
 * respecting exact room count needed by each group when possible.
 */
function allocateRoomsToGroups(rooms, khususNodes, regulerNodes, allowFlexible) {
    const sortedRooms = [...rooms].sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    const totalKhususStudents = khususNodes.reduce((acc, n) => acc + n.students.length, 0);
    const totalRegulerStudents = regulerNodes.reduce((acc, n) => acc + n.students.length, 0);
    if (khususNodes.length === 0) {
        const useCount = allowFlexible
            ? sortedRooms.length
            : Math.min(sortedRooms.length, regulerNodes.length);
        if (!allowFlexible && sortedRooms.length < regulerNodes.length) {
            return {
                khususRooms: [],
                regulerRooms: [],
                error: `Jumlah ruangan (${sortedRooms.length}) kurang dari jumlah kelas (${regulerNodes.length}). Setiap kelas wajib muncul di tepat 2 ruangan.`,
                suggestion: `Tambahkan minimal ${regulerNodes.length - sortedRooms.length} ruangan lagi, atau aktifkan Mode Fleksibel.`,
                needsFlexibleOption: true,
            };
        }
        return {
            khususRooms: [],
            regulerRooms: sortedRooms.slice(0, useCount),
        };
    }
    if (regulerNodes.length === 0) {
        if (!allowFlexible && sortedRooms.length < khususNodes.length) {
            return {
                khususRooms: [],
                regulerRooms: [],
                error: `Jumlah ruangan (${sortedRooms.length}) kurang dari jumlah kelas (${khususNodes.length}).`,
                suggestion: `Tambahkan minimal ${khususNodes.length - sortedRooms.length} ruangan lagi, atau aktifkan Mode Fleksibel.`,
                needsFlexibleOption: true,
            };
        }
        const useCount = allowFlexible
            ? sortedRooms.length
            : Math.min(sortedRooms.length, khususNodes.length);
        return {
            khususRooms: sortedRooms.slice(0, useCount),
            regulerRooms: [],
        };
    }
    // Both groups non-empty
    let targetKhususCount = khususNodes.length;
    let targetRegulerCount = regulerNodes.length;
    if (sortedRooms.length < targetKhususCount + targetRegulerCount) {
        if (!allowFlexible) {
            return {
                khususRooms: [],
                regulerRooms: [],
                error: `Dibutuhkan minimal ${targetKhususCount + targetRegulerCount} ruangan (${targetKhususCount} untuk grup Santri + ${targetRegulerCount} untuk grup Reguler), tetapi tersedia ${sortedRooms.length} ruangan.`,
                suggestion: `Tambahkan ${targetKhususCount + targetRegulerCount - sortedRooms.length} ruangan lagi, atau aktifkan Mode Fleksibel.`,
                needsFlexibleOption: true,
            };
        }
        // Proportional split in flexible mode
        const totalStudents = totalKhususStudents + totalRegulerStudents;
        targetKhususCount = Math.max(1, Math.min(sortedRooms.length - 1, Math.round((totalKhususStudents / Math.max(1, totalStudents)) * sortedRooms.length)));
        targetRegulerCount = sortedRooms.length - targetKhususCount;
    }
    // Pick rooms for KHUSUS so their total capacity fits totalKhususStudents closely
    // while leaving enough capacity for REGULER!
    // Use DP or greedy selection from sorted rooms by capacity fit
    const totalNeededRooms = targetKhususCount + targetRegulerCount;
    const activeRooms = sortedRooms.slice(0, totalNeededRooms);
    // Prefer keeping leading rooms for REGULER and trailing rooms for KHUSUS (like Skenario 01..21 Reguler, 22..25 Khusus)
    // when that natural split already satisfies both groups' capacities.
    const naturalRegulerRooms = activeRooms.slice(0, targetRegulerCount);
    const naturalKhususRooms = activeRooms.slice(targetRegulerCount);
    const naturalCapR = naturalRegulerRooms.reduce((s, r) => s + r.kapasitas, 0);
    const naturalCapK = naturalKhususRooms.reduce((s, r) => s + r.kapasitas, 0);
    let khususRooms;
    let regulerRooms;
    let capK;
    let capR;
    if (naturalCapK >= totalKhususStudents && naturalCapR >= totalRegulerStudents) {
        regulerRooms = [...naturalRegulerRooms];
        khususRooms = [...naturalKhususRooms];
        capK = naturalCapK;
        capR = naturalCapR;
    }
    else {
        // Fallback: pick best-fit subset for KHUSUS by average capacity and rebalance if needed
        const avgKhususCap = totalKhususStudents / Math.max(1, targetKhususCount);
        const byFitForKhusus = [...activeRooms].sort((a, b) => Math.abs(a.kapasitas - avgKhususCap) - Math.abs(b.kapasitas - avgKhususCap));
        khususRooms = byFitForKhusus.slice(0, targetKhususCount);
        const khususIds = new Set(khususRooms.map((r) => r.id));
        regulerRooms = activeRooms.filter((r) => !khususIds.has(r.id));
        capK = khususRooms.reduce((s, r) => s + r.kapasitas, 0);
        capR = regulerRooms.reduce((s, r) => s + r.kapasitas, 0);
    }
    // Rebalance by swapping a room between groups if one lacks capacity
    for (let iter = 0; iter < 50 && (capK < totalKhususStudents || capR < totalRegulerStudents); iter++) {
        let improved = false;
        for (let i = 0; i < khususRooms.length && !improved; i++) {
            for (let j = 0; j < regulerRooms.length && !improved; j++) {
                const kr = khususRooms[i];
                const rr = regulerRooms[j];
                const newCapK = capK - kr.kapasitas + rr.kapasitas;
                const newCapR = capR - rr.kapasitas + kr.kapasitas;
                const oldDeficit = Math.max(0, totalKhususStudents - capK) + Math.max(0, totalRegulerStudents - capR);
                const newDeficit = Math.max(0, totalKhususStudents - newCapK) + Math.max(0, totalRegulerStudents - newCapR);
                if (newDeficit < oldDeficit) {
                    khususRooms[i] = rr;
                    regulerRooms[j] = kr;
                    capK = newCapK;
                    capR = newCapR;
                    improved = true;
                }
            }
        }
        if (!improved)
            break;
    }
    // Sort both lists back by room urutan
    khususRooms.sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    regulerRooms.sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    if (capK < totalKhususStudents) {
        return {
            khususRooms: [],
            regulerRooms: [],
            error: `Kapasitas ruangan untuk grup Santri (${capK} kursi) tidak cukup untuk ${totalKhususStudents} peserta Santri.`,
            suggestion: 'Naikkan kapasitas beberapa ruangan atau tambah ruangan baru.',
        };
    }
    if (capR < totalRegulerStudents) {
        return {
            khususRooms: [],
            regulerRooms: [],
            error: `Kapasitas ruangan untuk grup Reguler (${capR} kursi) tidak cukup untuk ${totalRegulerStudents} peserta Reguler.`,
            suggestion: 'Naikkan kapasitas beberapa ruangan atau tambah ruangan baru.',
        };
    }
    return { khususRooms, regulerRooms };
}
/**
 * Distribute students of a group across paired rooms respecting varied room capacities,
 * keeping each class split as close to 50:50 (equal shares across its rooms) as possible.
 */
function populateGroupSlots(rooms, edges, grup, rng, demandJitter = 0) {
    if (edges.length === 0 || rooms.length === 0) {
        return { slots: [], capacityErrors: [] };
    }
    // Compute class degree in this pairing graph to estimate each edge's ideal 50:50 demand
    const degByKelas = new Map();
    for (const [a, b] of edges) {
        degByKelas.set(a.kelas, (degByKelas.get(a.kelas) ?? 0) + 1);
        degByKelas.set(b.kelas, (degByKelas.get(b.kelas) ?? 0) + 1);
    }
    const edgeIdealDemand = (edge) => edge[0].students.length / Math.max(1, degByKelas.get(edge[0].kelas) ?? 2) +
        edge[1].students.length / Math.max(1, degByKelas.get(edge[1].kelas) ?? 2);
    // Align larger-capacity rooms with class pairs that have larger ideal 50:50 student demand,
    // using controlled precomputed jitter across multi-start trials so asymmetric capacities
    // do not trap multiple small classes alongside the same large partner.
    const roomsByCapDesc = [...rooms].sort((a, b) => b.kapasitas - a.kapasitas || a.urutan - b.urutan);
    const scoredEdges = edges.map((edge, idx) => ({
        edge,
        score: edgeIdealDemand(edge) +
            (demandJitter > 0 ? (rng() - 0.5) * 2 * demandJitter : 0),
        tie: rng(),
        idx,
    }));
    scoredEdges.sort((a, b) => b.score - a.score || b.tie - a.tie || a.idx - b.idx);
    const edgesByDemandDesc = scoredEdges.map((item) => item.edge);
    const slots = edgesByDemandDesc.map(([classA, classB], idx) => ({
        room: roomsByCapDesc[idx],
        grup,
        classA,
        classB,
        studentsA: [],
        studentsB: [],
    }));
    // Map each class -> list of (slotIndex, isClassA)
    const classAppearances = new Map();
    slots.forEach((slot, slotIdx) => {
        const arrA = classAppearances.get(slot.classA.kelas) ?? [];
        arrA.push({ slotIdx, isA: true });
        classAppearances.set(slot.classA.kelas, arrA);
        const arrB = classAppearances.get(slot.classB.kelas) ?? [];
        arrB.push({ slotIdx, isA: false });
        classAppearances.set(slot.classB.kelas, arrB);
    });
    const quotas = new Map(); // kelas -> array aligned with classAppearances
    const nodeByKelas = new Map();
    slots.forEach((s) => {
        nodeByKelas.set(s.classA.kelas, s.classA);
        nodeByKelas.set(s.classB.kelas, s.classB);
    });
    const roomLoad = new Array(slots.length).fill(0);
    // Step 1: Initialize every class to exact 50:50 (or equal floor/ceil shares)
    for (const [kelas, appearances] of classAppearances.entries()) {
        const node = nodeByKelas.get(kelas);
        const totalStudents = node.students.length;
        const k = appearances.length;
        const alloc = new Array(k).fill(0);
        if (k === 1) {
            alloc[0] = totalStudents;
        }
        else {
            const base = Math.floor(totalStudents / k);
            const rem = totalStudents % k;
            // Order indices so larger-capacity rooms slightly prefer the +1 remainder when N is odd
            const order = shuffleWithRng(Array.from({ length: k }, (_, i) => i), rng).sort((i, j) => slots[appearances[j].slotIdx].room.kapasitas - slots[appearances[i].slotIdx].room.kapasitas);
            for (let idx = 0; idx < k; idx++) {
                alloc[order[idx]] = base + (idx < rem ? 1 : 0);
            }
        }
        quotas.set(kelas, alloc);
        appearances.forEach((ap, idx) => {
            roomLoad[ap.slotIdx] += alloc[idx];
        });
    }
    // Marginal relative squared imbalance cost when moving 1 student of `kelas`
    // from `fromAppIdx` to `toAppIdx`. Smaller classes have higher weight per student
    // so percentage splits stay balanced across all class sizes.
    const shiftDeltaCost = (kelas, fromAppIdx, toAppIdx) => {
        const arr = quotas.get(kelas);
        const n = Math.max(1, nodeByKelas.get(kelas).students.length);
        const qFrom = arr[fromAppIdx];
        const qTo = arr[toAppIdx];
        return (2 * (qTo - qFrom + 1)) / (n * n);
    };
    // Step 2: Min-cost augmenting paths (SPFA) to satisfy roomLoad[r] <= room.kapasitas
    const runCapacityBalancingPass = (minKeepPerClass) => {
        for (let step = 0; step < 2500; step++) {
            const overIdx = slots.findIndex((s, i) => roomLoad[i] > s.room.kapasitas);
            if (overIdx === -1)
                break;
            const nRooms = slots.length;
            const dist = new Array(nRooms).fill(Number.POSITIVE_INFINITY);
            const parent = new Array(nRooms).fill(null);
            const inQueue = new Array(nRooms).fill(false);
            const relaxCount = new Array(nRooms).fill(0);
            dist[overIdx] = 0;
            const queue = [overIdx];
            inQueue[overIdx] = true;
            while (queue.length > 0) {
                const cur = queue.shift();
                inQueue[cur] = false;
                const curSlot = slots[cur];
                for (const kelas of [curSlot.classA.kelas, curSlot.classB.kelas]) {
                    const apps = classAppearances.get(kelas) ?? [];
                    const curAppIdx = apps.findIndex((a) => a.slotIdx === cur);
                    if (curAppIdx === -1)
                        continue;
                    if (quotas.get(kelas)[curAppIdx] <= minKeepPerClass)
                        continue;
                    for (let nextAppIdx = 0; nextAppIdx < apps.length; nextAppIdx++) {
                        const nextRoom = apps[nextAppIdx].slotIdx;
                        if (nextRoom === cur)
                            continue;
                        const w = shiftDeltaCost(kelas, curAppIdx, nextAppIdx) + 1e-9;
                        const nd = dist[cur] + w;
                        if (nd + 1e-12 < dist[nextRoom] && relaxCount[nextRoom] <= nRooms + 2) {
                            dist[nextRoom] = nd;
                            parent[nextRoom] = {
                                prevRoom: cur,
                                kelas,
                                fromAppIdx: curAppIdx,
                                toAppIdx: nextAppIdx,
                            };
                            relaxCount[nextRoom]++;
                            if (!inQueue[nextRoom]) {
                                queue.push(nextRoom);
                                inQueue[nextRoom] = true;
                            }
                        }
                    }
                }
            }
            // Pick the under-capacity reachable room with minimum cost
            let targetRoom = -1;
            let bestTargetDist = Number.POSITIVE_INFINITY;
            for (let r = 0; r < nRooms; r++) {
                if (roomLoad[r] < slots[r].room.kapasitas && dist[r] < bestTargetDist) {
                    bestTargetDist = dist[r];
                    targetRoom = r;
                }
            }
            if (targetRoom === -1)
                break;
            let trace = targetRoom;
            let guard = 0;
            while (trace !== overIdx && guard++ <= nRooms + 2) {
                const edge = parent[trace];
                if (!edge)
                    break;
                const arr = quotas.get(edge.kelas);
                arr[edge.fromAppIdx] -= 1;
                arr[edge.toAppIdx] += 1;
                roomLoad[edge.prevRoom] -= 1;
                roomLoad[trace] += 1;
                trace = edge.prevRoom;
            }
        }
    };
    runCapacityBalancingPass(1);
    if (slots.some((s, i) => roomLoad[i] > s.room.kapasitas)) {
        runCapacityBalancingPass(0);
    }
    // Step 3: Post-feasibility local optimization (cycle & slack-room shifts)
    // Strictly decreases total 50:50 imbalance while keeping all roomLoad[r] <= cap[r]
    for (let iter = 0; iter < 500; iter++) {
        let improved = false;
        const imbalancedClasses = Array.from(classAppearances.entries())
            .map(([kelas, apps]) => {
            const arr = quotas.get(kelas);
            let maxIdx = 0;
            let minIdx = 0;
            for (let i = 1; i < arr.length; i++) {
                if (arr[i] > arr[maxIdx])
                    maxIdx = i;
                if (arr[i] < arr[minIdx])
                    minIdx = i;
            }
            const n = Math.max(1, nodeByKelas.get(kelas).students.length);
            return {
                kelas,
                apps,
                maxIdx,
                minIdx,
                diff: arr[maxIdx] - arr[minIdx],
                relDiff: (arr[maxIdx] - arr[minIdx]) / n,
            };
        })
            .filter((item) => item.diff >= 2)
            .sort((a, b) => b.relDiff - a.relDiff);
        for (const item of imbalancedClasses) {
            const { kelas, apps, maxIdx, minIdx } = item;
            const uMax = apps[maxIdx].slotIdx;
            const uMin = apps[minIdx].slotIdx;
            const baseCost = shiftDeltaCost(kelas, maxIdx, minIdx);
            if (baseCost >= -1e-12)
                continue;
            // Direct move if target room has spare capacity
            if (roomLoad[uMin] < slots[uMin].room.kapasitas) {
                const arr = quotas.get(kelas);
                arr[maxIdx] -= 1;
                arr[minIdx] += 1;
                roomLoad[uMax] -= 1;
                roomLoad[uMin] += 1;
                improved = true;
                break;
            }
            // Otherwise find shortest compensating path from uMin -> ... -> uMax (or slack room)
            const nRooms = slots.length;
            const dist = new Array(nRooms).fill(Number.POSITIVE_INFINITY);
            const parent = new Array(nRooms).fill(null);
            const inQueue = new Array(nRooms).fill(false);
            const relaxCount = new Array(nRooms).fill(0);
            dist[uMin] = baseCost + 1e-9;
            const queue = [uMin];
            inQueue[uMin] = true;
            while (queue.length > 0) {
                const cur = queue.shift();
                inQueue[cur] = false;
                const curSlot = slots[cur];
                for (const kName of [curSlot.classA.kelas, curSlot.classB.kelas]) {
                    const kApps = classAppearances.get(kName) ?? [];
                    const curAppIdx = kApps.findIndex((a) => a.slotIdx === cur);
                    if (curAppIdx === -1)
                        continue;
                    if (quotas.get(kName)[curAppIdx] <= 1)
                        continue;
                    for (let nextAppIdx = 0; nextAppIdx < kApps.length; nextAppIdx++) {
                        const nextRoom = kApps[nextAppIdx].slotIdx;
                        if (nextRoom === cur)
                            continue;
                        // Do not immediately undo the seed shift on the same class
                        if (kName === kelas && cur === uMin && nextRoom === uMax)
                            continue;
                        const w = shiftDeltaCost(kName, curAppIdx, nextAppIdx) + 1e-9;
                        const nd = dist[cur] + w;
                        if (nd + 1e-12 < dist[nextRoom] && relaxCount[nextRoom] <= nRooms + 2) {
                            dist[nextRoom] = nd;
                            parent[nextRoom] = {
                                prevRoom: cur,
                                kelas: kName,
                                fromAppIdx: curAppIdx,
                                toAppIdx: nextAppIdx,
                            };
                            relaxCount[nextRoom]++;
                            if (!inQueue[nextRoom]) {
                                queue.push(nextRoom);
                                inQueue[nextRoom] = true;
                            }
                        }
                    }
                }
            }
            let endRoom = -1;
            let bestEndCost = -1e-7;
            if (dist[uMax] < bestEndCost) {
                bestEndCost = dist[uMax];
                endRoom = uMax;
            }
            for (let r = 0; r < nRooms; r++) {
                if (r !== uMin && roomLoad[r] < slots[r].room.kapasitas && dist[r] < bestEndCost) {
                    bestEndCost = dist[r];
                    endRoom = r;
                }
            }
            if (endRoom !== -1) {
                // Reconstruct path uMin -> ... -> endRoom and verify no duplicate vertex
                const edgesOnPath = [];
                const seen = new Set([endRoom]);
                let trace = endRoom;
                let validPath = true;
                while (trace !== uMin) {
                    const edge = parent[trace];
                    if (!edge || seen.has(edge.prevRoom)) {
                        validPath = false;
                        break;
                    }
                    seen.add(edge.prevRoom);
                    edgesOnPath.push(edge);
                    trace = edge.prevRoom;
                }
                if (validPath) {
                    const seedArr = quotas.get(kelas);
                    seedArr[maxIdx] -= 1;
                    seedArr[minIdx] += 1;
                    roomLoad[uMax] -= 1;
                    roomLoad[uMin] += 1;
                    for (const edge of edgesOnPath) {
                        const arr = quotas.get(edge.kelas);
                        arr[edge.fromAppIdx] -= 1;
                        arr[edge.toAppIdx] += 1;
                        roomLoad[edge.prevRoom] -= 1;
                        const toRoom = classAppearances.get(edge.kelas)[edge.toAppIdx].slotIdx;
                        roomLoad[toRoom] += 1;
                    }
                    improved = true;
                    break;
                }
            }
        }
        if (!improved)
            break;
    }
    // Step 4: Assign actual shuffled students proportionally by L and P according to quotas
    for (const [kelas, appearances] of classAppearances.entries()) {
        const node = nodeByKelas.get(kelas);
        const males = shuffleWithRng(node.students.filter((s) => s.jk === 'L'), rng);
        const females = shuffleWithRng(node.students.filter((s) => s.jk === 'P'), rng);
        const alloc = quotas.get(kelas);
        const totalClass = Math.max(1, node.students.length);
        let remL = males.length;
        let remP = females.length;
        let offsetL = 0;
        let offsetP = 0;
        appearances.forEach((ap, idx) => {
            const targetCount = alloc[idx];
            let takeL;
            let takeP;
            if (idx === appearances.length - 1) {
                takeL = remL;
                takeP = remP;
            }
            else {
                const remOtherSlotsTotal = alloc
                    .slice(idx + 1)
                    .reduce((sum, val) => sum + val, 0);
                const idealL = Math.round((males.length * targetCount) / totalClass);
                const minL = Math.max(0, targetCount - remP, remL - remOtherSlotsTotal);
                const maxL = Math.min(targetCount, remL);
                takeL = Math.max(minL, Math.min(maxL, idealL));
                takeP = targetCount - takeL;
            }
            const chunk = [
                ...males.slice(offsetL, offsetL + takeL),
                ...females.slice(offsetP, offsetP + takeP),
            ];
            offsetL += takeL;
            offsetP += takeP;
            remL -= takeL;
            remP -= takeP;
            if (ap.isA) {
                slots[ap.slotIdx].studentsA = chunk;
            }
            else {
                slots[ap.slotIdx].studentsB = chunk;
            }
        });
    }
    const capacityErrors = [];
    slots.forEach((s) => {
        const total = s.studentsA.length + s.studentsB.length;
        if (total > s.room.kapasitas) {
            capacityErrors.push(`${s.room.nama} kelebihan beban (${total} peserta > kapasitas ${s.room.kapasitas}).`);
        }
    });
    return { slots, capacityErrors };
}
/**
 * Fix L-odd & P-odd parity violations within a group by swapping 1 L <-> 1 P
 * across rooms sharing a class (1-hop or multi-hop BFS swap chain).
 */
function fixParityViolations(slots, rng) {
    let attempts = 0;
    let swapsPerformed = 0;
    const maxIterations = 10000;
    const getRoomStudentsForClass = (slot, kelas) => {
        if (slot.classA.kelas === kelas)
            return slot.studentsA;
        if (slot.classB.kelas === kelas)
            return slot.studentsB;
        return [];
    };
    const swapBetweenSameClass = (slotFrom, slotTo, kelas, genderFrom) => {
        const genderTo = genderFrom === 'L' ? 'P' : 'L';
        const listFrom = getRoomStudentsForClass(slotFrom, kelas);
        const listTo = getRoomStudentsForClass(slotTo, kelas);
        const idxFrom = listFrom.findIndex((s) => s.jk === genderFrom);
        const idxTo = listTo.findIndex((s) => s.jk === genderTo);
        if (idxFrom === -1 || idxTo === -1)
            return false;
        const temp = listFrom[idxFrom];
        listFrom[idxFrom] = listTo[idxTo];
        listTo[idxTo] = temp;
        return true;
    };
    // Helper to check if room can accept a parity flip (L+=1, P-=1) or (L-=1, P+=1)
    // A flip turns:
    // - invalid (odd, odd) -> valid (even, even)
    // - odd-total (even, odd) or (odd, even) -> STILL odd-total valid!
    // - valid (even, even) -> INVALID (odd, odd)! (never do unless intermediate in chain)
    while (attempts < maxIterations) {
        attempts++;
        const invalidIndices = [];
        slots.forEach((s, i) => {
            if (isSlotParityInvalid(s))
                invalidIndices.push(i);
        });
        if (invalidIndices.length === 0)
            break;
        let anyProgress = false;
        for (const startIdx of shuffleWithRng(invalidIndices, rng)) {
            let fixed = false;
            for (const dirGender of shuffleWithRng(['L', 'P'], rng)) {
                const parent = new Map();
                const visited = new Set([startIdx]);
                const queue = [startIdx];
                let targetIdx = -1;
                while (queue.length > 0 && targetIdx === -1) {
                    const u = queue.shift();
                    const slotU = slots[u];
                    const classesU = [slotU.classA.kelas, slotU.classB.kelas];
                    for (const kelas of classesU) {
                        const listU = getRoomStudentsForClass(slotU, kelas);
                        const hasDirInU = listU.some((s) => s.jk === dirGender);
                        if (!hasDirInU)
                            continue;
                        const oppGender = dirGender === 'L' ? 'P' : 'L';
                        for (let v = 0; v < slots.length; v++) {
                            if (v === u || visited.has(v))
                                continue;
                            const slotV = slots[v];
                            if (slotV.classA.kelas !== kelas && slotV.classB.kelas !== kelas)
                                continue;
                            const listV = getRoomStudentsForClass(slotV, kelas);
                            if (!listV.some((s) => s.jk === oppGender))
                                continue;
                            visited.add(v);
                            parent.set(v, { prevRoom: u, kelas });
                            const countsV = getRoomGenderCounts(slotV);
                            const vIsInvalid = isSlotParityInvalid(slotV);
                            const vIsOddTotal = countsV.total % 2 === 1;
                            if (vIsInvalid || vIsOddTotal) {
                                targetIdx = v;
                                break;
                            }
                            queue.push(v);
                        }
                        if (targetIdx !== -1)
                            break;
                    }
                }
                if (targetIdx !== -1) {
                    const path = [];
                    let cur = targetIdx;
                    while (cur !== startIdx) {
                        const step = parent.get(cur);
                        path.push({ u: step.prevRoom, v: cur, kelas: step.kelas });
                        cur = step.prevRoom;
                    }
                    path.reverse();
                    for (const edge of path) {
                        swapBetweenSameClass(slots[edge.u], slots[edge.v], edge.kelas, dirGender);
                        swapsPerformed++;
                    }
                    fixed = true;
                    break;
                }
            }
            if (!fixed) {
                let shifted = false;
                const sStart = slots[startIdx];
                const startTotal = sStart.studentsA.length + sStart.studentsB.length;
                for (const kelas of [sStart.classA.kelas, sStart.classB.kelas]) {
                    const listStart = getRoomStudentsForClass(sStart, kelas);
                    if (listStart.length > 1) {
                        for (let v = 0; v < slots.length; v++) {
                            if (v === startIdx)
                                continue;
                            const sV = slots[v];
                            if (sV.classA.kelas !== kelas && sV.classB.kelas !== kelas)
                                continue;
                            const vTotal = sV.studentsA.length + sV.studentsB.length;
                            if (vTotal < sV.room.kapasitas && !isSlotParityInvalid(sV)) {
                                const moved = listStart.pop();
                                const listV = getRoomStudentsForClass(sV, kelas);
                                listV.push(moved);
                                swapsPerformed++;
                                shifted = true;
                                break;
                            }
                        }
                    }
                    if (shifted)
                        break;
                }
                if (!shifted && startTotal < sStart.room.kapasitas) {
                    for (const kelas of [sStart.classA.kelas, sStart.classB.kelas]) {
                        for (let v = 0; v < slots.length; v++) {
                            if (v === startIdx)
                                continue;
                            const sV = slots[v];
                            if (sV.classA.kelas !== kelas && sV.classB.kelas !== kelas)
                                continue;
                            const listV = getRoomStudentsForClass(sV, kelas);
                            if (listV.length > 1 && !isSlotParityInvalid(sV)) {
                                const moved = listV.pop();
                                getRoomStudentsForClass(sStart, kelas).push(moved);
                                swapsPerformed++;
                                shifted = true;
                                break;
                            }
                        }
                        if (shifted)
                            break;
                    }
                }
                if (shifted) {
                    anyProgress = true;
                    break;
                }
            }
            else {
                anyProgress = true;
                break;
            }
        }
        if (!anyProgress)
            break;
    }
    return { attempts, swapsPerformed };
}
function compareStudentsByNomorPeserta(a, b) {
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
    const clsCmp = (0, validation_1.compareKelas)(a.kelas, b.kelas);
    if (clsCmp !== 0)
        return clsCmp;
    const nameCmp = a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' });
    if (nameCmp !== 0)
        return nameCmp;
    return a.id - b.id;
}
function runAsajDistribution(options) {
    const { students, rooms, specialClasses, seed } = options;
    const sortedStudents = [...students].sort(compareStudentsByNomorPeserta);
    const sortedRooms = [...rooms].sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    const warnings = [];
    const missingNumCount = sortedStudents.filter((s) => !(s.nomor_peserta ?? '').trim()).length;
    if (missingNumCount > 0) {
        warnings.push(`${missingNumCount} peserta belum memiliki Nomor Peserta; urutan sementara mengikuti kelas & nama.`);
    }
    const assignments = [];
    const roomReports = [];
    const classRoomMap = new Map();
    let offset = 0;
    for (const room of sortedRooms) {
        if (offset >= sortedStudents.length)
            break;
        const cap = Math.max(1, room.kapasitas);
        const slice = sortedStudents.slice(offset, offset + cap);
        offset += slice.length;
        const breakdownMap = new Map();
        for (const s of slice) {
            const cur = breakdownMap.get(s.kelas) ?? {
                kelas: s.kelas,
                tingkat: s.tingkat,
                isKhusus: specialClasses.has(s.kelas),
                count: 0,
                countL: 0,
                countP: 0,
            };
            cur.count++;
            if (s.jk === 'L')
                cur.countL++;
            else
                cur.countP++;
            breakdownMap.set(s.kelas, cur);
        }
        const classes = Array.from(breakdownMap.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
        for (const c of classes) {
            const list = classRoomMap.get(c.kelas) ?? [];
            list.push(room.nama);
            classRoomMap.set(c.kelas, list);
        }
        const countL = slice.filter((s) => s.jk === 'L').length;
        const countP = slice.filter((s) => s.jk === 'P').length;
        const totalPeserta = slice.length;
        roomReports.push({
            roomId: room.id,
            roomName: room.nama,
            kapasitas: room.kapasitas,
            totalPeserta,
            countL,
            countP,
            grup: classes.every((c) => c.isKhusus) && classes.length > 0 ? 'KHUSUS' : 'REGULER',
            classes,
            isExactTwoDifferentLevels: true,
            isNoMixedKhususReguler: true,
            isWithinCapacity: totalPeserta <= room.kapasitas,
            isParityValid: true,
            isOddTotalWarning: false,
            issues: [],
        });
        for (const s of slice) {
            assignments.push({
                student_id: s.id,
                room_id: room.id,
                meja_no: null,
                kursi_no: null,
            });
        }
    }
    const distinctClasses = Array.from(new Set(sortedStudents.map((s) => s.kelas))).sort(validation_1.compareKelas);
    const classReports = distinctClasses.map((kelas) => {
        const clsStudents = sortedStudents.filter((s) => s.kelas === kelas);
        const rNames = classRoomMap.get(kelas) ?? [];
        return {
            kelas,
            tingkat: clsStudents[0].tingkat,
            isKhusus: specialClasses.has(kelas),
            totalStudents: clsStudents.length,
            roomNames: rNames,
            occurrenceCount: rNames.length,
            isExactTwoRooms: true,
        };
    });
    return {
        success: true,
        seed,
        flexibleModeUsed: false,
        assignments,
        roomReports,
        classReports,
        errors: [],
        warnings,
        suggestions: [],
        swapStats: { attempts: 0, swapsPerformed: 0 },
    };
}
function runDistribution(options) {
    const { students, rooms, specialClasses, seed, allowFlexibleMode = false, eventJenis } = options;
    const rng = createSeededRng(seed);
    const errors = [];
    const warnings = [];
    const suggestions = [];
    if (students.length === 0) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: ['Belum ada peserta ujian untuk didistribusikan.'],
            warnings: [],
            suggestions: ['Import peserta melalui Langkah 2 terlebih dahulu.'],
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    if (rooms.length === 0) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: ['Belum ada ruangan ujian yang diatur.'],
            warnings: [],
            suggestions: ['Tambahkan ruangan dan kapasitasnya di Langkah 4.'],
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    const totalCapacity = rooms.reduce((acc, r) => acc + r.kapasitas, 0);
    if (totalCapacity < students.length) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: [
                `Total kapasitas semua ruangan (${totalCapacity} kursi) lebih kecil daripada jumlah peserta (${students.length} siswa).`,
            ],
            warnings: [],
            suggestions: ['Tambahkan ruangan baru atau perbesar kapasitas ruangan di Langkah 4.'],
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    if (eventJenis === 'ASAJ') {
        return runAsajDistribution(options);
    }
    // Group students into ClassNodes
    const studentsByKelas = new Map();
    for (const s of students) {
        const arr = studentsByKelas.get(s.kelas) ?? [];
        arr.push(s);
        studentsByKelas.set(s.kelas, arr);
    }
    const khususNodes = [];
    const regulerNodes = [];
    const sortedKelasList = Array.from(studentsByKelas.keys()).sort(validation_1.compareKelas);
    for (const kelas of sortedKelasList) {
        const list = studentsByKelas.get(kelas);
        const node = {
            kelas,
            tingkat: list[0].tingkat,
            isKhusus: specialClasses.has(kelas),
            students: list,
        };
        if (node.isKhusus)
            khususNodes.push(node);
        else
            regulerNodes.push(node);
    }
    // Step 1: Allocate rooms proportionally
    const roomAlloc = allocateRoomsToGroups(rooms, khususNodes, regulerNodes, allowFlexibleMode);
    if (roomAlloc.error) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: [roomAlloc.error],
            warnings: [],
            suggestions: roomAlloc.suggestion ? [roomAlloc.suggestion] : [],
            needsFlexibleOption: roomAlloc.needsFlexibleOption,
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    // Step 2-4: Evaluate multiple candidate round-robin pairings per group and pick the
    // most balanced 50:50 distribution with zero capacity/parity errors and minimal same-class desk overflow.
    const solveGroup = (nodes, groupRooms, grup, trials, seedOffset) => {
        if (nodes.length === 0) {
            return {
                success: true,
                slots: [],
                capacityErrors: [],
                swapStats: { attempts: 0, swapsPerformed: 0 },
            };
        }
        let best = null;
        for (let t = 0; t < trials; t++) {
            const trialRng = createSeededRng((seed + seedOffset + t * 7919) >>> 0);
            const pairRes = buildRoundRobinPairs(nodes, trialRng, allowFlexibleMode, groupRooms.length);
            if (!pairRes.success) {
                return {
                    success: false,
                    error: pairRes.error,
                    suggestion: pairRes.suggestion,
                    needsFlexibleOption: pairRes.needsFlexibleOption,
                    slots: [],
                    capacityErrors: [],
                    swapStats: { attempts: 0, swapsPerformed: 0 },
                };
            }
            const demandJitter = groupRooms.length <= 8
                ? t === 0
                    ? 0
                    : t % 4 === 1
                        ? 4
                        : t % 4 === 2
                            ? 12
                            : 40
                : t < Math.floor(trials * 0.75)
                    ? 0
                    : 2.5;
            const popRes = populateGroupSlots(groupRooms, pairRes.edges, grup, trialRng, demandJitter);
            const swapRes = fixParityViolations(popRes.slots, trialRng);
            let parityErrors = 0;
            let genderClassMismatch = 0;
            const countsByClass = new Map();
            for (const s of popRes.slots) {
                if (isSlotParityInvalid(s))
                    parityErrors++;
                const aL = s.studentsA.filter((st) => st.jk === 'L').length;
                const aP = s.studentsA.length - aL;
                const bL = s.studentsB.filter((st) => st.jk === 'L').length;
                const bP = s.studentsB.length - bL;
                genderClassMismatch += Math.abs(aL - bL) + Math.abs(aP - bP);
                const arrA = countsByClass.get(s.classA.kelas) ?? [];
                arrA.push(s.studentsA.length);
                countsByClass.set(s.classA.kelas, arrA);
                const arrB = countsByClass.get(s.classB.kelas) ?? [];
                arrB.push(s.studentsB.length);
                countsByClass.set(s.classB.kelas, arrB);
            }
            let maxRelImbalance = 0;
            let sumRelImbalanceSq = 0;
            for (const [kelas, arr] of countsByClass.entries()) {
                if (arr.length < 2)
                    continue;
                const total = arr.reduce((a, b) => a + b, 0);
                const ideal = total / arr.length;
                const maxQ = Math.max(...arr);
                const minQ = Math.min(...arr);
                const relDiff = (maxQ - minQ) / Math.max(1, total);
                if (relDiff > maxRelImbalance)
                    maxRelImbalance = relDiff;
                for (const q of arr) {
                    const d = (q - ideal) / Math.max(1, total);
                    sumRelImbalanceSq += d * d;
                }
                // Small nudge if a class ended up with <1 student in a room
                if (minQ === 0)
                    maxRelImbalance += 10;
                void kelas;
            }
            const score = [
                popRes.capacityErrors.length + parityErrors,
                Math.round(maxRelImbalance * 10000) / 10000,
                Math.round(sumRelImbalanceSq * 100000) / 100000,
                genderClassMismatch,
                t,
            ];
            const isBetter = (a, b) => {
                for (let i = 0; i < a.length; i++) {
                    if (a[i] !== b[i])
                        return a[i] < b[i];
                }
                return false;
            };
            if (!best || isBetter(score, best.score)) {
                best = {
                    slots: popRes.slots,
                    capacityErrors: popRes.capacityErrors,
                    swapStats: swapRes,
                    score,
                };
            }
        }
        return {
            success: true,
            slots: best?.slots ?? [],
            capacityErrors: best?.capacityErrors ?? [],
            swapStats: best?.swapStats ?? { attempts: 0, swapsPerformed: 0 },
        };
    };
    const khususSolved = solveGroup(khususNodes, roomAlloc.khususRooms, 'KHUSUS', 48, 101);
    if (!khususSolved.success) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: [khususSolved.error ?? 'Gagal menyusun pasangan grup Santri.'],
            warnings: [],
            suggestions: khususSolved.suggestion ? [khususSolved.suggestion] : [],
            needsFlexibleOption: khususSolved.needsFlexibleOption,
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    const regulerSolved = solveGroup(regulerNodes, roomAlloc.regulerRooms, 'REGULER', 40, 9001);
    if (!regulerSolved.success) {
        return {
            success: false,
            seed,
            flexibleModeUsed: allowFlexibleMode,
            assignments: [],
            roomReports: [],
            classReports: [],
            errors: [regulerSolved.error ?? 'Gagal menyusun pasangan grup Reguler.'],
            warnings: [],
            suggestions: regulerSolved.suggestion ? [regulerSolved.suggestion] : [],
            needsFlexibleOption: regulerSolved.needsFlexibleOption,
            swapStats: { attempts: 0, swapsPerformed: 0 },
        };
    }
    if (khususSolved.capacityErrors.length > 0 || regulerSolved.capacityErrors.length > 0) {
        errors.push(...khususSolved.capacityErrors, ...regulerSolved.capacityErrors);
        suggestions.push('Perbesar kapasitas ruangan yang kekurangan atau tambahkan ruangan baru.');
    }
    const swapK = khususSolved.swapStats;
    const swapR = regulerSolved.swapStats;
    const allSlots = [...khususSolved.slots, ...regulerSolved.slots].sort((a, b) => a.room.urutan - b.room.urutan || a.room.id - b.room.id);
    // Step 5: Build detailed reports & final checklist validation
    const classRoomMap = new Map();
    const roomReports = [];
    const assignments = [];
    for (const slot of allSlots) {
        const allInRoom = [...slot.studentsA, ...slot.studentsB];
        const breakdownMap = new Map();
        for (const s of allInRoom) {
            const existing = breakdownMap.get(s.kelas) ?? {
                kelas: s.kelas,
                tingkat: s.tingkat,
                isKhusus: specialClasses.has(s.kelas),
                count: 0,
                countL: 0,
                countP: 0,
            };
            existing.count++;
            if (s.jk === 'L')
                existing.countL++;
            else
                existing.countP++;
            breakdownMap.set(s.kelas, existing);
        }
        const classes = Array.from(breakdownMap.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
        for (const c of classes) {
            const list = classRoomMap.get(c.kelas) ?? [];
            list.push(slot.room.nama);
            classRoomMap.set(c.kelas, list);
        }
        const levels = new Set(classes.map((c) => c.tingkat));
        const isExactTwoDifferentLevels = classes.length === 2 && levels.size === 2;
        const specialFlags = new Set(classes.map((c) => c.isKhusus));
        const isNoMixedKhususReguler = specialFlags.size <= 1;
        const totalPeserta = allInRoom.length;
        const countL = allInRoom.filter((s) => s.jk === 'L').length;
        const countP = allInRoom.filter((s) => s.jk === 'P').length;
        const isWithinCapacity = totalPeserta <= slot.room.kapasitas;
        const isParityValid = !(countL % 2 === 1 && countP % 2 === 1);
        const isOddTotalWarning = totalPeserta % 2 === 1;
        const issues = [];
        if (!isExactTwoDifferentLevels) {
            issues.push('Harus tepat 2 kelas berbeda tingkat.');
        }
        if (!isNoMixedKhususReguler) {
            issues.push('Kelompok Santri dan Reguler tidak boleh bercampur.');
        }
        if (!isWithinCapacity) {
            issues.push(`Melebihi kapasitas (${totalPeserta}/${slot.room.kapasitas}).`);
        }
        if (!isParityValid) {
            issues.push(`Paritas L ganjil (${countL}) dan P ganjil (${countP}) bersamaan.`);
        }
        if (isOddTotalWarning) {
            warnings.push(`${slot.room.nama} berjumlah ganjil (${totalPeserta} peserta), 1 peserta menempati meja sendirian.`);
        }
        if (!isParityValid) {
            errors.push(`${slot.room.nama}: Paritas JK melanggar (${countL} L, ${countP} P).`);
        }
        roomReports.push({
            roomId: slot.room.id,
            roomName: slot.room.nama,
            kapasitas: slot.room.kapasitas,
            totalPeserta,
            countL,
            countP,
            grup: slot.grup,
            classes,
            isExactTwoDifferentLevels,
            isNoMixedKhususReguler,
            isWithinCapacity,
            isParityValid,
            isOddTotalWarning,
            issues,
        });
        for (const s of allInRoom) {
            assignments.push({
                student_id: s.id,
                room_id: slot.room.id,
                meja_no: null,
                kursi_no: null,
            });
        }
    }
    const allNodes = [...khususNodes, ...regulerNodes].sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
    const classReports = allNodes.map((n) => {
        const rNames = classRoomMap.get(n.kelas) ?? [];
        const isExactTwoRooms = rNames.length === 2;
        if (!isExactTwoRooms && !allowFlexibleMode) {
            errors.push(`Kelas ${n.kelas} muncul di ${rNames.length} ruangan (wajib 2 ruangan).`);
        }
        else if (!isExactTwoRooms && allowFlexibleMode) {
            warnings.push(`Mode Fleksibel: Kelas ${n.kelas} muncul di ${rNames.length} ruangan.`);
        }
        return {
            kelas: n.kelas,
            tingkat: n.tingkat,
            isKhusus: n.isKhusus,
            totalStudents: n.students.length,
            roomNames: rNames,
            occurrenceCount: rNames.length,
            isExactTwoRooms,
        };
    });
    if (errors.length > 0 && suggestions.length === 0) {
        suggestions.push('Coba tekan "Ulangi Distribusi" untuk mencoba seed acak baru, atau cek kapasitas & pembagian kelas.');
    }
    return {
        success: errors.length === 0,
        seed,
        flexibleModeUsed: allowFlexibleMode,
        assignments,
        roomReports,
        classReports,
        errors,
        warnings,
        suggestions,
        swapStats: {
            attempts: swapK.attempts + swapR.attempts,
            swapsPerformed: swapK.swapsPerformed + swapR.swapsPerformed,
        },
    };
}
