export default function Stage3VariantMirrorCard({ questionNo, versionIndex, tabs, actions, children, contentKey, readable = true }) {
  return <section data-review-variant data-review-pose="mirror" data-s06-panel="variant-mirror" className="stage3-mirror-pose"
    aria-label="Biến thể đang đối chiếu">
    <div className="stage3-mirror-shell">
      <div className="stage3-read-panel stage3-variant-panel">
        <div className="stage3-mirror-specular" aria-hidden="true" />
        <div className="stage3-reading-veil" aria-hidden="true" />
        <div data-review-sweep className="stage3-review-sweep" aria-hidden="true" />
        <div data-review-mirror-content className="stage3-mirror-content" inert={readable ? undefined : ''} aria-hidden={readable ? undefined : true}>
        <div role="tablist" aria-label="Chọn mã đề" className="stage3-version-tabs">{tabs}</div>
        <div role="tabpanel" id="stage3-variant-panel" aria-labelledby={`stage3-version-${versionIndex}`}
          tabIndex={0} className="stage3-panel-body" key={`${questionNo}-${versionIndex}`}>
          <div className="stage3-reading-content" key={contentKey}>{children}</div>
        </div>
        <footer className="stage3-mirror-actions">{actions}</footer>
        </div>
      </div>
    </div>
  </section>;
}
