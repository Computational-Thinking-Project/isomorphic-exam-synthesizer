import { SkeletonBlock, SkeletonRegion, SkeletonText } from '../../components/AtelierSkeleton.jsx';

const STEPPER_WIDTHS = [92, 118, 96, 112];
const INDEX_COUNT = 7;
const PAPER_OPTION_WIDTHS = ['72%', '64%', '78%', '58%'];
const MIRROR_OPTION_WIDTHS = ['68%', '76%', '60%', '72%'];

export default function Stage3ReviewSkeleton({ arrivalPending = false }) {
  return (
    <main
      className="paper-ui stage3-review-workspace"
      data-s06-loading={arrivalPending ? 'arrival' : 'static'}
    >
      <SkeletonRegion label="Đang tải chi tiết đề thi và các câu hỏi biến thể…">
        <div className="stage3-shell">
          <div className="stage3-session-header">
            <SkeletonBlock width={178} height={46} radius={999} />
            <div className="stage3-skeleton-stepper">
              {STEPPER_WIDTHS.map((stepWidth, idx) => (
                <SkeletonBlock key={idx} width={stepWidth} height={28} radius={999} />
              ))}
            </div>
          </div>

          <div className="stage3-controls">
            <div className="stage3-question-nav">
              {Array.from({ length: INDEX_COUNT }, (_, idx) => (
                <SkeletonBlock
                  key={idx}
                  width={idx === 0 ? 82 : 48}
                  height={52}
                  radius={10}
                />
              ))}
            </div>
            <div className="stage3-nav-controls">
              <SkeletonBlock width={52} height={52} radius={8} />
              <SkeletonBlock width={52} height={52} radius={8} />
            </div>
          </div>

          {arrivalPending ? (
            <div
              className="stage3-comparison stage3-skeleton-arrival-stage"
              data-s06-skeleton-cards="hidden"
            />
          ) : (
            <>
              <div className="stage3-comparison" data-s06-skeleton-cards="visible">
                <section className="stage3-paper-card">
                  <div className="stage3-read-panel">
                    <header className="stage3-panel-heading">
                      <SkeletonBlock width={156} height={18} radius={6} />
                    </header>
                    <div className="stage3-panel-body">
                      <SkeletonText lines={['92%', '100%', '68%']} height={14} gap={10} />
                      <div className="stage3-question-options">
                        {PAPER_OPTION_WIDTHS.map((optWidth, idx) => (
                          <div className="stage3-option" key={idx}>
                            <SkeletonBlock width={20} height={14} radius={4} />
                            <SkeletonBlock width={optWidth} height={14} radius={6} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="stage3-mirror-pose">
                  <div className="stage3-mirror-shell">
                    <div className="stage3-read-panel stage3-variant-panel">
                      <div className="stage3-mirror-specular" aria-hidden="true" />
                      <div className="stage3-reading-veil" aria-hidden="true" />
                      <div className="stage3-mirror-content">
                        <div className="stage3-version-tabs">
                          {[0, 1, 2].map((idx) => (
                            <SkeletonBlock
                              key={idx}
                              width="100%"
                              height={34}
                              radius={999}
                              className="stage3-skeleton-tab"
                            />
                          ))}
                        </div>
                        <div className="stage3-panel-body">
                          <SkeletonText lines={['88%', '96%', '62%']} height={14} gap={10} />
                          <div className="stage3-question-options">
                            {MIRROR_OPTION_WIDTHS.map((optWidth, idx) => (
                              <div className="stage3-option" key={idx}>
                                <SkeletonBlock width={20} height={14} radius={4} />
                                <SkeletonBlock width={optWidth} height={14} radius={6} />
                              </div>
                            ))}
                          </div>
                        </div>
                        <footer className="stage3-mirror-actions">
                          <SkeletonBlock width={148} height={14} radius={6} />
                          <div className="stage3-mutation-actions">
                            <SkeletonBlock width={104} height={40} radius={999} />
                            <SkeletonBlock width={136} height={40} radius={999} />
                          </div>
                        </footer>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              <footer className="stage3-footer stage3-skeleton-footer">
                <SkeletonBlock width={160} height={16} radius={6} />
                <SkeletonBlock width={148} height={40} radius={999} />
              </footer>
            </>
          )}
        </div>
      </SkeletonRegion>
    </main>
  );
}
