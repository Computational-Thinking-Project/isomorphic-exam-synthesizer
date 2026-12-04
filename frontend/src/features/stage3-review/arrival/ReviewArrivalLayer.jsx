import './reviewArrival.css';

export default function ReviewArrivalLayer({ lease }) {
  const placement = lease?.variant?.placement;
  return <div data-review-arrival-media className="review-arrival-media" aria-hidden="true">
    {placement && <div className="review-arrival-canvas" style={{ left: placement.leftCSSpx, top: placement.topCSSpx }}>
      <img className="review-arrival-end" src={lease.variant.end} alt="" draggable="false" />
      <div data-review-video-host />
    </div>}
  </div>;
}
