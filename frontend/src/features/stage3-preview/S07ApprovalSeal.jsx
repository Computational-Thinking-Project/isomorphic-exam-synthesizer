/**
 * S07ApprovalSeal: Con dấu SVG vector nhẹ biểu thị đề thi đã phê duyệt & khóa nội dung.
 * Dùng màu mực xanh rêu (#2f6b4f / currentColor), tách biệt với cobalt (#304c9d) của đáp án và CTA.
 */
export default function S07ApprovalSeal({ className = '' }) {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      data-testid="s07-approval-seal"
      className={`s07-approval-seal ${className}`.trim()}
    >
      <circle cx="22" cy="22" r="19" stroke="currentColor" strokeWidth="1.75" />
      <circle
        cx="22"
        cy="22"
        r="14.5"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
      />
      <path
        d="M16 22.5L20 26.5L28.5 17.5"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
