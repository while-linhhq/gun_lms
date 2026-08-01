# Thiết kế phân tích VĐV phục vụ huấn luyện

## Mục tiêu

Biến trang **Phân tích** thành công cụ giúp huấn luyện viên:

- đánh giá một VĐV từ dữ liệu tập luyện và thi tuyển;
- nhận diện tiến bộ, sa sút, chuyên cần thấp và khoảng cách với nhóm so sánh;
- đối chiếu 2–5 VĐV tương đồng;
- dùng tín hiệu đó để tự điều chỉnh kế hoạch huấn luyện cho từng VĐV.

Trang **Tổng quan** bổ sung bức tranh thi tuyển cấp hệ thống. Hệ thống chỉ nêu dữ liệu và cảnh báo theo quy tắc, không tự đề xuất bài tập hoặc thay đổi kế hoạch.

## Phạm vi

Trong phạm vi:

- Bốn chỉ số thi tuyển cốt lõi trên trang Tổng quan.
- Hồ sơ phân tích lấy một VĐV làm trọng tâm.
- Đối chiếu 2–5 VĐV trên toàn hệ thống, nhưng chỉ trong cùng phân đẳng cấp, giới tính và nội dung.
- Hai biểu đồ riêng cho tập luyện và thi tuyển.
- Sắp xếp mọi chuỗi thời gian từ cũ tới mới, có khóa phụ ổn định khi trùng ngày.
- Điểm thi tuyển dạng phần trăm chuẩn hóa và điểm thô theo từng nội dung.
- Cảnh báo theo ngưỡng do HLV cấu hình cho từng phân đẳng cấp.
- Cấu hình dùng chung toàn hệ thống vì ứng dụng chưa có tài khoản và quyền HLV.

Ngoài phạm vi:

- Gợi ý bài tập hoặc kế hoạch tự động.
- AI tạo nhận xét.
- So sánh theo đội huấn luyện.
- Gộp điểm tập luyện và thi tuyển vào cùng một đường biểu đồ.
- Gộp điểm thô của các nội dung có thang điểm khác nhau.
- Lịch sử thay đổi cấu hình hoặc cấu hình riêng cho từng HLV.

## Thuật ngữ và nhóm so sánh

Phân đẳng cấp dùng giá trị hiện có:

| Giá trị | Nhãn |
|---|---|
| `group_1` | Nhóm 1 |
| `group_2` | Nhóm 2 |
| `group_3` | Nhóm 3 |
| `unclassified` | Chưa phân cấp |

Nhóm so sánh của VĐV trọng tâm gồm mọi VĐV active trên toàn hệ thống thỏa cả ba điều kiện:

1. `athletes.skill_group` giống VĐV trọng tâm;
2. `athletes.gender` giống VĐV trọng tâm;
3. có kết quả hợp lệ trong cùng `selection_contents.id` đang chọn.

Không dùng `team_members` để giới hạn nhóm. Nội dung là một bản ghi `selection_contents`, không chỉ là tên hoặc `scoring_template`; hai nội dung khác ID không bị gộp dù có cùng template.

## Bố cục đã chọn

Trang Phân tích dùng bố cục **Hồ sơ VĐV trước**.

### Bộ chọn bên trái

- VĐV trọng tâm.
- Phân đẳng cấp và giới tính của VĐV dưới dạng thông tin chỉ đọc.
- Nội dung thi tuyển mà VĐV có kết quả hợp lệ.
- Danh sách VĐV đối chiếu đủ điều kiện.
- Chọn tối thiểu 0, tối đa 5 VĐV đối chiếu; VĐV trọng tâm luôn xuất hiện và không tính vào giới hạn 5.

Danh sách đối chiếu không cho chọn VĐV sai phân đẳng cấp, giới tính hoặc nội dung. Đổi VĐV trọng tâm hay nội dung sẽ xóa các lựa chọn đối chiếu không còn hợp lệ.

### Khu vực chính

Thứ tự hiển thị:

1. Thẻ chỉ số cá nhân.
2. Tín hiệu cần HLV xem.
3. Biểu đồ xu hướng tập luyện.
4. Biểu đồ xu hướng thi tuyển.
5. Bảng đối chiếu VĐV.

Thẻ chỉ số gồm:

- điểm thi tuyển trung bình dạng phần trăm;
- điểm thô gần nhất kèm điểm tối đa của nội dung;
- tỷ lệ chuyên cần;
- tỷ lệ đạt thi tuyển;
- số cảnh báo đang kích hoạt.

Bảng đối chiếu gồm tên VĐV, điểm thi tuyển trung bình dạng phần trăm, điểm thô gần nhất, xu hướng, chuyên cần và số cảnh báo.

## Trang Tổng quan

Thêm một khu vực **Thi tuyển** với bốn chỉ số toàn lịch sử:

- số kỳ thi có ít nhất một lượt đã chấm điểm hợp lệ;
- số lượt VĐV đã chấm điểm hợp lệ;
- tỷ lệ đạt trên các lượt đã chấm điểm hợp lệ;
- điểm phần trăm trung bình trên các lượt đã chấm điểm hợp lệ.

Không tính người đăng ký nhưng chưa có điểm. Không biến thiếu dữ liệu thành số 0; khi chưa có lượt hợp lệ, tỷ lệ đạt và điểm trung bình hiển thị `—`.

Trang Tổng quan không hiển thị điểm thô chung vì nội dung có thể dùng thang điểm khác nhau.

## Chuẩn hóa kết quả thi tuyển

Tạo một hàm thuần dùng chung để chuyển một lượt thi thành contract:

```ts
interface NormalizedSelectionAttempt {
  participant_id: number;
  exam_id: number;
  exam_date: string;       // YYYY-MM-DD
  athlete_id: number;
  content_id: number;
  template: 'APM' | 'SPP' | 'STP' | 'RFP';
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
}
```

### Điểm thô

- APM: `computed.total_score`.
- SPP: `computed.total_score`.
- STP: `computed.total_score`.
- RFP: `computed.grand_total`.

Dùng `getTemplate(template).rankValue(computed)` để giữ cùng quy tắc xếp hạng hiện có.

### Điểm tối đa

Điểm tối đa lấy từ cấu hình đã parse của chính nội dung:

- APM: `series_count * max_series_score`.
- SPP: `2 * series_per_stage * max_series_score`.
- STP: `max_total`.
- RFP: `max_grand_total`.

Không hard-code `600`. `max_score` phải hữu hạn và lớn hơn 0.

### Phần trăm

```text
percentage = score / max_score * 100
```

Giá trị API làm tròn một chữ số thập phân. Logic cảnh báo dùng giá trị chưa làm tròn để tránh sai số tại biên.

### Lượt hợp lệ

Một lượt chỉ được tính khi:

- template được hỗ trợ;
- payload hoặc computed JSON parse được;
- `rankValue(computed)` là số hữu hạn và lớn hơn 0;
- `max_score` là số hữu hạn và lớn hơn 0.

Ưu tiên tính lại từ `score_payload_json` bằng cấu hình nội dung hiện tại, giống pipeline tổng hợp thi tuyển đang có. Nếu payload lỗi, fallback sang `score_computed_json`. Nếu cả hai không dùng được, bỏ lượt đó.

### Kết quả đạt hiệu lực

`passed` dùng thứ tự:

1. `selection_exam_participants.pass_override` nếu khác `NULL`;
2. `computed.pass_effective` nếu là boolean;
3. `computed.passed`.

Luồng lưu điểm hiện tại phải bảo toàn `pass_override` và `pass_override_reason` khi HLV gửi override, đồng thời ghi đúng `pass_effective`. Analytics không được bỏ qua override của HLV.

## Liên kết nội dung tập luyện và thi tuyển

Hai biểu đồ độc lập nhưng cùng màn hình. Nội dung thi tuyển đang chọn liên kết sang nội dung tập luyện bằng quan hệ hiện có:

```text
selection_contents.legacy_event_id
  -> competition_events.id
  -> competition_events.discipline_id
  -> disciplines.id
```

