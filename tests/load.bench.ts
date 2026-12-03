import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { computeMaintenanceAlerts, computeRoomFacilitySummaries } from '../src/lib/maintenanceAlerts';
import { calculateReviewAvg, matchesReviewFilters } from '../src/lib/reviewMetrics';
import { normalizeStudentSyncBatch } from '../src/lib/studentSyncUtils';
import { verifyBearerRole } from '../src/lib/apiAuth';
import { LAB_ROOMS } from '../src/lib/labSeatStorage';
import type { ClassInfo, Course, Review, Teacher } from '../src/types';

test('load benchmark: computes alerts & room summaries for 1,000 reviews under 1,000ms', () => {
    const courses: Course[] = Array.from({ length: 5 }, (_, idx) => ({
        id: `crs_${idx + 1}`,
        code: `ITC10${idx + 1}`,
        name: `Khóa học CNTT ${idx + 1}`
    }));

    const teachers: Teacher[] = Array.from({ length: 10 }, (_, idx) => ({
        id: `tch_${idx + 1}`,
        code: `GV0${idx + 1}`,
        name: `Giảng viên ${idx + 1}`,
        email: `gv${idx + 1}@dlu.edu.vn`
    }));

    const classes: ClassInfo[] = Array.from({ length: 25 }, (_, idx) => ({
        id: `cls_${idx + 1}`,
        code: `ITC_2026_${idx + 1}`,
        courseId: courses[idx % courses.length].id,
        teacherId: teachers[idx % teachers.length].id,
        room: LAB_ROOMS[idx % LAB_ROOMS.length].id,
        schedule: 'Tối 2 - 4 - 6 (18:00 - 20:30)',
        studentsCount: 35,
        status: 'OPEN_SURVEY'
    }));

    const reviews: Review[] = Array.from({ length: 1000 }, (_, idx) => {
        const isFault = idx % 10 === 0;
        return {
            id: `rev_${idx + 1}`,
            classId: classes[idx % classes.length].id,
            ratings: {
                '1': isFault ? 2 : 5,
                '7': 4,
                '14': isFault ? 1 : 5,
                '15': isFault ? 2 : 4,
                '17': 4,
                group_3: isFault ? 2.0 : 4.5,
                student_code: `211${String(1000 + idx)}`
            },
            comment: isFault ? `Máy ${(idx % 32) + 1} mạng yếu và chuột bị kẹt` : 'Bài giảng dễ hiểu, thiết bị tốt',
            status: 'OPEN',
            actionNote: '',
            isEscalated: isFault,
            createdAt: '2026-10-20T09:30:00Z'
        };
    });

    const start = performance.now();
    const alerts = computeMaintenanceAlerts(reviews, classes, courses, teachers, 3.0);
    const summaries = computeRoomFacilitySummaries(reviews, classes, courses);
    const elapsedMs = performance.now() - start;

    assert.ok(alerts.length > 0, 'Expected maintenance alerts to be detected');
    assert.equal(summaries.length, 5, 'Expected summaries for all 5 rooms');
    assert.ok(elapsedMs < 1000, `Alert analytics took too long: ${elapsedMs.toFixed(1)}ms`);
});

test('load benchmark: evaluates 8-criteria filter across 1,000 reviews under 250ms', () => {
    const filterable = Array.from({ length: 1000 }, (_, idx) => ({
        classId: `cls_${(idx % 20) + 1}`,
        courseId: `crs_${(idx % 5) + 1}`,
        classCode: `ITC_${idx}`,
        courseName: `Môn học ${(idx % 5) + 1}`,
        teacherName: `GV ${(idx % 10) + 1}`,
        assignedTeacherIds: [`tch_${(idx % 10) + 1}`],
        room: LAB_ROOMS[idx % LAB_ROOMS.length].id,
        academicYear: idx % 2 === 0 ? '2025-2026 - HK1' : '2025-2026 - HK2',
        comment: idx % 7 === 0 ? 'Máy hỏng cần bảo trì' : 'Tốt',
        avgScore: calculateReviewAvg({ '1': (idx % 5) + 1, '14': idx % 4 === 0 ? 2 : 5 }),
        isEscalated: idx % 10 === 0,
        createdAt: '2026-10-18T10:00:00Z'
    }));

    const start = performance.now();
    const matched = filterable.filter((item) =>
        matchesReviewFilters(item, {
            searchKeyword: 'hỏng',
            semester: '2025-2026 - HK1',
            ratingFilter: 'ALERT',
            startDate: '2026-10-01',
            endDate: '2026-10-31',
            warningThreshold: 3.0
        })
    );
    const elapsedMs = performance.now() - start;

    assert.ok(matched.length > 0);
    assert.ok(elapsedMs < 250, `Review filtering took too long: ${elapsedMs.toFixed(1)}ms`);
});

test('load benchmark: normalizes 500 student sync items and verifies 50 concurrent API auth guards', async () => {
    const batchInput = Array.from({ length: 500 }, (_, idx) => ({
        code: `211${String(1000 + (idx % 250))}`,
        name: `Sinh viên ${idx + 1}`,
        email: idx % 3 === 0 ? '' : `sv${idx % 250}@sinhvien.dlu.edu.vn`
    }));

    const t0 = performance.now();
    const normalized = normalizeStudentSyncBatch(batchInput);
    const normElapsed = performance.now() - t0;
    assert.equal(normalized.valid.length, 250);
    assert.ok(normElapsed < 100, `Batch normalization took too long: ${normElapsed.toFixed(1)}ms`);

    const deps = {
        getUser: async (token: string) =>
            token === 'admin-tok'
                ? { userId: 'u_admin', error: null }
                : token === 'teacher-tok'
                  ? { userId: 'u_teacher', error: null }
                  : { userId: null, error: 'invalid' },
        getUserRole: async (uid: string) => (uid === 'u_admin' ? 'ADMIN' : uid === 'u_teacher' ? 'TEACHER' : null)
    };

    const t1 = performance.now();
    const checks = await Promise.all(
        Array.from({ length: 50 }, (_, idx) => {
            const token = idx % 3 === 0 ? 'admin-tok' : idx % 3 === 1 ? 'teacher-tok' : 'bad-tok';
            return verifyBearerRole(
                new Request('http://localhost/api/auth/sync-students', {
                    headers: { Authorization: `Bearer ${token}` }
                }),
                ['ADMIN'],
                deps
            );
        })
    );
    const authElapsed = performance.now() - t1;

    assert.equal(checks.filter((c) => c.ok && c.status === 200).length, 17);
    assert.equal(checks.filter((c) => !c.ok && c.status === 403).length, 17);
    assert.equal(checks.filter((c) => !c.ok && c.status === 401).length, 16);
    assert.ok(authElapsed < 200, `Concurrent auth verification took too long: ${authElapsed.toFixed(1)}ms`);
});
