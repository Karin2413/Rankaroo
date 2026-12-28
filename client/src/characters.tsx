import type { ReactNode } from 'react';
import type { CharacterId } from '../../shared/avatars.ts';

/**
 * The illustrated characters, drawn to match the original player icons: the same 64-unit grid,
 * flat fills with no outlines, navy features with the same 3.4 line, and the red and yellow of the
 * party hat and crown. A few warm animal tones join the palette (tan, brown, grey, cream).
 * Every detail is at least 3 units wide so the characters still read at 32 pixels.
 */
const N = '#001F5F';
const RED = '#C00000';
const C = {
  yellow: '#FFD400', green: '#3DBE4B', coral: '#F05050', sky: '#8FD3FF', orange: '#FF9F40', lilac: '#C9A7FF',
  white: '#FFFFFF', pink: '#FF8CC6', tan: '#E3A869', brown: '#B97A45', grey: '#B9C6DC', cream: '#FFE6C2',
};
const line = { stroke: N, strokeWidth: 3.4, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const Eyes = ({ y = 31, d = 8, r = 3.4, fill = N }: { y?: number; d?: number; r?: number; fill?: string }) => (
  <><circle cx={32 - d} cy={y} r={r} fill={fill} /><circle cx={32 + d} cy={y} r={r} fill={fill} /></>
);
const Smile = ({ y = 40, w = 8 }: { y?: number; w?: number }) => <path d={`M${32 - w} ${y}q${w} ${w} ${w * 2} 0`} {...line} />;
const Sleepy = ({ y = 31, d = 8 }: { y?: number; d?: number }) => <path d={`M${32 - d - 4} ${y}q4 4 8 0M${32 + d - 4} ${y}q4 4 8 0`} {...line} />;
const Blush = ({ y = 39, d = 15 }: { y?: number; d?: number }) => (
  <><ellipse cx={32 - d} cy={y} rx={3.6} ry={2.4} fill={C.pink} /><ellipse cx={32 + d} cy={y} rx={3.6} ry={2.4} fill={C.pink} /></>
);
const Head = ({ fill, r = 22, cy = 35 }: { fill: string; r?: number; cy?: number }) => <circle cx="32" cy={cy} r={r} fill={fill} />;

export const CHARACTER_ART: Record<CharacterId, ReactNode> = {
  // ---------- Animals ----------
  kangaroo: (
    <>
      <path d="M17 22 11-2q6-1 12 20ZM47 22l6-24q-6-1-12 20Z" fill={C.tan} />
      <path d="M16 15 13 4q3 0 6 9ZM48 15l3-11q-3 0-6 9Z" fill={C.pink} />
      <Head fill={C.tan} r={21} cy={36} />
      <ellipse cx="32" cy="46" rx="12" ry="9" fill={C.cream} />
      <Eyes y={32} d={9} />
      <ellipse cx="32" cy="41" rx="4" ry="3" fill={N} />
      <path d="M27 47q5 4 10 0" {...line} />
    </>
  ),
  fox: (
    <>
      <path d="M9 4 26 16 10 30ZM55 4 38 16l16 14Z" fill={C.orange} />
      <path d="M12 10l9 7-8 7ZM52 10l-9 7 8 7Z" fill={N} />
      <path d="M8 26q0-14 24-14t24 14L32 60Z" fill={C.orange} />
      <path d="M8 26q12 2 18 12l6 22ZM56 26q-12 2-18 12l-6 22Z" fill={C.white} />
      <Eyes y={30} d={10} />
      <circle cx="32" cy="53" r="4" fill={N} />
    </>
  ),
  panda: (
    <>
      <circle cx="13" cy="15" r="8" fill={N} /><circle cx="51" cy="15" r="8" fill={N} />
      <Head fill={C.white} />
      <ellipse cx="22" cy="32" rx="6" ry="8" transform="rotate(30 22 32)" fill={N} />
      <ellipse cx="42" cy="32" rx="6" ry="8" transform="rotate(-30 42 32)" fill={N} />
      <Eyes y={31} d={9} r={2.4} fill={C.white} />
      <ellipse cx="32" cy="41" rx="4" ry="2.8" fill={N} />
      <path d="M27 46q5 4 10 0" {...line} />
    </>
  ),
  penguin: (
    <>
      <path d="M32 6c16 0 24 14 24 30 0 16-10 24-24 24S8 52 8 36C8 20 16 6 32 6Z" fill={C.sky} />
      <path d="M32 18c8-6 18 0 18 10 0 14-8 26-18 26S14 42 14 28c0-10 10-16 18-10Z" fill={C.white} />
      <Eyes y={31} d={8} />
      <path d="M25 38h14l-7 8Z" fill={C.orange} />
      <Blush y={42} d={13} />
    </>
  ),
  tiger: (
    <>
      <circle cx="14" cy="15" r="8" fill={C.orange} /><circle cx="50" cy="15" r="8" fill={C.orange} />
      <circle cx="14" cy="15" r="4" fill={C.cream} /><circle cx="50" cy="15" r="4" fill={C.cream} />
      <Head fill={C.orange} />
      <path d="M26 13h4l2 9 2-9h4l-6 14ZM10 30l9 2-9 4ZM54 30l-9 2 9 4Z" fill={N} />
      <ellipse cx="32" cy="46" rx="12" ry="8" fill={C.white} />
      <Eyes y={32} d={9} />
      <path d="M28 40h8l-4 4Z" fill={C.pink} />
      <path d="M26 47q3 3 6 0 3 3 6 0" {...line} />
    </>
  ),
  lion: (
    <>
      <path d="M32 6c7-6 15 0 15 6 7-1 13 7 9 13 7 5 4 14-3 16 3 7-4 14-11 12-2 8-14 8-16 0-7 2-14-5-11-12-7-2-10-11-3-16-4-6 2-14 9-13 0-6 8-12 15-6Z" fill={C.orange} />
      <Head fill={C.yellow} r={16} cy={35} />
      <Eyes y={32} d={6.5} r={3} />
      <path d="M28 38h8l-4 4Z" fill={N} />
      <path d="M26 44q3 3 6 0 3 3 6 0" {...line} />
    </>
  ),
  koala: (
    <>
      <circle cx="12" cy="20" r="11" fill={C.grey} /><circle cx="52" cy="20" r="11" fill={C.grey} />
      <circle cx="12" cy="20" r="5.5" fill={C.pink} /><circle cx="52" cy="20" r="5.5" fill={C.pink} />
      <Head fill={C.grey} r={20} cy={37} />
      <Eyes y={33} d={9} r={3} />
      <rect x="26" y="34" width="12" height="15" rx="6" fill={N} />
      <path d="M26 53q6 3 12 0" {...line} />
    </>
  ),
  owl: (
    <>
      <path d="M10 6l14 10H10ZM54 6 40 16h14Z" fill={C.tan} />
      <rect x="9" y="12" width="46" height="48" rx="23" fill={C.tan} />
      <circle cx="22" cy="30" r="9.5" fill={C.white} /><circle cx="42" cy="30" r="9.5" fill={C.white} />
      <Eyes y={30} d={10} r={4} />
      <path d="M27 38h10l-5 8Z" fill={C.orange} />
      <path d="M19 47q13 9 26 0v9q-13 6-26 0Z" fill={C.cream} />
    </>
  ),
  raccoon: (
    <>
      <path d="M8 6l16 10-12 10ZM56 6 40 16l12 10Z" fill={C.grey} />
      <path d="M12 11l7 5-5 4ZM52 11l-7 5 5 4Z" fill={N} />
      <Head fill={C.grey} />
      <path d="M10 30q22-14 44 0-3 10-11 10-6 0-11-5-5 5-11 5-8 0-11-10Z" fill={N} />
      <Eyes y={30} d={10} r={2.8} fill={C.white} />
      <ellipse cx="32" cy="47" rx="11" ry="8" fill={C.white} />
      <ellipse cx="32" cy="43" rx="4" ry="3" fill={N} />
      <path d="M28 49q4 3 8 0" {...line} />
    </>
  ),
  frog: (
    <>
      <circle cx="19" cy="17" r="10" fill={C.green} /><circle cx="45" cy="17" r="10" fill={C.green} />
      <ellipse cx="32" cy="40" rx="26" ry="19" fill={C.green} />
      <circle cx="19" cy="17" r="6" fill={C.white} /><circle cx="45" cy="17" r="6" fill={C.white} />
      <circle cx="19" cy="18" r="3.4" fill={N} /><circle cx="45" cy="18" r="3.4" fill={N} />
      <path d="M14 40q18 16 36 0" {...line} />
      <Blush y={36} d={18} />
    </>
  ),
  capybara: (
    <>
      <circle cx="16" cy="16" r="6" fill={C.brown} /><circle cx="48" cy="16" r="6" fill={C.brown} />
      <rect x="9" y="14" width="46" height="46" rx="18" fill={C.brown} />
      <rect x="17" y="36" width="30" height="20" rx="10" fill={C.tan} />
      <circle cx="32" cy="7" r="7" fill={C.orange} />
      <path d="M32 0q5-4 9 0-4 4-9 0Z" fill={C.green} />
      <Sleepy y={28} d={9} />
      <path d="M27 42h3M34 42h3" {...line} />
      <path d="M28 49q4 3 8 0" {...line} />
    </>
  ),
  axolotl: (
    <>
      <path d="M12 26 2 20M11 33H0M12 40 2 46M52 26l10-6M53 33h11M52 40l10 6" stroke={C.coral} strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="32" cy="35" rx="22" ry="19" fill={C.pink} />
      <Eyes y={31} d={10} />
      <path d="M24 40q8 6 16 0" {...line} />
      <Blush y={39} d={15} />
    </>
  ),
  cat: (
    <>
      <path d="M10 4l17 12-15 12ZM54 4 37 16l15 12Z" fill={C.yellow} />
      <path d="M14 11l8 6-7 5ZM50 11l-8 6 7 5Z" fill={C.pink} />
      <Head fill={C.yellow} />
      <Eyes y={32} d={9} />
      <path d="M29 38h6l-3 3Z" fill={C.pink} />
      <path d="M26 44q3 3 6 0 3 3 6 0M6 38l12 2M6 45l12-1M58 38l-12 2M58 45l-12-1" {...line} />
    </>
  ),
  bunny: (
    <>
      <rect x="15" y="-4" width="11" height="30" rx="5.5" fill={C.white} transform="rotate(-8 20 22)" />
      <rect x="38" y="-4" width="11" height="30" rx="5.5" fill={C.white} transform="rotate(8 44 22)" />
      <rect x="18.5" y="1" width="4" height="20" rx="2" fill={C.pink} transform="rotate(-8 20 22)" />
      <rect x="41.5" y="1" width="4" height="20" rx="2" fill={C.pink} transform="rotate(8 44 22)" />
      <Head fill={C.white} r={21} cy={38} />
      <Eyes y={35} d={8} />
      <ellipse cx="32" cy="42" rx="3.4" ry="2.6" fill={C.pink} />
      <path d="M27 46q5 4 10 0" {...line} />
      <rect x="28.5" y="47" width="7" height="6" rx="1.5" fill={C.white} stroke={N} strokeWidth="2" />
    </>
  ),

  // ---------- Characters ----------
  detective: (
    <>
      <Head fill={C.sky} cy={37} r={21} />
      <path d="M4 22q28-8 56 0-2 4-8 4H12q-6 0-8-4Z" fill={C.brown} />
      <path d="M14 22q0-18 18-18t18 18Z" fill={C.brown} />
      <rect x="14" y="16" width="36" height="5" fill={N} />
      <circle cx="24" cy="36" r="3.4" fill={N} />
      <circle cx="41" cy="36" r="9" fill={C.white} stroke={N} strokeWidth="3.4" />
      <circle cx="41" cy="36" r="4.4" fill={N} />
      <path d="M48 43l9 9" stroke={N} strokeWidth="5" strokeLinecap="round" />
      <path d="M22 47q5 3 10 0" {...line} />
    </>
  ),
  astronaut: (
    <>
      <circle cx="32" cy="34" r="26" fill={C.white} />
      <rect x="4" y="28" width="6" height="14" rx="3" fill={C.coral} /><rect x="54" y="28" width="6" height="14" rx="3" fill={C.coral} />
      <rect x="13" y="17" width="38" height="31" rx="15" fill={C.sky} />
      <path d="M19 24q4-4 9-4" stroke={C.white} strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <Eyes y={32} d={8} />
      <Smile y={39} w={6} />
    </>
  ),
  pirate: (
    <>
      <Head fill={C.orange} cy={37} r={21} />
      <path d="M10 30q0-20 22-20t22 20Z" fill={RED} />
      <path d="M53 26l9 6-8 3ZM53 26l8-4-3 9Z" fill={RED} />
      <circle cx="22" cy="18" r="2.4" fill={C.white} /><circle cx="33" cy="15" r="2.4" fill={C.white} /><circle cx="44" cy="19" r="2.4" fill={C.white} />
      <path d="M12 31l40-6" stroke={N} strokeWidth="2.6" />
      <ellipse cx="41" cy="35" rx="6.5" ry="6" fill={N} />
      <circle cx="23" cy="36" r="3.4" fill={N} />
      <path d="M22 45q10 8 20 0" {...line} />
    </>
  ),
  scientist: (
    <>
      <path d="M8 22c-6-6 0-16 7-13 1-8 12-9 15-3 4-6 14-4 15 3 8-2 13 8 7 13Z" fill={C.white} />
      <Head fill={C.green} cy={38} r={20} />
      <path d="M18 56q14-6 28 0l2 8H16Z" fill={C.white} />
      <circle cx="23" cy="34" r="7" fill={C.white} stroke={N} strokeWidth="3.4" />
      <circle cx="41" cy="34" r="7" fill={C.white} stroke={N} strokeWidth="3.4" />
      <path d="M30 34h4" {...line} />
      <Eyes y={34} d={9} r={2.6} />
      <path d="M26 45q6 4 12 0" {...line} />
    </>
  ),
  adventurer: (
    <>
      <Head fill={C.coral} cy={38} r={21} />
      <ellipse cx="32" cy="22" rx="30" ry="6" fill={C.tan} />
      <path d="M15 22q0-17 17-17t17 17Z" fill={C.tan} />
      <rect x="15" y="15" width="34" height="5" fill={RED} />
      <Eyes y={35} d={8} />
      <path d="M23 43q9 8 18 0" {...line} />
      <path d="M16 55q16 8 32 0l-2 7H18Z" fill={C.yellow} />
    </>
  ),
  gamer: (
    <>
      <Head fill={C.lilac} cy={34} r={21} />
      <path d="M9 32q0-24 23-24t23 24" stroke={N} strokeWidth="4.5" fill="none" />
      <rect x="4" y="27" width="10" height="16" rx="5" fill={C.green} /><rect x="50" y="27" width="10" height="16" rx="5" fill={C.green} />
      <path d="M9 41q2 9 13 9" stroke={N} strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="23" cy="50" r="3" fill={N} />
      <Eyes y={30} d={8} />
      <path d="M28 39h8" {...line} />
      <rect x="18" y="49" width="28" height="14" rx="7" fill={C.white} />
      <path d="M25 53v6M22 56h6" stroke={N} strokeWidth="2.6" />
      <circle cx="38" cy="54" r="2" fill={RED} /><circle cx="41" cy="58" r="2" fill={N} />
    </>
  ),
  chef: (
    <>
      <path d="M14 22c-8-2-8-14 1-14 1-8 12-10 17-4 5-6 16-4 17 4 9 0 9 12 1 14v4H14Z" fill={C.white} />
      <Head fill={C.pink} cy={42} r={20} />
      <rect x="12" y="20" width="40" height="7" fill={C.white} />
      <Eyes y={38} d={8} />
      <path d="M32 44c-4-3-10-2-13 2 4 1 9 1 13-2 4 3 9 3 13 2-3-4-9-5-13-2Z" fill={N} />
      <path d="M27 51q5 3 10 0" {...line} />
    </>
  ),
  dj: (
    <>
      <path d="M8 34q0-26 24-26t24 26" stroke={N} strokeWidth="4.5" fill="none" />
      <Head fill={C.yellow} cy={36} r={21} />
      <rect x="2" y="26" width="12" height="18" rx="6" fill={RED} /><rect x="50" y="26" width="12" height="18" rx="6" fill={RED} />
      <path d="M15 27h34v3q-1 9-8 9t-8-7h-2q-1 7-8 7t-8-9Z" fill={N} />
      <path d="M19 31l4-2" stroke={C.white} strokeWidth="2" strokeLinecap="round" />
      <path d="M25 46q7 5 14 0" {...line} />
    </>
  ),
  superhero: (
    <>
      <path d="M12 44 2 62h60L52 44Z" fill={RED} />
      <Head fill={C.yellow} cy={34} r={21} />
      <path d="M11 30q21-8 42 0v5q-4 5-12 5-6 0-9-4-3 4-9 4-8 0-12-5Z" fill={RED} />
      <Eyes y={33} d={9} r={3.4} fill={C.white} />
      <Eyes y={33} d={9} r={1.8} />
      <path d="M22 45q10 7 20 0" {...line} />
      <path d="M32 0l3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1Z" fill={C.yellow} stroke={N} strokeWidth="2" strokeLinejoin="round" />
    </>
  ),
  wizard: (
    <>
      <path d="M32-6 16 24h34Z" fill={C.lilac} />
      <path d="M32-6q12 2 14 12-6-6-12-6Z" fill={C.lilac} />
      <ellipse cx="32" cy="24" rx="27" ry="5" fill={C.lilac} />
      <path d="M30 6l1.6 3.4 3.4.6-2.5 2.4.6 3.6-3.1-1.7-3.1 1.7.6-3.6-2.5-2.4 3.4-.6Z" fill={C.yellow} />
      <Head fill={C.sky} cy={38} r={18} />
      <Eyes y={34} d={7} />
      <path d="M14 40q2 22 18 22t18-22q-8 6-18 6t-18-6Z" fill={C.white} />
      <path d="M27 44q5 3 10 0" {...line} />
    </>
  ),
  ninja: (
    <>
      <Head fill={C.lilac} cy={35} r={23} />
      <rect x="11" y="25" width="42" height="14" rx="7" fill={C.cream} />
      <Eyes y={32} d={9} />
      <rect x="9" y="17" width="46" height="6" fill={RED} />
      <path d="M53 20q8 2 10 10M53 20q8-4 11 2" stroke={RED} strokeWidth="4" fill="none" strokeLinecap="round" />
    </>
  ),
  rockstar: (
    <>
      <path d="M10 26 6 6l10 8 4-12 7 10 5-12 5 12 7-10 4 12 10-8-4 20Z" fill={C.coral} />
      <Head fill={C.pink} cy={37} r={21} />
      <path d="M24 27l2.4 4.8 5.3.8-3.8 3.7.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.7 5.3-.8Z" fill={C.yellow} stroke={N} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M40 27l2.4 4.8 5.3.8-3.8 3.7.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.7 5.3-.8Z" fill={C.yellow} stroke={N} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M24 46h16" {...line} />
      <path d="M32 46h7v5a3.5 3.5 0 0 1-7 0Z" fill={RED} />
    </>
  ),

  // ---------- Fantasy ----------
  dragon: (
    <>
      <path d="M16 16 10 0l14 10ZM48 16l6-16-14 10Z" fill={C.yellow} />
      <path d="M26 14l6-10 6 10Z" fill={C.orange} />
      <Head fill={C.coral} cy={35} r={22} />
      <path d="M18 42q14-6 28 0-2 12-14 12T18 42Z" fill={C.yellow} />
      <Eyes y={30} d={9} />
      <path d="M27 42v1M37 42v1" {...line} strokeWidth="3" />
      <path d="M58 44q4 6 0 10-2-4-6-4 4-2 6-6Z" fill={C.yellow} />
      <path d="M27 51q5 3 10 0" {...line} />
    </>
  ),
  alien: (
    <>
      <path d="M22 12 16 0M42 12l6-12" stroke={C.green} strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="16" cy="0" r="4" fill={C.yellow} /><circle cx="48" cy="0" r="4" fill={C.yellow} />
      <path d="M32 8c16 0 24 12 24 24 0 16-12 28-24 28S8 48 8 32C8 20 16 8 32 8Z" fill={C.green} />
      <ellipse cx="21" cy="32" rx="7" ry="9" transform="rotate(25 21 32)" fill={N} />
      <ellipse cx="43" cy="32" rx="7" ry="9" transform="rotate(-25 43 32)" fill={N} />
      <circle cx="20" cy="29" r="2.2" fill={C.white} /><circle cx="42" cy="29" r="2.2" fill={C.white} />
      <path d="M27 48q5 3 10 0" {...line} />
    </>
  ),
  robot: (
    <>
      <path d="M32 10V2" stroke={N} strokeWidth="3.4" />
      <circle cx="32" cy="0" r="4.5" fill={RED} />
      <rect x="4" y="26" width="6" height="16" rx="2" fill={N} /><rect x="54" y="26" width="6" height="16" rx="2" fill={N} />
      <rect x="9" y="10" width="46" height="48" rx="8" fill={C.grey} />
      <rect x="15" y="22" width="13" height="12" rx="2" fill={C.white} /><rect x="36" y="22" width="13" height="12" rx="2" fill={C.white} />
      <rect x="18.5" y="25" width="6" height="6" fill={N} /><rect x="39.5" y="25" width="6" height="6" fill={N} />
      <rect x="18" y="41" width="28" height="10" rx="2" fill={N} />
      <path d="M25 41v10M32 41v10M39 41v10" stroke={C.grey} strokeWidth="2.4" />
    </>
  ),
  ghost: (
    <>
      <path d="M10 58V30a22 22 0 0 1 44 0v28l-7-6-7 6-8-6-8 6-7-6Z" fill={C.white} transform="rotate(-6 32 34)" />
      <path d="M8 38q-6 2-6 8M56 38q6 2 6 8" stroke={C.white} strokeWidth="6" strokeLinecap="round" fill="none" />
      <Eyes y={28} d={8} r={4} />
      <ellipse cx="32" cy="40" rx="5" ry="6.5" fill={N} />
      <Blush y={36} d={14} />
    </>
  ),
  monster: (
    <>
      <path d="M14 18 8 2l14 10ZM50 18l6-16-14 10Z" fill={C.white} />
      <path d="M8 60V34q0-26 24-26t24 26v26l-6-5-6 5-6-5-6 5-6-5-6 5-6-5Z" fill={C.lilac} />
      <circle cx="32" cy="28" r="11" fill={C.white} />
      <circle cx="33" cy="29" r="5" fill={N} />
      <path d="M18 43h28q0 10-14 10T18 43Z" fill={N} />
      <path d="M22 43l3 5 3-5M36 43l3 5 3-5" fill={C.white} />
    </>
  ),
  dinosaur: (
    <>
      <path d="M20 10l4-10 6 8 4-10 5 10 6-6 1 12Z" fill={C.orange} />
      <path d="M10 60V32q0-22 22-22t22 22v28Z" fill={C.green} />
      <path d="M18 60V46q14-6 28 0v14Z" fill={C.yellow} />
      <Eyes y={28} d={9} />
      <path d="M22 38q10 6 20 0" {...line} />
      <path d="M26 39l2 4 2-3M34 40l2 3 2-4" fill={C.white} />
    </>
  ),
  unicorn: (
    <>
      <path d="M28 14l4-18 4 18Z" fill={C.yellow} />
      <path d="M29 9l6-2M30 3l4-1" stroke={N} strokeWidth="2" strokeLinecap="round" />
      <path d="M13 20 9 6l12 8ZM51 20l4-14-12 8Z" fill={C.white} />
      <Head fill={C.white} cy={37} r={21} />
      <path d="M44 16q14 4 14 18 0 10-6 18-2-10-8-14Z" fill={C.pink} />
      <path d="M46 22q8 4 8 14-2-6-8-8Z" fill={C.sky} />
      <path d="M48 32q4 4 4 12-2-4-5-6Z" fill={C.yellow} />
      <Eyes y={34} d={8} />
      <Smile y={42} w={6} />
      <Blush y={41} d={14} />
    </>
  ),
  sloth: (
    <>
      <Head fill={C.tan} r={23} cy={35} />
      <ellipse cx="32" cy="37" rx="17" ry="14" fill={C.cream} />
      <ellipse cx="22" cy="33" rx="7" ry="4.5" transform="rotate(-20 22 33)" fill={C.brown} />
      <ellipse cx="42" cy="33" rx="7" ry="4.5" transform="rotate(20 42 33)" fill={C.brown} />
      <Sleepy y={32} d={10} />
      <ellipse cx="32" cy="39" rx="3.6" ry="2.6" fill={N} />
      <path d="M26 44q6 4 12 0" {...line} />
    </>
  ),
  yeti: (
    <>
      <path d="M32 4l5 6 7-4 2 8 8-1-2 8 7 3-5 6 5 6-7 3 2 8-8-1-2 8-7-4-5 6-5-6-7 4-2-8-8 1 2-8-7-3 5-6-5-6 7-3-2-8 8 1 2-8 7 4Z" fill={C.white} />
      <path d="M16 6l4 10-8-2ZM48 6l-4 10 8-2Z" fill={C.cream} />
      <ellipse cx="32" cy="36" rx="16" ry="15" fill={C.sky} />
      <Eyes y={31} d={7} />
      <path d="M22 39h20q0 10-10 10T22 39Z" fill={N} />
      <path d="M25 39l2 4 2-4M35 39l2 4 2-4" fill={C.white} />
    </>
  ),
  vampire: (
    <>
      <path d="M4 60 10 30l22 24 22-24 6 30Z" fill={RED} />
      <Head fill={C.lilac} cy={34} r={20} />
      <path d="M12 26q0-14 20-14t20 14q-10-4-14 0l-6 6-6-6q-4-4-14 0Z" fill={N} />
      <Eyes y={32} d={8} />
      <path d="M24 42q8 5 16 0" {...line} />
      <path d="M26 43l2.5 6 2.5-5.5ZM33 43.5l2.5 5.5 2.5-6Z" fill={C.white} />
    </>
  ),

  // ---------- Party ----------
  disco: (
    <>
      <path d="M32 -4V10" stroke={N} strokeWidth="3" />
      <circle cx="32" cy="35" r="25" fill={C.grey} />
      <path d="M14 22h8v8h-8ZM30 14h8v8h-8ZM42 22h8v8h-8ZM10 40h8v8h-8ZM46 40h8v8h-8ZM22 52h8v6h-8ZM38 50h8v8h-8Z" fill={C.white} />
      <path d="M26 30h6v6h-6Z" fill={C.sky} />
      <Eyes y={34} d={8} />
      <Smile y={41} w={6} />
      <path d="M52 8l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" fill={C.yellow} />
    </>
  ),
  cupcake: (
    <>
      <circle cx="32" cy="2" r="5" fill={RED} />
      <path d="M8 30c-4-8 4-14 10-12 0-8 10-12 14-6 4-6 14-2 14 6 6-2 14 4 10 12Z" fill={C.pink} />
      <path d="M8 30h48l-6 30H14Z" fill={C.yellow} />
      <path d="M19 31l3 29M32 31v29M45 31l-3 29" stroke={C.orange} strokeWidth="3.4" />
      <Eyes y={39} d={9} />
      <path d="M26 46q6 5 12 0" {...line} />
    </>
  ),
  cactus: (
    <>
      <path d="M14 40V24a5 5 0 0 1 10 0v12M50 34V20a5 5 0 0 0-10 0v10" stroke={C.green} strokeWidth="9" strokeLinecap="round" fill="none" />
      <rect x="18" y="10" width="28" height="42" rx="14" fill={C.green} />
      <circle cx="32" cy="8" r="6" fill={C.pink} /><circle cx="32" cy="8" r="2.4" fill={C.yellow} />
      <path d="M14 50h36l-4 12H18Z" fill={C.orange} />
      <rect x="12" y="46" width="40" height="6" fill={C.coral} />
      <Eyes y={27} d={6} r={3} />
      <path d="M27 34q5 4 10 0" {...line} />
    </>
  ),
  pizza: (
    <>
      <path d="M6 10q26-10 52 0L32 62Z" fill={C.yellow} />
      <path d="M4 10q28-12 56 0l-3 7q-25-10-50 0Z" fill={C.tan} />
      <circle cx="44" cy="24" r="4.5" fill={C.coral} /><circle cx="33" cy="50" r="4" fill={C.coral} /><circle cx="18" cy="23" r="3.5" fill={C.coral} />
      <Eyes y={28} d={6} r={3} />
      <path d="M26 36q6 5 12 0" {...line} />
    </>
  ),
  donut: (
    <>
      <path fillRule="evenodd" d="M32 8a26 26 0 1 1 0 52 26 26 0 1 1 0-52Zm0 20a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z" fill={C.tan} />
      <path fillRule="evenodd" d="M32 11c13 0 23 9 23 20 0 6-4 5-6 9-2 5-5 2-8 6-3 3-6 0-9 0s-6 3-9 0c-3-4-6-1-8-6-2-4-6-3-6-9 0-11 10-20 23-20Zm0 17a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z" fill={C.pink} />
      <path d="M18 20l3 2M44 17l-2 3M50 30l-3 1M14 32l3-1M38 44l2 2" stroke={C.yellow} strokeWidth="3" strokeLinecap="round" />
      <path d="M24 18l3-1M41 26l2 2" stroke={C.sky} strokeWidth="3" strokeLinecap="round" />
      <Eyes y={21} d={6} r={3} />
      <path d="M27 49q5 4 10 0" {...line} />
    </>
  ),
  balloon: (
    <>
      <path d="M32 50q-4 6 2 10t0 8" stroke={N} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <ellipse cx="32" cy="28" rx="21" ry="25" fill={C.coral} />
      <path d="M28 52h8l-4-5Z" fill={C.coral} />
      <path d="M19 16q3-6 9-8" stroke={C.white} strokeWidth="4" strokeLinecap="round" fill="none" />
      <Eyes y={27} d={8} />
      <Smile y={34} w={6} />
    </>
  ),
  popcorn: (
    <>
      <circle cx="17" cy="20" r="8" fill={C.cream} /><circle cx="30" cy="13" r="9" fill={C.cream} />
      <circle cx="45" cy="17" r="8" fill={C.cream} /><circle cx="24" cy="24" r="7" fill={C.yellow} /><circle cx="40" cy="25" r="7" fill={C.yellow} />
      <path d="M8 26h48l-6 36H14Z" fill={C.white} />
      <path d="M19 26l3 36h8V26ZM45 26l-3 36h-6V26Z" fill={RED} />
      <circle cx="26" cy="40" r="3" fill={N} /><circle cx="38" cy="40" r="3" fill={N} />
      <path d="M27 47q5 4 10 0" stroke={C.white} strokeWidth="3.4" fill="none" strokeLinecap="round" />
      <path d="M27 47q5 4 10 0" {...line} strokeWidth="2.4" />
    </>
  ),
  avocado: (
    <>
      <path d="M32 2c10 0 14 10 18 22 4 10 8 16 8 22 0 10-10 16-26 16S6 56 6 46c0-6 4-12 8-22C18 12 22 2 32 2Z" fill={C.green} />
      <path d="M32 9c7 0 10 8 13 17 3 8 6 13 6 19 0 7-8 11-19 11s-19-4-19-11c0-6 3-11 6-19C22 17 25 9 32 9Z" fill={C.cream} />
      <circle cx="32" cy="44" r="9" fill={C.brown} />
      <Eyes y={26} d={6} r={3} />
      <path d="M28 32q4 3 8 0" {...line} />
    </>
  ),
};
