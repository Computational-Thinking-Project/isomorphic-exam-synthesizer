export default function EntryStory({ mode = 'hero', visualOnly = false }) {
  const login = mode === 'login';
  const Heading = visualOnly ? 'div' : 'h1';
  return (
    <div className={`entry-story entry-story--${mode}`} data-entry-story={visualOnly ? undefined : ''}>
      <Heading className="entry-headline" tabIndex={visualOnly ? undefined : -1} id={visualOnly ? undefined : login ? 'login-intro-heading' : 'entry-title'}>
        <span className="entry-headline-top">Từ một đề gốc,</span>
        <span className="entry-headline-bottom">tạo nhiều <span className="entry-ink-accent">mã đề Toán.</span></span>
      </Heading>
      <p>{login
        ? 'Lưu đề gốc, tạo câu tương tự, duyệt từng câu và xuất bộ đề PDF trong Thư viện đề.'
        : 'AI hỗ trợ tạo câu tương tự. Bạn đối chiếu, duyệt từng câu và xuất bộ đề PDF.'}</p>
    </div>
  );
}
