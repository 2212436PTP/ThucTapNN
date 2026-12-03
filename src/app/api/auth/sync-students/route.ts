import { NextResponse } from 'next/server';
import { verifyBearerRole, authErrorResponse } from '../../../../lib/apiAuth';
import { normalizeStudentSyncBatch, StudentSyncInput } from '../../../../lib/studentSyncUtils';

export async function POST(request: Request) {
    try {
        const auth = await verifyBearerRole(request, ['ADMIN']);
        if (!auth.ok || !auth.supabaseAdmin) {
            return authErrorResponse(auth);
        }
        const supabaseAdmin = auth.supabaseAdmin;

        const body = await request.json();
        const rawStudents: StudentSyncInput[] = Array.isArray(body?.students) ? body.students : [];
        const defaultPassword =
            typeof body?.defaultPassword === 'string' && body.defaultPassword.trim().length >= 6
                ? body.defaultPassword.trim()
                : '123456';

        if (rawStudents.length === 0) {
            return NextResponse.json({ error: 'Danh sách sinh viên trống' }, { status: 400 });
        }
        if (rawStudents.length > 100) {
            return NextResponse.json({ error: 'Tối đa đồng bộ 100 sinh viên mỗi lần' }, { status: 400 });
        }

        const { valid, invalid } = normalizeStudentSyncBatch(rawStudents);
        const errors: Array<{ code: string; name: string; reason: string }> = [...invalid];

        const { data: existingUsers, error: fetchErr } = await supabaseAdmin
            .from('app_users')
            .select('id, code, email');

        if (fetchErr) {
            return NextResponse.json({ error: fetchErr.message }, { status: 400 });
        }

        const existingCodes = new Set(
            (existingUsers || []).map((u) => String(u.code || '').trim().toLowerCase()).filter(Boolean)
        );
        const existingEmails = new Set(
            (existingUsers || []).map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean)
        );

        let created = 0;
        let skipped = 0;

        for (const student of valid) {
            if (existingCodes.has(student.code.toLowerCase()) || existingEmails.has(student.email.toLowerCase())) {
                skipped++;
                continue;
            }

            const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.createUser({
                email: student.email,
                password: defaultPassword,
                email_confirm: true,
                user_metadata: {
                    role: 'STUDENT',
                    full_name: student.name,
                    code: student.code
                }
            });

            if (authErr || !authData?.user) {
                errors.push({
                    code: student.code,
                    name: student.name,
                    reason: authErr?.message || 'Không thể tạo tài khoản Auth'
                });
                continue;
            }

            const userId = authData.user.id;
            const { error: dbErr } = await supabaseAdmin.from('app_users').insert({
                id: userId,
                role: 'STUDENT',
                code: student.code,
                name: student.name,
                email: student.email
            });

            if (dbErr) {
                await supabaseAdmin.auth.admin.deleteUser(userId);
                errors.push({
                    code: student.code,
                    name: student.name,
                    reason: dbErr.message
                });
                continue;
            }

            existingCodes.add(student.code.toLowerCase());
            existingEmails.add(student.email.toLowerCase());
            created++;
        }

        return NextResponse.json(
            {
                success: true,
                summary: {
                    totalRequested: rawStudents.length,
                    created,
                    skipped,
                    failed: errors.length
                },
                errors
            },
            { status: 200 }
        );
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Lỗi server khi đồng bộ tài khoản sinh viên';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
