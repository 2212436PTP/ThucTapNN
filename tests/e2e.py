import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
BASE_URL = os.environ.get("E2E_BASE_URL", "http://127.0.0.1:3102").rstrip("/")


def is_server_ready(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as resp:
            return resp.status < 500
    except Exception:
        return False


def wait_for_server(url: str, timeout_s: float = 35.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if is_server_ready(url):
            return
        time.sleep(0.5)
    raise RuntimeError(f"Server did not become ready at {url} within {timeout_s}s")


def assert_unauthenticated_api_guards(base_url: str) -> None:
    endpoints = [
        ("GET", f"{base_url}/api/reviews/paginate?page=1&pageSize=10"),
        ("POST", f"{base_url}/api/auth/sync-students"),
    ]
    for method, url in endpoints:
        data = b'{"students":[{"code":"2110452","name":"Test"}]}' if method == "POST" else None
        headers = {"Content-Type": "application/json"} if method == "POST" else {}
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            urllib.request.urlopen(req, timeout=5)
            raise AssertionError(f"Expected 401 from unauthenticated {method} {url}, got 200")
        except urllib.error.HTTPError as err:
            assert err.code == 401, f"Expected HTTP 401 for {method} {url}, got {err.code}"


def login_via_demo_button(page, role_title_substring: str) -> None:
    page.locator(f'button[title*="{role_title_substring}"]').click()
    page.locator('button[type="submit"]').click()
    page.locator('button[title*="Đăng xuất"]').wait_for(state="visible", timeout=20000)


def logout_user(page) -> None:
    page.locator('button[title*="Đăng xuất"]').click()
    page.locator('button[type="submit"]').wait_for(state="visible", timeout=15000)


def run_e2e_checks(base_url: str) -> None:
    print(f"[E2E] Checking unauthenticated API guards against {base_url}...")
    assert_unauthenticated_api_guards(base_url)

    console_errors: list[str] = []
    page_errors: list[str] = []
    bad_responses: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
        )
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda res: bad_responses.append(f"{res.status} {res.url}")
            if res.status >= 400 and base_url in res.url
            else None,
        )

        # 1. Load home & verify 1-click LoginView + Next/Image logo
        print("[E2E] 1/4 Loading home & testing ADMIN role...")
        page.goto(base_url, wait_until="networkidle", timeout=30000)
        login_via_demo_button(page, "Ban Quản Trị ITC")
        page.locator("text=Ban Quản Trị ITC").first.wait_for(state="visible", timeout=15000)

        # Open LabSeatMapModal & test Phòng A24 36-seat grid (4x9)
        page.get_by_role("button", name="Sơ đồ Ma trận Phòng máy", exact=True).click()
        page.locator("text=TRUNG TÂM QUẢN LÝ PHÒNG MÁY").wait_for(state="visible", timeout=10000)
        page.get_by_role("button", name="Phòng A24", exact=True).click()
        page.locator("text=36 Máy / Phòng").wait_for(state="visible", timeout=5000)
        page.locator("text=ITC_A24_5G").wait_for(state="visible", timeout=5000)
        m36_btn = page.locator("button", has_text="M36").first
        m36_btn.wait_for(state="visible", timeout=5000)
        m36_btn.click()
        page.locator("text=192.168.24.136").wait_for(state="visible", timeout=5000)
        page.locator('button[title="Đóng (Esc)"]').first.click()

        # Open ReportModal & verify 8-criteria server pagination endpoint
        page.get_by_role("button", name="Xuất Báo Cáo").first.click()
        page.locator("text=BÁO CÁO CHẤT LƯỢNG ĐÀO TẠO").wait_for(state="visible", timeout=10000)

        with page.expect_response(
            lambda r: "/api/reviews/paginate" in r.url and r.status == 200,
            timeout=15000,
        ):
            page.get_by_role("button", name="Truy vấn phân trang API").click()

        page.locator("text=đầy đủ 8 tiêu chí lọc").wait_for(state="visible", timeout=10000)
        with page.expect_response(
            lambda r: "/api/reviews/paginate" in r.url and "warningThreshold=" in r.url and r.status == 200,
            timeout=15000,
        ):
            page.locator('input[placeholder*="Tìm kiếm nhanh theo mã lớp"]').fill("Lab")

        page.locator('button[title="Đóng (Esc)"]').click()

        # Open Class management tab -> Student Management Auth sync checkbox
        page.locator("button", has_text="Quản lý Lớp học").click()

        page.locator("button", has_text="SV (").first.click()
        page.locator("button", has_text="Thêm SV").click()
        page.locator("text=Tự động tạo tài khoản đăng nhập Supabase Auth").first.wait_for(state="visible", timeout=10000)
        page.get_by_role("button", name="Hủy", exact=True).click()
        page.locator('button[title="Đóng"]').last.click()
        logout_user(page)

        # 2. Verify TEACHER role
        print("[E2E] 2/4 Testing TEACHER role...")
        login_via_demo_button(page, "thanhtung@dlu.edu.vn")
        page.locator("text=Góc Giảng viên ITC").wait_for(state="visible", timeout=15000)
        page.get_by_role("button", name="Cấu hình Đề KS").first.wait_for(state="visible", timeout=10000)
        logout_user(page)

        # 3. Verify STUDENT role
        print("[E2E] 3/4 Testing STUDENT role...")
        login_via_demo_button(page, "2110452")
        page.locator("text=Nguyễn Hoàng Minh Châu").first.wait_for(state="visible", timeout=15000)

        # 4. Verify public /survey portal
        print("[E2E] 4/4 Testing /survey portal...")
        page.goto(f"{base_url}/survey", wait_until="networkidle", timeout=30000)
        first_class_btn = page.locator("div.grid button").first
        first_class_btn.wait_for(state="visible", timeout=15000)
        first_class_btn.click()
        page.locator("text=CỔNG KHẢO SÁT CHẤT LƯỢNG ĐÀO TẠO").wait_for(state="visible", timeout=15000)
        page.get_by_role("button", name="Khảo sát Ẩn danh").wait_for(state="visible", timeout=10000)
        page.get_by_role("button", name="Định danh MSSV").wait_for(state="visible", timeout=10000)

        browser.close()

    assert not console_errors, f"Browser console errors detected: {console_errors}"
    assert not page_errors, f"Uncaught page errors detected: {page_errors}"
    assert not bad_responses, f"HTTP >= 400 responses detected: {bad_responses}"
    print("[E2E] All 4 Playwright E2E flows passed with 0 console/page/HTTP errors!")


def main() -> int:
    port = int(BASE_URL.rsplit(":", 1)[-1]) if ":" in BASE_URL else 3102
    started_proc = None

    try:
        if not is_server_ready(BASE_URL):
            if os.environ.get("E2E_AUTO_START", "1") == "0":
                raise RuntimeError(f"Server is not running at {BASE_URL} and E2E_AUTO_START=0")
            print(f"[E2E] Starting production server on port {port}...")
            cmd = (
                ["cmd", "/c", "npx", "next", "start", "-p", str(port)]
                if os.name == "nt"
                else ["npx", "next", "start", "-p", str(port)]
            )
            started_proc = subprocess.Popen(
                cmd,
                cwd=str(REPO_ROOT),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            wait_for_server(BASE_URL, timeout_s=35.0)

        run_e2e_checks(BASE_URL)
        return 0
    finally:
        if started_proc is not None:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(started_proc.pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
            else:
                started_proc.terminate()
                started_proc.wait(timeout=5)


if __name__ == "__main__":
    sys.exit(main())
