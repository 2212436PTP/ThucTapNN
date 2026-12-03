export interface StudentSyncInput {
    code: string;
    name: string;
    email?: string;
}

export interface NormalizedStudentSyncItem {
    code: string;
    name: string;
    email: string;
}

export function buildStudentEmail(code: string, email?: string): string {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail && cleanEmail.includes('@')) return cleanEmail;
    return `${code.trim().toLowerCase()}@sinhvien.dlu.edu.vn`;
}

/**
 * Chuẩn hóa, lọc bỏ dòng thiếu thông tin và loại trùng MSSV/email trước khi đồng bộ Supabase Auth.
 */
export function normalizeStudentSyncBatch(items: StudentSyncInput[]): {
    valid: NormalizedStudentSyncItem[];
    invalid: Array<{ code: string; name: string; reason: string }>;
} {
    const valid: NormalizedStudentSyncItem[] = [];
    const invalid: Array<{ code: string; name: string; reason: string }> = [];
    const seenCodes = new Set<string>();
    const seenEmails = new Set<string>();

    for (const item of items) {
        const code = String(item?.code || '').trim();
        const name = String(item?.name || '').trim();
        if (!code || !name) {
            invalid.push({ code: code || '(Trống)', name: name || '(Trống)', reason: 'Thiếu MSSV hoặc Họ tên' });
            continue;
        }
        const email = buildStudentEmail(code, item?.email);
        const codeKey = code.toLowerCase();
        if (seenCodes.has(codeKey) || seenEmails.has(email)) {
            continue;
        }
        seenCodes.add(codeKey);
        seenEmails.add(email);
        valid.push({ code, name, email });
    }

    return { valid, invalid };
}
