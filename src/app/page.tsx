"use client";
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { Icons } from '../components/ui/Icons';
import { AdminView } from '../components/views/AdminView';
import { TeacherView } from '../components/views/TeacherView';
import { StudentView } from '../components/views/StudentView';
import { LoginView } from '../components/views/LoginView';
import { NotificationBell } from '../components/ui/NotificationBell';
import { ReportModal } from '../components/modals/ReportModal';
import { ChangePasswordModal } from '../components/modals/ChangePasswordModal';
import { supabase, getAuthHeaders, isSupabaseConfigured } from '../lib/supabaseClient';
import { DEFAULT_CRITERIA_LIST } from '../lib/surveyQuestions';
import {
    getClassMeta,
    saveClassMeta,
    syncFromCloudToLocal,
    getSavedWarningThreshold,
    saveWarningThresholdToCloud,
    setDefaultClassIdForConfig
} from '../lib/classMetaStorage';
import { computeMaintenanceAlerts, computeRoomFacilitySummaries } from '../lib/maintenanceAlerts';
import { addAuditLog, formatActorLabel } from '../lib/auditLogger';
import { ReviewRatingsMap } from '../lib/reviewMetrics';
import {
    AppStats,
    AppUser,
    ClassInfo,
    ClassMetric,
    Course,
    CriteriaCategory,
    DbClassRow,
    DbReviewRow,
    Review,
    Role,
    Teacher
} from '../types';

