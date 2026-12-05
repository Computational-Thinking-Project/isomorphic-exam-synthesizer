import { useCallback, useEffect, useRef, useState } from 'react';
import { isSignOutPending, registerBeforeSignOut } from '../auth/authStore.js';
import { mockCloneSession } from '../../services/mocks/cloneMock.js';

const primaryButtonClass =
  'rounded-xl bg-highlight px-5 py-2.5 text-sm font-semibold text-white ' +
  'hover:bg-[#253b57] focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-highlight focus-visible:ring-offset-2 ' +
  'disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm transition-all';

const secondaryButtonClass =
  'rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-strong ' +
  'hover:bg-rail focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-highlight focus-visible:ring-offset-2 ' +
  'disabled:cursor-not-allowed disabled:opacity-50 transition-all';

function getDefaultTitle(session) {
  if (!session) return '';
  return session.title ? `[Bản sao] ${session.title}` : '[Bản sao] Đề mới';
}

/**
 * Modal nhân bản phiên làm việc (CloneSessionModal — TASK-103b).
 *
 * @param {Object} props
 * @param {boolean} props.isOpen - Cờ hiển thị modal
 * @param {Object|null} props.session - Đối tượng phiên cần nhân bản ({ id, title, ... })
 * @param {Function} props.onClose - Callback khi đóng/hủy modal
 * @param {Function} props.onSuccess - Callback khi nhân bản thành công: onSuccess(newSession)
 *   Lưu ý: cloneFn bắt buộc trả về trực tiếp đối tượng phiên mới (unwrap response data)
 * @param {Function} [props.onCheckLibrary] - Callback khi bấm kiểm tra thư viện đề
 * @param {Function} [props.cloneFn=mockCloneSession] - Hàm thực hiện clone (hỗ trợ DI/mock/real API)
 */
