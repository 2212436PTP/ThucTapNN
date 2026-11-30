# 📋 BẢNG PHÂN CHIA CÔNG VIỆC — ITC QUALITY DASHBOARD

**Trung tâm Công nghệ Thông tin (ITC) — Trường Đại học Đà Lạt**
*Dự án: Hệ thống Khảo sát & Quản lý Chất lượng Đào tạo*
*Công nghệ: Next.js 15/16 · TypeScript · Supabase · Tailwind CSS*

---

## 🏗️ Tổng quan dự án

| Chỉ số | Giá trị |
|---|---|
| **Tổng số file mã nguồn** | 31 file (.tsx / .ts) |
| **Tổng số dòng code** | ~11.000 dòng |
| **Kiến trúc** | Next.js App Router + Supabase (PostgreSQL + Auth) |
| **Số role người dùng** | 3 (Admin ITC · Giảng viên · Sinh viên) |
| **Chức năng chính** | Khảo sát 30 câu hỏi Likert · Dashboard KPI · Quản lý lớp/GV/SV · Báo cáo PDF/CSV · Sơ đồ phòng máy · Nhật ký kiểm toán · Thông báo real-time |

---

## 🏆 Thành viên nhóm theo thứ tự xếp hạng

| Hạng | Thành viên | Vai trò | Phạm vi trách nhiệm |
|:---:|---|---|---|
| **1** 🥇 | **Phan Thanh Khải** | Nhóm trưởng · Kiến trúc sư hệ thống | Backend · API · Database · Auth · Logic nghiệp vụ cốt lõi |
| **2** 🥈 | **Phan Thành Phát** | Senior Frontend Developer | Giao diện phức tạp nhất: Admin Dashboard · Seat Map · Báo cáo · Quản lý SV |
| **3** 🥉 | **Nguyễn Thành Nhân** | Frontend Developer | Hệ thống khảo sát · Cổng GV · Thư viện logic phụ trợ |
| **3** 🥉 | **Nguyễn Hoàng Kiệt** | Frontend Developer | Cổng SV · Đăng nhập · Các modal quản lý hỗ trợ |

---

## 📊 Bảng phân công chi tiết

---

### 🥇 1. PHAN THANH KHẢI — Nhóm trưởng · Kiến trúc sư hệ thống

> [!IMPORTANT]
> Chịu trách nhiệm **toàn bộ nền tảng kỹ thuật** mà hệ thống vận hành trên đó: thiết kế cơ sở dữ liệu, API server-side, luồng xác thực Supabase Auth, engine tính toán dữ liệu và cơ chế đồng bộ Local ↔ Cloud. Mọi thành viên khác đều phụ thuộc vào các module này.

