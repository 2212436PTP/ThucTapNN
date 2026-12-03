/**
 * Pure helper utilities for Lab Seat Map status overrides.
 * Scopes machine override keys strictly by room name (`${room}__${seatId}`)
 * so machine edits in one room never overwrite another room's seat status.
 */

export type MachineStatus = 'GOOD' | 'WARNING_NETWORK' | 'BROKEN_HARDWARE' | 'UNDER_REPAIR';

export interface StudentComplaintEntry {
    date: string;
    classCode: string;
    mssv?: string;
    comment: string;
    score?: number;
}

export interface MachineSeatOverride {
    status?: MachineStatus;
    studentComplaints?: StudentComplaintEntry[];
    technicianNote?: string;
    lastUpdated?: string;
}

export const STORAGE_KEY_SEAT_MAP = 'itc_lab_seat_statuses';
export const DEFAULT_LAB_ROOM_ID = 'Phòng Lab 5';

export interface LabRoomConfig {
    id: string;
    name: string;
    totalSeats: number;
    rows: number;
    cols: number;
    subnet: string;
    wifiAp: string;
    hardwareSpec: string;
    softwareStack: string;
}

export const LAB_ROOMS: readonly LabRoomConfig[] = [
    {
        id: 'Phòng Lab 5',
        name: 'Phòng Lab 5 (Trung tâm)',
        totalSeats: 32,
        rows: 4,
        cols: 8,
        subnet: '192.168.5',
        wifiAp: 'ITC_LAB05_5G',
        hardwareSpec: 'Core i5-12400 | 16GB RAM | SSD 512GB | Dell 24"',
        softwareStack: 'Windows 11 Education 64-bit | VS Code, DevC++, Office 2021'
    },
    {
        id: 'Phòng Lab 1',
        name: 'Phòng Lab 1 (Thực hành cơ bản)',
        totalSeats: 32,
        rows: 4,
        cols: 8,
        subnet: '192.168.1',
        wifiAp: 'ITC_LAB01_5G',
        hardwareSpec: 'Core i5-11400 | 16GB RAM | SSD 256GB | HP 22"',
        softwareStack: 'Windows 10/11 Edu | Office 2021, Unikey, Trình duyệt'
    },
    {
        id: 'Phòng Lab 2',
        name: 'Phòng Lab 2 (Lập trình chuyên sâu)',
        totalSeats: 32,
        rows: 4,
        cols: 8,
        subnet: '192.168.2',
        wifiAp: 'ITC_LAB02_5G',
        hardwareSpec: 'Core i7-12700 | 16GB RAM | NVMe 512GB | Dell 24"',
        softwareStack: 'Windows 11 Pro | Node.js, Docker, VS Code, IntelliJ'
    },
    {
        id: 'Phòng Lab 6',
        name: 'Phòng Lab 6 (Đồ họa & Mạng)',
        totalSeats: 32,
        rows: 4,
        cols: 8,
        subnet: '192.168.6',
        wifiAp: 'ITC_LAB06_5G',
        hardwareSpec: 'Core i7-12700 | 32GB RAM | RTX 3060 | LG 27"',
        softwareStack: 'Windows 11 Pro | Packet Tracer, GNS3, Adobe CC'
    },
    {
        id: 'Phòng A24',
        name: 'Phòng A24 (Hội trường máy tính)',
        totalSeats: 36,
        rows: 4,
        cols: 9,
        subnet: '192.168.24',
        wifiAp: 'ITC_A24_5G',
        hardwareSpec: 'Core i5-12400 | 16GB RAM | SSD 512GB | Dell 24"',
        softwareStack: 'Windows 11 Education | Bộ công cụ thi chứng chỉ CNTT'
    }
];

/**
 * Chuẩn hóa tên phòng học để đối khớp chính xác giữa lớp học và danh mục phòng Lab
 * (ví dụ: '5' -> 'Phòng Lab 5', 'Phòng Lab A24' -> 'Phòng A24').
 */
