# Athlete Stage Calendar Design

## Goal

Bổ sung thời gian cho giai đoạn và calendar cá nhân gần toàn màn hình, cho phép xếp giáo án và kế hoạch đạn vào khoảng ngày của từng vận động viên.

## Scope

- Giai đoạn có ngày bắt đầu, ngày kết thúc và số tuần tự tính.
- Plan Board tiếp tục hiển thị VĐV ngắn gọn: tên và số giáo án.
- Nhấn VĐV mở modal calendar gần toàn màn hình.
- Sidebar bên trái chứa toàn bộ giáo án cùng năm và kế hoạch đạn cá nhân.
- Giáo án và kế hoạch đạn được kéo vào ngày, di chuyển, kéo cạnh trái/phải để đổi khoảng áp dụng.
- Không thay đổi tồn kho khi lập kế hoạch đạn.

## Stage Dates

Mở rộng `plan_stages`:

```sql
start_date TEXT
end_date TEXT
```

Giai đoạn mới bắt buộc có đủ hai ngày. Giai đoạn cũ được migration với hai giá trị `NULL` và không mở được calendar cho tới khi người dùng bổ sung ngày.

Backend áp dụng các quy tắc:

- Ngày dùng định dạng ISO `YYYY-MM-DD` và phải hợp lệ.
- `start_date <= end_date`.
- Cả hai ngày phải thuộc năm của `plan_competitions.year_id`.
- Hai giai đoạn thuộc cùng `competition_id` không được giao ngày, kể cả biên.
- Khi thu hẹp giai đoạn, mọi lịch giáo án và đạn hiện có phải còn nằm trọn trong phạm vi mới; nếu không, chặn lưu.

Số ngày tính cả ngày đầu và cuối. Số tuần hiển thị:

```text
ceil(inclusiveDayCount / 7)
```

Lưới bắt đầu đúng `start_date`, mỗi hàng gồm bảy ngày liên tiếp. Hàng cuối có thể ít hơn bảy ngày.

## Athlete Lesson Schedule

Mở rộng `plan_stage_athlete_plans`:

```sql
start_date TEXT
end_date TEXT
```

Ràng buộc `UNIQUE(stage_id, athlete_id, plan_id)` giữ nguyên. Vì vậy cùng một giáo án chỉ có một khoảng áp dụng cho cùng VĐV trong cùng giai đoạn. Nhiều giáo án khác nhau được phép chồng ngày.

Khi bổ sung ngày cho giai đoạn cũ, các liên kết giáo án cũ chưa có ngày nhận toàn bộ khoảng `start_date`–`end_date` của giai đoạn trong cùng transaction.

Nguồn giáo án trong sidebar là toàn bộ `training_plans` cùng năm. Thả giáo án vào ô ngày mở form xác nhận:

- Ngày bắt đầu lấy từ ô thả.
- Người dùng nhập số ngày áp dụng.
- Hệ thống tính ngày kết thúc và chặn vượt phạm vi giai đoạn.

Nhấn thanh đã xếp lịch mở form chỉnh sửa khoảng, xem chi tiết giáo án và xóa liên kết.

## Athlete Ammo Schedule

Thêm bảng:

```sql
CREATE TABLE plan_stage_athlete_ammo_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
```

`resource_id` phải trỏ tới resource có `resource_type = 'ammo'`. Cùng loại đạn có thể xuất hiện nhiều lần ở các khoảng khác nhau. Các kế hoạch đạn được phép chồng ngày.

`quantity` là tổng số viên cho toàn khoảng. Ví dụ 30 viên kéo qua 5 ngày vẫn là tổng 30 viên, không phải 150 viên. Đây chỉ là kế hoạch; không trừ hoặc giữ trước tồn kho.

Tạo kế hoạch đạn từ sidebar gồm loại đạn, tổng số lượng và ghi chú. Sau đó kéo mục vào ngày, nhập số ngày áp dụng. Nhấn thanh mở form sửa loại đạn, số lượng, khoảng, ghi chú hoặc xóa.

