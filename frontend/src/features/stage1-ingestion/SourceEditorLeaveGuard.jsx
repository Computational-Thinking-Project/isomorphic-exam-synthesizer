import { useContext, useEffect } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';

function RouteGuard({ blocked }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => blocked
    && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Bạn có nội dung chưa lưu hoặc thao tác ghi cần đối soát. Rời trang này?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  return null;
}

// Real app uses a data router. Isolated read-mode consumers may use MemoryRouter.
export default function SourceEditorLeaveGuard({ blocked }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  useEffect(() => {
    if (!blocked) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [blocked]);
  return dataRouter ? <RouteGuard blocked={blocked} /> : null;
}
