# Giáo án riêng theo VĐV trong từng giai đoạn

**Ngày:** 2026-07-31  
**Trạng thái:** đã duyệt triển khai  
**Phạm vi:** tab `Kế hoạch` trong từng năm

## Mục tiêu

Thay danh sách giáo án dùng chung trong mỗi giai đoạn bằng danh sách VĐV thuộc nhóm của cột. Mỗi VĐV có quy trình giáo án riêng trong từng giai đoạn, được gán nhiều giáo án và có thể dùng cùng giáo án với VĐV khác.

## Quyết định

- Thành viên lấy động từ toàn bộ VĐV `active` có `skill_group` khớp cột.
- Không snapshot thành viên vào giai đoạn.
- VĐV mới trong nhóm tự xuất hiện và chưa có giáo án.
- VĐV đổi nhóm hoặc inactive biến khỏi danh sách; liên kết cũ giữ trong DB.
- Nếu VĐV quay lại nhóm cũ, giáo án cũ xuất hiện lại.
- Mỗi VĐV được gán nhiều giáo án trong một giai đoạn.
- Một giáo án không lặp trong cùng VĐV/giai đoạn.
- Nhiều VĐV được phép dùng cùng giáo án.
- Giáo án phải thuộc cùng năm với giải/giai đoạn.
- Gán giáo án chung hiện có được chuyển thành liên kết riêng cho mọi VĐV active thuộc nhóm tại thời điểm migration.

## Mô hình dữ liệu

```sql
CREATE TABLE IF NOT EXISTS plan_stage_athlete_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(stage_id, athlete_id, plan_id)
);

CREATE INDEX IF NOT EXISTS idx_stage_athlete_plans_stage_athlete
  ON plan_stage_athlete_plans(stage_id, athlete_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_plans_plan
  ON plan_stage_athlete_plans(plan_id);
```

Không tạo bảng thành viên giai đoạn. Thành viên luôn được suy ra từ `athletes.status` và `athletes.skill_group`.

## Migration dữ liệu chung

Migration chạy cho Electron và browser mock sau khi DDL tạo bảng mới:

1. Đọc từng liên kết `plan_stage_plans` cùng `stage → competition → skill_group`.
2. Lấy mọi VĐV có `status = 'active'` và `skill_group` khớp.
3. `INSERT OR IGNORE` từng liên kết `stage_id, athlete_id, plan_id, sort_order` vào bảng mới.
4. Chỉ sau khi copy thành công trong transaction mới xóa dữ liệu khỏi `plan_stage_plans`.
5. Migration idempotent: lần chạy sau không tạo trùng và bảng cũ đã rỗng.

Bảng `plan_stage_plans` được giữ trong schema để tương thích DB cũ nhưng handler/UI mới không ghi hoặc đọc bảng này.

## API và validation

### Cây board

```ts
planBoard:tree(yearId: number): PlanBoardColumn[]
```

Mỗi stage trả:

```ts
{
  ...stage,
  athletes: Array<{
    id: number;
    full_name: string;
    athlete_code: string | null;
    avatar_path: string | null;
    plans: Array<{
      id: number;
      title: string;
      sort_order: number;
    }>;
  }>;
}
```

Handler chỉ trả VĐV `active` có nhóm khớp competition. Danh sách VĐV sắp theo `full_name COLLATE NOCASE`. Giáo án sắp theo `sort_order, id`.

### Gán giáo án

```ts
planStageAthletes:setPlans(
  stageId: number,
  athleteId: number,
  planIds: number[],
): PlanBoardPlanRef[]
```

Handler thay toàn bộ danh sách giáo án của một VĐV trong một giai đoạn bằng transaction.

Validation:

- Giai đoạn tồn tại.
- VĐV tồn tại, `status = 'active'`.
- Nhóm hiện tại của VĐV khớp `competition.skill_group`.
- Mọi giáo án tồn tại và cùng `year_id` với competition.
- ID trùng trong payload được loại bỏ.
- ID giáo án không tồn tại bị từ chối, không bỏ qua âm thầm.
- Validation hoàn tất trước khi xóa liên kết hiện tại để tránh mất dữ liệu.

## UI

Trong mỗi card giai đoạn:

- Header giai đoạn giữ nút sửa/xóa hiện tại.
- Phần thân đổi từ `Giáo án` chung thành `Vận động viên (<số lượng>)`.
- Mỗi VĐV là một dòng/card con gồm tên, mã VĐV nếu có, số giáo án và danh sách chip giáo án.
- Chip giáo án mở modal chi tiết hiện có.
- Nút `x` trên chip gỡ giáo án khỏi riêng VĐV đó.
- Nút `Gán giáo án` trên từng VĐV mở modal multi-select.
- Modal ghi rõ tên VĐV và giai đoạn, hỗ trợ lọc tag/tên như modal hiện tại.
- VĐV chưa có giáo án hiển thị `Chưa gán giáo án`.
- Giai đoạn không có VĐV active hiển thị `Chưa có VĐV active trong nhóm`.

Không có thao tác gán hàng loạt hoặc giáo án chung.

## Luồng dữ liệu

1. Mở board theo năm.
2. Handler tải competition/stage trong năm, VĐV active theo nhóm và liên kết riêng.
3. Người dùng mở modal từ dòng VĐV.
4. UI gửi toàn bộ `planIds` đã chọn cho đúng `stageId + athleteId`.
5. Handler validate rồi replace transaction.
6. UI invalidate `planBoard` và render dữ liệu mới.

## Xử lý lỗi

- Sai nhóm: `VĐV không thuộc nhóm của giai đoạn`.
- Inactive: `VĐV không còn hoạt động`.
- Khác năm: `Giáo án và giai đoạn phải cùng năm`.
- Thiếu giáo án: `Không tìm thấy giáo án`.
- Thiếu stage/VĐV: thông báo đúng đối tượng.
- Mutation lỗi giữ modal mở và giữ lựa chọn để người dùng sửa/thử lại.

## Kiểm thử

Runnable data check xác nhận:

1. Migration chuyển gán chung cho mọi VĐV active đúng nhóm.
2. VĐV nhóm khác và inactive không nhận migration.
3. Tree chỉ trả VĐV active đúng nhóm.
4. Hai VĐV dùng cùng giáo án thành công.
5. Một VĐV có nhiều giáo án, payload trùng không tạo hàng trùng.
6. Gán VĐV sai nhóm, inactive hoặc giáo án khác năm bị từ chối mà không mất gán cũ.
7. VĐV đổi nhóm biến khỏi tree nhưng liên kết DB còn; đổi lại thì xuất hiện.
8. Xóa stage, VĐV hoặc giáo án cascade đúng liên kết.

Kiểm tra UI:

- Mỗi stage hiển thị các VĐV đúng cột.
- Gán/gỡ giáo án độc lập giữa hai VĐV.
- Modal lọc và multi-select giữ hành vi hiện có.
- Reload Electron/browser mock giữ dữ liệu.

## Ngoài phạm vi

- Snapshot thành viên theo giai đoạn.
- Gán giáo án hàng loạt.
- Giáo án chung cộng giáo án riêng.
- Sao chép giáo trình giữa VĐV.
- Theo dõi tiến độ hoàn thành giáo án.
- Ghi chú riêng trên liên kết VĐV–giáo án.
