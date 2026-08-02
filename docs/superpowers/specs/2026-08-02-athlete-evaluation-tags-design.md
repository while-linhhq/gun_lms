# Thiết kế tag đánh giá vận động viên

## Mục tiêu

Cho phép huấn luyện viên gắn thông tin ngắn, có màu vào từng lần chấm thi tuyển và từng nhận xét huấn luyện, ví dụ `Lập kỷ lục`, `Phong độ tốt`, `Cần cải thiện cò súng`.

Tag phải:

- thuộc riêng từng vận động viên;
- giữ được nguồn và lịch sử phát sinh;
- được tổng hợp và quản lý trên hồ sơ vận động viên;
- nhập nhanh bằng cụm nhiều từ;
- dùng màu nổi bật, dễ phân biệt;
- không làm mất điểm hoặc nhận xét khi lưu lỗi.

## Phạm vi

Trong phạm vi:

- Tag trên lần chấm thi tuyển.
- Tag trên bản ghi đánh giá huấn luyện.
- Danh mục tag riêng cho từng vận động viên.
- Gợi ý tag đã dùng của đúng vận động viên.
- Tạo, đổi tên, đổi màu và ẩn tag.
- Tổng hợp tag từ toàn bộ lịch sử trên hồ sơ vận động viên.
- Lọc lịch sử hồ sơ theo tag.
- Đồng bộ hành vi giữa Electron và browser mock.

Ngoài phạm vi:

- Tag dùng chung toàn hệ thống.
- Màu tùy ý ngoài bảng màu cố định.
- Gộp hai tag.
- Xóa vật lý tag khỏi lịch sử.
- Báo cáo thống kê tag nâng cao.
- AI tự tạo hoặc gợi ý tag.
- Phân quyền quản lý tag theo tài khoản HLV.

## Thuật ngữ và quy tắc tên

- **Danh mục tag**: các tag thuộc một vận động viên.
- **Liên kết tag**: quan hệ giữa tag và một lần đánh giá.
- **Tag đang hoạt động**: tag có thể được gợi ý, gắn mới và xuất hiện trong tổng hợp hồ sơ.
- **Tag đã ẩn**: tag không được gợi ý hoặc gắn mới, nhưng vẫn xuất hiện tại đánh giá lịch sử đã dùng tag đó.

Tên tag được chuẩn hóa bằng một helper thuần dùng chung cho renderer và backend:

1. Unicode normalize về NFC;
2. trim mọi khoảng trắng Unicode ở đầu và cuối;
3. gộp chuỗi khoảng trắng Unicode liên tiếp thành một dấu cách ASCII;
4. giữ kết quả trên làm `name` hiển thị;
5. tạo `normalized_name` bằng `name.toLocaleLowerCase('vi-VN')`;
6. kiểm tra trùng theo `(athlete_id, normalized_name)`.

Tên hiển thị dài từ 1 đến 40 Unicode code point sau chuẩn hóa; renderer và backend đếm bằng `Array.from(name).length`. SQLite `length(name)` kiểm tra cùng đơn vị sau NFC. Hai tên chỉ khác hoa/thường, dạng Unicode tương đương hoặc số lượng khoảng trắng được xem là cùng một tag.

## Mô hình dữ liệu

Dùng ba bảng chuẩn hóa. Không dùng JSON và không dùng quan hệ đa hình vì cần foreign key chắc chắn, đổi tên/màu toàn lịch sử và truy vấn tổng hợp rõ ràng.

### `athlete_tags`

```sql
CREATE TABLE IF NOT EXISTS athlete_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  color TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (athlete_id, normalized_name),
  -- Backend enforces Unicode code-point length; SQLite CHECK guards empty/oversized ASCII values.
  CHECK (length(name) BETWEEN 1 AND 40),
  CHECK (color IN (
    'red', 'orange', 'yellow', 'green',
    'blue', 'purple', 'pink', 'teal'
  )),
  CHECK (is_active IN (0, 1))
);
```

`color` phải thuộc tám token màu được backend cho phép. SQLite không dùng mã màu tùy ý.

### `selection_participant_tags`

```sql
CREATE TABLE IF NOT EXISTS selection_participant_tags (
  participant_id INTEGER NOT NULL
    REFERENCES selection_exam_participants(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL
    REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (participant_id, tag_id)
);
```

### `session_record_tags`

```sql
CREATE TABLE IF NOT EXISTS session_record_tags (
  session_record_id INTEGER NOT NULL
    REFERENCES session_records(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL
    REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (session_record_id, tag_id)
);
```

