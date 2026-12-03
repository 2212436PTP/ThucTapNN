import { NextResponse } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Role } from '../types';

export interface AuthVerifyResult {
    ok: boolean;
    status: number;
    error?: string;
    userId?: string;
    role?: Role;
    supabaseAdmin?: SupabaseClient;
}

export function getSupabaseAdmin(): SupabaseClient {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
        throw new Error('Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trong .env.local');
    }

    return createClient(supabaseUrl, supabaseServiceKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    });
}

export interface AuthVerifierDeps {
    getUser: (token: string) => Promise<{ userId: string | null; error: string | null }>;
    getUserRole: (userId: string) => Promise<Role | null>;
}

/**
 * Xác thực Bearer Token bắt buộc và kiểm tra vai trò người dùng từ bảng app_users.
 */
export async function verifyBearerRole(
    request: Request,
    allowedRoles: Role[],
    deps?: AuthVerifierDeps
): Promise<AuthVerifyResult> {
    const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return {
            ok: false,
            status: 401,
            error: 'Thiếu mã xác thực phiên làm việc (Bearer Token)'
        };
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
        return {
            ok: false,
            status: 401,
            error: 'Mã xác thực không hợp lệ'
        };
    }

    let supabaseAdmin: SupabaseClient | undefined;
    let verifier: AuthVerifierDeps;

    if (deps) {
        verifier = deps;
    } else {
        supabaseAdmin = getSupabaseAdmin();
        verifier = {
            getUser: async (tk: string) => {
                const { data, error } = await supabaseAdmin!.auth.getUser(tk);
                if (error || !data?.user) {
                    return { userId: null, error: error?.message || 'Invalid token' };
                }
                return { userId: data.user.id, error: null };
            },
            getUserRole: async (uid: string) => {
                const { data, error } = await supabaseAdmin!
                    .from('app_users')
                    .select('role')
                    .eq('id', uid)
                    .single();
                if (error || !data?.role) return null;
                return data.role as Role;
            }
        };
    }

    const { userId, error: userErr } = await verifier.getUser(token);
    if (userErr || !userId) {
        return {
            ok: false,
            status: 401,
            error: 'Phiên xác thực không hợp lệ hoặc đã hết hạn'
        };
    }

    const role = await verifier.getUserRole(userId);
    if (!role || !allowedRoles.includes(role)) {
        return {
            ok: false,
            status: 403,
            error: 'Tài khoản không có quyền thực hiện thao tác này'
        };
    }

    return {
        ok: true,
        status: 200,
        userId,
        role,
        supabaseAdmin
    };
}

export function authErrorResponse(result: AuthVerifyResult) {
    return NextResponse.json({ error: result.error || 'Không có quyền truy cập' }, { status: result.status });
}
