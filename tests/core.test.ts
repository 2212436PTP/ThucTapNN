import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_QUESTIONS, LIKERT_LABELS, OFFICIAL_SURVEY_SECTIONS } from '../src/lib/surveyQuestions';
import { computeMaintenanceAlerts, computeRoomFacilitySummaries, getQuestionMeta } from '../src/lib/maintenanceAlerts';
import { classifyFeedback } from '../src/lib/sentimentClassifier';
import { findConflictingClass } from '../src/lib/scheduleUtils';
import { verifyBearerRole } from '../src/lib/apiAuth';
import { parseCsvText, parseCsvRow } from '../src/lib/csvUtils';
import {
    getSeatOverrideKey,
    normalizeSeatOverrides,
    getRoomSeatOverride,
    doesClassMatchLabRoom,
    normalizeLabRoomName,
    LAB_ROOMS,
    DEFAULT_LAB_ROOM_ID
} from '../src/lib/labSeatStorage';
import { resolveSurveyCriteria } from '../src/lib/criteriaApi';
import { calculateReviewAvg, matchesReviewFilters } from '../src/lib/reviewMetrics';
import { buildStudentEmail, normalizeStudentSyncBatch } from '../src/lib/studentSyncUtils';
import { formatActorLabel } from '../src/lib/auditLogger';

test('surveyQuestions: 30 questions across 5 sections and 5 Likert labels', () => {
    assert.equal(OFFICIAL_SURVEY_SECTIONS.length, 5);
    assert.equal(ALL_QUESTIONS.length, 30);
    assert.deepEqual(Object.keys(LIKERT_LABELS), ['1', '2', '3', '4', '5']);
});

test('maintenanceAlerts: triggers on low average or single facility incident and deduplicates group_3', () => {
    const courses = [{ id: 'crs_1', name: 'Tin học cơ bản' }];
    const teachers = [{ id: 'tch_1', name: 'GV Nguyễn Văn A' }];
    const classes = [{
        id: 'cls_1',
        code: 'ITC_01',
        courseId: 'crs_1',
        teacherId: 'tch_1',
        room: 'Phòng Lab 5',
        schedule: 'Tối 2 - 4 - 6',
        studentsCount: 30,
        status: 'OPEN_SURVEY' as const
    }];
    const reviews = [
        {
            id: 'r1',
            classId: 'cls_1',
            ratings: { '7': 5, '14': 5, '15': 5, group_3: 5 },
            comment: '',
            status: 'OPEN' as const,
            actionNote: '',
            createdAt: '2026-10-01T10:00:00Z'
        },
        {
            id: 'r2',
            classId: 'cls_1',
            ratings: { '7': 5, '14': 1, '15': 4, group_3: 2.5 },
            comment: 'Máy 14 hỏng chuột',
            status: 'OPEN' as const,
            actionNote: '',
            createdAt: '2026-10-01T10:05:00Z'
        }
    ];

    const alerts = computeMaintenanceAlerts(reviews, classes, courses, teachers, 3.0);
    // Q14 avg is 3.0 (not < 3.0), yet lowest = 1 (< 3.0) and Q14 is maintenance => triggers alert!
    assert.ok(alerts.some(a => a.critId === '14' && a.isMaintenance));
    // group_3 should be deduplicated when granular facility Q14 triggered
    assert.equal(alerts.some(a => a.critId === 'group_3'), false);

    const summaries = computeRoomFacilitySummaries(reviews, classes, courses);
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].room, 'Phòng Lab 5');
    assert.equal(summaries[0].pcScore, 3.0);
    assert.equal(summaries[0].wifiScore, 4.5);
    assert.equal(getQuestionMeta('14').equipmentType, 'PC');
});

test('sentimentClassifier: classifies Vietnamese feedback and handles tie-breaking', () => {
    assert.equal(classifyFeedback('Máy 08 trong phòng lab mạng wifi chập chờn').category, 'FACILITIES');
    assert.equal(classifyFeedback('Giảng viên nhiệt tình, đúng giờ và tận tâm giải đáp').category, 'TEACHER_ATTITUDE');
    assert.equal(classifyFeedback('Phương pháp giảng dạy dễ hiểu, ví dụ thực hành rõ').category, 'TEACHING_METHOD');
    // Tie between 1 facility keyword ('máy') and 1 teaching keyword ('slide') => prioritizes FACILITIES
    assert.equal(classifyFeedback('Slide tốt nhưng máy yếu').category, 'FACILITIES');
    assert.equal(classifyFeedback('Bình thường', 'fac_01').category, 'FACILITIES');
});