## Calendar UI

Plan Board giữ danh sách VĐV gọn:

```text
Nguyễn Văn An · 1 giáo án
```

Nhấn cả hàng VĐV mở modal gần toàn màn hình. Modal dùng bố cục đã chọn:

- Header: tên VĐV, tên giai đoạn, phạm vi ngày, số tuần, nút đóng.
- Sidebar trái: tìm kiếm giáo án cùng năm, danh sách giáo án kéo được, nút tạo và danh sách kế hoạch đạn.
- Nội dung phải: lưới toàn giai đoạn, bảy cột mỗi hàng, bắt đầu từ ngày bắt đầu giai đoạn.
- Giáo án màu xanh; kế hoạch đạn màu cam.
- Mục chồng ngày xếp nhiều lane để không che nhau.
- Thanh qua ranh giới hàng tuần được vẽ thành các đoạn nối tiếp nhưng vẫn là một bản ghi.

Tương tác thanh:

- Kéo thân để dời toàn khoảng, giữ nguyên số ngày.
- Kéo cạnh trái hoặc phải để đổi đầu hoặc cuối.
- Mọi thao tác bị giới hạn trong phạm vi giai đoạn.
- Thay đổi chỉ persist sau khi backend validation thành công; lỗi trả thanh về vị trí cũ và hiển thị thông báo.

Không thêm dependency kéo thả. Dùng CSS Grid, HTML drag events cho nguồn sidebar và Pointer Events cho di chuyển/resize thanh.

## API Handlers

Mở rộng:

```text
planStages:create
planStages:update
planBoard:tree
```

Thêm handlers nhỏ, tách theo nghiệp vụ:

```text
planStageAthletePlans:create
planStageAthletePlans:updateRange
planStageAthletePlans:delete
planStageAthleteAmmo:list
planStageAthleteAmmo:create
planStageAthleteAmmo:update
planStageAthleteAmmo:delete
resources:listAmmo
```

Mọi mutation xác minh stage, athlete, trạng thái active, skill group, năm, resource type và phạm vi ngày. Validation chạy trước mutation để tránh mất dữ liệu.

`planBoard:tree` trả ngày giai đoạn và số đếm giáo án. Chi tiết calendar được tải khi mở modal, tránh làm nặng toàn board.

## Migration and Runtime Parity

- Cập nhật `src/shared/ddl.ts` làm nguồn schema runtime.
- Electron migration thêm hai cột nullable và bảng ammo idempotently.
- Browser sql.js migration tương đương và persist DB sau migration.
- Cập nhật `src/main/db/schema.ts` cho các bảng bị tác động để giảm lệch Drizzle schema.
- Thêm mutation channels mới vào browser persistence allowlist nếu regex không bao phủ.

## Error Handling

Thông báo tiếng Việt, gồm:

- Ngày giai đoạn không hợp lệ hoặc ngoài năm.
- Giai đoạn bị trùng.
- Không thể thu hẹp do còn lịch ngoài phạm vi.
- Giáo án đã tồn tại cho VĐV trong giai đoạn.
- Khoảng áp dụng vượt giai đoạn.
- VĐV inactive hoặc sai nhóm.
- Resource không phải loại đạn.
- Số lượng đạn phải là số nguyên dương.

## Fast Verification

Do ưu tiên tốc độ, verification gồm:

1. `npm run typecheck`.
2. Một script Node data check cho:
   - tính tuần 1/7/8 ngày;
   - chặn stage trùng và ngoài năm;
   - migration link cũ thành toàn giai đoạn;
   - tạo/sửa/xóa lịch giáo án;
   - chặn giáo án trùng;
   - tạo nhiều kế hoạch cùng loại đạn;
   - quantity không nhân số ngày;
   - chặn thu hẹp stage khi có lịch ngoài phạm vi.
3. `git diff --check`.

Build đầy đủ và Electron smoke được hoãn theo yêu cầu ưu tiên tốc độ.