Tạo index cho `athlete_tags.athlete_id`, `selection_participant_tags.tag_id` và `session_record_tags.tag_id` để phục vụ gợi ý và tổng hợp.

Migration nằm trong `src/shared/ddl.ts`, chạy idempotent cho Electron và browser sql.js. Dữ liệu cũ không có tag tiếp tục hoạt động.

## Bất biến dữ liệu

Backend áp dụng các quy tắc sau trong mọi mutation:

- Tag chỉ được gắn vào đánh giá của đúng `athlete_id` sở hữu tag.
- Chỉ tag đang hoạt động được gắn mới.
- Một đánh giá có tối đa 10 tag riêng biệt.
- Cùng tag không được gắn hai lần vào một đánh giá.
- Đổi tên hoặc màu cập nhật bản ghi `athlete_tags`; mọi nơi trong lịch sử hiển thị giá trị mới qua cùng `tag_id`.
- Ẩn tag chỉ đặt `is_active = 0`; không xóa liên kết lịch sử.
- Nhập lại tên tag đã ẩn không tạo dòng trùng. UI yêu cầu chọn màu, rồi backend kích hoạt lại dòng cũ, cập nhật màu và `updated_at`.
- Xóa lần đánh giá tự xóa liên kết tag qua foreign key.
- Xóa vận động viên xóa danh mục và liên kết của vận động viên đó theo cascade hiện có.

Kiểm tra quyền sở hữu tag phải nằm ở backend, không dựa vào danh sách renderer gửi lên.

## Bảng màu

Bảng màu cố định gồm tám token:

```ts
type AthleteTagColor =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'teal';
```

Mỗi token ánh xạ sang cặp nền nhạt và chữ đậm có độ tương phản dễ đọc. Renderer không lưu class Tailwind hoặc mã hex trong DB. Không cho nhập mã màu tùy ý.

## Component nhập tag

Tạo component dùng chung `AthleteTagInput` cho thi tuyển và huấn luyện.

### Hiển thị

- Tag đã chọn hiển thị dạng pill bo tròn, nền và chữ theo token màu.
- Mỗi pill có nút bỏ tag với nhãn truy cập được, ví dụ `Bỏ tag Phong độ tốt`.
- Ô nhập có label, trạng thái lỗi và mô tả bàn phím.
- Danh sách gợi ý dùng combobox/listbox semantics, hỗ trợ bàn phím và chuột.

### Hành vi bàn phím

Yêu cầu cuối cùng dùng `Enter`, không dùng Space làm dấu phân cách:

- Space là ký tự bình thường để nhập tag nhiều từ.
- Dấu phẩy là ký tự bình thường, không tạo tag.
- `Enter` trên một gợi ý chọn tag đó.
- `Enter` khi không có tên trùng mở popover chọn màu cho tag mới.
- `Escape` đóng danh sách hoặc popover; focus quay lại ô nhập.
- Backspace khi ô nhập rỗng không tự xóa tag; HLV dùng nút bỏ rõ ràng để tránh xóa nhầm.

### Gợi ý

Chỉ tải tag đang hoạt động của đúng vận động viên. Thứ tự:

1. tên khớp từ đầu;
2. tên chứa từ khóa;
3. ngày dùng gần nhất giảm dần;
4. `id` tăng dần làm khóa phụ ổn định.

Tag đã chọn không xuất hiện trong gợi ý. Khi không có từ khóa, hiển thị tag dùng gần đây. Tên trùng sau chuẩn hóa không mở luồng tạo mới mà chọn tag hiện có.

### Tạo tag và chọn màu

Chọn giao diện bảng màu dạng popover:

1. HLV nhập tên nhiều từ.
2. Nếu đang IME composition (`event.isComposing`), `Enter` không tạo tag.
3. Khi không composition, Enter trên item đang active chọn item đó. Enter với normalized exact match luôn chọn tag hiện có. Nếu không có active item và không có exact match, Enter mở popover.
4. Popover hiện tám màu.
5. HLV chọn màu bằng chuột hoặc bàn phím; Tab chuyển qua màu, Enter chọn màu.
6. Tag được tạo hoặc kích hoạt lại, rồi thêm vào draft đánh giá.

Nếu có nhiều gợi ý nhưng không có item active, Enter mở popover tạo tên hiện tại, không tự chọn item đầu tiên.

Không tạo tag chỉ bằng việc đóng popover. Trong thời gian mutation, khóa thao tác tạo trùng. Nếu tạo lỗi, giữ nguyên tên đang nhập và popover để thử lại.

### Giới hạn

