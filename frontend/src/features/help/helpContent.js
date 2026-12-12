export const stages = [
  {
    title: 'Bước 1 · Nhập đề gốc',
    description: 'Nhập nội dung đề Toán theo định dạng được hỗ trợ. Kiểm tra câu hỏi, phương án và đáp án, rồi xác nhận đề nguồn.',
  },
  {
    title: 'Bước 2 · Cấu hình và sinh đề',
    description: 'Chọn 1–4 mã đề rồi bắt đầu sinh. Theo dõi tiến trình và kiểm tra câu còn thiếu.',
  },
  {
    title: 'Bước 3 · Kiểm duyệt',
    description: 'Kiểm tra câu hỏi, đáp án, lời giải và cảnh báo. Sửa hoặc sinh lại câu khi cần rồi duyệt từng câu.',
  },
  {
    title: 'Bước 4 · Rà soát và phê duyệt',
    description: 'Kiểm tra toàn bộ các mã đề, thứ tự in và đáp án. Phê duyệt để khóa bộ đề, sau đó mở bộ đề đã lưu hoặc xuất tài liệu.',
  },
];

export const questions = [
  {
    title: 'Website hỗ trợ những định dạng đề nguồn nào?',
    answer: 'Bạn có thể tải tệp Word (.docx), LaTeX (.tex), Markdown (.md) hoặc dán nội dung Markdown hay LaTeX vào ô nhập văn bản. Các định dạng này bắt buộc soạn theo đề mẫu (tải ở Bước 1), vì hệ thống nhận diện câu hỏi theo đúng mẫu. Tệp PDF được trích xuất bằng AI nên có thể sai sót, cần kiểm tra kỹ.',
  },
  {
    title: 'Có thể tải PDF lên làm đề nguồn không?',
    answer: 'Khi Bước 1 có lựa chọn tải PDF, hãy kiểm tra lại câu hỏi, công thức và đáp án đã trích xuất trước khi xác nhận. Bạn cũng có thể chuyển nội dung sang Word, LaTeX hoặc Markdown.',
  },
  {
    title: 'Một lần có thể tạo tối đa bao nhiêu mã đề?',
    answer: 'Bạn có thể chọn từ 1 đến 4 mã đề cho một lần sinh.',
  },
  {
    title: 'Có thể thay đổi số mã đề đã chọn trước khi sinh không?',
    answer: 'Có, khi Bước 2 vẫn cho chỉnh sửa. Chọn số mã đề mong muốn trước khi bấm Bắt đầu sinh đề.',
  },
  {
    title: 'Vì sao không thể bắt đầu sinh đề?',
    answer: 'Kiểm tra đề nguồn đã được xác nhận và cấu trúc đề đã sẵn sàng. Nếu đủ điều kiện mà vẫn bị chặn, hãy đọc thông báo của phiên để biết cấu hình hoặc trạng thái nào cần xử lý.',
  },
  {
    title: 'Có thể tiếp tục phiên đang làm sau khi tải lại trang không?',
    answer: 'Có. Mở từ Tổng quan để tiếp tục ở bước đã lưu.',
  },
  {
    title: 'Nếu một số câu sinh thất bại thì xử lý thế nào?',
    answer: 'Kiểm tra câu nào còn thiếu và dùng thao tác thử lại cho phần chưa hoàn tất khi giao diện cung cấp. Hoàn tất đủ câu và duyệt các kết quả trước khi chuyển sang xem trước bản cuối.',
  },
  {
    title: 'Có thể xáo trộn thứ tự câu hỏi không?',
    answer: 'Có. Trong Rà soát và phê duyệt, kiểm tra thứ tự câu hỏi và phương án trên từng mã trước khi phê duyệt.',
  },
  {
    title: 'Vì sao cần kiểm tra và duyệt đề trước khi xuất?',
    answer: 'Kiểm tra giúp phát hiện sai sót trong câu hỏi, đáp án và lời giải. Sau khi duyệt từng câu và kiểm tra bản cuối, phê duyệt bộ đề để khóa nội dung và mở bước xuất đề.',
  },
  {
    title: 'File ZIP sau khi xuất chứa những gì?',
    answer: 'Gói tải xuống chứa tài liệu theo tùy chọn xuất và cấu hình đang bật. Kiểm tra đề, đáp án, lời giải hoặc phiếu trả lời trước khi in và chia sẻ.',
  },
  {
    title: 'Tái sử dụng bộ đề như thế nào?',
    answer: 'Mở Chi tiết bộ đề trong Ngân hàng đề, chọn đề nguồn và chọn Tạo đề tương đương hoặc Chỉ xáo trộn đề. Hệ thống tạo lượt mới.',
  },
  {
    title: 'Chấm phiếu trắc nghiệm như thế nào?',
    answer: 'Chọn đúng lượt trong Chấm bài hoặc Chi tiết bộ đề, tải PDF phiếu đã scan, kiểm tra SBD, mã đề và các ô tô, rồi xác nhận tập phiếu. Sau khi chấm, tải CSV kết quả.',
  },
];

