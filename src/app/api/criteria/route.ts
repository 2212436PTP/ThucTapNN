import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/apiAuth';
import { resolveSurveyCriteria } from '../../../lib/criteriaApi';
import { DEFAULT_CRITERIA_LIST } from '../../../lib/surveyQuestions';

/**
 * Server-side criteria endpoint that returns database criteria if the
 * `survey_criteria` table exists and contains rows, or gracefully falls back
 * to DEFAULT_CRITERIA_LIST with HTTP 200 to avoid client 404 console errors.
 */
export async function GET() {
    try {
        const supabaseAdmin = getSupabaseAdmin();
        const { data, error } = await supabaseAdmin
            .from('survey_criteria')
            .select('*')
            .order('order_index', { ascending: true });

        const resolved = resolveSurveyCriteria({ data, error });
        return NextResponse.json(resolved, { status: 200 });
    } catch {
        return NextResponse.json(
            { data: DEFAULT_CRITERIA_LIST, source: 'fallback' },
            { status: 200 }
        );
    }
}