Nếu nội dung không có `legacy_event_id`, competition event không có `discipline_id`, hoặc không có dữ liệu tập luyện tương ứng:

- biểu đồ thi tuyển vẫn hoạt động;
- biểu đồ tập luyện hiện trạng thái `Chưa liên kết nội dung tập luyện` hoặc `Chưa có dữ liệu tập luyện`;
- không tự ghép bằng tên vì dễ ghép sai.

Không thêm schema ánh xạ mới trong phạm vi này. Khi có nhu cầu quản trị nội dung tùy chỉnh không dùng `legacy_event_id`, bổ sung màn hình ánh xạ riêng.

## Chuỗi thời gian

### Tập luyện

Giữ nguồn `analytics:trends`, nhưng contract điểm phải có khóa ổn định:

```ts
interface TrainingTrendPoint {
  session_id: number;
  session_date: string;
  score: number;
}
```

Backend sắp:

```text
session_date ASC, session_id ASC
```

Nếu query cần lấy 10 kết quả mới nhất, lấy theo thứ tự giảm dần trong truy vấn con rồi đảo thành tăng dần trước khi trả. Không dựa vào thứ tự object, `Set`, hoặc Recharts.

### Thi tuyển

Mỗi chuỗi của một VĐV sắp:

```text
exam_date ASC, exam_id ASC, participant_id ASC
```

Phạm vi là toàn bộ lịch sử của nội dung đang chọn. Hai lượt cùng ngày vẫn có thứ tự xác định.

Biểu đồ thi tuyển dùng `percentage` để so sánh. Tooltip hiển thị thêm `score/max_score`, tên kỳ thi và ngày. Biểu đồ tập luyện giữ điểm thô hiện tại vì chưa có contract điểm tối đa nhất quán cho mọi buổi tập.

## Chỉ số hồ sơ VĐV

Với VĐV trọng tâm và nội dung đang chọn:

- `average_percentage`: trung bình mọi lượt thi hợp lệ.
- `latest_raw_score`: điểm thô của lượt cuối theo thứ tự thời gian đã định.
- `latest_max_score`: điểm tối đa tương ứng lượt cuối.
- `pass_rate`: số lượt `passed = true` chia số lượt hợp lệ.
- `attendance_rate`: số session record `present` hoặc `late` chia tổng session record có trạng thái kết thúc trong nội dung tập luyện đã liên kết.
- `training_trend`: chuỗi điểm tập luyện.
- `selection_trend`: chuỗi lượt thi đã chuẩn hóa.

Trạng thái `pending` không tính vào mẫu chuyên cần. `present` và `late` tính có mặt; `absent` và `excused` không tính có mặt. Nếu không có mẫu hợp lệ, chuyên cần là `null`, không phải `0`.

## So sánh nhóm

Nhóm đối chiếu dùng trung vị, không dùng trung bình, để giảm ảnh hưởng của điểm ngoại lệ.

Với mỗi VĐV đủ điều kiện:

- điểm phần trăm trung bình toàn lịch sử;
- điểm thô gần nhất và `max_score`;
- xu hướng thi tuyển;
- tỷ lệ chuyên cần;
- số cảnh báo.

Trung vị nhóm tính từ `average_percentage` của từng VĐV đủ điều kiện. Mỗi VĐV có trọng số bằng nhau, không để người thi nhiều lần chi phối chuẩn nhóm.

Nếu nhóm có dưới hai VĐV đủ điều kiện:

- không tính cảnh báo thấp hơn trung vị;
- ẩn phần chênh lệch nhóm;
- vẫn hiển thị hồ sơ cá nhân và hai biểu đồ.

## Cảnh báo có thể cấu hình

### Schema

Thêm bảng:

```sql
CREATE TABLE analytics_alert_settings (
  skill_group TEXT PRIMARY KEY,
  decline_streak_count INTEGER NOT NULL DEFAULT 3,
  below_group_median_percentage REAL NOT NULL DEFAULT 10,
  attendance_threshold_percentage REAL NOT NULL DEFAULT 80,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (skill_group IN ('group_1', 'group_2', 'group_3', 'unclassified')),
  CHECK (decline_streak_count >= 2),
  CHECK (below_group_median_percentage BETWEEN 0 AND 100),
  CHECK (attendance_threshold_percentage BETWEEN 0 AND 100)
);
```

Migration tạo bảng idempotent và seed đủ bốn dòng bằng `INSERT OR IGNORE`. Browser sql.js và Electron dùng cùng DDL/migration path.

### Modal cấu hình

Nút **Cấu hình cảnh báo** mở modal gồm bốn hàng phân đẳng cấp và ba trường:

- số kết quả giảm liên tiếp;
- số điểm phần trăm thấp hơn trung vị nhóm;
- ngưỡng chuyên cần phần trăm.

Validate tại UI và backend:

- `decline_streak_count`: số nguyên từ 2 trở lên;
- hai giá trị phần trăm: số hữu hạn từ 0 tới 100.

Lưu toàn bộ bốn nhóm trong một transaction. Cấu hình dùng chung toàn hệ thống; lần lưu sau cùng là giá trị hiện hành.

### Quy tắc cảnh báo

1. **Sa sút tập luyện:** `decline_streak_count` điểm tập luyện hợp lệ cuối cùng giảm nghiêm ngặt qua từng lượt.
2. **Sa sút thi tuyển:** `decline_streak_count` phần trăm thi tuyển hợp lệ cuối cùng giảm nghiêm ngặt qua từng lượt.
3. **Dưới nhóm:** `average_percentage` của VĐV thấp hơn trung vị nhóm ít nhất số điểm phần trăm đã cấu hình.
4. **Chuyên cần thấp:** `attendance_rate` khác `null` và thấp hơn ngưỡng cấu hình.

Hai nguồn xu hướng được đánh giá riêng; không nối điểm tập luyện với điểm thi tuyển. Không cảnh báo sa sút nếu thiếu số lượt yêu cầu. Điểm bằng nhau không tính là giảm. Mỗi cảnh báo trả `code`, thông điệp tiếng Việt và các giá trị thực tế/ngưỡng để UI trình bày mà không tự tính lại.

## API và contract

Thêm các handler nhỏ:

```text
analytics:selectionDashboard
analytics:athleteOptions
analytics:athleteProfile
analytics:alertSettings:get
analytics:alertSettings:update
```

### `analytics:selectionDashboard`

Không nhận tham số. Trả bốn chỉ số thi tuyển toàn lịch sử cho trang Tổng quan.

### `analytics:athleteOptions`

Nhận `athlete_id` và tùy chọn `content_id`. Trả:

- metadata VĐV trọng tâm;
- các nội dung VĐV có lượt thi hợp lệ;
- danh sách VĐV đủ điều kiện đối chiếu cho nội dung đã chọn.

Backend áp dụng điều kiện nhóm; UI không tự tải toàn bộ VĐV rồi lọc.

### `analytics:athleteProfile`

Nhận:

```ts
{
  athlete_id: number;
  content_id: number;
  compare_athlete_ids: number[]; // 0..5
}
```

Backend xác minh mọi ID đối chiếu cùng phân đẳng cấp, giới tính và nội dung với VĐV trọng tâm. ID sai điều kiện bị từ chối bằng lỗi validation, không âm thầm trộn dữ liệu.

Trả:

- metadata nội dung và VĐV;
- chỉ số cá nhân;
- hai chuỗi thời gian;
- trung vị nhóm;
- cảnh báo cá nhân;
- hàng so sánh cho VĐV trọng tâm và các VĐV đã chọn.

### Cấu hình

`analytics:alertSettings:get` trả đủ bốn nhóm, dùng mặc định nếu DB thiếu dòng. `analytics:alertSettings:update` nhận đủ bốn nhóm, validate rồi upsert trong một transaction.

Các mutation cấu hình phải được thêm vào browser persistence allowlist để dữ liệu không mất sau reload ở chế độ web.