export default function CloneSessionModal({
  isOpen,
  session,
  onClose,
  onSuccess,
  onCheckLibrary,
  isSigningOut,
  cloneFn = mockCloneSession,
}) {
  const [title, setTitle] = useState(() => getDefaultTitle(session));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isOutcomeUncertain, setIsOutcomeUncertain] = useState(false);

  const inputRef = useRef(null);
  const modalBoxRef = useRef(null);
  const triggerElementRef = useRef(null);
  const request = useRef(null);
  const activeRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);

  // Theo dõi trạng thái isOpen và session để hủy bỏ request cũ ngay trong chu trình render
  const isOpenRef = useRef(isOpen);
  const prevIsOpenRef = useRef(isOpen);
  const prevSessionIdRef = useRef(session?.id);

  if (prevIsOpenRef.current && !isOpen) {
    // Modal vừa bị chuyển sang đóng/ẩn (isOpen: true -> false): hủy bỏ mọi request đang chờ
    activeRequestIdRef.current += 1;
    isSubmittingRef.current = false;
  }
  prevIsOpenRef.current = isOpen;
  isOpenRef.current = isOpen;

  if (prevSessionIdRef.current !== session?.id) {
    // Phiên vừa bị thay đổi sang phiên khác: hủy bỏ request của phiên cũ
    activeRequestIdRef.current += 1;
    prevSessionIdRef.current = session?.id;
    isSubmittingRef.current = false;
  }

  useEffect(() => registerBeforeSignOut(() => {
    if (!isSubmittingRef.current) return;
    activeRequestIdRef.current += 1;
    request.current?.abort();
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    setIsOutcomeUncertain(true);
    setErrorMessage('Chưa xác nhận được kết quả nhân bản. Hãy kiểm tra thư viện trước khi tạo lại.');
  }), []);

  // Ghi nhận trạng thái mount và hủy request cũ khi unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      request.current?.abort();
      activeRequestIdRef.current += 1;
      isSubmittingRef.current = false;
    };
  }, []);

  // Đóng modal và khôi phục vị trí focus bàn phím về nút đã kích hoạt
  const handleClose = useCallback(() => {
    if (isSignOutPending()) return;
    // Hủy bỏ lượt đang chờ nếu người dùng chủ động đóng hộp thoại
    activeRequestIdRef.current += 1;
    isSubmittingRef.current = false;
    isOpenRef.current = false;

    if (triggerElementRef.current?.isConnected === false) {
      document.querySelector?.('#library-heading')?.focus({ preventScroll: true });
    } else if (triggerElementRef.current && typeof triggerElementRef.current.focus === 'function') {
      try {
        triggerElementRef.current.focus();
      } catch {
        // Bỏ qua nếu element kích hoạt không còn trên DOM
      }
    }

    if (onClose) {
      onClose();
    }
  }, [onClose]);

  // Vô hiệu hóa và dọn dẹp state khi modal bị ẩn
  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) {
      activeRequestIdRef.current += 1;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setErrorMessage('');
      setIsOutcomeUncertain(false);
      if (triggerElementRef.current?.isConnected === false) document.querySelector?.('#library-heading')?.focus({ preventScroll: true });
    }
  }, [isOpen]);

  // Khởi tạo tiêu đề gợi ý, reset lỗi và lưu trigger element mỗi khi mở modal
  useEffect(() => {
    if (isOpen && session) {
      // Lưu lại phần tử đang được focus trước khi mở modal
      if (typeof document !== 'undefined' && document.activeElement) {
        triggerElementRef.current = document.activeElement;
      }

      setTitle(getDefaultTitle(session));
      setErrorMessage('');
      setIsOutcomeUncertain(false);
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      activeRequestIdRef.current += 1;

      // Focus vào ô input sau khi render
      const timer = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 50);

      return () => {
        clearTimeout(timer);
        // Hủy bỏ request đang chờ nếu modal bị unmount hoặc đóng giữa chừng
        activeRequestIdRef.current += 1;
        isSubmittingRef.current = false;
      };
    }
  }, [isOpen, session]);

  // Focus trap: Giữ vị trí chọn (Tab/Shift+Tab) bên trong modal và xử lý phím ESC
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (!isSubmittingRef.current) {
          event.preventDefault();
          handleClose();
        }
        return;
      }

      if (event.key === 'Tab') {
        // Khi đang submit, khóa toàn bộ di chuyển focus ra ngoài
        if (isSubmittingRef.current) {
          event.preventDefault();
          return;
        }

        if (!modalBoxRef.current) return;

        const focusableElements = modalBoxRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );

        if (!focusableElements || focusableElements.length === 0) {
          event.preventDefault();
          return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (event.shiftKey) {
          // Shift + Tab: nếu đang ở phần tử đầu tiên, chuyển focus về phần tử cuối cùng
          if (
            document.activeElement === firstElement ||
            !modalBoxRef.current.contains(document.activeElement)
          ) {
            event.preventDefault();
            lastElement.focus();
          }
        } else {
          // Tab: nếu đang ở phần tử cuối cùng, chuyển focus về phần tử đầu tiên
          if (
            document.activeElement === lastElement ||
            !modalBoxRef.current.contains(document.activeElement)
          ) {
            event.preventDefault();
            firstElement.focus();
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, handleClose]);

  if (!isOpen || !session) {
    return null;
  }

  const isTitleValid = Boolean(title && title.trim().length > 0);

  async function handleSubmit(event) {
    event.preventDefault();

    // Chặn gửi nếu tiêu đề không hợp lệ hoặc ĐANG gửi (kiểm tra tức thì qua ref đồng bộ)
    if (isSignOutPending() || !isTitleValid || isOutcomeUncertain || isSubmittingRef.current) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage('');

    const currentRequestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = currentRequestId;
    request.current = new AbortController();

    try {
      const clonedSession = await cloneFn(session.id, title.trim(), { signal: request.current.signal });

      // Nếu modal đã đóng/ẩn (isOpen=false), unmount, hoặc đã có request mới hơn:
      // BỎ QUA HOÀN TOÀN, không gọi onSuccess, không gọi handleClose và KHÔNG mở khóa cờ submit!
      if (
        !isMountedRef.current ||
        !isOpenRef.current ||
        currentRequestId !== activeRequestIdRef.current
      ) {
        return;
      }

      isSubmittingRef.current = false;
      setIsSubmitting(false);
      if (onSuccess) {
        onSuccess(clonedSession);
      }
      handleClose();
    } catch (cause) {
      // Nếu modal đã đóng/ẩn hoặc request đã cũ: BỎ QUA HOÀN TOÀN
      if (
        !isMountedRef.current ||
        !isOpenRef.current ||
        currentRequestId !== activeRequestIdRef.current
      ) {
        return;
      }

      isSubmittingRef.current = false;
      setIsSubmitting(false);

      const status = cause?.response?.status ?? cause?.status;
      const isUncertain =
        cause?.outcomeUncertain === true ||
        cause?.isUncertain === true ||
        (status !== undefined && status !== null && (status >= 500 || status === 408)) ||
        (!status && cause?.name === 'AxiosError') ||
        (typeof cause?.message === 'string' &&
          (cause.message.includes('Chưa xác nhận được kết quả nhân bản') ||
           cause.message.includes('tải lại trang để kiểm tra danh sách')));

      if (isUncertain) {
        setIsOutcomeUncertain(true);
        setErrorMessage('Chưa xác nhận được kết quả nhân bản. Hãy kiểm tra thư viện trước khi tạo lại.');
      } else {
        setIsOutcomeUncertain(false);
        const message =
          cause instanceof Error && cause.message
            ? cause.message
            : 'Không thể nhân bản phiên lúc này. Vui lòng thử lại.';
        setErrorMessage(message);
      }
    }
  }

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget && !isSubmittingRef.current) {
      handleClose();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clone-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/60 p-4 backdrop-blur-sm"
      onClick={handleBackdropClick}
    >
      <div
        ref={modalBoxRef}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 sm:p-8 shadow-2xl"
      >
        <header className="mb-4">
          <h2 id="clone-modal-title" className="text-xl font-bold text-strong">
            Nhân bản lượt tạo đề
          </h2>
          <p className="mt-1 text-sm text-muted">
            Tạo một bản sao độc lập từ phiên{' '}
            <span className="font-semibold text-strong">
              “{session.title || 'Chưa đặt tên'}”
            </span>
            .
          </p>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-danger-border bg-danger-soft p-3.5 text-sm text-danger"
          >
            <p>{errorMessage}</p>
            {isOutcomeUncertain && (
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => {
                  if (isSignOutPending()) return;
                  if (onCheckLibrary) onCheckLibrary();
                  handleClose();
                }}
                className="mt-3 inline-flex items-center rounded-lg border border-danger bg-surface px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/10 transition-colors"
              >
                Kiểm tra thư viện
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="clone-session-title"
              className="block text-sm font-semibold text-strong mb-1.5"
            >
              Tiêu đề phiên mới <span className="text-danger">*</span>
            </label>
            <input
              ref={inputRef}
              id="clone-session-title"
              type="text"
              required
              disabled={isSigningOut || isSubmitting || isOutcomeUncertain}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMessage) {
                  setErrorMessage('');
                  setIsOutcomeUncertain(false);
                }
              }}
              placeholder="Nhập tiêu đề cho phiên nhân bản..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-strong placeholder-muted focus:border-highlight focus:outline-none focus:ring-2 focus:ring-highlight/20 transition-all disabled:opacity-50"
            />
          </div>

          <footer className="mt-6 flex flex-wrap justify-end gap-3 border-t border-line pt-4">
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={isSigningOut || isSubmitting}
              onClick={handleClose}
            >
              Hủy
            </button>

            <button
              type="submit"
              className={primaryButtonClass}
              disabled={isSigningOut || !isTitleValid || isSubmitting || isOutcomeUncertain}
            >
              {isSubmitting ? (
                <>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Đang nhân bản…
                </>
              ) : (
                'Nhân bản'
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
