import { NextResponse } from 'next/server';
import { verifyBearerRole, authErrorResponse } from '../../../../lib/apiAuth';
import { calculateReviewAvg, matchesReviewFilters, ReviewRatingsMap } from '../../../../lib/reviewMetrics';

interface ClassMetaEntry {
    academicYear?: string;
    teacherIds?: string[];
}

export async function GET(request: Request) {
    try {
        const auth = await verifyBearerRole(request, ['ADMIN', 'TEACHER']);
        if (!auth.ok || !auth.supabaseAdmin) {
            return authErrorResponse(auth);
        }
        const supabase = auth.supabaseAdmin;

        const { searchParams } = new URL(request.url);
        const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
        const pageSize = Math.max(1, Math.min(100, parseInt(searchParams.get('pageSize') || '10', 10)));
        const classId = searchParams.get('classId') || 'ALL';
        const courseId = searchParams.get('courseId') || 'ALL';
        const teacherId = searchParams.get('teacherId') || 'ALL';
        const semester = searchParams.get('semester') || 'ALL';
        const ratingFilter = searchParams.get('ratingFilter') || 'ALL';
        const search = searchParams.get('search') || '';
        const startDate = searchParams.get('startDate') || '';
        const endDate = searchParams.get('endDate') || '';
        const warningThreshold = parseFloat(searchParams.get('warningThreshold') || '3.0') || 3.0;

        const hasExtendedFilters =
            courseId !== 'ALL' ||
            teacherId !== 'ALL' ||
            semester !== 'ALL' ||
            ratingFilter !== 'ALL' ||
            Boolean(search.trim());

        let baseQuery = supabase
            .from('reviews')
            .select('*', { count: 'exact' })
            .not('id', 'like', 'cfg_%')
            .order('created_at', { ascending: false });

        if (classId && classId !== 'ALL') {
            baseQuery = baseQuery.eq('class_id', classId);
        }
        if (startDate) {
            baseQuery = baseQuery.gte('created_at', `${startDate}T00:00:00.000Z`);
        }
        if (endDate) {
            baseQuery = baseQuery.lte('created_at', `${endDate}T23:59:59.999Z`);
        }

        // Fast SQL-level range path when only class/date/page filters are active
        if (!hasExtendedFilters) {
            const from = (page - 1) * pageSize;
            const to = from + pageSize - 1;
            const { data: rawReviews, error, count } = await baseQuery.range(from, to);

            if (error) {
                return NextResponse.json({ error: error.message }, { status: 400 });
            }

            const totalCount = count || 0;
            const totalPages = Math.ceil(totalCount / pageSize);
            return NextResponse.json({
                data: rawReviews || [],
                pagination: {
                    page,
                    pageSize,
                    totalCount,
                    totalPages,
                    hasNextPage: page < totalPages,
                    hasPrevPage: page > 1
                }
            });
        }

        // Extended filter path: resolve class/course/teacher/meta lookups to apply all 8 filters server-side
        const [revRes, clsRes, crsRes, usrRes, cfgRes] = await Promise.all([
            baseQuery,
            supabase.from('classes').select('id, code, course_id, teacher_id, room'),
            supabase.from('courses').select('id, name'),
            supabase.from('app_users').select('id, name, role'),
            supabase.from('reviews').select('ratings').eq('id', 'cfg_global_class_meta').maybeSingle()
        ]);

        if (revRes.error) {
            return NextResponse.json({ error: revRes.error.message }, { status: 400 });
        }

        const metaMap = ((cfgRes.data?.ratings as { metaMap?: Record<string, ClassMetaEntry> } | null)?.metaMap) || {};
        const classById = new Map((clsRes.data || []).map((c) => [c.id as string, c]));
        const courseById = new Map((crsRes.data || []).map((cr) => [cr.id as string, cr]));
        const teacherById = new Map(
            (usrRes.data || []).filter((u) => u.role === 'TEACHER').map((t) => [t.id as string, String(t.name || '')])
        );

        const filtered = (revRes.data || []).filter((row) => {
            const cls = classById.get(row.class_id as string);
            const meta = metaMap[row.class_id as string];
            const assignedTeacherIds =
                meta?.teacherIds && meta.teacherIds.length > 0
                    ? meta.teacherIds
                    : cls?.teacher_id
                      ? [cls.teacher_id as string]
                      : [];
            const teacherName =
                assignedTeacherIds
                    .map((tid) => teacherById.get(tid))
                    .filter(Boolean)
                    .join(', ') || 'Chưa phân công';
            const courseName = cls?.course_id ? String(courseById.get(cls.course_id as string)?.name || 'Môn học') : 'Môn học';

            return matchesReviewFilters(
                {
                    classId: String(row.class_id || ''),
                    courseId: cls?.course_id ? String(cls.course_id) : undefined,
                    classCode: String(cls?.code || 'Chưa rõ'),
                    courseName,
                    teacherName,
                    assignedTeacherIds,
                    room: String(cls?.room || 'Phòng học'),
                    academicYear: meta?.academicYear || '2025-2026 - HK1',
                    comment: String(row.comment || ''),
                    avgScore: calculateReviewAvg(row.ratings as ReviewRatingsMap),
                    isEscalated: Boolean(row.is_escalated),
                    createdAt: String(row.created_at || '')
                },
                {
                    searchKeyword: search,
                    courseId,
                    classId,
                    teacherId,
                    semester,
                    ratingFilter,
                    startDate,
                    endDate,
                    warningThreshold
                }
            );
        });

        const totalCount = filtered.length;
        const totalPages = Math.ceil(totalCount / pageSize);
        const from = (page - 1) * pageSize;
        const paged = filtered.slice(from, from + pageSize);

        return NextResponse.json({
            data: paged,
            pagination: {
                page,
                pageSize,
                totalCount,
                totalPages,
                hasNextPage: page < totalPages,
                hasPrevPage: page > 1
            }
        });
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Lỗi server khi phân trang';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
