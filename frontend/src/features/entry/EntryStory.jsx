export default function EntryStory({ mode = 'hero', visualOnly = false }) {
  const login = mode === 'login';
  const Heading = visualOnly ? 'div' : 'h1';
  return (
    <div className={`entry-story entry-story--${mode}`} data-entry-story={visualOnly ? undefined : ''}>
      <Heading className="entry-headline" tabIndex={visualOnly ? undefined : -1} id={visualOnly ? undefined : login ? 'login-intro-heading' : 'entry-title'}>
        <span className="entry-headline-top"><span>Thêm</span>{' '}<em>nhiều mã đề</em></span>
        <span className="entry-headline-bottom">từ một đề gốc{login ? '.' : ''}</span>
      </Heading>
      <p>{login
        ? 'Tải đề gốc một lần, sinh nhiều mã đề đẳng cấu và xuất bộ PDF sẵn sàng in cho lớp học.'
        : 'Tạo nhiều mã đề Toán tương đương từ một đề gốc với sự hỗ trợ của AI, giúp giáo viên tiết kiệm thời gian biên soạn mà vẫn đảm bảo nội dung và độ chính xác của đề thi.'}</p>
    </div>
  );
}