test('scheduleUtils: detects room and shift conflicts while ignoring closed or different shifts', () => {
    const existing = [
        { id: 'c1', code: 'ITC_01', room: 'Phòng Lab 5', schedule: 'Tối 2 - 4 - 6 (18:00 - 20:30)', status: 'OPEN_SURVEY' },
        { id: 'c2', code: 'ITC_02', room: 'Phòng Lab 1', schedule: 'Sáng 2 - 4 - 6 (07:30 - 11:00)', status: 'CLOSED_SURVEY' }
    ];

    // Same room, same days, same evening shift => conflict
    const hit = findConflictingClass('Phòng Lab 5', 'Tối 2 - 4 - 6 (18:00 - 20:30)', existing);
    assert.equal(hit?.id, 'c1');

    // Same room, same days, different shift (Sáng vs Tối) => no conflict
    const diffShift = findConflictingClass('Phòng Lab 5', 'Sáng 2 - 4 - 6 (07:30 - 11:00)', existing);
    assert.equal(diffShift, null);

    // Closed class => ignored
    const closedClass = findConflictingClass('Phòng Lab 1', 'Sáng 2 - 4 - 6 (07:30 - 11:00)', existing);
    assert.equal(closedClass, null);

    // Editing same class => ignored
    const selfEdit = findConflictingClass('Phòng Lab 5', 'Tối 2 - 4 - 6 (18:00 - 20:30)', existing, 'c1');
    assert.equal(selfEdit, null);
});

test('apiAuth: enforces mandatory Bearer token and role authorization', async () => {
    const deps = {
        getUser: async (token: string) =>
            token === 'valid-admin'
                ? { userId: 'u-admin', error: null }
                : token === 'valid-teacher'
                ? { userId: 'u-teacher', error: null }
                : { userId: null, error: 'Invalid' },
        getUserRole: async (uid: string) => (uid === 'u-admin' ? 'ADMIN' : uid === 'u-teacher' ? 'TEACHER' : null)
    };

    // Missing header => 401
    const noAuth = await verifyBearerRole(new Request('http://localhost/api/courses'), ['ADMIN'], deps);
    assert.equal(noAuth.ok, false);
    assert.equal(noAuth.status, 401);

    // Invalid token => 401
    const badToken = await verifyBearerRole(
        new Request('http://localhost/api/courses', { headers: { Authorization: 'Bearer expired' } }),
        ['ADMIN'],
        deps
    );
    assert.equal(badToken.ok, false);
    assert.equal(badToken.status, 401);

    // Teacher calling ADMIN-only route => 403
    const forbidden = await verifyBearerRole(
        new Request('http://localhost/api/courses', { headers: { Authorization: 'Bearer valid-teacher' } }),
        ['ADMIN'],
        deps
    );
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.status, 403);

    // Admin calling ADMIN route => 200
    const okAdmin = await verifyBearerRole(
        new Request('http://localhost/api/courses', { headers: { Authorization: 'Bearer valid-admin' } }),
        ['ADMIN'],
        deps
    );
    assert.equal(okAdmin.ok, true);
    assert.equal(okAdmin.role, 'ADMIN');
});

test('sentimentClassifier: applies criteriaId fallback even when comment is empty or whitespace', () => {
    assert.equal(classifyFeedback('', 'fac_01').category, 'FACILITIES');
    assert.equal(classifyFeedback('   ', 'att_support').category, 'TEACHER_ATTITUDE');
    assert.equal(classifyFeedback('', undefined).category, 'TEACHING_METHOD');
});

test('csvUtils: parses UTF-8 BOM, CRLF, quoted commas, and escaped quotes accurately', () => {
    const row = parseCsvRow('GV01,"PGS. TS. Nguyễn Thanh Tùng, Khoa CNTT","tung@dlu.edu.vn","pw""123"');
    assert.deepEqual(row, ['GV01', 'PGS. TS. Nguyễn Thanh Tùng, Khoa CNTT', 'tung@dlu.edu.vn', 'pw"123']);

    const csv = '\uFEFFcode,name,email\r\nGV02,"ThS. Hà, Thị Hoa",ha@dlu.edu.vn\r\n\r\nGV03,ThS. Minh,minh@dlu.edu.vn';
    const parsed = parseCsvText(csv);
    assert.equal(parsed.length, 3);
    assert.deepEqual(parsed[1], ['GV02', 'ThS. Hà, Thị Hoa', 'ha@dlu.edu.vn']);
});

test('labSeatStorage: isolates overrides per room and migrates legacy bare keys to Phòng Lab 5', () => {
    const migrated = normalizeSeatOverrides({
        M14: { status: 'BROKEN_HARDWARE', technicianNote: 'Hỏng chuột Lab 5' }
    });

    assert.equal(getRoomSeatOverride(migrated, DEFAULT_LAB_ROOM_ID, 'M14')?.status, 'BROKEN_HARDWARE');
    assert.equal(getRoomSeatOverride(migrated, 'Phòng Lab 1', 'M14'), undefined);

    const updated = {
        ...migrated,
        [getSeatOverrideKey('Phòng Lab 1', 'M14')]: { status: 'UNDER_REPAIR' as const, technicianNote: 'Bảo trì Lab 1' }
    };

    assert.equal(getRoomSeatOverride(updated, DEFAULT_LAB_ROOM_ID, 'M14')?.status, 'BROKEN_HARDWARE');
    assert.equal(getRoomSeatOverride(updated, 'Phòng Lab 1', 'M14')?.status, 'UNDER_REPAIR');
});

