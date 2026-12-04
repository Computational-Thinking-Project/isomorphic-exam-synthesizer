export default function Stage1FlowStepper() {
  return (
    <ol className="source-flow-stepper" aria-label="Tiến trình tạo đề">
      <li aria-current="step">
        <span className="source-flow-current">
          <span>01</span>
          <span>Nhập đề gốc</span>
        </span>
      </li>
      <li>
        <span className="source-flow-number">02</span>
        <span>Cấu hình và sinh đề</span>
      </li>
      <li>
        <span className="source-flow-number">03</span>
        <span>Kiểm duyệt</span>
      </li>
      <li>
        <span className="source-flow-number">04</span>
        <span>Rà soát và phê duyệt</span>
      </li>
    </ol>
  );
}