| STT | Module / Công việc | File chính | Dòng code | Độ phức tạp |
|:---:|---|---|:---:|:---:|
| 1 | **Thiết kế kiến trúc hệ thống & cơ sở dữ liệu** — Thiết kế schema Supabase (bảng `app_users`, `classes`, `courses`, `reviews`, `survey_criteria`), quan hệ khóa ngoại, chính sách RLS | Thiết kế hệ thống | — | ⭐⭐⭐⭐⭐ |
| 2 | **Root App Orchestrator** — Điểm vào duy nhất của ứng dụng: khởi tạo Supabase Auth session, tải toàn bộ dữ liệu (courses, classes, reviews, criteria, users), mapping snake_case → camelCase, định tuyến 3 role (Admin/GV/SV), quản lý state toàn cục, 10+ handler CRUD với **Optimistic UI + Rollback** | [page.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/app/page.tsx) | **603** | ⭐⭐⭐⭐⭐ |
| 3 | **Storage Engine hỗn hợp (Local ↔ Cloud)** — Hệ thống đồng bộ 2 chiều: LocalStorage lưu metadata lớp + danh sách SV + ngân hàng câu hỏi, upsert lên Supabase qua bản ghi `cfg_*`. Bao gồm: `syncFromCloudToLocal()`, `resolveClassQuestions()`, `getClassStudents()`, `recordStudentSurveySubmission()`, quản lý roster SV 50 người/lớp | [classMetaStorage.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/classMetaStorage.ts) | **505** | ⭐⭐⭐⭐⭐ |
| 4 | **Engine cảnh báo bảo trì thiết bị** — Phân tích 30 tiêu chí × N lớp để phát hiện điểm nóng, phân loại category (FACILITY/TEACHING/SERVICE), xếp hạng maintenance alerts theo mức nghiêm trọng, tổng hợp sức khỏe thiết bị theo phòng (PC/WiFi/AC). Metadata dictionary cho 30 câu + 6 group + 6 legacy key | [maintenanceAlerts.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/maintenanceAlerts.ts) | **295** | ⭐⭐⭐⭐⭐ |
| 5 | **API: Tạo tài khoản giảng viên** — Server-side route dùng Supabase Admin SDK (`service_role_key`): tạo auth user + insert `app_users`, rollback nếu lỗi DB, xác thực Bearer Token | [create-teacher/route.ts](file:///e:/Download/ĐATT/itc-quality-main/src/app/api/auth/create-teacher/route.ts) | **57** | ⭐⭐⭐⭐ |
| 6 | **API: Xóa tài khoản giảng viên** — Xóa `app_users` + xóa `auth.users` (kiểm tra UUID hợp lệ trước khi xóa auth), xác thực Bearer Token | [delete-teacher/route.ts](file:///e:/Download/ĐATT/itc-quality-main/src/app/api/auth/delete-teacher/route.ts) | **49** | ⭐⭐⭐⭐ |
| 7 | **API: CRUD Môn học** — 3 endpoint (POST/PUT/DELETE) quản lý bảng `courses`, kiểm tra ràng buộc lớp liên kết trước khi xóa, dùng Supabase Admin SDK | [courses/route.ts](file:///e:/Download/ĐATT/itc-quality-main/src/app/api/courses/route.ts) | **99** | ⭐⭐⭐⭐ |
| 8 | **API: Phân trang đánh giá** — Server-side pagination với filter (classId, date range), loại trừ bản ghi `cfg_*`, trả về metadata pagination | [reviews/paginate/route.ts](file:///e:/Download/ĐATT/itc-quality-main/src/app/api/reviews/paginate/route.ts) | **59** | ⭐⭐⭐ |
| 9 | **Hệ thống kiểu dữ liệu TypeScript** — Định nghĩa 9 interface/type chính: `Role`, `Course`, `Teacher`, `ClassInfo`, `Review`, `AlertItem`, `RoomFacilitySummary`, `ClassMetric`, `AppStats` | [types/index.ts](file:///e:/Download/ĐATT/itc-quality-main/src/types/index.ts) | **114** | ⭐⭐⭐⭐ |
| 10 | **Kết nối Supabase Client** — Khởi tạo client, quản lý biến môi trường `.env.local` | [supabaseClient.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/supabaseClient.ts) | **7** | ⭐⭐⭐ |
| 11 | **Triển khai & Cấu hình dự án** — CI/CD, deploy, `.env` management, `package.json`, `next.config`, Supabase project setup | Cấu hình dự án | — | ⭐⭐⭐⭐⭐ |

**📈 Tổng: 8 file | ~1.788 dòng code | Mức phức tạp trung bình: ⭐⭐⭐⭐⭐**

> [!TIP]
> Mặc dù số dòng code ít hơn Phát, nhưng **độ phức tạp kỹ thuật cao nhất**: mỗi dòng trong `page.tsx` và `classMetaStorage.ts` phải xử lý đồng bộ dữ liệu, optimistic UI + rollback, auth flow và mapping DB schema — đây là xương sống mà toàn bộ UI phụ thuộc vào.

---

### 🥈 2. PHAN THÀNH PHÁT — Senior Frontend Developer

> [!NOTE]
> Chịu trách nhiệm **6 component UI lớn nhất** của hệ thống, tổng cộng hơn 5.200 dòng code giao diện. Mỗi file là một hệ thống UI độc lập có logic phức tạp riêng: multi-tab navigation, bộ lọc đa tầng, biểu đồ trực quan, xuất file, interactive seat map.

| STT | Module / Công việc | File chính | Dòng code | Độ phức tạp |
|:---:|---|---|:---:|:---:|
| 1 | **Admin Dashboard toàn diện** — Giao diện quản trị chính: 4 tab (Bảng điều khiển / Đánh giá & Phàn nàn / Quản lý Lớp / Quản lý GV), KPI cards, danh sách reviews có filter 7 chiều (category/star/course/year/status/search/class), bảng quản lý lớp có inline actions (đóng/mở khảo sát, sửa, xóa), bảng quản lý GV, trigger 8 modal khác nhau | [AdminView.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/views/AdminView.tsx) | **1.355** | ⭐⭐⭐⭐⭐ |
| 2 | **Sơ đồ Ma trận Phòng máy Thực tế** — Interactive Lab Seat Map: mô phỏng 4 dãy × 8 máy × 5 phòng lab, trực quan hóa tình trạng từng máy (xanh/vàng/đỏ/tím), click vào máy xem lịch sử sự cố + biên bản KTV, panel thống kê phòng, bộ lọc điểm nóng & bảo trì, cập nhật trạng thái + ghi audit log | [LabSeatMapModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/LabSeatMapModal.tsx) | **1.215** | ⭐⭐⭐⭐⭐ |
| 3 | **Modal Xuất Báo cáo đa chiều** — Bộ lọc 8 chiều (lớp/GV/môn/sao/kỳ/ngày bắt đầu/ngày kết thúc/keyword), liên kết thông minh 2 chiều giữa môn↔lớp, phân trang, xuất PDF (jsPDF + autoTable) và CSV, tính toán thống kê tổng hợp | [ReportModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/ReportModal.tsx) | **1.009** | ⭐⭐⭐⭐⭐ |
| 4 | **Quản lý Danh sách Sinh viên theo lớp** — Xem/thêm/xóa sinh viên, import danh sách từ file Excel, tracking trạng thái nộp khảo sát, chọn lớp động, đồng bộ roster lên Cloud, tạo tài khoản SV trên Supabase Auth | [StudentManagementModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/StudentManagementModal.tsx) | **971** | ⭐⭐⭐⭐⭐ |
| 5 | **Hệ thống Thông báo real-time** — NotificationBell theo 3 role: Admin (cảnh báo điểm nóng, review mới, escalated), GV (phản hồi lớp mình), SV (khảo sát mở). Dropdown hiển thị, filter đã đọc/chưa đọc, badge đếm, severity phân loại | [NotificationBell.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/ui/NotificationBell.tsx) | **408** | ⭐⭐⭐⭐ |
| 6 | **Biểu đồ Chất lượng thống kê** — Bar chart trực quan thống kê chất lượng đánh giá theo tiêu chí, responsive design | [QualityBarChart.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/ui/QualityBarChart.tsx) | **297** | ⭐⭐⭐ |

**📈 Tổng: 6 file | ~5.255 dòng code | Mức phức tạp trung bình: ⭐⭐⭐⭐½**

---

### 🥉 3a. NGUYỄN THÀNH NHÂN — Frontend Developer

> [!NOTE]
> Phụ trách **hệ thống khảo sát** (trung tâm chức năng của dự án), **cổng thông tin giảng viên** và các thư viện logic phụ trợ. Mỗi file tuy ít hơn Phát nhưng đều là core feature quan trọng.

| STT | Module / Công việc | File chính | Dòng code | Độ phức tạp |
|:---:|---|---|:---:|:---:|
| 1 | **Trang Khảo sát Sinh viên (toàn trang)** — Form khảo sát ẩn danh đầy đủ: xác thực danh tính (MSSV + mật khẩu), chế độ Wizard từng bước vs cuộn 1 trang, thanh tiến trình, 30 câu hỏi Likert 5 mức, ô nhận xét, submit lên Supabase, responsive mobile, cổng chọn lớp | [survey/page.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/app/survey/page.tsx) | **1.211** | ⭐⭐⭐⭐⭐ |
| 2 | **Cấu hình Tiêu chí & Đề Khảo sát** — Modal cho Admin/GV: chế độ 30 câu mặc định vs tùy chỉnh, chọn/bỏ chọn từng câu, thêm câu hỏi mới vào ngân hàng, import câu hỏi từ file Excel, sửa/xóa câu tùy chỉnh, lưu cấu hình theo lớp + cloud sync | [ConfigureSurveyModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/ConfigureSurveyModal.tsx) | **612** | ⭐⭐⭐⭐ |
| 3 | **Cổng thông tin Giảng viên** — Dashboard GV: xem điểm benchmark so sánh với trung bình ITC theo từng môn, danh sách phản hồi lớp mình dạy, bộ lọc theo khóa/niên khóa, phân loại feedback (Giảng dạy/Thái độ/CSVC), ghi chú giải trình GV, nút báo cáo Admin khẩn cấp (escalate) | [TeacherView.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/views/TeacherView.tsx) | **350** | ⭐⭐⭐⭐ |
| 4 | **Module phân loại cảm xúc tự động** — Keyword-based classifier: 60+ từ khóa tiếng Việt phân loại nhận xét thành 3 nhóm (Phương pháp giảng dạy / Thái độ GV / Cơ sở vật chất), fallback theo criteriaId | [sentimentClassifier.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/sentimentClassifier.ts) | **89** | ⭐⭐⭐ |
| 5 | **Thư viện câu hỏi khảo sát chuẩn** — Định nghĩa 30 câu hỏi chính thức chia 5 nhóm (Mục tiêu/Giảng dạy/CSVC/Quản lý/Hài lòng), nhãn Likert 5 mức, `DEFAULT_CRITERIA_LIST` cho dashboard | [surveyQuestions.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/surveyQuestions.ts) | **95** | ⭐⭐⭐ |
| 6 | **Nhật ký Kiểm toán (Logic)** — Module ghi vết thao tác: interface `AuditLogItem`, hàm `addAuditLog()` / `getAuditLogs()` / `clearAuditLogs()`, 5 bản ghi mẫu, lưu localStorage (tối đa 100 log) | [auditLogger.ts](file:///e:/Download/ĐATT/itc-quality-main/src/lib/auditLogger.ts) | **122** | ⭐⭐⭐ |

**📈 Tổng: 6 file | ~2.479 dòng code | Mức phức tạp trung bình: ⭐⭐⭐½**

---

### 🥉 3b. NGUYỄN HOÀNG KIỆT — Frontend Developer *(Ngang hàng Nhân)*

> [!NOTE]
> Phụ trách **cổng thông tin sinh viên**, **màn hình đăng nhập** và **8 component UI hỗ trợ**. Số file nhiều nhất nhóm nhưng mỗi file có độ phức tạp vừa phải — phù hợp phân công ngang hàng với Nhân.

| STT | Module / Công việc | File chính | Dòng code | Độ phức tạp |
|:---:|---|---|:---:|:---:|
| 1 | **Cổng thông tin Sinh viên** — Dashboard SV: xem danh sách lớp đã đăng ký, trạng thái khảo sát (đã nộp/chưa nộp/đã đóng), link trực tiếp tới form khảo sát, kiểm tra roster từ `classMetaStorage`, filter tab (Tất cả/Chưa nộp/Đã nộp), hiển thị điểm đã chấm | [StudentView.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/views/StudentView.tsx) | **325** | ⭐⭐⭐⭐ |
| 2 | **Modal Tạo Lớp học mới** — Form đầy đủ: mã lớp, chọn môn học, chọn GV (hỗ trợ nhiều GV), nhập niên khóa, phòng học, lịch học, sĩ số, cấu hình khảo sát ban đầu, validation đầu vào | [CreateClassModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/CreateClassModal.tsx) | **398** | ⭐⭐⭐⭐ |
| 3 | **Modal Tạo Giảng viên mới** — Form thêm tài khoản: họ tên, mã GV, email, mật khẩu, gọi API `/api/auth/create-teacher`, hỗ trợ chế độ chỉnh sửa thông tin GV hiện có | [CreateTeacherModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/CreateTeacherModal.tsx) | **357** | ⭐⭐⭐⭐ |
| 4 | **Quản lý Danh sách Môn học** — Modal CRUD môn học: thêm mới, chỉnh sửa, xóa (kiểm tra ràng buộc lớp trước khi xóa), gọi API `/api/courses`, hiển thị danh sách | [ManageCoursesModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/ManageCoursesModal.tsx) | **297** | ⭐⭐⭐ |
| 5 | **Nhật ký Kiểm toán (Giao diện)** — Modal hiển thị lịch sử thao tác quản trị: lọc theo role (Admin/GV/Hệ thống), tìm kiếm, hiển thị timeline, badge phân loại màu | [AuditLogsModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/AuditLogsModal.tsx) | **271** | ⭐⭐⭐ |
| 6 | **Giao diện Đăng nhập** — Login screen: nhập email hoặc MSSV, tra cứu email từ MSSV qua Supabase, nút demo nhanh 3 role, xử lý lỗi xác thực, redirect invite/recovery | [LoginView.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/views/LoginView.tsx) | **166** | ⭐⭐⭐ |
| 7 | **Thư viện Icon SVG** — Bộ icon dùng chung toàn hệ thống: 30+ icon SVG (Shield, User, FileText, AlertTriangle, Star, Lock, LogOut, ChevronDown, Search...) | [Icons.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/ui/Icons.tsx) | **178** | ⭐⭐ |
| 8 | **Modal Đổi mật khẩu** — Form thay đổi mật khẩu tài khoản hiện tại qua Supabase Auth | [ChangePasswordModal.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/components/modals/ChangePasswordModal.tsx) | **83** | ⭐⭐ |
| 9 | **Root HTML Layout** — Layout Next.js: metadata, font Inter, global CSS, wrapper | [layout.tsx](file:///e:/Download/ĐATT/itc-quality-main/src/app/layout.tsx) | **30** | ⭐ |
| 10 | **Dữ liệu mẫu / Seed data** — Mock data cho testing và demo | [mockData.ts](file:///e:/Download/ĐATT/itc-quality-main/src/data/mockData.ts) | **32** | ⭐ |

**📈 Tổng: 10 file | ~2.137 dòng code | Mức phức tạp trung bình: ⭐⭐⭐**

---

## 📊 Bảng tổng kết so sánh

| Thành viên | Hạng | Số file | Dòng code | Phức tạp TB | Vai trò chính |
|---|:---:|:---:|:---:|:---:|---|
| **Phan Thanh Khải** | 1 🥇 | 8 | ~1.788 | ⭐⭐⭐⭐⭐ | Backend · API · Auth · Database · Kiến trúc |
| **Phan Thành Phát** | 2 🥈 | 6 | ~5.255 | ⭐⭐⭐⭐½ | Admin UI · Seat Map · Report · Student Mgmt |
| **Nguyễn Thành Nhân** | 3 🥉 | 6 | ~2.479 | ⭐⭐⭐½ | Khảo sát · GV Portal · Classifier · Survey Lib |
| **Nguyễn Hoàng Kiệt** | 3 🥉 | 10 | ~2.137 | ⭐⭐⭐ | SV Portal · Login · CRUD Modals · Icons |
| | | **30** | **~11.659** | | |

> [!TIP]
> **Giải thích cân bằng Nhân ↔ Kiệt:** Nhân phụ trách **ít file hơn** (6 file) nhưng mỗi file **quan trọng và phức tạp hơn** (survey/page.tsx 1.211 dòng là file lớn thứ 3 toàn dự án). Kiệt phụ trách **nhiều file hơn** (10 file) nhưng mỗi file **đơn giản hơn**, tổng dòng code tương đương. Kết quả: **ngang hàng** về khối lượng công việc thực tế.

---

## 🗂️ Sơ đồ kiến trúc & phân công

```mermaid
flowchart TD
    subgraph KHAI["🥇 PHAN THANH KHẢI — Backend & Kiến trúc"]
        K1["page.tsx — Root Orchestrator\n603 dòng · Auth · State · CRUD"]
        K2["classMetaStorage.ts — Storage Engine\n505 dòng · Local ↔ Cloud Sync"]
        K3["maintenanceAlerts.ts — Alert Engine\n295 dòng · Phân tích 30 tiêu chí"]
        K4["4 API Routes\ncreate/delete GV · CRUD courses · paginate reviews"]
        K5["types/index.ts + supabaseClient.ts\n121 dòng · 9 interfaces"]
    end

    subgraph PHAT["🥈 PHAN THÀNH PHÁT — Senior Frontend"]
        P1["AdminView.tsx — Admin Dashboard\n1.355 dòng · 4 tabs · 7 filters"]
        P2["LabSeatMapModal.tsx — Seat Map\n1.215 dòng · 5 phòng × 32 máy"]
        P3["ReportModal.tsx — Xuất Báo cáo\n1.009 dòng · PDF/CSV · 8 bộ lọc"]
        P4["StudentManagementModal.tsx\n971 dòng · Import Excel · Roster"]
        P5["NotificationBell.tsx + QualityBarChart.tsx\n705 dòng"]
    end

    subgraph NHAN["🥉 NGUYỄN THÀNH NHÂN — Frontend"]
        N1["survey/page.tsx — Form Khảo sát\n1.211 dòng · Wizard · 30 câu Likert"]
        N2["ConfigureSurveyModal.tsx\n612 dòng · Ngân hàng câu hỏi"]
        N3["TeacherView.tsx — Cổng GV\n350 dòng · Benchmark · Feedback"]
        N4["sentimentClassifier.ts + surveyQuestions.ts\n+ auditLogger.ts · 306 dòng"]
    end

    subgraph KIET["🥉 NGUYỄN HOÀNG KIỆT — Frontend"]
        Q1["StudentView.tsx — Cổng SV\n325 dòng · Trạng thái khảo sát"]
        Q2["CreateClassModal + CreateTeacherModal\n755 dòng · Form tạo mới"]
        Q3["ManageCoursesModal + AuditLogsModal\n568 dòng · CRUD + Timeline"]
        Q4["LoginView.tsx — Đăng nhập\n166 dòng · MSSV/Email"]
        Q5["Icons + ChangePassword + Layout + MockData\n323 dòng"]
    end

    K1 -->|"props & handlers"| P1
    K1 -->|"props"| N3
    K1 -->|"props"| Q1
    K2 -->|"getClassMeta\nresolveClassQuestions"| N1
    K2 -->|"getClassStudents"| P4
    K3 -->|"computeAlerts"| P1
    K3 -->|"computeAlerts"| P2
    K5 -->|"TypeScript types"| P1
    K5 -->|"TypeScript types"| N1
    N4 -->|"classifyFeedback"| P1
    N4 -->|"classifyFeedback"| N3
    N4 -->|"addAuditLog"| P2
    N4 -->|"DEFAULT_CRITERIA_LIST"| K1
```

---

## 📝 Ghi chú bổ sung

| Hạng mục | Chi tiết |
|---|---|
| **Phụ thuộc chéo** | Khải → Phát (props, handlers, types) · Khải → Nhân (storage functions) · Nhân → Phát (classifier, audit) |
| **File lớn nhất** | AdminView.tsx (1.355 dòng) → Phát phụ trách |
| **File phức tạp nhất** | page.tsx (603 dòng) + classMetaStorage.ts (505 dòng) → Khải phụ trách |
| **Tính năng cốt lõi** | survey/page.tsx (1.211 dòng) → Nhân phụ trách |
| **Globals CSS** | `src/app/globals.css` (34 dòng) — dùng chung, không phân công cá nhân |

---

*Tài liệu được tạo từ phân tích toàn bộ 31 file mã nguồn trong `itc-quality-main/src/`*
*Phiên bản: 2.0 · Ngày: 17/11/2026*
