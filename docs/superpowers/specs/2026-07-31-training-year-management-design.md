# Quản lý giáo án và kế hoạch theo năm

**Ngày:** 2026-07-31  
**Trạng thái:** chờ duyệt triển khai  
**Phạm vi:** mục `Giáo án & Kế hoạch`

## Mục tiêu

Thêm một lớp `Năm` trước màn hình `Giáo án & Kế hoạch` hiện tại. Người dùng tạo hoặc chọn năm, sau đó quản lý độc lập ba tab trong năm đó:

- Kế hoạch
- Thư viện giáo án
- Kế hoạch đạn

Mỗi giáo án thuộc đúng một năm. Người dùng có thể sao chép giáo án, gồm cả file đính kèm, sang năm khác.

## Quyết định

- Danh sách năm dùng chung toàn hệ thống, không chia theo đội.
- Năm được tạo thủ công bằng số nguyên bốn chữ số trong khoảng `1900–9999`.
- Dữ liệu hiện có được gán vào năm `2026`.
- Mỗi giáo án thuộc đúng một năm.
- Sao chép giáo án tạo bản sao độc lập, gồm nội dung và file đính kèm.
- Sao chép không mang theo vị trí gán trong `Giải → Giai đoạn`.
- Không cho xóa năm khi năm còn dữ liệu kế hoạch hoặc giáo án.
- Kế hoạch đạn mặc định dùng cả năm đã chọn và chỉ cho lọc hẹp hơn trong năm.

## Mô hình dữ liệu

### Bảng `training_years`

```sql
CREATE TABLE training_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (year BETWEEN 1900 AND 9999)
);
```

### Cột liên kết

- `training_plans.year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT`
- `plan_competitions.year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT`
- `plans_period.year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT`

`plan_stages` không cần `year_id` vì đã thuộc `plan_competitions`. `plan_stage_plans` không cần `year_id`; handler phải bảo đảm giáo án và giai đoạn cùng năm.

`Kế hoạch đạn` không lưu `year_id`. Phạm vi năm được suy ra từ `sessions.session_date`.

### Index

```sql
CREATE INDEX idx_training_plans_year ON training_plans(year_id, id);
CREATE INDEX idx_plan_comp_year_skill ON plan_competitions(year_id, skill_group, sort_order, id);
CREATE INDEX idx_plans_period_year ON plans_period(year_id, id);
```

## Migration

Migration chạy cho Electron và browser mock:

1. Tạo bảng `training_years`.
2. Tạo năm `2026` nếu chưa tồn tại.
3. Thêm `year_id` vào `training_plans`, `plan_competitions`, `plans_period` nếu thiếu.
4. Gán mọi bản ghi cũ có `year_id IS NULL` vào năm `2026`.
5. Mọi handler tạo mới bắt buộc nhận `year_id` hợp lệ, nên dữ liệu mới không thể thiếu năm.

SQLite không thêm được cột `NOT NULL REFERENCES` an toàn cho bảng cũ bằng migration đơn giản. Cột migration cho phép null ở mức schema, còn handler và backfill duy trì invariant cho dữ liệu ứng dụng.

## Route và điều hướng

- `/plans`: danh sách năm.
- `/plans/year/:yearId`: màn hình ba tab hiện tại trong năm đã chọn.
- `/plans/library/create?yearId=:yearId`: tạo giáo án trong năm.
- `/plans/library/:id?yearId=:yearId`: sửa giáo án.
- `/plans/period/create?yearId=:yearId`: tạo kế hoạch kỳ cũ trong năm.
- `/plans/period/:id?yearId=:yearId`: sửa kế hoạch kỳ cũ.

Khi sửa, năm thật lấy từ bản ghi DB. Query string chỉ giữ ngữ cảnh quay lại. Nếu `yearId` không tồn tại, hiển thị trạng thái không tìm thấy và cho quay lại `/plans`.

Sau khi lưu hoặc hủy form, quay lại `/plans/year/:yearId` tương ứng.

## Trang danh sách năm

Trang `/plans` gồm:

- Tiêu đề `Giáo án & Kế hoạch`.
- Nút `Thêm năm`.
- Card năm sắp xếp giảm dần.
- Mỗi card hiển thị số giáo án và số giải trong kế hoạch.
- Nút `Mở năm`.
- Nút `Xóa năm`.

Modal `Thêm năm`:

- Nhập số năm bốn chữ số.
- Chặn ngoài khoảng `1900–9999`.
- Chặn năm trùng.
- Tạo xong mở năm mới.

Xóa năm:

- Handler kiểm tra lại dữ liệu, không chỉ dựa vào trạng thái nút UI.
- Chặn nếu còn `training_plans`, `plan_competitions` hoặc `plans_period`.
- Thông báo số lượng dữ liệu cần xử lý trước.
- Năm trống được xóa sau xác nhận.
- Buổi tập và dữ liệu đạn không bị xóa, không chặn xóa năm.

## Trang chi tiết năm

Header hiển thị:

- `Giáo án & Kế hoạch`.
- Nhãn `Năm <year>`.
- Nút `Quay lại danh sách năm`.
- Ba tab `Kế hoạch`, `Thư viện giáo án`, `Kế hoạch đạn`.

