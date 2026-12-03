-- ==============================================================================
-- ITC Quality Dashboard - Migration v2
-- Tách bảng cấu hình khỏi reviews (cfg_*), bổ sung vai trò STUDENT và siết RLS
-- ==============================================================================

-- 1. Mở rộng ràng buộc vai trò trong app_users để đồng bộ với giao diện (thêm STUDENT)
ALTER TABLE public.app_users
    DROP CONSTRAINT IF EXISTS app_users_role_check;

ALTER TABLE public.app_users
    ADD CONSTRAINT app_users_role_check CHECK (role IN ('ADMIN', 'TEACHER', 'STUDENT'));

-- 2. Tách bảng class_meta (Thông tin mở rộng của lớp: niên khóa, nhiều giảng viên, cấu hình đề)
CREATE TABLE IF NOT EXISTS public.class_meta (
    class_id VARCHAR(50) PRIMARY KEY REFERENCES public.classes(id) ON DELETE CASCADE,
    academic_year VARCHAR(50) DEFAULT '2025-2026 - HK1',
    teacher_ids UUID[] DEFAULT ARRAY[]::UUID[],
    survey_config JSONB NOT NULL DEFAULT '{"mode":"DEFAULT_30","selectedQuestionIds":[],"customQuestions":[]}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Tách bảng custom_questions (Ngân hàng câu hỏi bổ sung)
CREATE TABLE IF NOT EXISTS public.custom_questions (
    id BIGINT PRIMARY KEY,
    text TEXT NOT NULL,
    group_name VARCHAR(255) NOT NULL,
    author_role VARCHAR(20) CHECK (author_role IN ('ADMIN', 'TEACHER')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Tách bảng class_students (Danh sách sinh viên và tiến độ nộp khảo sát theo lớp)
CREATE TABLE IF NOT EXISTS public.class_students (
    id VARCHAR(100) PRIMARY KEY,
    class_id VARCHAR(50) NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    student_code VARCHAR(50) NOT NULL,
    student_name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    has_submitted BOOLEAN DEFAULT FALSE,
    submitted_at TIMESTAMPTZ,
    score NUMERIC(3,1),
    UNIQUE (class_id, student_code)
);

-- 5. Bảng lab_machines (Trạng thái thiết bị tách theo cặp room và seat_id)
CREATE TABLE IF NOT EXISTS public.lab_machines (
    room VARCHAR(100) NOT NULL,
    seat_id VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'GOOD' CHECK (status IN ('GOOD', 'WARNING_NETWORK', 'BROKEN_HARDWARE', 'UNDER_REPAIR')),
    technician_note TEXT DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (room, seat_id)
);

-- 6. Bảng audit_logs (Nhật ký thao tác lưu tập trung trên máy chủ)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id VARCHAR(100) PRIMARY KEY,
    actor_id UUID REFERENCES public.app_users(id) ON DELETE SET NULL,
    actor VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL,
    action VARCHAR(100) NOT NULL,
    action_label VARCHAR(255) NOT NULL,
    target VARCHAR(255) NOT NULL,
    details TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Bật RLS cho các bảng mới
ALTER TABLE public.class_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 8. Siết chính sách RLS trên các bảng hiện có (loại bỏ đọc công khai rộng và phân quyền theo vai trò)
DROP POLICY IF EXISTS "Public Read Reviews" ON public.reviews;
DROP POLICY IF EXISTS "Public Read Users" ON public.app_users;
DROP POLICY IF EXISTS "Authenticated Manage Classes" ON public.classes;
DROP POLICY IF EXISTS "Authenticated Manage Reviews" ON public.reviews;
DROP POLICY IF EXISTS "Authenticated Manage Courses" ON public.courses;
DROP POLICY IF EXISTS "Authenticated Manage Criteria" ON public.survey_criteria;
DROP POLICY IF EXISTS "Authenticated Manage Users" ON public.app_users;

-- Hàm kiểm tra vai trò hiện tại
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS VARCHAR AS $$
    SELECT role FROM public.app_users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- app_users: chỉ tự đọc hồ sơ của mình hoặc ADMIN đọc tất cả; chỉ ADMIN quản lý
CREATE POLICY "Users Read Own Or Admin" ON public.app_users
    FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.current_app_role() = 'ADMIN');

CREATE POLICY "Admin Manage Users" ON public.app_users
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');

-- courses, classes, survey_criteria: ADMIN toàn quyền ghi, người đã đăng nhập được đọc
CREATE POLICY "Admin Manage Courses" ON public.courses
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');

CREATE POLICY "Admin Manage Classes" ON public.classes
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');

CREATE POLICY "Admin Manage Criteria" ON public.survey_criteria
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');

-- reviews: ADMIN xem/sửa tất cả; TEACHER chỉ xem và cập nhật giải trình các lớp mình dạy
CREATE POLICY "Admin Read Update Reviews" ON public.reviews
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');

CREATE POLICY "Teacher Read Own Class Reviews" ON public.reviews
    FOR SELECT TO authenticated
    USING (
        public.current_app_role() = 'TEACHER'
        AND EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = reviews.class_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Teacher Update Own Class Reviews" ON public.reviews
    FOR UPDATE TO authenticated
    USING (
        public.current_app_role() = 'TEACHER'
        AND EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = reviews.class_id AND c.teacher_id = auth.uid()
        )
    );

-- 9. Bảng app_settings (Lưu ngưỡng cảnh báo hệ thống tập trung)
CREATE TABLE IF NOT EXISTS public.app_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Manage Settings" ON public.app_settings
    FOR ALL TO authenticated
    USING (public.current_app_role() = 'ADMIN')
    WITH CHECK (public.current_app_role() = 'ADMIN');
