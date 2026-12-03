import type { ReviewRatingsMap } from '../lib/reviewMetrics';

export type Role = 'ADMIN' | 'TEACHER' | 'STUDENT';

export interface AppUser {
    id: string;
    code?: string;
    name: string;
    email?: string;
    dept?: string;
    role: Role;
    created_at?: string;
}

export interface Course {
    id: string;
    code?: string;
    name: string;
    duration?: string;
}

export interface Teacher {
    id: string;
    code?: string;
    name: string;
    email?: string;
    dept?: string;
    role?: Role;
}

export interface ClassInfo {
    id: string;
    courseId: string;
    course_id?: string;
    courseName?: string;
    teacherId: string;
    teacher_id?: string;
    teacherIds?: string[];
    academicYear?: string;
    code: string;
    room: string;
    schedule: string;
    studentsCount: number;
    students_count?: number;
    status: 'OPEN_SURVEY' | 'CLOSED_SURVEY' | 'OPEN' | 'CLOSED';
    surveyConfig?: {
        mode?: 'DEFAULT_30' | 'CUSTOM';
        selectedQuestionIds?: number[];
        customQuestions?: { id: number; text: string; group: string }[];
    };
}

export interface DbClassRow {
    id: string;
    course_id: string;
    teacher_id: string;
    code: string;
    room: string;
    schedule: string;
    students_count?: number;
    studentsCount?: number;
    status: 'OPEN_SURVEY' | 'CLOSED_SURVEY' | 'OPEN' | 'CLOSED';
    created_at?: string;
}

export interface CriteriaRatings {
    facility: number;
    environment: number;
    curriculum: number;
    teaching_method: number;
    teaching_attitude: number;
    center_service: number;
    [key: string]: number | string | boolean | undefined; // index signature for dynamic ratings & student meta
}

export interface Review {
    id: string;
    classId: string;
    class_id?: string;
    ratings: CriteriaRatings | ReviewRatingsMap;
    comment: string;
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
    actionNote: string;
    action_note?: string;
    createdAt: string;
    created_at?: string;
    teacherNote?: string;
    teacher_note?: string;
    isEscalated?: boolean;
    is_escalated?: boolean;
    assetLocation?: string;
    asset_location?: string;
}

export interface DbReviewRow {
    id: string;
    class_id?: string;
    classId?: string;
    ratings?: ReviewRatingsMap;
    comment?: string;
    status?: string;
    action_note?: string;
    actionNote?: string;
    created_at?: string;
    createdAt?: string;
    teacher_note?: string;
    teacherNote?: string;
    is_escalated?: boolean;
    isEscalated?: boolean;
}

export interface CriteriaCategory {
    id: keyof CriteriaRatings | string;
    name: string;
    desc?: string;
    fullName?: string;
    description?: string;
    order_index?: number;
    is_active?: boolean;
}

export interface AlertCommentItem {
    id: string;
    comment: string;
    status: string;
    teacherNote?: string;
    isEscalated?: boolean;
    createdAt?: string;
    actionNote?: string;
}

export interface AlertItem {
    id: string;
    classId?: string;
    classCode: string;
    courseName?: string;
    room: string;
    teacherName: string;
    academicYear?: string;
    critId?: string;
    critName: string;
    fullQuestion?: string;
    category?: 'FACILITY' | 'TEACHING' | 'CURRICULUM' | 'SERVICE' | 'GENERAL';
    isMaintenance?: boolean;
    score: string; // Keep as string for backward-compat (e.g. "1.8")
    avgScore?: number;
    lowestScore?: number;
    lowRatingsCount?: number;
    count: number;
    studentComments?: AlertCommentItem[];
}

export interface RoomFacilitySummary {
    room: string;
    classesCount: number;
    classes: string[];
    pcScore: number;
    wifiScore: number;
    acScore: number;
    overallFacilityScore: number;
    totalFeedback: number;
    maintenanceIssuesCount: number;
}

export interface ClassMetric {
    classInfo: ClassInfo;
    courseName: string;
    teacherName: string;
    teacherNames?: string;
    count: number;
    criteriaSums: Record<string, number>;
    criteriaAvgs: Record<string, string | number>;
    overallAvg: string | number;
    badComments: Array<{
        id: string;
        comment: string;
        status: string;
        teacherNote?: string;
        isEscalated?: boolean;
        assetLocation?: string;
    }>;
}

export interface AppStats {
    totalSubmissions: number;
    centerAvgSatisfaction: string | number;
    alertList: AlertItem[];
    maintenanceCount?: number;
    roomFacilitySummaries?: RoomFacilitySummary[];
    classMetrics: Record<string, ClassMetric>;
}