- Tên: 1–40 ký tự sau chuẩn hóa.
- Mỗi đánh giá: tối đa 10 tag.
- Tag trùng trong draft bị bỏ qua với thông báo ngắn.
- UI validate sớm; backend vẫn validate đầy đủ.

## Tích hợp thi tuyển

Trong `SelectionExamDetailPage`, đặt tag dưới phần điểm và ghi chú của participant đang chấm.

`selectionExams:getDetail` trả tag đã gắn trên từng participant. Danh mục gợi ý tải qua handler tag riêng theo `athlete_id`, có thể cache bằng TanStack Query.

`selectionExamParticipants:update` nhận thêm:

```ts
{
  // các trường điểm, ghi chú và pass override hiện có
  tag_ids?: number[];
}
```

`tag_ids` là optional để các caller cũ không vô tình xóa tag. Mọi field hiện diện trong payload, gồm `attendance_status`, `note`, điểm, pass override và tag, phải được xử lý trong một transaction duy nhất. Không giữ nhánh update attendance/note hoặc `saveParticipantScore` bên ngoài transaction. Handler thực hiện:

1. validate toàn bộ payload hiện diện;
2. validate tối đa 10 `tag_ids`, số nguyên dương và không trùng;
3. đọc participant từ DB, xác minh quyền sở hữu của mọi tag theo `participant.athlete_id`;
4. lưu attendance, ghi chú, điểm và pass override;
5. thay liên kết tag nếu `tag_ids` có mặt;
6. tính lại xếp hạng nếu dữ liệu ảnh hưởng xếp hạng thay đổi;
7. commit toàn bộ hoặc rollback toàn bộ.

Tag lưu cùng nút lưu điểm hiện có. Lỗi giữ draft điểm, ghi chú và tag trên màn hình.

## Tích hợp huấn luyện

Trong `SessionEvaluation`, đặt tag dưới ô nhận xét HLV của từng `AthleteEvalCard`.

`sessionRecords:listBySession` trả tag đã gắn trên từng record. Danh mục gợi ý tải theo `athlete_id` qua cùng handler tag.

Thêm `sessionRecords:saveBatch` nhận danh sách payload hiện có mở rộng bằng `tag_ids?: number[]`. Dùng batch handler thay vì nhiều lần gọi `sessionRecords:save`, vì nút lưu hiện tại đại diện cho toàn bộ buổi đánh giá. Trong một transaction duy nhất, handler:

1. validate toàn bộ payload trước khi ghi;
2. khi payload có `id`, đọc record từ DB và từ chối nếu `session_id` hoặc `athlete_id` gửi lên lệch record; khi tạo mới, xác minh session và athlete tồn tại;
3. upsert từng `session_records` và lấy `session_record_id`;
4. xác minh quyền sở hữu, trạng thái, giới hạn và tính duy nhất của tag theo `athlete_id` tin cậy từ DB;
5. thay liên kết tag cho payload có `tag_ids`;
6. commit toàn bộ batch hoặc rollback toàn bộ batch.

Giữ `sessionRecords:save` cho caller cũ, nhưng triển khai qua cùng helper transaction theo từng record. `SessionEvaluation` chuyển sang `saveBatch`. Draft tag nằm cùng draft điểm và nhận xét. Nếu bất kỳ card nào lỗi, không card nào được commit; giao diện giữ mọi draft và báo rõ VĐV có lỗi.

## API quản lý tag

Thêm handlers:

```text
athleteTags:list
athleteTags:create
athleteTags:update
athleteTags:archive
athleteTags:summary
```

### `athleteTags:list`

Nhận `athlete_id` và tùy chọn `include_inactive`. Mặc định chỉ trả tag đang hoạt động, kèm `usage_count` và `last_used_at` để sắp gợi ý.

### `athleteTags:create`

Nhận:

```ts
{
  athlete_id: number;
  name: string;
  color: AthleteTagColor;
}
```

Create phải an toàn khi hai request trùng chạy gần nhau: normalize trước, chạy transaction với `INSERT ... ON CONFLICT DO NOTHING`, đọc lại row bằng `(athlete_id, normalized_name)`, rồi trả tag đang hoạt động hoặc kích hoạt lại tag đã ẩn. Kích hoạt lại cập nhật tên hiển thị, màu và `updated_at`. Không để lỗi `UNIQUE` rò ra cho request hợp lệ trùng tên.

### `athleteTags:update`

Nhận `tag_id`, `name`, `color`. Xác minh tag tồn tại, normalize tên, chặn trùng với tag khác của cùng VĐV, rồi cập nhật cả tên và màu. API cập nhật cả hai field để modal lưu một lần.

### `athleteTags:archive`

