import { DEFAULT_CRITERIA_LIST } from './surveyQuestions';

export interface SurveyCriterionRecord {
    id: string;
    name: string;
    description?: string;
    order_index?: number;
    is_active?: boolean;
    fullName?: string;
}

export interface CriteriaFetchResult {
    data: SurveyCriterionRecord[] | null;
    error: { message?: string; code?: string } | null;
}

/**
 * Resolves survey criteria from a DB query result, gracefully falling back to
 * DEFAULT_CRITERIA_LIST whenever the remote `survey_criteria` table is empty or missing.
 */
export function resolveSurveyCriteria(result: CriteriaFetchResult): {
    data: SurveyCriterionRecord[];
    source: 'db' | 'fallback';
} {
    if (!result.error && Array.isArray(result.data) && result.data.length > 0) {
        return { data: result.data, source: 'db' };
    }
    return { data: DEFAULT_CRITERIA_LIST, source: 'fallback' };
}
