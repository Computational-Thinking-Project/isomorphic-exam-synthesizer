import { useId } from 'react';

export default function EntryPaperSvg({ className = '', ...props }) {
  const uid = useId().replace(/:/g, '');
  const shadowGrad = `ep-shadow-${uid}`;
  const paperGrad = `ep-paper-${uid}`;
  const mirrorBg = `ep-mirror-bg-${uid}`;
  const rimGrad = `ep-rim-${uid}`;
  const lensClip = `ep-lens-clip-${uid}`;

  return (
    <svg
      viewBox="0 0 960 540"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <radialGradient id={shadowGrad} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(590 482) scale(278 44)">
          <stop offset="0%" stopColor="#332920" stopOpacity="0.22" />
          <stop offset="55%" stopColor="#8C7456" stopOpacity="0.11" />
          <stop offset="100%" stopColor="#AF8E68" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={paperGrad} x1="364" y1="51" x2="840" y2="493" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDFBF5" />
          <stop offset="60%" stopColor="#FBF7EE" />
          <stop offset="100%" stopColor="#F3EBDA" />
        </linearGradient>

        <linearGradient id={mirrorBg} x1="356" y1="206" x2="848" y2="354" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3F2EE" />
          <stop offset="30%" stopColor="#D8D6CF" />
          <stop offset="58%" stopColor="#EEEDE8" />
          <stop offset="82%" stopColor="#D1CFC8" />
          <stop offset="100%" stopColor="#EEEAE2" />
        </linearGradient>

        <linearGradient id={rimGrad} x1="356" y1="206" x2="848" y2="354" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFEF8" />
          <stop offset="30%" stopColor="#B8B2A8" />
          <stop offset="58%" stopColor="#EEECE6" />
          <stop offset="82%" stopColor="#A8A195" />
          <stop offset="100%" stopColor="#DED9CF" />
        </linearGradient>

        <clipPath id={lensClip}>
          <rect x="356" y="206" width="492" height="148" rx="20" transform="rotate(-1.17 602 280)" />
        </clipPath>
      </defs>

      <g data-paper-layer="shadow">
        <ellipse cx="590" cy="482" rx="278" ry="44" fill={`url(#${shadowGrad})`} />
      </g>

      <g data-paper-layer="stack-back">
        <rect x="376" y="61" width="476" height="442" rx="20" transform="rotate(3.4 614 282)" fill="#E5DCCB" stroke="#1D1813" strokeOpacity="0.1" />
        <rect x="354" y="55" width="476" height="442" rx="20" transform="rotate(-5.4 592 276)" fill="#EFE8D9" stroke="#1D1813" strokeOpacity="0.1" />
      </g>

      <g data-paper-layer="sheet-original" transform="rotate(-2.6 602 272)">
        <rect x="364" y="51" width="476" height="442" rx="20" fill={`url(#${paperGrad})`} stroke="#1D1813" strokeOpacity="0.12" strokeWidth="1.2" />
        <rect x="390" y="75" width="70" height="24" rx="12" fill="#F4E8D4" stroke="#8C5828" strokeOpacity="0.22" />
        <text x="425" y="91" textAnchor="middle" fill="#8C5828" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="11" fontWeight="700">ĐỀ GỐC</text>
        <text x="472" y="91" fill="#6F685B" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12" fontWeight="600">Toán Đại số</text>
        <line x1="390" y1="113" x2="814" y2="113" stroke="#AF8E68" strokeOpacity="0.25" />

        <rect x="388" y="129" width="428" height="96" rx="14" fill="#EFE8D9" fillOpacity="0.45" stroke="#AF8E68" strokeOpacity="0.22" />
        <text x="404" y="152" fill="#8C5828" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12.5" fontWeight="700">Câu 1</text>
        <text x="404" y="192" fill="#1D1813" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="22" fontWeight="700">x² - 3x + 2 = 0</text>

        <rect x="388" y="243" width="428" height="96" rx="14" fill="#EFE8D9" fillOpacity="0.45" stroke="#AF8E68" strokeOpacity="0.22" />
        <text x="404" y="266" fill="#8C5828" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12.5" fontWeight="700">Câu 2</text>
        <text x="404" y="306" fill="#1D1813" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="22" fontWeight="700">f(x) = (2x + 1) / (x - 2)</text>

        <rect x="388" y="357" width="428" height="96" rx="14" fill="#EFE8D9" fillOpacity="0.45" stroke="#AF8E68" strokeOpacity="0.22" />
        <text x="404" y="380" fill="#8C5828" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12.5" fontWeight="700">Câu 3</text>
        <text x="404" y="420" fill="#1D1813" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="22" fontWeight="700">2x² - 5x + 2 = 0</text>
      </g>

      <g data-paper-layer="mirror-lens">
        <g clipPath={`url(#${lensClip})`}>
          <rect x="356" y="206" width="492" height="148" rx="20" fill={`url(#${mirrorBg})`} />
          <g transform="rotate(-2.6 602 272)">
            <rect x="388" y="243" width="428" height="96" rx="14" fill="#FFFEF9" fillOpacity="0.74" stroke="#8C5828" strokeOpacity="0.28" />
            <text x="404" y="266" fill="#304C9D" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12.5" fontWeight="700">Câu 2’</text>
            <text x="800" y="266" textAnchor="end" fill="#2F5D46" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="12" fontWeight="500">Điều kiện: x ≠ -4</text>
            <text x="404" y="306" fill="#1D1813" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="22" fontWeight="700">f(x) = (3x - 1) / (x + 4)</text>
          </g>
        </g>
        <rect x="356" y="206" width="492" height="148" rx="20" transform="rotate(-1.17 602 280)" stroke={`url(#${rimGrad})`} strokeWidth="3.2" />
        <rect x="682" y="194" width="154" height="24" rx="12" transform="rotate(-1.17 602 280)" fill="#8C5828" />
        <text x="759" y="210" textAnchor="middle" transform="rotate(-1.17 602 280)" fill="#FBF7EE" fontFamily="'Plus Jakarta Sans', 'Segoe UI', sans-serif" fontSize="11" fontWeight="700">Gương đồng cấu - Mã 102</text>
      </g>

      <g data-paper-layer="mirror-glint" />
    </svg>
  );
}