export default function App() {
    const [courses, setCourses] = useState<Course[]>([]);
    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [classes, setClasses] = useState<ClassInfo[]>([]);
    const [reviews, setReviews] = useState<Review[]>([]);
    const [criteriaList, setCriteriaList] = useState<CriteriaCategory[]>([]);
    const [appUsers, setAppUsers] = useState<AppUser[]>([]);
    
    const [isLoading, setIsLoading] = useState(true);
    
    const [role, setRole] = useState<Role>('ADMIN'); // ADMIN, TEACHER, STUDENT
    const [warningThreshold, setWarningThreshold] = useState(() => getSavedWarningThreshold());
    const [toastMessage, setToastMessage] = useState('');
    const [showReport, setShowReport] = useState(false);

    // Auth & Context States
    const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
    const [selectedTeacherId, setSelectedTeacherId] = useState('');
    const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);

    // Toast logic
    const triggerToast = useCallback((msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3000);
    }, []);

    // Fetch Initial Data
    const fetchData = useCallback(async (isInitial = false) => {
        if (isInitial) setIsLoading(true);
        try {
            // Tự động đồng bộ dữ liệu cấu hình & danh sách lớp từ Supabase Cloud
            await syncFromCloudToLocal();
            setWarningThreshold(getSavedWarningThreshold());

            const [
                { data: cData },
                { data: uData },
                { data: clsData },
                { data: revData },
                critRes
            ] = await Promise.all([
                supabase.from('courses').select('*'),
                supabase.from('app_users').select('*'),
                supabase.from('classes').select('*'),
                supabase.from('reviews').select('*').order('created_at', { ascending: false }),
                fetch('/api/criteria').then(r => r.json()).catch(() => ({ data: DEFAULT_CRITERIA_LIST }))
            ]);

            const critData = critRes?.data;
            if (clsData && clsData.length > 0) {
                setDefaultClassIdForConfig(clsData[0].id);
            }

            const allUsers = (uData || []) as AppUser[];
            const teacherList: Teacher[] = allUsers.filter((u) => u.role === 'TEACHER');
            
            // Map snake_case from DB to camelCase for React
            const mappedClasses: ClassInfo[] = ((clsData || []) as DbClassRow[]).map(c => {
                const meta = getClassMeta(c.id, c.teacher_id, c.code);
                return {
                    id: c.id,
                    code: c.code,
                    courseId: c.course_id,
                    teacherId: c.teacher_id,
                    teacherIds: meta.teacherIds && meta.teacherIds.length > 0 ? meta.teacherIds : (c.teacher_id ? [c.teacher_id] : []),
                    academicYear: meta.academicYear || '2026',
                    schedule: c.schedule,
                    room: c.room,
                    studentsCount: c.students_count ?? c.studentsCount ?? 30,
                    status: (c.status as ClassInfo['status']) || 'OPEN_SURVEY',
                    surveyConfig: meta.surveyConfig
                };
            });

            // Lọc bỏ các bản ghi lưu cấu hình cloud, chỉ giữ lại các đánh giá thật của học viên
            const mappedReviews: Review[] = ((revData || []) as DbReviewRow[])
                .filter(r => !r.id.startsWith('cfg_'))
                .map(r => ({
                    id: r.id,
                    classId: r.class_id || r.classId || '',
                    ratings: (r.ratings || {}) as ReviewRatingsMap,
                    comment: r.comment || '',
                    status: (r.status as Review['status']) || 'OPEN',
                    actionNote: r.action_note || r.actionNote || '',
                    teacherNote: r.teacher_note ?? r.teacherNote,
                    isEscalated: Boolean(r.is_escalated ?? r.isEscalated),
                    createdAt: r.created_at || r.createdAt || ''
                }));

            setCourses((cData || []) as Course[]);
            setTeachers(teacherList);
            setAppUsers(allUsers);
            setClasses(mappedClasses);
            setReviews(mappedReviews);
            setCriteriaList((critData && critData.length > 0) ? (critData as CriteriaCategory[]) : DEFAULT_CRITERIA_LIST);

            if (teacherList.length > 0) {
                setSelectedTeacherId(prev => prev || teacherList[0].id);
            }
        } catch (error) {
            console.error('Error fetching data:', error);
            triggerToast('Lỗi tải dữ liệu từ máy chủ!');
        } finally {
            setIsLoading(false);
        }
    }, [triggerToast]);

    useEffect(() => {
        const initAuth = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                const { data } = await supabase.from('app_users').select('*').eq('id', session.user.id).single();
                if (data) {
                    setCurrentUser(data);
                    setRole(data.role);
                    if (data.role === 'TEACHER') setSelectedTeacherId(data.id);
                }
                
                // Kích hoạt popup đổi mật khẩu nếu phát hiện truy cập từ link Invite / Recovery
                if (window.location.hash.includes('type=invite') || window.location.hash.includes('type=recovery')) {
                    setShowChangePasswordModal(true);
                    // Clear hash so it doesn't trigger again on reload
                    window.history.replaceState(null, '', window.location.pathname);
                }
            }
            fetchData(true);
        };
        initAuth();

        const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (session?.user) {
                const { data } = await supabase.from('app_users').select('*').eq('id', session.user.id).single();
                if (data) {
                    setCurrentUser(data);
                    setRole(data.role);
                    if (data.role === 'TEACHER') setSelectedTeacherId(data.id);
                }
            } else {
                setCurrentUser(null);
            }
        });

        return () => {
            authListener.subscription.unsubscribe();
        };
    }, [fetchData]);

    // Lắng nghe cập nhật settings từ đồng bộ Cloud
    useEffect(() => {
        const onSettingsUpdated = () => setWarningThreshold(getSavedWarningThreshold());
        window.addEventListener('settings_updated', onSettingsUpdated);
        return () => window.removeEventListener('settings_updated', onSettingsUpdated);
    }, []);

    // Supabase Realtime subscription: cập nhật trực tiếp đánh giá, lớp học và cảnh báo
    useEffect(() => {
        if (!currentUser?.id || !isSupabaseConfigured) return;

        let refreshTimer: ReturnType<typeof setTimeout> | null = null;
        const scheduleRefresh = (toastText?: string) => {
            if (refreshTimer) clearTimeout(refreshTimer);
            refreshTimer = setTimeout(() => {
                fetchData(false);
                if (toastText) triggerToast(toastText);
            }, 350);
        };

        const channel = supabase
            .channel(`itc-quality-realtime-${currentUser.id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'reviews' },
                (payload) => {
                    const newRow = payload.new as { id?: string; is_escalated?: boolean } | null;
                    const oldRow = payload.old as { id?: string } | null;
                    const rowId = String(newRow?.id || oldRow?.id || '');
                    if (rowId.startsWith('cfg_')) {
                        scheduleRefresh();
                        return;
                    }
                    if (payload.eventType === 'INSERT') {
                        const isEscalated = Boolean(newRow?.is_escalated);
                        scheduleRefresh(
                            isEscalated
                                ? 'Cảnh báo: Có phản ánh khẩn mới vừa được gửi!'
                                : 'Có phiếu khảo sát mới vừa được ghi nhận!'
                        );
                    } else {
                        scheduleRefresh();
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'classes' },
                () => {
                    scheduleRefresh();
                }
            )
            .subscribe();

        return () => {
            if (refreshTimer) clearTimeout(refreshTimer);
            supabase.removeChannel(channel);
        };
    }, [currentUser?.id, fetchData, triggerToast]);

    // Derived States (Data Analytics Engine)
    const stats = useMemo<AppStats>(() => {
        const totalSubmissions = reviews.length;
        let sumAllRatings = 0;
        let countAllRatings = 0;
        const classMetrics: Record<string, ClassMetric> = {};

        // Initialize classMetrics
        classes.forEach(c => {
            const course = courses.find(cr => cr.id === c.courseId);
            const assignedIds = c.teacherIds && c.teacherIds.length > 0 ? c.teacherIds : (c.teacherId ? [c.teacherId] : []);
            const assignedTeachers = teachers.filter(t => assignedIds.includes(t.id));
            const teacherNamesStr = assignedTeachers.map(t => t.name).join(', ');
            const teacher = teachers.find(t => t.id === c.teacherId);
            classMetrics[c.id] = {
                classInfo: c,
                courseName: course ? course.name : '',
                teacherName: teacher ? teacher.name : '',
                teacherNames: teacherNamesStr || (teacher ? teacher.name : ''),
                count: 0,
                criteriaSums: {},
                criteriaAvgs: {},
                overallAvg: 0,
                badComments: []
            };
        });

        reviews.forEach(r => {
            const cm = classMetrics[r.classId];
            if (!cm) return;

            cm.count++;
            criteriaList.forEach(crit => {
                const critKey = String(crit.id);
                if (cm.criteriaSums[critKey] === undefined) cm.criteriaSums[critKey] = 0;
                const rawScore = r.ratings?.[critKey];
                const score = typeof rawScore === 'number' ? rawScore : (parseFloat(String(rawScore || 0)) || 0);
                cm.criteriaSums[critKey] += score;
                sumAllRatings += score;
                countAllRatings++;
            });

            const hasComment = r.comment && r.comment.trim().length > 0;
            if (hasComment) {
                cm.badComments.push({
                    id: r.id,
                    comment: r.comment,
                    status: r.status,
                    teacherNote: r.teacherNote,
                    isEscalated: r.isEscalated,
                    assetLocation: typeof r.ratings?.asset_location === 'string' ? r.ratings.asset_location : undefined
                });
            }
        });

        // Calculate averages for each class
        Object.values(classMetrics).forEach(cm => {
            if (cm.count > 0) {
                let totalScore = 0;
                criteriaList.forEach(crit => {
                    const critKey = String(crit.id);
                    const sum = cm.criteriaSums[critKey] || 0;
                    const avg = sum / cm.count;
                    cm.criteriaAvgs[critKey] = avg.toFixed(1);
                    totalScore += avg;
                });
                cm.overallAvg = criteriaList.length > 0 ? (totalScore / criteriaList.length).toFixed(1) : 0;
            } else {
                criteriaList.forEach(crit => { cm.criteriaAvgs[String(crit.id)] = 0; });
                cm.overallAvg = 0;
            }
        });

        const centerAvgSatisfaction = countAllRatings > 0 ? (sumAllRatings / countAllRatings).toFixed(1) : 0;

        // Compute granular alerts and room facility health
        const alertList = computeMaintenanceAlerts(reviews, classes, courses, teachers, warningThreshold);
        const maintenanceCount = alertList.filter(a => a.isMaintenance).length;
        const roomFacilitySummaries = computeRoomFacilitySummaries(reviews, classes, courses);

        return {
            totalSubmissions,
            centerAvgSatisfaction,
            alertList,
            maintenanceCount,
            roomFacilitySummaries,
            classMetrics
        };
    }, [reviews, classes, courses, teachers, warningThreshold, criteriaList]);

    const handleUpdateTeacherNote = async (reviewId: string, note: string) => {
        const oldNote = reviews.find(r => r.id === reviewId)?.teacherNote;
        // 1. Optimistic Update tức thì 0ms
        setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, teacherNote: note } : r));
        triggerToast('Đã lưu ghi chú thành công!');

        // 2. Chạy ngầm lưu Database
        try {
            const { error } = await supabase.from('reviews').update({ teacher_note: note }).eq('id', reviewId);
            if (error) {
                setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, teacherNote: oldNote } : r));
                triggerToast('Lỗi lưu ghi chú!');
            }
        } catch {
            setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, teacherNote: oldNote } : r));
        }
    };

    const handleEscalateReview = async (reviewId: string) => {
        // 1. Optimistic Update tức thì 0ms
        setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, isEscalated: true } : r));
        triggerToast('Đã báo cáo Admin khẩn cấp!');

        // 2. Chạy ngầm lưu Database
        try {
            const { error } = await supabase.from('reviews').update({ is_escalated: true }).eq('id', reviewId);
            if (error) {
                setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, isEscalated: false } : r));
                triggerToast('Lỗi gửi báo cáo!');
            }
        } catch {
            setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, isEscalated: false } : r));
        }
    };

    const handleUpdateWarningThreshold = (nextVal: number) => {
        setWarningThreshold(nextVal);
        saveWarningThresholdToCloud(nextVal, classes[0]?.id);
    };

    const handleUpdateAction = async (reviewId: string, newStatus: string, newNote: string) => {
        const oldReview = reviews.find(r => r.id === reviewId);
        const normalizedStatus = newStatus as Review['status'];
        // 1. Optimistic Update tức thì 0ms
        setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, status: normalizedStatus, actionNote: newNote } : r));
        triggerToast('Đã cập nhật tiến độ khắc phục!');

        // 2. Chạy ngầm lưu Database
        try {
            const { error } = await supabase.from('reviews').update({ status: newStatus, action_note: newNote }).eq('id', reviewId);
            if (error && oldReview) {
                setReviews(prev => prev.map(r => r.id === reviewId ? oldReview : r));
                triggerToast('Lỗi lưu tiến độ!');
            }
        } catch {
            if (oldReview) setReviews(prev => prev.map(r => r.id === reviewId ? oldReview : r));
        }
    };

    const handleAddClass = async (newClass: ClassInfo) => {
        // Lưu metadata mở rộng (nhiều giảng viên, niên khóa)
        saveClassMeta(newClass.id, {
            academicYear: newClass.academicYear || '2026',
            teacherIds: newClass.teacherIds || [newClass.teacherId],
            surveyConfig: {
                mode: newClass.surveyConfig?.mode || 'DEFAULT_30',
                selectedQuestionIds: newClass.surveyConfig?.selectedQuestionIds || [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30],
                customQuestions: newClass.surveyConfig?.customQuestions || []
            }
        }, newClass.teacherId, newClass.code);

        const formattedClass = {
            id: newClass.id,
            code: newClass.code,
            courseId: newClass.courseId,
            teacherId: newClass.teacherId,
            teacherIds: newClass.teacherIds || (newClass.teacherId ? [newClass.teacherId] : []),
            academicYear: newClass.academicYear || '2026',
            schedule: newClass.schedule,
            room: newClass.room,
            studentsCount: newClass.studentsCount,
            status: newClass.status || 'OPEN_SURVEY',
            surveyConfig: newClass.surveyConfig
        };

        // 1. Optimistic Update tức thì 0ms
        setClasses(prev => [formattedClass, ...prev]);
        triggerToast('Tạo lớp thành công!');

        // 2. Chạy ngầm lưu Database
        const { error } = await supabase.from('classes').insert([{
            id: newClass.id,
            code: newClass.code,
            course_id: newClass.courseId,
            teacher_id: newClass.teacherId,
            schedule: newClass.schedule,
            room: newClass.room,
            students_count: newClass.studentsCount,
            status: newClass.status || 'OPEN_SURVEY'
        }]);
        if (error) {
            console.error('Lỗi khi tạo lớp:', error);
            setClasses(prev => prev.filter(c => c.id !== newClass.id));
            triggerToast('Lỗi: Không thể lưu vào Database!');
        }
    };

    const handleUpdateClass = async (classId: string, updatedClass: ClassInfo) => {
        const prevClasses = [...classes];
        const meta = getClassMeta(classId, updatedClass.teacherId, updatedClass.code);
        saveClassMeta(classId, {
            ...meta,
            academicYear: updatedClass.academicYear || meta.academicYear,
            teacherIds: updatedClass.teacherIds || meta.teacherIds
        });

        // 1. Optimistic Update tức thì 0ms
        setClasses(prev => prev.map(c => c.id === classId ? {
            ...c,
            code: updatedClass.code,
            courseId: updatedClass.courseId,
            teacherId: updatedClass.teacherId,
            teacherIds: updatedClass.teacherIds || (updatedClass.teacherId ? [updatedClass.teacherId] : []),
            room: updatedClass.room,
            schedule: updatedClass.schedule,
            studentsCount: updatedClass.studentsCount,
            academicYear: updatedClass.academicYear || c.academicYear
        } : c));

        triggerToast('Cập nhật thông tin lớp học thành công!');

        // 2. Chạy ngầm lưu Database và hoàn tác nếu lỗi
        try {
            const { error } = await supabase.from('classes').update({
                code: updatedClass.code,
                course_id: updatedClass.courseId,
                teacher_id: updatedClass.teacherId,
                room: updatedClass.room,
                schedule: updatedClass.schedule,
                students_count: updatedClass.studentsCount
            }).eq('id', classId);

            if (error) {
                setClasses(prevClasses);
                saveClassMeta(classId, meta);
                triggerToast('Lỗi cập nhật lớp học! Đã hoàn tác.');
                return;
            }

            addAuditLog({
                actor: formatActorLabel(currentUser),
                role: 'ADMIN',
                action: 'UPDATE_CLASS',
                actionLabel: 'Chỉnh sửa thông tin lớp',
                target: `Lớp ${updatedClass.code}`,
                details: `Cập nhật phòng ${updatedClass.room}, lịch học ${updatedClass.schedule}`
            });
        } catch {
            setClasses(prevClasses);
            saveClassMeta(classId, meta);
            triggerToast('Lỗi kết nối máy chủ khi cập nhật lớp!');
        }
    };

    const handleToggleClassStatus = async (classId: string, currentStatus: string) => {
        const isOpen = currentStatus === 'OPEN_SURVEY' || currentStatus === 'OPEN';
        const newStatus: ClassInfo['status'] = isOpen ? 'CLOSED_SURVEY' : 'OPEN_SURVEY';
        const prevStatus = currentStatus as ClassInfo['status'];
        const cls = classes.find(c => c.id === classId);

        // 1. OPTIMISTIC UPDATE: Chuyển đổi trạng thái ngay lập tức 0ms, không độ trễ
        setClasses(prev => prev.map(c => c.id === classId ? { ...c, status: newStatus } : c));
        triggerToast(isOpen ? 'Đã đóng đợt khảo sát cho lớp!' : 'Đã mở đợt khảo sát cho lớp!');

        // 2. Chạy ngầm lưu Database và Audit Log
        try {
            const { error } = await supabase.from('classes').update({ status: newStatus }).eq('id', classId);
            if (error) {
                // Rollback nếu có lỗi mạng
                setClasses(prev => prev.map(c => c.id === classId ? { ...c, status: prevStatus } : c));
                triggerToast('Lỗi cập nhật trạng thái lớp! Đã hoàn tác.');
                return;
            }

            addAuditLog({
                actor: formatActorLabel(currentUser),
                role: 'ADMIN',
                action: isOpen ? 'CLOSE_SURVEY_CLASS' : 'OPEN_SURVEY_CLASS',
                actionLabel: isOpen ? 'Đóng đợt khảo sát' : 'Mở đợt khảo sát',
                target: `Lớp ${cls ? cls.code : classId}`,
                details: isOpen ? 'Đã đóng khảo sát lớp học. Sinh viên không thể làm bài khảo sát nữa.' : 'Đã mở đợt khảo sát lớp học cho sinh viên.'
            });
        } catch {
            setClasses(prev => prev.map(c => c.id === classId ? { ...c, status: prevStatus } : c));
            triggerToast('Lỗi kết nối máy chủ!');
        }
    };

    const handleDeleteClass = async (classId: string) => {
        const prevClasses = [...classes];
        const prevReviews = [...reviews];

        // 1. Optimistic Update tức thì 0ms
        setClasses(prev => prev.filter(c => c.id !== classId));
        setReviews(prev => prev.filter(r => r.classId !== classId));
        triggerToast('Đã xóa đợt khảo sát (lớp học) thành công!');

        // 2. Chạy ngầm xóa Database
        try {
            const { error: revError } = await supabase.from('reviews').delete().eq('class_id', classId);
            if (revError) {
                console.error('Lỗi khi xóa dữ liệu:', revError);
                setClasses(prevClasses);
                setReviews(prevReviews);
                triggerToast('Lỗi: Không thể xóa dữ liệu khảo sát!');
                return;
            }

            const { error: clsError } = await supabase.from('classes').delete().eq('id', classId);
            if (clsError) {
                console.error('Lỗi khi xóa lớp:', clsError);
                setClasses(prevClasses);
                setReviews(prevReviews);
                triggerToast('Lỗi: Không thể xóa đợt khảo sát!');
            }
        } catch {
            setClasses(prevClasses);
            setReviews(prevReviews);
            triggerToast('Lỗi kết nối máy chủ!');
        }
    };

    const handleLogout = async () => {
        await supabase.auth.signOut();
        setCurrentUser(null);
    };

    const handleDeleteTeacher = async (teacherId: string) => {
        setIsLoading(true);
        try {
            const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
            const res = await fetch('/api/auth/delete-teacher', {
                method: 'POST',
                headers,
                body: JSON.stringify({ teacherId })
            });
            const data = await res.json();
            
            if (!res.ok) throw new Error(data.error || 'Lỗi không xác định');
            
            triggerToast('Đã xóa giảng viên thành công');
            fetchData(false);
        } catch (error: unknown) {
            console.error('Lỗi khi xóa giảng viên:', error);
            triggerToast(`Lỗi: ${error instanceof Error ? error.message : 'Không xác định'}`);
            setIsLoading(false);
        }
    };

    const handleUpdateTeacher = async (teacherId: string, updatedData: { name: string; email: string; code: string }) => {
        setIsLoading(true);
        try {
            const { error } = await supabase.from('app_users').update({
                name: updatedData.name,
                email: updatedData.email,
                code: updatedData.code
            }).eq('id', teacherId);

            if (error) throw error;

            addAuditLog({
                actor: formatActorLabel(currentUser),
                role: 'ADMIN',
                action: 'UPDATE_TEACHER',
                actionLabel: 'Chỉnh sửa giảng viên',
                target: `GV ${updatedData.name}`,
                details: `Cập nhật thông tin giảng viên ${updatedData.name} (${updatedData.code})`
            });

            triggerToast('Cập nhật thông tin giảng viên thành công!');
            fetchData(false);
        } catch (error: unknown) {
            console.error('Lỗi khi cập nhật giảng viên:', error);
            triggerToast(`Lỗi: ${error instanceof Error ? error.message : 'Không xác định'}`);
            setIsLoading(false);
        }
    };

    if (!currentUser) {
        return <LoginView onLoginSuccess={() => fetchData(true)} />;
    }

    return (
        <div suppressHydrationWarning className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-800">
            {/* Global Toast */}
            {toastMessage && (
                <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3 rounded-full text-xs font-bold shadow-2xl animate-fade-in-down flex items-center gap-2">
                    <Icons.CheckCircle className="w-4 h-4 text-emerald-400" />
                    {toastMessage}
                </div>
            )}

            {/* Header ITC */}
            <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-2xs">
                <div className="max-w-7xl mx-auto px-4 lg:px-6 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="shrink-0 bg-white rounded-xl overflow-hidden flex items-center justify-center p-1">
                            <Image src="/logoitc.jpg" alt="ITC Logo" width={40} height={40} unoptimized className="h-10 w-auto object-contain" />
                        </div>
                        <div>
                            <h1 className="font-extrabold text-itc-blue-900 text-sm lg:text-base leading-tight tracking-tight uppercase">ITC Quality Dashboard</h1>
                            <p className="text-[10px] lg:text-xs text-slate-500 font-medium">Trung tâm Công nghệ Thông tin - Trường ĐH Đà Lạt</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 lg:gap-3">
                        {/* HUY HIỆU DANH TÍNH ROLE CHUẨN MỰC THEO NGƯỜI DÙNG ĐĂNG NHẬP */}
                        {role === 'ADMIN' && (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold border border-slate-200 shadow-2xs">
                                <Icons.Shield className="w-3.5 h-3.5 text-itc-800" />
                                <span>Ban Quản Trị ITC</span>
                            </span>
                        )}

                        {role === 'TEACHER' && (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-900 text-xs font-bold border border-blue-200 shadow-2xs">
                                <Icons.User className="w-3.5 h-3.5 text-blue-700" />
                                <span>{currentUser?.name || 'Giảng viên ITC'}</span>
                            </span>
                        )}

                        {role === 'STUDENT' && (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-900 text-xs font-bold border border-emerald-200 shadow-2xs">
                                <Icons.GraduationCap className="w-3.5 h-3.5 text-emerald-700" />
                                <span>{currentUser?.name || 'Sinh viên'} {currentUser?.code ? `(${currentUser.code})` : ''}</span>
                            </span>
                        )}

                        {/* CHUÔNG THÔNG BÁO CHO TỪNG ROLE (ADMIN / TEACHER / STUDENT) */}
                        <NotificationBell
                            role={role}
                            currentUser={currentUser}
                            classes={classes}
                            courses={courses}
                            teachers={teachers}
                            reviews={reviews}
                        />

                        {role === 'ADMIN' && (
                            <button 
                                onClick={() => setShowReport(true)}
                                className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 bg-itc-50 text-itc-800 hover:bg-itc-100 border border-itc-200 rounded-lg text-xs font-bold transition-colors"
                            >
                                <Icons.FileText className="w-4 h-4" /> Xuất Báo Cáo
                            </button>
                        )}

                        <button 
                            onClick={() => setShowChangePasswordModal(true)}
                            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition"
                            title="Đổi mật khẩu tài khoản"
                        >
                            <Icons.Lock className="w-3.5 h-3.5" />
                        </button>

                        <button 
                            onClick={handleLogout}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition shadow-2xs active:scale-95"
                            title="Đăng xuất khỏi hệ thống (quay về màn hình Đăng nhập)"
                        >
                            <Icons.LogOut className="w-3.5 h-3.5 text-rose-600" />
                            <span className="hidden sm:inline">Đăng xuất</span>
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Content Area */}
            <main className="flex-1 flex flex-col relative">
                {isLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center py-20">
                        <Icons.Loader className="w-10 h-10 text-itc-600 animate-spin mb-4" />
                        <p className="text-sm font-semibold text-slate-500">Đang tải dữ liệu từ Supabase...</p>
                    </div>
                ) : (
                    <>
                        {role === 'ADMIN' && (
                            <AdminView 
                                classes={classes} 
                                courses={courses} 
                                teachers={teachers} 
                                reviews={reviews} 
                                appUsers={appUsers}
                                criteriaList={criteriaList}
                                stats={stats} 
                                warningThreshold={warningThreshold} 
                                setWarningThreshold={handleUpdateWarningThreshold} 
                                onUpdateAction={handleUpdateAction}
                                onAddClass={handleAddClass}
                                onUpdateClass={handleUpdateClass}
                                onToggleClassStatus={handleToggleClassStatus}
                                onDeleteClass={handleDeleteClass}
                                onRefreshData={() => fetchData(false)}
                                onDeleteTeacher={handleDeleteTeacher}
                                onUpdateTeacher={handleUpdateTeacher}
                            />
                        )}
                        
                        {role === 'TEACHER' && (
                            <TeacherView 
                                currentUserRole={currentUser?.role}
                                teachers={teachers} 
                                selectedTeacherId={selectedTeacherId} 
                                setSelectedTeacherId={setSelectedTeacherId} 
                                classes={classes} 
                                courses={courses}
                                reviews={reviews}
                                criteriaList={criteriaList}
                                stats={stats} 
                                onUpdateTeacherNote={handleUpdateTeacherNote}
                                onEscalateReview={handleEscalateReview}
                            />
                        )}

                        {role === 'STUDENT' && (
                            <StudentView 
                                currentUser={currentUser?.role === 'STUDENT' ? currentUser : (appUsers.find(u => u.role === 'STUDENT') || { ...(currentUser || { id: 'demo_student', role: 'STUDENT' }), code: '2110452', name: 'Nguyễn Hoàng Minh Châu' })}
                                classes={classes}
                                courses={courses}
                                teachers={teachers}
                                reviews={reviews}
                                appUsers={appUsers}
                            />
                        )}
                    </>
                )}
            </main>

            {/* Modals */}
            {showReport && (
                <ReportModal 
                    stats={stats} 
                    classes={classes}
                    courses={courses}
                    teachers={teachers}
                    reviews={reviews}
                    warningThreshold={warningThreshold} 
                    onClose={() => setShowReport(false)} 
                />
            )}
            
            {showChangePasswordModal && (
                <ChangePasswordModal 
                    onClose={() => setShowChangePasswordModal(false)}
                    onSuccess={() => {
                        setShowChangePasswordModal(false);
                        triggerToast('Đã lưu mật khẩu mới thành công!');
                    }}
                />
            )}
        </div>
    );
}


