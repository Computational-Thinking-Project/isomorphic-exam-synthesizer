export default function Stage1FlowStepper() {
  return (
    <ol className="source-flow-stepper" aria-label="Tiến trình tạo đề">
      <li aria-current="step">
        <span className="source-flow-current">
          <span>01</span>
          <span>Chuẩn bị đề gốc</span>
        </span>
      </li>
      <li>
        <span className="source-flow-number">02</span>
        <span>Cấu hình và tạo mã</span>
      </li>
      <li>
        <span className="source-flow-number">03</span>
        <span>Duyệt và sử dụng</span>
      </li>
    </ol>
  );
}
