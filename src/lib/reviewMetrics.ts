export type RatingValue = number | string | boolean | undefined;
export type ReviewRatingsMap = Record<string, RatingValue>;

export const NON_QUESTION_KEYS = [
    'student_code',
    'student_name',
    'studentCode',
    'studentName',
    'mssv',
    'name',
    'submitted_at',
    'submittedAt',
    'timestamp',
    'comment',
    'assetLocation',
    'asset_location',
    'role',
    'class_id',
    'classId',
    'is_authenticated',
    'is_anonymous'
];

/**
 * Tính điểm trung bình hợp lệ (1-5) từ đối tượng JSONB `ratings`,
 * tự động loại bỏ các khóa định danh sinh viên, metadata và khóa tổng hợp nhóm `group_*`.
 */
export function calculateReviewAvg(ratings?: ReviewRatingsMap | null): number {
    if (!ratings) return 5.0;
    const vals = Object.entries(ratings)
        .filter(([k]) => {
            if (NON_QUESTION_KEYS.includes(k)) return false;
            if (k.startsWith('group_') || k.startsWith('student_') || k.startsWith('meta_')) return false;
            return true;
        })
        .map(([, v]) => (typeof v === 'number' ? v : parseFloat(String(v))))
        .filter((v) => !isNaN(v) && v >= 1 && v <= 5);

    if (vals.length === 0) return 5.0;
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
}

export interface ReviewFilterInput {
    searchKeyword?: string;
    courseId?: string;
    classId?: string;
    teacherId?: string;
    semester?: string;
    ratingFilter?: string; // 'ALL' | 'ALERT' | '1' | '2' | '3' | '4' | '5'
    startDate?: string;
    endDate?: string;
    warningThreshold?: number;
}

export interface FilterableReview {
    classId: string;
    courseId?: string;
    classCode: string;
    courseName: string;
    teacherName: string;
    assignedTeacherIds: string[];
    room: string;
    academicYear: string;
    comment?: string;
    avgScore: number;
    isEscalated?: boolean;
    createdAt?: string;
}

/**
 * Kiểm tra một bản ghi đánh giá đã chuẩn hóa có thỏa mãn toàn bộ 8 điều kiện lọc báo cáo hay không.
 */
export function matchesReviewFilters(r: FilterableReview, f: ReviewFilterInput): boolean {
    const threshold = f.warningThreshold ?? 3.0;

    if (f.searchKeyword && f.searchKeyword.trim()) {
        const kw = f.searchKeyword.toLowerCase().trim();
        const hit =
            r.classCode.toLowerCase().includes(kw) ||
            r.courseName.toLowerCase().includes(kw) ||
            r.teacherName.toLowerCase().includes(kw) ||
            (r.room || '').toLowerCase().includes(kw) ||
            (r.comment || '').toLowerCase().includes(kw);
        if (!hit) return false;
    }

    if (f.courseId && f.courseId !== 'ALL' && r.courseId !== f.courseId) return false;
    if (f.classId && f.classId !== 'ALL' && r.classId !== f.classId) return false;
    if (f.teacherId && f.teacherId !== 'ALL' && !r.assignedTeacherIds.includes(f.teacherId)) return false;
    if (f.semester && f.semester !== 'ALL' && r.academicYear !== f.semester) return false;

    if (f.startDate) {
        const revTime = new Date(r.createdAt || 0).getTime();
        const startObj = new Date(`${f.startDate}T00:00:00`);
        if (!isNaN(revTime) && revTime < startObj.getTime()) return false;
    }

    if (f.endDate) {
        const revTime = new Date(r.createdAt || 0).getTime();
        const endObj = new Date(`${f.endDate}T23:59:59.999`);
        if (!isNaN(revTime) && revTime > endObj.getTime()) return false;
    }

    if (f.ratingFilter === 'ALERT') {
        return r.avgScore < threshold || Boolean(r.isEscalated);
    } else if (f.ratingFilter && f.ratingFilter !== 'ALL') {
        const targetStar = parseInt(f.ratingFilter, 10);
        if (!isNaN(targetStar)) {
            return Math.floor(r.avgScore) === targetStar;
        }
    }

    return true;
}
