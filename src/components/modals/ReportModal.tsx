"use client";

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Icons } from '../ui/Icons';
import { getAuthHeaders } from '../../lib/supabaseClient';
import { calculateReviewAvg, matchesReviewFilters, ReviewRatingsMap } from '../../lib/reviewMetrics';
import { AppStats, ClassInfo, Course, DbReviewRow, Review, Teacher } from '../../types';

function formatReportDateTime(dateStr?: string): string {
    if (!dateStr) return 'Mới đây';
    try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return d.toLocaleString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    } catch {
        return dateStr;
    }
}

interface ReportModalProps {
    stats: AppStats;
    classes?: ClassInfo[];
    courses?: Course[];
    teachers?: Teacher[];
    reviews?: Review[];
    warningThreshold: number;
    onClose: () => void;
}

export const ReportModal = ({ 
    classes = [], 
    courses = [], 
    teachers = [], 
    reviews = [], 
    warningThreshold, 
    onClose 
}: ReportModalProps) => {
    const [downloading, setDownloading] = useState(false);

    // BỘ LỌC ĐA CHIỀU & TÌM KIẾM NHANH
    const [searchKeyword, setSearchKeyword] = useState<string>('');
    const [selectedCourseId, setSelectedCourseId] = useState<string>('ALL');
    const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
    const [selectedTeacherId, setSelectedTeacherId] = useState<string>('ALL');
    const [selectedRatingFilter, setSelectedRatingFilter] = useState<string>('ALL'); // ALL, ALERT, 1, 2, 3, 4, 5
    const [selectedSemester, setSelectedSemester] = useState<string>('ALL');
    const [startDate, setStartDate] = useState<string>(''); // YYYY-MM-DD
    const [endDate, setEndDate] = useState<string>(''); // YYYY-MM-DD

    // PHÂN TRANG (PAGINATION - Client hoặc API /api/reviews/paginate)
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10); // 10, 20, 50, hoặc 0 (Tất cả)
    const [useServerPagination, setUseServerPagination] = useState<boolean>(false);
    const [serverReviews, setServerReviews] = useState<DbReviewRow[] | null>(null);
    const [serverPagination, setServerPagination] = useState<{
        page: number;
        pageSize: number;
        totalCount: number;
        totalPages: number;
    } | null>(null);
    const [isFetchingServerPage, setIsFetchingServerPage] = useState<boolean>(false);
    const [serverError, setServerError] = useState<string>('');

    // Tải dữ liệu phân trang từ Backend API (/api/reviews/paginate) khi bật chế độ Truy vấn máy chủ
    useEffect(() => {
        if (!useServerPagination) return;
        let cancelled = false;

        const fetchServerPage = async () => {
            setIsFetchingServerPage(true);
            setServerError('');
            try {
                const effectivePageSize = pageSize > 0 ? pageSize : 10;
                const params = new URLSearchParams({
                    page: String(currentPage),
                    pageSize: String(effectivePageSize),
                    warningThreshold: String(warningThreshold)
                });
                if (selectedCourseId && selectedCourseId !== 'ALL') {
                    params.set('courseId', selectedCourseId);
                }
                if (selectedClassId && selectedClassId !== 'ALL') {
                    params.set('classId', selectedClassId);
                }
                if (selectedTeacherId && selectedTeacherId !== 'ALL') {
                    params.set('teacherId', selectedTeacherId);
                }
                if (selectedSemester && selectedSemester !== 'ALL') {
                    params.set('semester', selectedSemester);
                }
                if (selectedRatingFilter && selectedRatingFilter !== 'ALL') {
                    params.set('ratingFilter', selectedRatingFilter);
                }
                if (searchKeyword.trim()) {
                    params.set('search', searchKeyword.trim());
                }
                if (startDate) params.set('startDate', startDate);
                if (endDate) params.set('endDate', endDate);

                const headers = await getAuthHeaders();
                const res = await fetch(`/api/reviews/paginate?${params.toString()}`, { headers });
                const payload = await res.json();
                if (!res.ok) {
                    throw new Error(payload?.error || `HTTP ${res.status}`);
                }
                if (!cancelled) {
                    setServerReviews(Array.isArray(payload.data) ? payload.data : []);
                    setServerPagination(payload.pagination || null);
                }
            } catch (err: unknown) {
                if (!cancelled) {
                    const msg = err instanceof Error ? err.message : 'Lỗi kết nối API phân trang';
                    setServerError(msg);
                    setServerReviews([]);
                }
            } finally {
                if (!cancelled) setIsFetchingServerPage(false);
            }
        };

        fetchServerPage();
        return () => {
            cancelled = true;
        };
    }, [
        useServerPagination,
        currentPage,
        pageSize,
        selectedCourseId,
        selectedClassId,
        selectedTeacherId,
        selectedSemester,
        selectedRatingFilter,
        searchKeyword,
        startDate,
        endDate,
        warningThreshold
    ]);

    const updateFilter = (setter: React.Dispatch<React.SetStateAction<string>>, value: string) => {
        setter(value);
        setCurrentPage(1);
    };

    const resetAllFilters = () => {
        setSelectedCourseId('ALL');
        setSelectedClassId('ALL');
        setSelectedTeacherId('ALL');
        setSelectedRatingFilter('ALL');
        setSelectedSemester('ALL');
        setStartDate('');
        setEndDate('');
        setSearchKeyword('');
        setCurrentPage(1);
    };

    // Xử lý liên kết 2 chiều thông minh giữa Môn học và Lớp học
    const handleCourseChange = (courseId: string) => {
        setSelectedCourseId(courseId);
        if (courseId !== 'ALL' && selectedClassId !== 'ALL') {
            const currentClass = classes.find(c => c.id === selectedClassId);
            if (currentClass && currentClass.courseId !== courseId) {
                setSelectedClassId('ALL');
            }
        }
        setCurrentPage(1);
    };

    const handleClassChange = (classId: string) => {
        setSelectedClassId(classId);
        if (classId !== 'ALL') {
            const cls = classes.find(c => c.id === classId);
            if (cls && cls.courseId) {
                setSelectedCourseId(cls.courseId);
            }
        }
        setCurrentPage(1);
    };

    // Danh sách lớp học lọc theo môn học đã chọn
    const availableClasses = useMemo(() => {
        if (selectedCourseId === 'ALL') return classes;
        return classes.filter(c => c.courseId === selectedCourseId);
    }, [classes, selectedCourseId]);

    // Lấy danh sách Học kỳ / Niên khóa duy nhất
    const semesterOptions = useMemo(() => {
        const set = new Set<string>();
        classes.forEach(c => {
            if (c.academicYear) set.add(c.academicYear);
        });
        if (set.size === 0) {
            set.add('2025-2026 - HK1');
            set.add('2025-2026 - HK2');
        }
        return Array.from(set);
    }, [classes]);

    // Helper: Tìm tên giảng viên phụ trách theo lớp
    const getTeacherNamesByClass = useCallback((classItem?: ClassInfo) => {
        if (!classItem) return 'Chưa phân công';
        const assignedIds = classItem.teacherIds || (classItem.teacherId ? [classItem.teacherId] : []);
        const assigned = teachers.filter((t) => assignedIds.includes(t.id));
        if (assigned.length > 0) return assigned.map((t) => t.name).join(', ');
        const single = teachers.find((t) => t.id === classItem.teacherId);
        return single ? single.name : 'Chưa phân công';
    }, [teachers]);

    // Helper dùng chung: Chuẩn hóa bản ghi review (Client hoặc Server snake_case)
    const enrichReviewRecord = useCallback((r: Review | DbReviewRow) => {
        const classId = r.classId || r.class_id || '';
        const createdAt = r.createdAt || r.created_at || '';
        const isEscalated = r.isEscalated ?? r.is_escalated;
        const cls = classes.find(c => c.id === classId);
        const course = courses.find(cr => cr.id === cls?.courseId);
        const teacherName = getTeacherNamesByClass(cls);
        const avg = calculateReviewAvg(r.ratings as ReviewRatingsMap | undefined);
        const assignedTeacherIds = cls?.teacherIds || (cls?.teacherId ? [cls.teacherId] : []);

        return {
            ...r,
            classId,
            createdAt,
            isEscalated,
            comment: r.comment || '',
            teacherNote: r.teacherNote ?? ('teacher_note' in r ? r.teacher_note : undefined),
            actionNote: r.actionNote ?? ('action_note' in r ? r.action_note : '') ?? '',
            classCode: cls?.code || 'Chưa rõ',
            className: cls?.code || 'Chưa rõ',
            courseId: cls?.courseId,
            room: cls?.room || 'Phòng học',
            courseName: course?.name || 'Môn học',
            academicYear: cls?.academicYear || '2025-2026 - HK1',
            teacherName,
            assignedTeacherIds,
            avgScore: avg,
            formattedTime: formatReportDateTime(createdAt)
        };
    }, [classes, courses, getTeacherNamesByClass]);

    // DỮ LIỆU ĐÁNH GIÁ (REVIEWS) ĐÃ LỌC
    const filteredReviews = useMemo(() => {
        return reviews.map(enrichReviewRecord).filter((r) =>
            matchesReviewFilters(r, {
                searchKeyword,
                courseId: selectedCourseId,
                classId: selectedClassId,
                teacherId: selectedTeacherId,
                semester: selectedSemester,
                ratingFilter: selectedRatingFilter,
                startDate,
                endDate,
                warningThreshold
            })
        );
    }, [reviews, enrichReviewRecord, selectedCourseId, selectedClassId, selectedTeacherId, selectedRatingFilter, selectedSemester, startDate, endDate, warningThreshold, searchKeyword]);

    // PHÂN TRANG DANH SÁCH KHẢO SÁT HỌC VIÊN (Hỗ trợ cả Client và API máy chủ)
    const enrichedServerReviews = useMemo(() => {
        if (!useServerPagination || !serverReviews) return [];
        return serverReviews.map(enrichReviewRecord);
    }, [useServerPagination, serverReviews, enrichReviewRecord]);

    const totalReviewItems = useServerPagination
        ? (serverPagination?.totalCount ?? enrichedServerReviews.length)
        : filteredReviews.length;
    const totalReviewPages = useServerPagination
        ? Math.max(1, serverPagination?.totalPages ?? 1)
        : (pageSize === 0 ? 1 : Math.max(1, Math.ceil(totalReviewItems / pageSize)));
    const paginatedReviews = useMemo(() => {
        if (useServerPagination) return enrichedServerReviews;
        if (pageSize === 0) return filteredReviews;
        const from = (currentPage - 1) * pageSize;
        return filteredReviews.slice(from, from + pageSize);
    }, [useServerPagination, enrichedServerReviews, filteredReviews, currentPage, pageSize]);

    // TÍNH TOÁN KPI ĐỘNG THEO BỘ LỌC ĐANG CHỌN
    const activeStats = useMemo(() => {
        const count = filteredReviews.length;
        if (count === 0) {
            return {
                submissions: 0,
                avg: '0.0',
                alertsCount: 0
            };
        }
        const sum = filteredReviews.reduce((acc, r) => acc + r.avgScore, 0);
        const lowScoreCount = filteredReviews.filter(r => r.avgScore < warningThreshold || r.isEscalated).length;
        return {
            submissions: count,
            avg: (sum / count).toFixed(1),
            alertsCount: lowScoreCount
        };
    }, [filteredReviews, warningThreshold]);



    // TÊN TIÊU ĐỀ BỘ LỌC HIỆN TẠI (ĐỂ XUẤT FILE VÀ IN)
    const filterTitleText = useMemo(() => {
        const parts: string[] = [];

        if (selectedCourseId !== 'ALL') {
            const crs = courses.find(cr => cr.id === selectedCourseId);
            parts.push(`Môn học: ${crs ? crs.name : selectedCourseId}`);
        }

        if (selectedClassId !== 'ALL') {
            const c = classes.find(cl => cl.id === selectedClassId);
            parts.push(`Lớp: ${c ? c.code : selectedClassId}`);
        } else {
            parts.push(selectedCourseId !== 'ALL' ? 'Tất cả lớp thuộc môn' : 'Tất cả các lớp');
        }

        if (selectedTeacherId !== 'ALL') {
            const t = teachers.find(tc => tc.id === selectedTeacherId);
            parts.push(`Giảng viên: ${t ? t.name : selectedTeacherId}`);
        }

        if (selectedSemester !== 'ALL') {
            parts.push(`Học kỳ: ${selectedSemester}`);
        }

        const formatDateInputToDisplay = (dStr: string) => {
            if (!dStr) return '';
            try {
                const [y, m, d] = dStr.split('-');
                if (y && m && d) return `${d}/${m}/${y}`;
                return dStr;
            } catch {
                return dStr;
            }
        };

        if (startDate && endDate) {
            parts.push(`Từ ${formatDateInputToDisplay(startDate)} đến ${formatDateInputToDisplay(endDate)}`);
        } else if (startDate) {
            parts.push(`Từ ngày ${formatDateInputToDisplay(startDate)}`);
        } else if (endDate) {
            parts.push(`Đến ngày ${formatDateInputToDisplay(endDate)}`);
        }

        if (selectedRatingFilter === 'ALERT') {
            parts.push(`Mức đánh giá: Điểm nóng (< ${warningThreshold} sao)`);
        } else if (selectedRatingFilter !== 'ALL') {
            parts.push(`Mức đánh giá: ${selectedRatingFilter} sao`);
        }

        return parts.join(' | ');
    }, [selectedCourseId, selectedClassId, selectedTeacherId, selectedSemester, selectedRatingFilter, startDate, endDate, courses, classes, teachers, warningThreshold]);

    // 1. XUẤT FILE EXCEL / CSV THEO ĐÚNG BỘ LỌC ĐÃ CHỌN
    const handleExportCSV = () => {
        setDownloading(true);
        try {
            const BOM = "\uFEFF";
            let csv = BOM;

            csv += "TRƯỜNG ĐẠI HỌC ĐÀ LẠT - TRUNG TÂM CÔNG NGHỆ THÔNG TIN (ITC)\n";
            csv += "BÁO CÁO CHI TIẾT ĐÁNH GIÁ CHẤT LƯỢNG ĐÀO TẠO & KHẢO SÁT HỌC VIÊN\n";
            csv += `Tiêu chí bộ lọc:,"${filterTitleText.replace(/"/g, '""')}"\n`;
            csv += `Thời gian xuất báo cáo:,"${new Date().toLocaleString('vi-VN')}"\n`;
            csv += `Tổng số phiếu khảo sát lọc được:,"${activeStats.submissions} lượt"\n`;
            csv += `Điểm hài lòng trung bình bộ lọc:,"${activeStats.avg} / 5.0"\n`;
            csv += `Số lượng đánh giá cần lưu ý:,"${activeStats.alertsCount} lượt (< ${warningThreshold} sao)"\n\n`;

            csv += "STT,Thời Gian Đánh Giá,Mã Lớp,Khóa Học / Môn Học,Phòng Học,Giảng Viên Phụ Trách,Học Kỳ / Niên Khóa,Điểm Trung Bình (Sao),Trạng Thái Xử Lý,Nhận Xét & Ý Kiến Học Viên\n";
            filteredReviews.forEach((r, idx) => {
                const comment = (r.comment || '').replace(/"/g, '""');
                csv += `${idx + 1},"${r.formattedTime}","${r.classCode}","${r.courseName}","${r.room}","${r.teacherName}","${r.academicYear}",${r.avgScore},"${r.status || 'OPEN'}","${comment}"\n`;
            });

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const cleanName = filterTitleText.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1EA0-\u1EF9]/g, '_').slice(0, 40);
            link.href = url;
            link.setAttribute('download', `Bao_Cao_ITC_${cleanName}_${new Date().toISOString().slice(0, 10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('Lỗi khi xuất CSV:', e);
            alert('Không thể tạo file CSV. Vui lòng thử lại!');
        } finally {
            setDownloading(false);
        }
    };

    // 2. IN ẤN / XUẤT FILE PDF THEO BỘ LỌC ĐÃ CHỌN
    const handlePrintOrPDF = () => {
        const printWindow = window.open('', '_blank', 'width=950,height=800');
        if (!printWindow) {
            alert('Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép mở pop-up để xem bản in / lưu PDF.');
            return;
        }

        const dateStr = new Date().toLocaleDateString('vi-VN');
        const timeStr = new Date().toLocaleTimeString('vi-VN');

        const tableHeaderHtml = `
            <tr>
                <th style="width: 30px; text-align: center;">STT</th>
                <th style="width: 100px;">Thời Gian Đánh Giá</th>
                <th style="width: 70px;">Mã Lớp</th>
                <th style="width: 130px;">Môn Học / Khóa Học</th>
                <th style="width: 120px;">Giảng Viên Phụ Trách</th>
                <th style="width: 55px; text-align: center;">Điểm</th>
                <th style="width: 75px; text-align: center;">Trạng Thái</th>
                <th>Ý Kiến / Phản Hồi Học Viên</th>
            </tr>
        `;

        const tableRowsHtml = filteredReviews.map((r, idx) => {
            const isLow = r.avgScore <= 2.5;
            return `
                <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
                    <td style="padding: 8px; text-align: center; font-weight: bold;">${idx + 1}</td>
                    <td style="padding: 8px; color: #64748b; font-size: 10.5px;">${r.formattedTime}</td>
                    <td style="padding: 8px; font-weight: bold; color: #1e3a8a;">${r.classCode}</td>
                    <td style="padding: 8px;">${r.courseName}</td>
                    <td style="padding: 8px; font-weight: 500;">${r.teacherName}</td>
                    <td style="padding: 8px; text-align: center; font-weight: bold; font-size: 13px; color: ${isLow ? '#dc2626' : '#059669'};">
                        ${r.avgScore} / 5.0
                    </td>
                    <td style="padding: 8px; text-align: center;">
                        <span style="display:inline-block; padding: 2px 8px; border-radius: 9999px; font-weight: bold; font-size: 10px; background-color: #f1f5f9; color: #334155;">
                            ${r.status || 'OPEN'}
                        </span>
                    </td>
                    <td style="padding: 8px; font-size: 11px; color: #1e293b;">
                        ${r.comment || '<span style="color:#94a3b8;font-style:italic;">(Học viên không để lại lời bình)</span>'}
                    </td>
                </tr>
            `;
        }).join('');

        const htmlContent = `
            <!DOCTYPE html>
            <html lang="vi">
            <head>
                <meta charset="utf-8">
                <title>BÁO CÁO ĐÁNH GIÁ CHẤT LƯỢNG ĐÀO TẠO - ITC DLU</title>
                <style>
                    body {
                        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                        color: #1e293b;
                        margin: 0;
                        padding: 30px;
                        background: #fff;
                    }
                    .header-grid {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-start;
                        border-bottom: 2px solid #0284c7;
                        padding-bottom: 12px;
                        margin-bottom: 20px;
                    }
                    .univ-title {
                        font-size: 12px;
                        font-weight: bold;
                        text-transform: uppercase;
                        color: #334155;
                        line-height: 1.4;
                    }
                    .univ-center {
                        font-size: 13px;
                        font-weight: 800;
                        color: #0369a1;
                    }
                    .country-title {
                        text-align: right;
                        font-size: 12px;
                        font-weight: bold;
                        line-height: 1.4;
                    }
                    .report-heading {
                        text-align: center;
                        margin: 15px 0 15px 0;
                    }
                    .report-heading h1 {
                        font-size: 18px;
                        font-weight: 900;
                        color: #0f172a;
                        margin: 0 0 6px 0;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    .report-filter-badge {
                        display: inline-block;
                        padding: 4px 12px;
                        background: #f1f5f9;
                        border: 1px solid #cbd5e1;
                        border-radius: 6px;
                        font-size: 12px;
                        font-weight: bold;
                        color: #0f172a;
                        margin-top: 4px;
                    }
                    .kpi-container {
                        display: flex;
                        gap: 15px;
                        margin: 15px 0 20px 0;
                    }
                    .kpi-card {
                        flex: 1;
                        padding: 10px 14px;
                        background: #f8fafc;
                        border: 1px solid #e2e8f0;
                        border-radius: 8px;
                    }
                    .kpi-label {
                        font-size: 11px;
                        color: #64748b;
                        display: block;
                    }
                    .kpi-value {
                        font-size: 18px;
                        font-weight: 800;
                        color: #0f172a;
                        margin-top: 2px;
                    }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        margin-bottom: 30px;
                    }
                    th {
                        background-color: #f1f5f9;
                        color: #334155;
                        font-size: 11px;
                        font-weight: bold;
                        text-align: left;
                        padding: 8px;
                        border-top: 1px solid #cbd5e1;
                        border-bottom: 2px solid #cbd5e1;
                        text-transform: uppercase;
                    }
                    .signature-section {
                        display: flex;
                        justify-content: space-between;
                        margin-top: 40px;
                        page-break-inside: avoid;
                    }
                    .sig-block {
                        text-align: center;
                        width: 200px;
                    }
                    .sig-title {
                        font-size: 12px;
                        font-weight: bold;
                        margin-bottom: 60px;
                    }
                    .sig-sub {
                        font-size: 11px;
                        color: #64748b;
                        font-style: italic;
                    }
                    @media print {
                        body { padding: 10mm; }
                        .no-print { display: none; }
                        button { display: none; }
                    }
                </style>
            </head>
            <body>
                <div class="no-print" style="margin-bottom: 15px; padding: 10px; background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 12px; font-weight: bold; color: #0369a1;">Xem trước Bản in A4 / Lưu file PDF theo bộ lọc</span>
                    <button onclick="window.print()" style="padding: 6px 14px; background: #0284c7; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">
                        Bấm để In ngay / Lưu PDF
                    </button>
                </div>

                <div class="header-grid">
                    <div>
                        <div class="univ-title">TRƯỜNG ĐẠI HỌC ĐÀ LẠT</div>
                        <div class="univ-center">TRUNG TÂM CÔNG NGHỆ THÔNG TIN (ITC)</div>
                        <div style="font-size: 10px; color: #64748b; margin-top: 2px;">Số 01 Phù Đổng Thiên Vương, TP. Đà Lạt</div>
                    </div>
                    <div class="country-title">
                        <div>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                        <div style="font-size: 11px; font-weight: normal; margin-top: 2px;">Độc lập - Tự do - Hạnh phúc</div>
                        <div style="font-size: 10px; color: #64748b; font-weight: normal; margin-top: 4px;">Đà Lạt, ngày ${dateStr}</div>
                    </div>
                </div>

                <div class="report-heading">
                    <h1>BÁO CÁO ĐÁNH GIÁ CHẤT LƯỢNG ĐÀO TẠO</h1>
                    <div class="report-filter-badge">${filterTitleText}</div>
                    <p style="margin-top: 6px;">Thời điểm xuất báo cáo: ${timeStr} ${dateStr}</p>
                </div>

                <div class="kpi-container">
                    <div class="kpi-card">
                        <span class="kpi-label">Tổng lượt phiếu theo bộ lọc</span>
                        <div class="kpi-value">${activeStats.submissions} <span style="font-size: 12px; font-weight: normal; color: #64748b;">lượt</span></div>
                    </div>
                    <div class="kpi-card">
                        <span class="kpi-label">Điểm hài lòng trung bình</span>
                        <div class="kpi-value" style="color: #059669;">${activeStats.avg} <span style="font-size: 12px; font-weight: normal; color: #64748b;">/ 5.0</span></div>
                    </div>
                    <div class="kpi-card">
                        <span class="kpi-label">Số cảnh báo cần bảo trì</span>
                        <div class="kpi-value" style="color: #dc2626;">${activeStats.alertsCount} <span style="font-size: 12px; font-weight: normal; color: #64748b;">hạng mục</span></div>
                    </div>
                </div>

                <div style="margin-bottom: 8px; font-weight: bold; font-size: 12px; color: #0f172a;">
                    DANH SÁCH CHI TIẾT BẢNG SỐ LIỆU ĐÁNH GIÁ:
                </div>

                <table>
                    <thead>
                        ${tableHeaderHtml}
                    </thead>
                    <tbody>
                        ${tableRowsHtml || '<tr><td colspan="8" style="padding: 16px; text-align: center; color: #64748b;">Không tìm thấy dữ liệu phù hợp với bộ lọc đã chọn.</td></tr>'}
                    </tbody>
                </table>

                <div class="signature-section">
                    <div class="sig-block">
                        <div class="sig-title">Người lập báo cáo</div>
                        <div class="sig-sub">(Ký và ghi rõ họ tên)</div>
                    </div>
                    <div class="sig-block">
                        <div class="sig-title">Bộ phận Kỹ thuật & Bảo trì</div>
                        <div class="sig-sub">(Ký và ghi rõ họ tên)</div>
                    </div>
                    <div class="sig-block">
                        <div class="sig-title">Ban Giám đốc Trung tâm ITC</div>
                        <div class="sig-sub">(Ký, đóng dấu)</div>
                    </div>
                </div>

                <script>
                    window.onload = function() {
                        setTimeout(function() {
                            window.print();
                        }, 500);
                    };
                </script>
            </body>
            </html>
        `;

        printWindow.document.open();
        printWindow.document.write(htmlContent);
        printWindow.document.close();
    };

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 lg:p-6 animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 text-xs text-slate-700 animate-in zoom-in-95 duration-200">
                
                {/* Header (Cố định ở trên) */}
                <div className="bg-white border-b border-slate-200 px-6 py-4 flex justify-between items-center shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-itc-50 border border-itc-200 flex items-center justify-center shrink-0 text-itc-800 shadow-2xs">
                            <Icons.FileText className="w-5 h-5 text-itc-800" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-extrabold text-itc-800 uppercase tracking-widest bg-itc-50 px-2.5 py-0.5 rounded-full border border-itc-100">
                                    TRƯỜNG ĐẠI HỌC ĐÀ LẠT
                                </span>
                                <span className="text-[11px] text-slate-500 font-semibold">Trung tâm Công nghệ Thông tin (ITC)</span>
                            </div>
                            <h2 className="text-base sm:text-lg font-black text-slate-900 mt-0.5 leading-tight">
                                BÁO CÁO CHẤT LƯỢNG ĐÀO TẠO & KHẢO SÁT HỌC VIÊN
                            </h2>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button 
                            type="button"
                            onClick={handleExportCSV}
                            disabled={downloading}
                            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition shadow-xs active:scale-95 disabled:opacity-50"
                            title="Tải về file Excel / CSV theo đúng các tiêu chí bộ lọc đã chọn"
                        >
                            <Icons.FileSpreadsheet className="w-3.5 h-3.5" />
                            {downloading ? 'Đang xuất...' : 'Xuất Excel (.CSV)'}
                        </button>

                        <button 
                            type="button"
                            onClick={handlePrintOrPDF}
                            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-itc-800 text-white font-bold text-xs rounded-xl hover:bg-itc-900 transition shadow-xs active:scale-95"
                            title="Mở bản in A4 chính thức chuẩn trường học (Lưu thành file PDF theo bộ lọc)"
                        >
                            <Icons.Printer className="w-3.5 h-3.5" />
                            In Báo Cáo / Lưu PDF
                        </button>

                        <button 
                            onClick={onClose} 
                            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors font-bold text-sm ml-1"
                            title="Đóng (Esc)"
                        >
                            <Icons.X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* THANH BỘ LỌC ĐA TIÊU CHÍ, TÌM KIẾM THEO LỚP/GIẢNG VIÊN & KHOẢNG THỜI GIAN */}
                <div className="bg-slate-50 border-b border-slate-200 px-6 py-3.5 shrink-0 space-y-3">
                    
                    {/* HÀNG 1: Ô TÌM KIẾM NHANH (SEARCH BAR) TOÀN DIỆN */}
                    <div className="pb-2.5 border-b border-slate-200/80">
                        <div className="relative w-full">
                            <Icons.Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchKeyword}
                                onChange={e => updateFilter(setSearchKeyword, e.target.value)}
                                placeholder="Tìm kiếm nhanh theo mã lớp (VD: 2027), tên môn học, giảng viên, phòng lab, ý kiến học viên..."
                                className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-9 py-2 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-itc-500 shadow-2xs"
                            />
                            {searchKeyword && (
                                <button
                                    type="button"
                                    onClick={() => updateFilter(setSearchKeyword, '')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 flex items-center justify-center text-[10px] font-bold"
                                    title="Xóa tìm kiếm"
                                >
                                    ×
                                </button>
                            )}
                        </div>
                    </div>

                    {/* HÀNG 2: 5 DROPDOWN LỌC CHUYÊN SÂU */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 items-center">
                        {/* 1. Lọc theo Môn học */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Lọc theo Môn học:</label>
                            <select
                                value={selectedCourseId}
                                onChange={e => handleCourseChange(e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-itc-500 outline-none"
                            >
                                <option value="ALL">Tất cả môn học ({courses.length})</option>
                                {courses.map(crs => (
                                    <option key={crs.id} value={crs.id}>
                                        {crs.name} ({crs.code || 'MH'})
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* 2. Lọc theo Lớp học (Liên kết với Môn học) */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Lọc theo Lớp học:</label>
                            <select
                                value={selectedClassId}
                                onChange={e => handleClassChange(e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-itc-500 outline-none"
                            >
                                <option value="ALL">
                                    {selectedCourseId === 'ALL'
                                        ? `Tất cả các lớp (${classes.length})`
                                        : `Tất cả lớp thuộc môn (${availableClasses.length})`}
                                </option>
                                {availableClasses.map(c => {
                                    const crs = courses.find(cr => cr.id === c.courseId);
                                    return (
                                        <option key={c.id} value={c.id}>
                                            Lớp {c.code} {crs ? `- ${crs.name}` : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>

                        {/* 3. Lọc theo Giảng viên */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Lọc theo Giảng viên:</label>
                            <select
                                value={selectedTeacherId}
                                onChange={e => updateFilter(setSelectedTeacherId, e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-itc-500 outline-none"
                            >
                                <option value="ALL">Tất cả giảng viên ({teachers.length})</option>
                                {teachers.map(t => (
                                    <option key={t.id} value={t.id}>{t.name} ({t.code || 'GV'})</option>
                                ))}
                            </select>
                        </div>

                        {/* 4. Lọc theo Mức sao (1-5 sao hoặc Điểm nóng) */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Đánh giá số sao:</label>
                            <select
                                value={selectedRatingFilter}
                                onChange={e => updateFilter(setSelectedRatingFilter, e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-itc-500 outline-none"
                            >
                                <option value="ALL">Tất cả mức đánh giá (1 - 5 sao)</option>
                                <option value="ALERT">Dưới ngưỡng cảnh báo (&lt; {warningThreshold} sao)</option>
                                <option value="1">1 Sao (Cần cải thiện)</option>
                                <option value="2">2 Sao (Dưới chuẩn)</option>
                                <option value="3">3 Sao (Đạt yêu cầu)</option>
                                <option value="4">4 Sao (Tốt)</option>
                                <option value="5">5 Sao (Rất tốt / Xuất sắc)</option>
                            </select>
                        </div>

                        {/* 5. Lọc theo Học kỳ & Niên khóa */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Học kỳ / Niên khóa:</label>
                            <select
                                value={selectedSemester}
                                onChange={e => updateFilter(setSelectedSemester, e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-itc-500 outline-none"
                            >
                                <option value="ALL">Tất cả học kỳ</option>
                                {semesterOptions.map(sem => (
                                    <option key={sem} value={sem}>{sem}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* HÀNG 3: KHOẢNG THỜI GIAN ĐÁNH GIÁ (TỪ NGÀY -> ĐẾN NGÀY) */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-slate-200/70 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                            {/* Từ ngày */}
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-slate-600 uppercase flex items-center gap-1">
                                    <Icons.Clock className="w-3 h-3 text-itc-800" /> Từ ngày:
                                </span>
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={e => updateFilter(setStartDate, e.target.value)}
                                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 focus:border-itc-500 outline-none"
                                />
                            </div>

                            {/* Đến ngày */}
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-slate-600 uppercase flex items-center gap-1">
                                    <Icons.Clock className="w-3 h-3 text-itc-800" /> Đến ngày:
                                </span>
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={e => updateFilter(setEndDate, e.target.value)}
                                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 focus:border-itc-500 outline-none"
                                />
                            </div>

                            {/* Nút reset ngày hoặc ghi chú */}
                            {(startDate || endDate) && (
                                <button
                                    type="button"
                                    onClick={() => { setStartDate(''); setEndDate(''); setCurrentPage(1); }}
                                    className="py-1 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition flex items-center gap-1"
                                    title="Xóa bộ lọc khoảng ngày để xem toàn bộ"
                                >
                                    <Icons.X className="w-3 h-3" /> Xóa lọc ngày
                                </button>
                            )}
                        </div>

                        {/* Tổng số kết quả phù hợp & Nút đặt lại */}
                        <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between gap-3">
                            {searchKeyword ? (
                                <span>Kết quả tìm kiếm: <b className="text-itc-800">"{searchKeyword}"</b> ({filteredReviews.length} phiếu nộp)</span>
                            ) : (
                                <span className="text-slate-500">Đang hiển thị {filteredReviews.length} phiếu theo bộ lọc hiện tại</span>
                            )}

                            {(selectedCourseId !== 'ALL' || selectedClassId !== 'ALL' || selectedTeacherId !== 'ALL' || selectedRatingFilter !== 'ALL' || selectedSemester !== 'ALL' || startDate || endDate || searchKeyword) && (
                                <button
                                    type="button"
                                    onClick={resetAllFilters}
                                    className="text-[11px] text-itc-700 hover:text-itc-900 font-bold hover:underline transition-colors flex items-center gap-1"
                                    title="Khôi phục tất cả bộ lọc về mặc định"
                                >
                                    <Icons.RefreshCw className="w-3 h-3" />
                                    <span>Đặt lại bộ lọc</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Body (Cuộn mượt mà bên trong, không tràn màn hình) */}
                <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
                    
                    {/* Thẻ KPI Tổng quan theo Bộ lọc chuẩn học đường */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs hover:border-itc-200 transition-colors">
                            <div className="flex items-center justify-between text-slate-500">
                                <span className="text-[11px] font-bold uppercase tracking-wider">Lượt phiếu khảo sát</span>
                                <div className="w-7 h-7 rounded-lg bg-itc-50 border border-itc-100 flex items-center justify-center text-itc-800">
                                    <Icons.FileText className="w-3.5 h-3.5" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-1.5 mt-2">
                                <b className="text-2xl font-black text-itc-900">{activeStats.submissions}</b>
                                <span className="text-slate-400 text-xs font-semibold">phiếu nộp</span>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs hover:border-emerald-200 transition-colors">
                            <div className="flex items-center justify-between text-slate-500">
                                <span className="text-[11px] font-bold uppercase tracking-wider">Điểm hài lòng trung bình</span>
                                <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                                    <Icons.Star className="w-3.5 h-3.5 fill-emerald-500 text-emerald-500" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-1.5 mt-2">
                                <b className="text-2xl font-black text-emerald-600">{activeStats.avg}</b>
                                <span className="text-slate-400 text-xs font-semibold">/ 5.0 ★</span>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs hover:border-amber-200 transition-colors">
                            <div className="flex items-center justify-between text-slate-500">
                                <span className="text-[11px] font-bold uppercase tracking-wider">Đánh giá cần lưu ý</span>
                                <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
                                    <Icons.AlertTriangle className="w-3.5 h-3.5" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-1.5 mt-2">
                                <b className="text-2xl font-black text-amber-600">{activeStats.alertsCount}</b>
                                <span className="text-slate-400 text-xs font-semibold">phiếu (&lt; {warningThreshold} sao)</span>
                            </div>
                        </div>
                    </div>

                    {/* BẢNG DỮ LIỆU ĐÁNH GIÁ CHI TIẾT CHUẨN HỌC ĐƯỜNG */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2">
                            <div>
                                <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2">
                                    <span>
                                        Danh sách Phiếu khảo sát học viên ({totalReviewItems} lượt)
                                    </span>
                                    {useServerPagination && (
                                        <span className="text-[10px] font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-full">
                                            API Máy chủ (/api/reviews/paginate)
                                        </span>
                                    )}
                                </h4>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    {useServerPagination
                                        ? 'Đang phân trang trực tiếp từ PostgreSQL qua REST API (đầy đủ 8 tiêu chí lọc).'
                                        : <>Đang lọc: <span className="font-semibold text-itc-900">{filterTitleText}</span></>}
                                </p>
                            </div>

                            <div className="flex items-center gap-2">
                                {isFetchingServerPage && (
                                    <span className="text-[11px] text-indigo-600 font-bold flex items-center gap-1">
                                        <Icons.Loader className="w-3.5 h-3.5 animate-spin" /> Đang truy vấn API...
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        const next = !useServerPagination;
                                        setUseServerPagination(next);
                                        if (next && pageSize === 0) setPageSize(10);
                                        setCurrentPage(1);
                                    }}
                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 ${
                                        useServerPagination
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                    title="Chuyển đổi giữa lọc cục bộ và phân trang trực tiếp từ REST API /api/reviews/paginate"
                                >
                                    <Icons.Sliders className="w-3.5 h-3.5" />
                                    {useServerPagination ? 'Đang dùng API Máy chủ' : 'Truy vấn phân trang API'}
                                </button>
                            </div>
                        </div>

                        {useServerPagination && serverError && (
                            <div className="mx-4 mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium">
                                Lỗi API phân trang: {serverError}
                            </div>
                        )}

                        {paginatedReviews.length > 0 ? (
                            <div className="max-h-[380px] overflow-y-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-slate-100/90 sticky top-0 z-10 text-slate-700 font-bold text-[11px] uppercase tracking-wider border-b border-slate-200">
                                        <tr>
                                            <th className="p-3 w-36">Thời gian đánh giá</th>
                                            <th className="p-3 w-28">Mã Lớp</th>
                                            <th className="p-3 w-40">Giảng viên</th>
                                            <th className="p-3">Khóa học / Nhận xét học viên</th>
                                            <th className="p-3 text-center w-24">Trạng thái</th>
                                            <th className="p-3 text-right w-24">Điểm TB</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs">
                                        {paginatedReviews.map((r, idx) => {
                                            const isLow = r.avgScore <= 2.5;
                                            return (
                                                <tr key={r.id || idx} className="hover:bg-slate-50 transition-colors">
                                                    <td className="p-3 text-slate-500 font-medium text-[11px]">
                                                        <div className="flex items-center gap-1.5">
                                                            <Icons.Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                            <span>{r.formattedTime}</span>
                                                        </div>
                                                    </td>
                                                    <td className="p-3 font-bold text-itc-900">
                                                        {r.classCode}
                                                        <div className="text-[10px] text-slate-400 font-normal">{r.room}</div>
                                                    </td>
                                                    <td className="p-3 font-semibold text-slate-800">
                                                        {r.teacherName}
                                                    </td>
                                                    <td className="p-3 text-slate-700">
                                                        <div className="font-bold text-[11px] text-slate-900 mb-0.5">{r.courseName}</div>
                                                        {r.comment ? (
                                                            <p className="text-[11px] text-slate-600 bg-slate-50 p-1.5 rounded-lg border border-slate-100 italic">
                                                                "{r.comment}"
                                                            </p>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400 italic">(Không để lại bình luận)</span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-center">
                                                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                            r.status === 'RESOLVED' 
                                                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                                : r.status === 'IN_PROGRESS'
                                                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                                                        }`}>
                                                            {r.status === 'RESOLVED' ? 'Đã giải quyết' : r.status === 'IN_PROGRESS' ? 'Đang xử lý' : 'Mới tiếp nhận'}
                                                        </span>
                                                    </td>
                                                    <td className="p-3 text-right font-black text-sm" style={{ color: isLow ? '#dc2626' : '#059669' }}>
                                                        {r.avgScore} / 5.0
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="p-8 text-center text-slate-400 italic">
                                <Icons.Search className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                                <p className="font-semibold text-slate-600">Không có phiếu khảo sát nào khớp với bộ lọc đã chọn.</p>
                                <p className="text-[11px] text-slate-400 mt-1">Hãy thử đổi tiêu chí môn học, lớp, giảng viên hoặc mức sao ở thanh công cụ trên.</p>
                            </div>
                        )}

                        {/* THANH ĐIỀU HƯỚNG PHÂN TRANG (PAGINATION CONTROLS) */}
                        {totalReviewItems > 0 && (
                            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div className="flex items-center gap-3">
                                    <span className="text-slate-500 font-medium">
                                        Hiển thị{' '}
                                        <b className="text-slate-800">
                                            {pageSize === 0 && !useServerPagination ? totalReviewItems : Math.min((currentPage - 1) * pageSize + 1, totalReviewItems)}
                                        </b>
                                        {' - '}
                                        <b className="text-slate-800">
                                            {pageSize === 0 && !useServerPagination ? totalReviewItems : Math.min(currentPage * pageSize, totalReviewItems)}
                                        </b>
                                        {' / '}
                                        <span className="text-itc-800 font-bold">{totalReviewItems}</span> bản ghi
                                    </span>

                                    {/* Dropdown chọn số dòng / trang */}
                                    <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
                                        <span className="text-slate-500 text-[11px]">Mỗi trang:</span>
                                        <select
                                            value={pageSize}
                                            onChange={e => {
                                                setPageSize(parseInt(e.target.value));
                                                setCurrentPage(1);
                                            }}
                                            className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none focus:border-itc-500 cursor-pointer"
                                        >
                                            <option value={10}>10 dòng</option>
                                            <option value={20}>20 dòng</option>
                                            <option value={50}>50 dòng</option>
                                            {!useServerPagination && <option value={0}>Tất cả</option>}
                                        </select>
                                    </div>
                                </div>

                                {/* Nút chuyển trang */}
                                {(pageSize !== 0 || useServerPagination) && (
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            disabled={currentPage <= 1}
                                            onClick={() => setCurrentPage(1)}
                                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-600 transition"
                                            title="Về trang đầu"
                                        >
                                            «
                                        </button>
                                        <button
                                            type="button"
                                            disabled={currentPage <= 1}
                                            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-600 transition"
                                            title="Trang trước"
                                        >
                                            ‹ Trước
                                        </button>

                                        <div className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-slate-700 font-bold text-[11px]">
                                            Trang <span className="text-itc-800">{currentPage}</span> /{' '}
                                            <span>{totalReviewPages}</span>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={currentPage >= totalReviewPages}
                                            onClick={() => setCurrentPage(prev => Math.min(totalReviewPages, prev + 1))}
                                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-600 transition"
                                            title="Trang sau"
                                        >
                                            Sau ›
                                        </button>
                                        <button
                                            type="button"
                                            disabled={currentPage >= totalReviewPages}
                                            onClick={() => setCurrentPage(totalReviewPages)}
                                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-600 transition"
                                            title="Đến trang cuối"
                                        >
                                            »
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer (Cố định ở dưới) */}
                <div className="bg-white border-t border-slate-200 px-6 py-3.5 flex flex-wrap justify-between items-center gap-3 shrink-0">
                    <div className="flex items-center gap-2 text-slate-500 text-[11px]">
                        <Icons.Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Thời gian: <b>{new Date().toLocaleString('vi-VN')}</b></span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition"
                        >
                            Đóng
                        </button>

                        {/* NÚT 1: XUẤT FILE EXCEL / CSV THEO BỘ LỌC */}
                        <button 
                            type="button"
                            onClick={handleExportCSV}
                            disabled={downloading}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition shadow-md shadow-emerald-700/15 active:scale-95 disabled:opacity-50"
                            title="Tải về file Excel / CSV theo đúng các tiêu chí bộ lọc đã chọn"
                        >
                            <Icons.FileSpreadsheet className="w-4 h-4" />
                            {downloading ? 'Đang xuất...' : 'Xuất File Excel (.CSV)'}
                        </button>

                        {/* NÚT 2: IN BÁO CÁO / LƯU PDF CHUẨN FORM A4 THEO BỘ LỌC */}
                        <button 
                            type="button"
                            onClick={handlePrintOrPDF}
                            className="flex items-center gap-1.5 px-4 py-2 bg-itc-800 text-white font-bold text-xs rounded-xl hover:bg-itc-900 transition shadow-md shadow-itc-900/10 active:scale-95"
                            title="Mở bản in A4 chính thức có phần ký tên (Lưu thành file PDF theo bộ lọc)"
                        >
                            <Icons.Printer className="w-4 h-4" />
                            In Báo Cáo / Lưu PDF
                        </button>
                    </div>
                </div>

            </div>
        </div>
    );
};
