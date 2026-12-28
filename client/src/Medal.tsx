/** Gold, silver and bronze from the slides; places below 3 get a plain navy disc. */
const COLORS = [
  ['#FFC000', '#FFDC00'],
  ['#BFBFBF', '#E0E0E0'],
  ['#C55A11', '#ED7D31'],
];

export function Medal({ place, size = 40 }: { place: number | null; size?: number }) {
  if (place === null) return <span className="disc" style={{ width: size, height: size }} aria-hidden="true">–</span>;
  if (place > 3) return <span className="disc" style={{ width: size, height: size, fontSize: size * 0.62 }} aria-hidden="true">{place}</span>;
  const [rim, face] = COLORS[place - 1]!;
  return (
    <svg width={size} height={size * 1.32} viewBox="0 0 50 66" className="medal" aria-hidden="true">
      <path d="M9 34h32v31L25 51 9 65Z" fill="#70AD47" />
      <circle cx="25" cy="24" r="23.5" fill={rim} />
      <circle cx="25" cy="24" r="18.5" fill={face} />
      <text x="25" y="33.5" textAnchor="middle" fontSize="29" fontWeight="800" fill="#8a0000" className="medal-number">{place}</text>
    </svg>
  );
}