export const troubleshooting = [
  {
    title: 'Tệp hoặc nội dung đề không hợp lệ',
    description: 'Kiểm tra định dạng và thông báo lỗi. Sửa hoặc thay tệp, rồi kiểm tra phần câu hỏi và đáp án đã trích xuất trước khi xác nhận.',
  },
  {
    title: 'Không đăng nhập được',
    description: 'Kiểm tra kết nối và tài khoản Google đang dùng. Nếu phiên đăng nhập đã hết hạn, hãy đăng nhập lại. Dùng thao tác thử lại nếu màn hình đang báo lỗi kiểm tra phiên hoặc tải hồ sơ.',
  },
  {
    title: 'Cấu trúc đề chưa sẵn sàng',
    description: 'Chờ hệ thống chuẩn bị cấu trúc đề sau khi xác nhận. Kiểm tra lại trạng thái khi cần và dùng thao tác thử lại nếu giao diện cung cấp.',
  },
  {
    title: 'Sinh đề thất bại hoặc còn thiếu câu',
    description: 'Mở lại phiên để xác định phần đã hoàn tất. Dùng thao tác thử lại khi trạng thái phiên cho phép, sau đó kiểm tra các kết quả trước khi duyệt.',
  },
  {
    title: 'Mất kết nối khi sinh đề',
    description: 'Kết nối lại hoặc mở lại phiên để tải tiến trình hiện tại. Nếu chưa biết lượt sinh trước đã được nhận hay chưa, kiểm tra trạng thái phiên trước khi bấm thử lại.',
  },
  {
    title: 'Không thể duyệt hoặc phê duyệt',
    description: 'Tải lại dữ liệu nếu câu vừa thay đổi hoặc trạng thái chưa rõ. Kiểm tra đã sinh đủ và duyệt đủ câu, rồi chốt thứ tự và mở bản xem trước hợp lệ trước khi phê duyệt.',
  },
  {
    title: 'ZIP chưa sẵn sàng hoặc tạo gói thất bại',
    description: 'Kiểm tra bộ đề đã được phê duyệt và xem trạng thái xuất. Nếu hệ thống vẫn đang tạo gói, hãy chờ và kiểm tra lại. Nếu lỗi đã được xác nhận, dùng thao tác thử lại hoặc tải lại khi giao diện cung cấp.',
  },
];

export const limitations = [
  'AI có thể tạo câu hỏi, đáp án hoặc lời giải sai.',
  'Bộ kiểm tra tự động có thể bỏ sót lỗi.',
  'Độ khó có thể khác nhau giữa các mã đề.',
  'Giáo viên cần kiểm tra nội dung, đáp án và lời giải trước khi sử dụng.',
];
