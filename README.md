# Gun LMS — Phần mềm quản lý huấn luyện bắn súng (offline desktop)

Ứng dụng desktop offline cho **một huấn luyện viên** tự quản lý lớp/đội bắn súng thể thao:
quản lý VĐV (hồ sơ thành tích + tâm lý + y sinh), nội dung bắn tự tạo, buổi tập (điểm/đạn/
chuyên cần/lỗi + ảnh xác nhận), kế hoạch, lịch (tập/thi đấu/giáo án), tài nguyên (đạn/súng),
biểu đồ tiến bộ + cảnh báo sa sút, dashboard, nhật ký HLV.

Stack: Electron 33 + React 18 + TypeScript + Tailwind v4 + SQLite (better-sqlite3) + Drizzle.
Dữ liệu lưu offline trong máy người dùng (không cần internet, không cần server).

---

## Dữ liệu lưu ở đâu

- DB SQLite: `%APPDATA%\GunLMS\gun_lms.db` (Windows) — tự tạo + tự seed dữ liệu mẫu lần chạy đầu.
- Ảnh: `%APPDATA%\GunLMS\media\{avatars,sessions\<ngày>,documents}\` — DB chỉ lưu đường dẫn.
- macOS: `~/Library/Application Support/GunLMS/` chứa database, license và thư mục media.

---

## Chạy thử (dev)

```bash
pnpm install
pnpm run dev
```

## Đóng gói ra file cài đặt

### Windows (.exe) — BẮT BUỘC build trên máy Windows

better-sqlite3 là native module: file `.node` phải được biên dịch đúng nền tảng.
Build `.exe` từ Linux/macOS sẽ tạo app **crash trên Windows** (sai ABI). Vì vậy:

1. Copy toàn bộ thư mục dự án sang một máy **Windows** (đã cài Node.js 22+ và pnpm).
2. Double-click `build-windows.bat` (hoặc chạy trong terminal).
3. File cài đặt xuất ra: `release\GunLMS-Setup-1.0.0.exe` — gửi file này cho người dùng.

Người dùng chỉ cần chạy `GunLMS-Setup-1.0.0.exe`, cài xong có shortcut ngoài desktop.

### Linux (AppImage) — build trực tiếp trên Linux

```bash
pnpm run pack:linux
# => release/GunLMS-1.0.0.AppImage  (chạy: chmod +x rồi double-click)
```

### macOS (.dmg) — BẮT BUỘC build trên macOS

GunLMS phát hành riêng cho hai kiến trúc vì `better-sqlite3` là native module:

```bash
pnpm install --frozen-lockfile
pnpm run check:macos
pnpm run typecheck
pnpm run pack:mac:arm64 # Apple Silicon
pnpm run pack:mac:x64   # Intel
```

Artifact tương ứng:

```text
release/GunLMS-1.0.0-arm64.dmg
release/GunLMS-1.0.0-x64.dmg
```

Build thủ công không có certificate chỉ dùng để kiểm tra nội bộ. Bản phân phối cho người dùng phải được ký bằng Developer ID Application và notarize.

---

## Kiểm thử đã chạy

- `pnpm run typecheck` — pass.
- `pnpm run build` — pass (main + preload + renderer, 2571 modules).
- Smoke test headless (xvfb) — app boot sạch, DB tự tạo 17 bảng + auto-seed
  (6 VĐV, 4 nội dung bắn, 12 buổi tập, 72 bản ghi kết quả, 3 tài nguyên).
- `pnpm run pack:linux` — tạo AppImage 113MB thành công.