test('criteriaApi: falls back to DEFAULT_CRITERIA_LIST when DB table is missing or empty', () => {
    const missingTable = resolveSurveyCriteria({ data: null, error: { code: 'PGRST205', message: 'Not found' } });
    assert.equal(missingTable.source, 'fallback');
    assert.equal(missingTable.data.length, 5);

    const emptyRows = resolveSurveyCriteria({ data: [], error: null });
    assert.equal(emptyRows.source, 'fallback');
    assert.equal(emptyRows.data.length, 5);

    const dbRows = resolveSurveyCriteria({
        data: [{ id: 'g1', name: 'Custom Criteria', order_index: 1 }],
        error: null
    });
    assert.equal(dbRows.source, 'db');
    assert.equal(dbRows.data[0].name, 'Custom Criteria');
});

test('reviewMetrics: excludes student metadata keys and applies all 8 filter dimensions', () => {
    const avg = calculateReviewAvg({
        '1': 4,
        '2': 5,
        group_1: 1,
        student_code: '2110452',
        student_name: 'Nguyễn A',
        is_authenticated: true
    });
    assert.equal(avg, 4.5);

    const sample = {
        classId: 'cls_1',
        courseId: 'crs_1',
        classCode: 'ITC_2027',
        courseName: 'Tin học văn phòng',
        teacherName: 'PGS. TS. Nguyễn Thanh Tùng',
        assignedTeacherIds: ['tch_1'],
        room: 'Phòng A24',
        academicYear: '2025-2026 - HK1',
        comment: 'Máy 18 chạy rất mượt',
        avgScore: 4.5,
        isEscalated: false,
        createdAt: '2026-10-15T09:00:00Z'
    };

    assert.equal(
        matchesReviewFilters(sample, {
            searchKeyword: 'A24',
            courseId: 'crs_1',
            classId: 'cls_1',
            teacherId: 'tch_1',
            semester: '2025-2026 - HK1',
            ratingFilter: '4',
            startDate: '2026-10-01',
            endDate: '2026-10-31',
            warningThreshold: 3.0
        }),
        true
    );

    assert.equal(
        matchesReviewFilters(sample, {
            ratingFilter: 'ALERT',
            warningThreshold: 3.0
        }),
        false
    );
});

test('studentSyncUtils: builds DLU emails, rejects blank fields, and deduplicates students', () => {
    assert.equal(buildStudentEmail('2110452'), '2110452@sinhvien.dlu.edu.vn');
    assert.equal(buildStudentEmail('2110452', 'Custom@Mail.COM'), 'custom@mail.com');

    const normalized = normalizeStudentSyncBatch([
        { code: '2110452', name: 'Nguyễn A', email: '' },
        { code: '2110452', name: 'Trùng MSSV', email: 'other@sinhvien.dlu.edu.vn' },
        { code: '', name: 'Thiếu MSSV' },
        { code: '2110499', name: 'Trần B', email: 'tranb@sinhvien.dlu.edu.vn' }
    ]);

    assert.equal(normalized.valid.length, 2);
    assert.equal(normalized.invalid.length, 1);
    assert.equal(normalized.valid[0].email, '2110452@sinhvien.dlu.edu.vn');
    assert.equal(normalized.valid[1].code, '2110499');
});

test('labSeatStorage: configures Phòng A24 with 36 seats (4x9) and normalizes room names', () => {
    assert.equal(LAB_ROOMS.length, 5);
    const roomA24 = LAB_ROOMS.find((r) => r.id === 'Phòng A24');
    assert.ok(roomA24);
    assert.equal(roomA24.totalSeats, 36);
    assert.equal(roomA24.cols, 9);
    assert.equal(roomA24.subnet, '192.168.24');

    assert.equal(normalizeLabRoomName('Phòng Lab 5'), '5');
    assert.equal(doesClassMatchLabRoom('Lab 5', 'Phòng Lab 5'), true);
    assert.equal(doesClassMatchLabRoom('Phòng Lab A24', 'Phòng A24'), true);
    assert.equal(doesClassMatchLabRoom('Phòng Lab 1', 'Phòng Lab 5'), false);
});

test('auditLogger: formats real logged-in actor identity with ITC admin fallback', () => {
    assert.equal(
        formatActorLabel({ name: 'ThS. Trần Văn B', email: 'tranb@dlu.edu.vn' }),
        'ThS. Trần Văn B (tranb@dlu.edu.vn)'
    );
    assert.equal(formatActorLabel(null), 'Ban Quản Trị ITC (admin@itc.edu.vn)');
});

test('csvUtils + studentSyncUtils: parses CSV roster and normalizes sync payload cleanly', () => {
    const csv = '\uFEFFcode,name,email\n2110001,Nguyễn Văn X,\n2110002,"Lê Thị, Y",ley@sinhvien.dlu.edu.vn';
    const rows = parseCsvText(csv).slice(1);
    const batch = normalizeStudentSyncBatch(
        rows.map((cols) => ({ code: cols[0] || '', name: cols[1] || '', email: cols[2] || '' }))
    );
    assert.equal(batch.valid.length, 2);
    assert.equal(batch.valid[0].email, '2110001@sinhvien.dlu.edu.vn');
    assert.equal(batch.valid[1].name, 'Lê Thị, Y');
});