export function normalizeLabRoomName(rawRoom?: string | null): string {
    return (rawRoom || '')
        .toLowerCase()
        .replace(/phòng\s*/gi, '')
        .replace(/lab\s*/gi, '')
        .trim();
}

export function doesClassMatchLabRoom(classRoom: string | undefined | null, labRoomId: string): boolean {
    const cleanClassRoom = normalizeLabRoomName(classRoom);
    const cleanLabId = normalizeLabRoomName(labRoomId);
    if (!cleanClassRoom || !cleanLabId) return false;
    return cleanClassRoom === cleanLabId;
}

export const DEFAULT_LAB5_SEATS: Record<string, MachineSeatOverride> = {
    M08: {
        status: 'WARNING_NETWORK',
        studentComplaints: [
            {
                date: '06/11/2026',
                classCode: '2027',
                mssv: '2110452',
                comment: 'Cổng mạng LAN chập chờn, tải bài tập thực hành trên web môn học bị ngắt quãng liên tục.',
                score: 2
            }
        ],
        technicianNote: 'KTV đã kiểm tra, bấm lại đầu cáp RJ45 âm sàn.',
        lastUpdated: '06/11/2026 14:30'
    },
    M14: {
        status: 'BROKEN_HARDWARE',
        studentComplaints: [
            {
                date: '05/11/2026',
                classCode: 'ITC_2026',
                mssv: '2110389',
                comment: 'Chuột quang bị liệt nút click trái, bàn phím kẹt phím cách (Space) và phím Enter.',
                score: 1
            }
        ],
        technicianNote: 'Cần thay chuột quang mới và vệ sinh cụm bàn phím số.',
        lastUpdated: '05/11/2026 16:45'
    },
    M22: {
        status: 'UNDER_REPAIR',
        studentComplaints: [
            {
                date: '04/11/2026',
                classCode: 'ITC_2025',
                mssv: '2210115',
                comment: 'Máy bị lỗi màn hình xanh khi biên dịch mã nguồn C++, nghi ngờ RAM bị lỏng.',
                score: 2
            }
        ],
        technicianNote: 'Đang vệ sinh chân RAM và chạy chẩn đoán MemTest86.',
        lastUpdated: '06/11/2026 09:15'
    }
};

export function getSeatOverrideKey(room: string, seatId: string): string {
    return `${room}__${seatId}`;
}

export function buildDefaultRoomOverrides(): Record<string, MachineSeatOverride> {
    const seeded: Record<string, MachineSeatOverride> = {};
    for (const [seatId, val] of Object.entries(DEFAULT_LAB5_SEATS)) {
        seeded[getSeatOverrideKey(DEFAULT_LAB_ROOM_ID, seatId)] = val;
    }
    return seeded;
}

/**
 * Normalizes stored overrides map, migrating legacy bare seat keys (`M08`)
 * into room-scoped keys for `Phòng Lab 5` without affecting other rooms.
 */
export function normalizeSeatOverrides(
    rawMap: Record<string, MachineSeatOverride> | null | undefined
): Record<string, MachineSeatOverride> {
    if (!rawMap || typeof rawMap !== 'object') {
        return buildDefaultRoomOverrides();
    }

    const normalized: Record<string, MachineSeatOverride> = {};
    for (const [key, value] of Object.entries(rawMap)) {
        if (!value || typeof value !== 'object') continue;
        if (key.includes('__')) {
            normalized[key] = value;
        } else {
            const scopedKey = getSeatOverrideKey(DEFAULT_LAB_ROOM_ID, key);
            if (!normalized[scopedKey]) {
                normalized[scopedKey] = value;
            }
        }
    }
    return normalized;
}

export function getRoomSeatOverride(
    overrides: Record<string, MachineSeatOverride>,
    room: string,
    seatId: string
): MachineSeatOverride | undefined {
    return overrides[getSeatOverrideKey(room, seatId)];
}
