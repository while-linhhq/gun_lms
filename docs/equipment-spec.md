# Trang thiết bị — đặc tả nghiệp vụ

> Trạng thái: **Phase 1 đang triển khai** (súng + đạn). Các mục `TODO` là phát triển sau.

## Luồng 3 bước (súng + đạn)

```
① Kế hoạch buổi (Trang thiết bị buổi tập)
   - Súng: số khẩu
   - Đạn kế hoạch tổng (viên)
   - **Cấu hình / VĐV:** đạn thật + bắn khô (nhập 1 lần → đồng bộ cả đội)

② Điểm danh (Điểm danh & đánh giá)
   - Chỉ chọn có mặt / đi trễ / vắng
   - Vắng → đạn = 0 tự động
   - Lưu điểm danh → KHÔNG trừ kho

③ Chốt kho
   - Tổng đạn VĐV có mặt → trừ SKU đạn
```

**Không nhập đạn tay từng VĐV** — HLV cấu hình `/VĐV` một lần ở panel thiết bị; đổi điểm danh sẽ tự cập nhật.

**Trang thiết bị (kho):** khi thêm hàng — loại Súng → đơn vị tự **khẩu**; Bia → **tấm**; Đạn → **viên**.

## Quyết định đã chốt

| # | Nội dung |
|---|----------|
| Kho | **1 kho chung** — nhiều đội dùng; truy vết qua **buổi tập** (biết đội nào) |
| Chốt kho | HLV bấm **「Kết thúc buổi & chốt kho」** — không trừ khi chỉ lưu điểm danh |
| VĐV vắng | Không tính đạn |
| Bắn khô | Không trừ kho |
| Kế hoạch vs thực tế | Trừ theo **thực tế**; kế hoạch để so sánh / cảnh báo lệch (kế hoạch **nhập tay**) |
| Súng | **Mượn/trả ngay** khi chốt buổi; gán **cấp buổi + đội**, không gán từng VĐV |
| Súng ↔ đạn | HLV chọn loại đạn phù hợp khi **tạo súng** (checkbox); buổi tập chọn súng → chọn đạn nếu >1 loại |
| Sửa sau chốt | **Có** — hoàn tác giao dịch cũ + chốt lại; khi sửa điểm danh hiện **checklist thiết bị** |
| Thiếu tồn | **Cảnh báo chi tiết** (chưa chặn cứng — có thể bật sau) |
| Quyền | Chỉ HLV |
| Xóa buổi | Hoàn kho nếu đã chốt |

## Quên bấm 「Kết thúc buổi」

- Buổi ở trạng thái **「Chưa chốt kho」** — **không ảnh hưởng tồn**.
- HLV có thể sửa điểm danh / đạn bình thường.
- Khi bấm chốt **muộn**: trừ kho **theo số liệu hiện tại**; giao dịch ghi **thời điểm chốt** + ghi chú buổi.
- UI: badge **「Chưa chốt kho」** trên buổi tập / danh sách buổi (TODO: banner cảnh báo).

## Điểm danh lại sau khi đã chốt

1. HLV bấm **「Mở lại buổi」** → hoàn mọi giao dịch kho của buổi.
2. Sửa điểm danh / đạn.
3. Bấm **「Chốt lại kho」** → modal **checklist thiết bị** (danh sách đội đã dùng, checkbox + số lượng).
4. Hệ thống trừ lại theo xác nhận + tổng đạn VĐV có mặt.

## Súng nhiều loại đạn

- **1 loại đạn** → app **khóa** tự chọn.
- **>1 loại** → HLV **chọn 1 loại đạn cho buổi** (dropdown); mọi `live_ammo` VĐV cộng vào SKU đó.
- TODO (1-n linh hoạt): cho phép **phân bổ đạn theo VĐV / theo dòng** nếu cần.

## Bia giấy (TODO — Phase sau)

- Dùng chung; HLV **cấu hình số lượng cho buổi** → trừ tự động khi chốt (chưa code).

## Thi đấu vs tập (TODO)

- Quy tắc xuất khác nhau — chưa làm.

## Buổi nhiều loại súng (TODO — ghi chú)

- Cho phép flex nhiều súng / nhiều loại đạn trong cùng buổi — UI hiện hỗ trợ nhiều dòng thiết bị.

## Mô hình dữ liệu

```
resources (kho chung, team_id = NULL)
  ├── compatible_ammo_ids JSON  (súng → danh sách id đạn)
  └── current_qty (đạn tiêu hao; súng = tổng khẩu)

session_equipment (kế hoạch + thực tế buổi)
  ├── line_kind: gun | ammo | target
  ├── qty_planned / qty_actual
  └── ammo_resource_id (súng buổi này dùng đạn nào)

sessions.inventory_finalized_at  (NULL = chưa chốt)

resource_transactions  (in | out | adjust, session_id)
```

## Phase triển khai

1. **Đã làm:** schema, chốt/mở buổi, súng–đạn, checklist, cảnh báo tồn, kho UI, **sổ cái đối chiếu**.
2. **Sau:** bia, báo cáo kiểm kê tổng hợp, thi đấu, súng theo seri, 1-n đạn linh hoạt.

## Sổ cái & đối chiếu (đã chốt)

### C — Tồn khởi tạo khi thêm SKU (ví dụ)

HLV thêm hàng **「Đạn 5 mm」**, nhập **tồn ban đầu = 5.000 viên**:

| Hành động | Kết quả |
|-----------|---------|
| Lưu SKU | Kho hiển thị **5.000 viên** |
| Sổ cái | Dòng 1: **「Tồn khởi tạo」** +5.000 (điểm xuất phát để đối chiếu) |

Sau đó chốt buổi trừ 320 viên → sổ cái thấy: Khởi tạo → Chốt buổi (Đội A, 2026-03-01, Buổi X) → tồn còn 4.680.

> Dòng khởi tạo **không cộng tồn thêm lần nữa** — tồn đã set khi tạo SKU; sổ chỉ ghi lại để audit.

### A — Mở lại buổi: giữ lịch sử

- **Không xóa** giao dịch cũ.
- Thêm dòng **「Hoàn tác」** (đạn) / **「Trả súng」** (súng) khi mở lại buổi.
- Chốt lại → dòng mới. Toàn bộ chuỗi còn trong sổ cái.

### B — Súng khi chốt buổi

- Ghi **「Mượn súng」** vào sổ (đội · ngày · buổi).
- **Không trừ** `current_qty` súng trong kho (mượn theo buổi, không tiêu hao).

### UI

- **Trang thiết bị** → bấm SKU hoặc **「Lịch sử」** → bảng: thời gian, loại, số lượng, tồn sau, **đội, ngày tập, buổi tập** (link buổi).