Nhận `tag_id`. Đặt `is_active = 0`, giữ mọi liên kết. Mutation idempotent khi tag đã ẩn.

### `athleteTags:summary`

Nhận `athlete_id` và tùy chọn `tag_id` để lọc lịch sử. Trả các tag đang hoạt động đã từng được dùng, gồm:

```ts
interface AthleteTagSummary {
  id: number;
  name: string;
  color: AthleteTagColor;
  usage_count: number;
  selection_usage_count: number;
  training_usage_count: number;
  last_used_at: string | null;
}
```

`usage_count` bằng tổng hai nguồn. Một tag gắn một lần thi và một lần huấn luyện được tính hai lần. `last_used_at` lấy ngày nghiệp vụ gần nhất giữa `selection_exams.exam_date` và `sessions.session_date`, không lấy `created_at` của liên kết. Sắp `last_used_at DESC, id ASC`.

Các mutation có hậu tố `create`, `update`, `archive` phải được browser persistence nhận diện. Thêm assertion vào check persistence hiện có; chỉ bổ sung allowlist nếu quy tắc tên channel chưa tự bao phủ.

## Hồ sơ vận động viên

Thêm mục **Tag đánh giá** vào `AthleteDetailPage`.

### Tổng hợp

Dùng toàn bộ lịch sử, chỉ hiện tag đang hoạt động và đã từng được dùng. Mỗi tag hiển thị:

- tên và màu;
- tổng số lần dùng;
- số lần trong thi tuyển;
- số lần trong huấn luyện;
- ngày dùng gần nhất.

Sắp tag dùng gần nhất trước. Trạng thái không dữ liệu hiển thị hướng dẫn ngắn, không hiện số 0 giả.

Click một tag đặt bộ lọc lịch sử theo `tag_id`. Cả danh sách lịch sử thi tuyển và huấn luyện chỉ hiện các mục có tag đó. Nút `Xóa bộ lọc` trả lại toàn bộ lịch sử. Bộ lọc chỉ tồn tại trong state trang, không persist.

Thêm handler `athletes:evaluationHistory` nhận `{ athlete_id, tag_id?: number }`. Handler xác minh tag thuộc VĐV khi có `tag_id`, rồi trả hai mảng:

```ts
interface TaggedSelectionHistoryItem {
  participant_id: number;
  exam_id: number;
  exam_date: string;
  exam_name: string;
  content_name: string;
  score_computed_json: string | null;
  note: string | null;
  tags: EvaluationTag[];
}

interface TaggedTrainingHistoryItem {
  session_record_id: number;
  session_id: number;
  session_date: string;
  discipline_name: string;
  performance_score: number | null;
  coach_comment: string | null;
  tags: EvaluationTag[];
}
```

Nếu có `tag_id`, SQL lọc cả hai nguồn bằng bảng nối tương ứng. Mỗi mảng sắp theo ngày nghiệp vụ giảm dần, rồi source ID giảm dần để ổn định. `AthleteDetailPage` dùng handler này làm nguồn lịch sử tag; không tải toàn bộ rồi lọc ở renderer.

### Modal quản lý

Nút **Quản lý tag** mở modal gồm:

- tìm theo tên;
- danh sách tag đang hoạt động;
- sửa tên;
- đổi màu qua popover kiểu đã chọn;
- ẩn tag có bước xác nhận.

Lưu đổi tên và màu bằng một mutation. Thành công cập nhật cache danh mục, summary và lịch sử. Lỗi giữ modal cùng draft. Khi ẩn thành công, tag biến mất khỏi danh mục và summary nhưng chip trong lịch sử cũ vẫn hiển thị.

Không thêm màn hình quản trị tag toàn hệ thống.

## TypeScript contracts

Thêm contract renderer/shared tương ứng:

```ts
interface AthleteTag {
  id: number;
  athlete_id: number;
  name: string;
  color: AthleteTagColor;
  is_active: boolean;
  usage_count: number;
  last_used_at: string | null;
}

interface EvaluationTag {
  id: number;
  name: string;
  color: AthleteTagColor;
  is_active: boolean;
}
```

Participant detail và session record thêm `tags: EvaluationTag[]`. Mọi response luôn trả mảng, dùng `[]` khi không có tag.

## Trạng thái tải và lỗi