## Trạng thái tải và lỗi

- Chưa chọn VĐV: hiện hướng dẫn chọn VĐV.
- VĐV chưa có kết quả thi hợp lệ: hiện trạng thái trống, không dựng thẻ số 0.
- Nội dung không liên kết discipline: chỉ biểu đồ tập luyện hiện thông báo liên kết thiếu.
- JSON lỗi hoặc template không hỗ trợ: bỏ lượt lỗi, giữ các lượt hợp lệ khác.
- Không có VĐV so sánh: giữ hồ sơ cá nhân; thay bảng bằng thông báo `Chưa có VĐV phù hợp để đối chiếu`.
- Dưới hai VĐV trong nhóm: không tính trung vị và cảnh báo dưới nhóm.
- API lỗi: giữ lựa chọn bộ lọc, hiển thị lỗi và nút thử lại.
- Lưu cấu hình lỗi: modal giữ giá trị người dùng nhập; không đóng modal.

Không ghi dữ liệu phân tích suy diễn vào DB. Chỉ bảng cấu hình cảnh báo được persist.

## Tính nhất quán Electron và web

- `src/shared/ddl.ts` là nguồn schema runtime dùng chung.
- Electron migration tạo bảng cấu hình và seed idempotently.
- Browser mock chạy cùng DDL và persist mutation cấu hình.
- Contract TypeScript nằm trong shared/renderer types theo pattern hiện có.
- Handler phân tích dùng `DbLike`, tránh logic riêng cho Electron.

## Kiểm thử và xác minh

Để lại một script Node chạy được, dùng `assert`, bao phủ logic thuần:

1. APM/SPP/STP lấy `score` đúng.
2. RFP lấy `grand_total` đúng.
3. `max_score` lấy từ config, gồm config khác mặc định.
4. Phần trăm chuẩn hóa đúng và làm tròn một chữ số ở contract.
5. `pass_override` ưu tiên hơn `pass_effective` và `passed`.
6. Lượt rỗng, JSON lỗi và template lạ bị bỏ.
7. Nhóm so sánh lọc đúng `skill_group`, giới tính và `content_id`.
8. Trung vị tính theo mỗi VĐV, không theo số lượt.
9. Cảnh báo sa sút tập luyện và thi tuyển dùng đúng số lượt cấu hình, không trộn hai nguồn.
10. Cảnh báo dưới trung vị và chuyên cần đúng tại biên.
11. Điểm tập luyện sắp `session_date ASC, session_id ASC`.
12. Điểm thi tuyển sắp `exam_date ASC, exam_id ASC, participant_id ASC`.
13. Dữ liệu cùng ngày cho kết quả ổn định.

Xác minh tích hợp:

1. `npm run typecheck`.
2. Chạy script assert.
3. `git diff --check`.
4. Khởi chạy Electron.
5. Kiểm tra Tổng quan có bốn chỉ số thi tuyển.
6. Kiểm tra Phân tích chọn được VĐV, nội dung và tối đa 5 VĐV đối chiếu.
7. Kiểm tra hai biểu đồ hiển thị ngày từ cũ tới mới.
8. Sửa cấu hình cảnh báo, reload app và xác nhận dữ liệu còn nguyên.

## Tiêu chí hoàn thành

- HLV chọn một VĐV và thấy cả tập luyện lẫn thi tuyển trong hai biểu đồ riêng.
- Mọi chuỗi thời gian đi từ ngày cũ tới ngày mới, kể cả dữ liệu trùng ngày.
- HLV chỉ đối chiếu được VĐV cùng phân đẳng cấp, giới tính và nội dung trên toàn hệ thống.
- Điểm phần trăm so sánh được giữa các lượt; điểm thô chỉ trình bày trong đúng nội dung.
- Cảnh báo phản ánh cấu hình của phân đẳng cấp và không tự đề xuất điều chỉnh.
- Tổng quan phản ánh đúng lượt đã chấm, không tính người chưa có điểm.
- Thiếu hoặc lỗi một phần dữ liệu không làm hỏng cả trang.
