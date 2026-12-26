import { hue } from "./ui";

const FILL = ["#6a9fdc", "#e0a86a", "#6dbcb4", "#a596d4", "#d58fa5", "#94a3b8"];
const EDGE = ["#3f74b3", "#b57d3f", "#42908a", "#7565a8", "#a85f77", "#64748b"];
const NAME = ["#1b4a86", "#7a4a12", "#14605a", "#4d3b85", "#7f2f4a", "#3f4e63"];
const iso = (x: number, y: number) => `matrix(.866 .5 -.866 .5 ${x} ${y})`;
const W = 180, H = 230, CX = 236, TOP = 14, RISE = 186;

/** Chia mặt tờ hồ sơ thành n ô: lẻ thì ô đầu rộng cả hàng. */
function cells(n: number) {
  const rows = Math.ceil(n / 2);
  const h = (H - 34 - 10 * (rows - 1)) / rows;
  return Array.from({ length: n }, (_, i) => {
    const wide = n % 2 === 1 && i === 0;
    const k = n % 2 === 1 ? i + 1 : i;
    return { x: wide || k % 2 === 0 ? 14 : 95, y: 17 + Math.floor(k / 2) * (h + 10), w: wide ? 152 : 71, h };
  });
}

export interface Block { ids: string[]; on: boolean }

/** Mỗi gói là một tờ hồ sơ. Nhóm việc đã duyệt được nhấc lên thành một khối dùng chung.
 *  `plain`: hình minh họa, chưa có kết quả gom việc nên không có dấu đã duyệt. */
export function Sheets({ tenders, blocks, label, plain }: { tenders: string[]; blocks: Block[]; label?: string; plain?: boolean }) {
  const shown = tenders.slice(0, 5);
  const some = blocks.slice(0, 8);
  const gap = shown.length > 3 ? RISE / shown.length : 62;
  const at = cells(some.length);
  return (
    <svg className="sheets" viewBox="0 0 440 420" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <ellipse cx={CX - 20} cy={TOP + gap * shown.length + 128} rx={200} ry={74} fill="#0f2f55" opacity={0.13} />
      {shown.map((t, i) => ({ t, y: TOP + (i + 1) * gap })).reverse().map(({ t, y }) => (
        <g key={t}>
          <rect transform={iso(CX, y + 9)} width={W} height={H} rx={16} fill={EDGE[hue(t)]} opacity={0.8} />
          <g transform={iso(CX, y)}>
            <rect width={W} height={H} rx={16} fill={FILL[hue(t)]} opacity={0.85} />
            <rect x={1} y={1} width={W - 2} height={H - 2} rx={15} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={2} />
            {some.map((b, n) => b.ids.includes(t) && <rect key={n} x={at[n].x} y={at[n].y} width={at[n].w} height={at[n].h} rx={7} fill="#fff" opacity={0.5} />)}
          </g>
          <text x={CX + 164} y={y + 97} fontSize={19} fontWeight={700} fill={NAME[hue(t)]}>{t}</text>
        </g>
      ))}
      {some.map((b, n) => {
        const { x, y, w, h } = at[n];
        const px = CX + 0.866 * (x + w / 2 - y - h / 2), py = TOP + 0.5 * (x + w / 2 + y + h / 2);
        return (
          <g key={n} className={`lift ${b.on ? "on" : ""}`}>
            <line x1={px} y1={py} x2={px} y2={py + gap} stroke="#13233a" strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="3 4" />
            <rect transform={iso(CX, TOP + 8)} x={x} y={y} width={w} height={h} rx={7} fill="#0b1f3b" />
            <rect transform={iso(CX, TOP)} x={x} y={y} width={w} height={h} rx={7} fill="#1c3f70" />
            {!plain && <path transform={`${iso(CX, TOP)} translate(${x + w / 2} ${y + h / 2}) rotate(-45) translate(-12 -12)`} d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />}
          </g>
        );
      })}
    </svg>
  );
}