- Đang tải danh mục: tag đã chọn vẫn hiện; ô tìm bị khóa.
- Đang tạo tag: khóa nút màu để tránh gửi trùng.
- Đang lưu đánh giá: khóa chỉnh sửa tag của phạm vi đang lưu.
- Tạo tag lỗi: giữ tên và popover.
- Lưu đánh giá lỗi: giữ toàn bộ draft.
- Tag vừa bị ẩn từ nơi khác: backend từ chối gắn mới; UI refetch danh mục và giữ draft để HLV chọn lại.
- Tag vừa đổi tên/màu: refetch dùng giá trị mới từ danh mục.
- Dữ liệu cũ không có tag: hiển thị bình thường với `tags: []`.
- Summary lỗi: phần tag có nút thử lại, không làm hỏng phần hồ sơ khác.

Thông báo lỗi tiếng Việt, đặt gần thao tác gây lỗi. Không biến lỗi thành thành công một phần.

## Accessibility

- Ô nhập có label liên kết và mô tả `Nhấn Enter để tạo hoặc chọn tag`.
- Gợi ý dùng `role="listbox"`; item dùng `role="option"` và trạng thái active rõ.
- Popover màu có tên màu bằng text/aria-label, không truyền nghĩa chỉ bằng màu.
- Nút bỏ tag, sửa, đổi màu và ẩn có accessible name chứa tên tag.
- Focus được giữ đúng khi mở/đóng popover và modal.
- Màu pill dùng cặp nền/chữ có tương phản đủ; trạng thái focus không chỉ dựa vào màu.

## Kiểm thử và xác minh

Để lại một script Node dùng `assert`, không thêm test framework mới. Script bao phủ:

1. Migration idempotent và `PRAGMA integrity_check` trả `ok`.
2. Chuẩn hóa trim, khoảng trắng và hoa/thường.
3. Tên rỗng hoặc dài hơn 40 ký tự bị từ chối.
4. Chỉ tám màu hợp lệ được chấp nhận.
5. Tạo tag mới, chọn tag cũ và kích hoạt lại tag ẩn.
6. Trùng tên trong cùng VĐV bị hợp nhất; hai VĐV có thể dùng cùng tên.
7. Đổi tên chặn xung đột; đổi tên/màu phản ánh trong liên kết lịch sử.
8. Ẩn tag giữ liên kết lịch sử nhưng loại khỏi list và summary.
9. Không gắn tag của VĐV khác hoặc tag đã ẩn.
10. Tối đa 10 tag và không nhận ID trùng.
11. Thi tuyển lưu điểm và tag cùng transaction; lỗi tag rollback điểm.
12. Huấn luyện lưu toàn bộ batch nhận xét và tag trong một transaction; một record lỗi rollback cả batch.
13. Caller không gửi `tag_ids` giữ nguyên liên kết hiện có.
14. Payload update session record có `athlete_id` hoặc `session_id` lệch DB bị từ chối.
15. Summary đếm đúng hai nguồn và dùng ngày nghiệp vụ gần nhất.
16. Summary sắp `last_used_at DESC, id ASC`.
17. Lịch sử lọc `tag_id` đúng trên cả thi tuyển và huấn luyện.
18. Enter chọn/tạo; Space và dấu phẩy không tạo tag; IME Enter bị bỏ qua.
19. Browser persistence nhận diện mutation tag.

Gate cuối:

```text
npm run typecheck
node scripts/check-athlete-tags.mjs
node scripts/check-browser-persistence.mjs
git diff --check
```

Khởi chạy Electron và smoke check thủ công:

- tạo tag nhiều từ bằng Enter;
- chọn màu trong popover;
- lưu cùng điểm thi tuyển;
- lưu cùng nhận xét huấn luyện;
- reload và xác nhận dữ liệu còn nguyên;
- đổi tên, đổi màu, ẩn tag trên hồ sơ;
- xác nhận tag ẩn vẫn hiện trong lịch sử cũ;
- lọc lịch sử theo tag.

## Tiêu chí hoàn thành

- HLV gắn tối đa 10 tag nhiều từ cho mỗi lần thi tuyển hoặc đánh giá huấn luyện.
- Space và dấu phẩy không tạo tag; Enter chọn hoặc bắt đầu tạo tag.
- Tag mới bắt buộc chọn một trong tám màu bằng popover.
- Danh mục tag riêng cho từng VĐV và gợi ý tag đang hoạt động đã dùng.
- Điểm/nhận xét và liên kết tag lưu nguyên tử trong cùng transaction.
- Hồ sơ tổng hợp toàn bộ lịch sử, đếm riêng hai nguồn và sắp theo lần dùng gần nhất.
- Đổi tên/màu áp dụng toàn lịch sử.
- Ẩn tag không phá lịch sử và không cho gắn mới.
- Electron và browser mock giữ cùng contract và persistence.
- Dữ liệu cũ không tag vẫn hoạt động.