Tab đang chọn chỉ cần state cục bộ như hiện tại. Mọi query kế hoạch và giáo án truyền `year_id`.

### Tab Kế hoạch

- `planBoard:tree(yearId)` chỉ trả `plan_competitions` thuộc năm.
- Tạo giải bắt buộc `year_id` hiện tại.
- Tạo, sửa, xóa giai đoạn hoạt động như hiện tại.
- Modal gán giáo án chỉ hiển thị giáo án cùng năm.
- Handler `planStages:setPlans` từ chối giáo án khác năm.

### Tab Thư viện giáo án

- `trainingPlans:list({ year_id: yearId })` chỉ trả giáo án thuộc năm.
- Tạo giáo án tự gắn năm hiện tại.
- Card có nút `Copy sang năm`.
- Màn hình sửa có nút `Copy sang năm`.

### Tab Kế hoạch đạn

- Khi mở năm `Y`, khoảng mặc định là `Y-01-01` đến `Y-12-31`.
- Input ngày có `min=Y-01-01`, `max=Y-12-31`.
- Nút xóa lọc trả về toàn bộ năm, không trả về khoảng rỗng.
- Handler vẫn nhận `from` và `to`; UI luôn gửi khoảng nằm trong năm.
- Handler kiểm tra `from <= to` và hai ngày thuộc năm được truyền, tránh gọi sai từ IPC.

## Sao chép giáo án

### UI

Nút `Copy sang năm` xuất hiện:

- Trên card trong thư viện.
- Trong màn hình chỉnh sửa giáo án.

Modal hiển thị danh sách năm đích, loại năm nguồn. Người dùng chọn một năm và bấm `Sao chép`.

Sau khi thành công, điều hướng tới bản sao trong năm đích.

### API

```ts
trainingPlans:copyToYear(planId: number, targetYearId: number)
```

Handler chạy transaction:

1. Xác thực giáo án nguồn và năm đích.
2. Từ chối nếu năm đích trùng năm nguồn.
3. Tạo `training_plans` mới với `year_id` đích và cùng `team_id`, `title`, `content`, `discipline_id`, `tags`.
4. Copy từng hàng `training_plan_files`.
5. Copy blob sang `training_plan_file_blobs` với `storage_key` mới cho từng file.
6. Không tạo hàng `plan_stage_plans`.
7. Trả bản ghi giáo án mới.

Bản sao độc lập hoàn toàn. Sửa hoặc xóa file ở một giáo án không ảnh hưởng giáo án còn lại.

## API năm

- `trainingYears:listWithStats()`
- `trainingYears:get(id)`
- `trainingYears:create({ year })`
- `trainingYears:delete(id)`

`listWithStats` trả:

```ts
{
  id: number;
  year: number;
  plan_count: number;
  competition_count: number;
  period_count: number;
}
```

Danh sách sắp xếp `year DESC`.

## Xử lý lỗi

- Năm không hợp lệ: `Năm phải gồm 4 chữ số`.
- Năm trùng: `Năm "<year>" đã tồn tại`.
- Năm không tồn tại: `Không tìm thấy năm`.
- Xóa năm còn dữ liệu: thông báo số giáo án, giải và kế hoạch kỳ còn lại.
- Gán giáo án khác năm: `Giáo án và giai đoạn phải cùng năm`.
- Copy sang cùng năm: `Hãy chọn năm khác năm hiện tại`.
- Copy file thất bại: rollback toàn bộ bản sao, không để giáo án hoặc blob dở dang.
- Khoảng ngày đạn sai: `Khoảng ngày phải nằm trong năm đã chọn`.

## Kiểm thử

### Data layer

Một runnable check dùng DB tạm kiểm tra:

1. Migration tạo năm `2026` và backfill dữ liệu cũ.
2. Tạo năm hợp lệ thành công; năm trùng và ngoài khoảng bị chặn.
3. Query giáo án và board không rò dữ liệu giữa hai năm.
4. Không gán được giáo án khác năm vào giai đoạn.
5. Copy giáo án tạo bản ghi và blob độc lập, không copy `plan_stage_plans`.
6. Xóa năm có dữ liệu bị chặn; xóa năm trống thành công.
7. Kế hoạch đạn từ chối khoảng ngoài năm.

### Kiểm tra ứng dụng

- Mở `/plans`, tạo năm, mở năm.
- Tạo giáo án, gán vào giai đoạn, đổi năm và xác nhận không xuất hiện.
- Copy giáo án có file sang năm khác, mở và đọc file bản sao.
- Xóa file bản sao, xác nhận file nguồn còn nguyên.
- Kế hoạch đạn mặc định đúng ngày đầu/cuối năm và không chọn được ngày ngoài năm.
- Reload Electron và browser mock, dữ liệu năm vẫn còn.

## Ngoài phạm vi

- Copy cả cấu trúc `Giải → Giai đoạn`.
- Di chuyển giáo án giữa các năm.
- Chọn nhiều giáo án để copy hàng loạt.
- Năm theo từng đội.
- Tự tạo năm mới theo lịch hệ thống.
- Đổi số của một năm đã tạo.
