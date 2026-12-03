export interface ScheduleClassItem {
    id: string;
    code: string;
    room?: string;
    schedule?: string;
    status?: string;
}

/**
 * Tìm lớp học bị trùng phòng máy và trùng ca học trong tuần.
 */
export function findConflictingClass(
    room: string,
    schedule: string,
    classes: ScheduleClassItem[],
    editingClassId?: string
): ScheduleClassItem | null {
    if (!room || !schedule || !classes || classes.length === 0) return null;

    const curRoomClean = room.toLowerCase().replace(/phòng\s*(lab\s*)?/i, '').trim();
    const curScheduleStr = schedule.toLowerCase();
    const curDays = (curScheduleStr.match(/[2-7]|cn|bảy/gi) || []).map((x) => x.toLowerCase());

    const isCurMorning = curScheduleStr.includes('sáng');
    const isCurAfternoon = curScheduleStr.includes('chiều');
    const isCurEvening = curScheduleStr.includes('tối');

    return classes.find((c) => {
        if (editingClassId && c.id === editingClassId) return false;
        if (c.status === 'CLOSED' || c.status === 'CLOSED_SURVEY') return false;

        const otherRoomClean = (c.room || '').toLowerCase().replace(/phòng\s*(lab\s*)?/i, '').trim();
        if (curRoomClean !== otherRoomClean) return false;

        const otherScheduleStr = (c.schedule || '').toLowerCase();
        const otherDays = (otherScheduleStr.match(/[2-7]|cn|bảy/gi) || []).map((x) => x.toLowerCase());
        const hasDayOverlap = curDays.length > 0 && otherDays.length > 0 && curDays.some((d) => otherDays.includes(d));

        const isOtherMorning = otherScheduleStr.includes('sáng');
        const isOtherAfternoon = otherScheduleStr.includes('chiều');
        const isOtherEvening = otherScheduleStr.includes('tối');

        if (hasDayOverlap) {
            if (isCurMorning && (isOtherAfternoon || isOtherEvening) && !isOtherMorning) return false;
            if (isCurAfternoon && (isOtherMorning || isOtherEvening) && !isOtherAfternoon) return false;
            if (isCurEvening && (isOtherMorning || isOtherAfternoon) && !isOtherEvening) return false;
            return true;
        }

        return curScheduleStr === otherScheduleStr;
    }) || null;
}
