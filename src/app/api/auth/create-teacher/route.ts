import { NextResponse } from 'next/server';
import { verifyBearerRole, authErrorResponse } from '../../../../lib/apiAuth';

export async function POST(request: Request) {
    try {
        const auth = await verifyBearerRole(request, ['ADMIN']);
        if (!auth.ok || !auth.supabaseAdmin) {
            return authErrorResponse(auth);
        }
        const supabaseAdmin = auth.supabaseAdmin;

        const body = await request.json();
        const { email, password, code, name } = body;

        if (!email || !password || !code || !name) {
            return NextResponse.json({ error: 'Thiếu thông tin bắt buộc' }, { status: 400 });
        }

        // 1. Create user in auth.users directly, completely bypassing email limits
        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
        });

        if (authError) {
            return NextResponse.json({ error: authError.message }, { status: 400 });
        }

        // 2. Insert into app_users
        const userId = authData.user.id;
        const { error: dbError } = await supabaseAdmin.from('app_users').insert({
            id: userId,
            role: 'TEACHER',
            code,
            name,
            email
        });

        if (dbError) {
            // Rollback auth user creation if db insert fails
            await supabaseAdmin.auth.admin.deleteUser(userId);
            return NextResponse.json({ error: dbError.message }, { status: 400 });
        }

        return NextResponse.json({ success: true, user: authData.user }, { status: 200 });
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Lỗi server';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
