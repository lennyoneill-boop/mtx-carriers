const dark = "#273441",
  glass = "#92bbc9",
  black = "#172331"
function Tire({ x, r = 10, y = 61 }: { x: number; r?: number; y?: number }) {
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      <circle r={r} fill={black} />
      <circle
        r={r - 0.65}
        stroke="#47515a"
        strokeWidth="1.5"
        strokeDasharray="2 1"
        fill="none"
      />
      <circle r={r * 0.65} fill="#0d1924" />
      <circle r={r * 0.48} fill="#a9b5bf" />
      <circle r={r * 0.32} fill="#e6e9e9" />
      <circle r={r * 0.17} fill="#687885" />
    </g>
  )
}
export function Machine({ n }: { n: number }) {
  return (
    <svg
      aria-hidden="true"
      className="machine"
      viewBox="0 0 148 80"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="75" cy="72" rx="64" ry="2.8" fill="#8392a4" opacity=".18" />
      <path d="M8 72H142" stroke="#8794a1" opacity=".45" />
      {n === 0 ? (
        <g>
          <path fill="#202f3a" d="M20 47h76l4 17H26Z" />
          <path
            fill="#f3a000"
            d="M15 44l9-6h27l7 10h28l12-7 6 13-5 6H18l-4-3Z"
          />
          <path fill="#ffc32b" d="M14 46h36v9H14Z" />
          <path
            stroke="#95611c"
            strokeWidth="1.6"
            d="M20 48h9m-9 3h9m26 3h13"
          />
          <path stroke={dark} strokeWidth="3" d="M74 45l40-25" />
          <path stroke="#a4abb1" strokeWidth="2" d="M76 43l20-12" />
          <path d="M32 41L110 9l3 8-80 30Z" fill="#ca7400" />
          <path d="M35 38L108 9l3 6-77 30Z" fill="#ffb510" />
          <path d="M87 17l22-9 4 9-22 8Z" fill={dark} />
          <path d="M92 17l15-6" stroke="#698799" strokeWidth="2" />
          <path d="M113 12l10 17-4 3-10-16Z" fill="#faa60b" />
          <path d="M115 24h6v20h22v2h-26V30h-3Z" fill={black} />
          <path stroke="#4a5961" strokeWidth="2" d="M121 40h18" />
          <path fill={dark} d="M41 45l3-20h21l8 22-4 8H45Z" />
          <path d="M47 28h9v15H45Zm11 0h5l6 15H58Z" fill={glass} />
          <path fill="#d9ebec" d="M47 28h8L46 38Zm12 0h3l2 6Z" />
          <path stroke="#647e8d" d="M58 46v6M48 47h4" />
          <path d="M42 24h25v3H42Z" fill="#0e1821" />
          <path stroke={dark} strokeWidth="2" d="M64 25v-5M73 36h3v6" />
          <path
            d="M22 54q12-16 25 0m28 0q12-16 25 0"
            stroke="#39464d"
            strokeWidth="4"
          />
          <Tire x={34} r={11} />
          <Tire x={87} r={11} />
        </g>
      ) : n === 1 ? (
        <g>
          <path d="M28 57h63v8H28Z" fill={black} />
          <path d="M22 51l8-11h28l15 8 11-1 9 9H21Z" fill="#1262a4" />
          <path d="M23 46h39l6 8H20Z" fill="#248fda" />
          <path
            stroke="#164972"
            strokeWidth="1.6"
            d="M27 48h10m-11 3h11m10-3h9m-9 3h9"
          />
          <path stroke={dark} strokeWidth="3" d="M48 42L89 16l26 17" />
          <path stroke="#aebfcb" strokeWidth="2" d="M64 32l23-15" />
          <path stroke="#09569d" strokeWidth="8" d="M48 42L87 11l26 17" />
          <path stroke="#3a9fec" strokeWidth="5.5" d="M47 41L86 10l27 17" />
          <path stroke="#07609e" strokeWidth="5" d="M113 27l10-8" />
          <path d="M64 27l14-11" stroke={dark} strokeWidth="3" />
          <circle cx="87" cy="11" r="3" fill={dark} />
          <circle cx="113" cy="27" r="2" fill={dark} />
          <path
            stroke={dark}
            strokeWidth="1.5"
            d="M119 5h21v16h-21Zm0 7h21m-15-7v15m9-15v15"
          />
          <path d="M117 20h25v4h-25Z" fill="#175787" />
          <path fill={dark} d="M47 56h22v5H47Z" />
          <Tire x={35} r={10} y={62} />
          <Tire x={79} r={10} y={62} />
        </g>
      ) : n === 2 ? (
        <g>
          <rect x="36" y="52" width="77" height="15" rx="3" fill="#0c6f64" />
          <path fill="#1aaa88" d="M38 51h73v10H38Z" />
          <path
            d="M55 51v10m38-10v10m-29-6h20m-20 3h20"
            stroke="#166557"
            strokeWidth="1.5"
          />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={"translate(0 " + i * 10 + ")"}>
              <path stroke="#3e565e" strokeWidth="4" d="M49 21l51 10" />
              <path stroke="#88979c" strokeWidth="4" d="M49 31l51-10" />
              <circle cx="74" cy="26" r="1.9" fill={dark} />
            </g>
          ))}
          <path
            stroke="#148470"
            strokeWidth="2"
            d="M34 18V4h82v14M34 11h82m-68-7v14M64 4v14M83 4v14M101 4v14"
          />
          <rect x="32" y="17" width="87" height="5" rx="1" fill="#0a926f" />
          <path d="M91 15V9h9v6Z" fill={dark} />
          <Tire x={46} r={7} y={65} />
          <Tire x={103} r={7} y={65} />
        </g>
      ) : (
        <g>
          <path d="M3 50h96v6H3Z" fill={dark} />
          <path stroke="#93a2ad" strokeWidth="2" d="M3 50h92" />
          <path
            stroke="#f0593a"
            strokeWidth="1.5"
            strokeDasharray="6 6"
            d="M4 52h91"
          />
          <path
            d="M9 55h39l-2 7H9Zm43 0h5v12h-5ZM73 55h65v10H73Z"
            fill={black}
          />
          <path
            d="M95 55V23h8q10 0 14 9l7 12 13 3q6 2 6 8v7H93Z"
            fill="#c43422"
          />
          <path
            d="M100 26h9l7 6-16 2ZM96 37h23l5 10 17 3v6H96Z"
            fill="#ef4a30"
          />
          <path d="M108 34h9l6 12h-15Z" fill={dark} />
          <path d="M110 36h6l4 8h-10Z" fill={glass} />
          <path
            d="M100 35v21m7-8v8h15v-8m-12 2h4m10-7h3v5"
            stroke="#932d27"
            strokeWidth="1.5"
          />
          <path d="M97 23h10l5 3H97Z" fill="#ff7454" />
          <path fill="#aebac2" d="M96 58h23v7H96Zm41 0h8v6h-8Z" />
          <path
            stroke="#485e6a"
            strokeWidth="2"
            d="M91 27v24m9 10h17m23-10v5"
          />
          <path stroke="#ffdf87" strokeWidth="2.5" d="M136 54h3" />
          {[16, 31, 74, 89, 130].map((x) => (
            <Tire key={x} r={7.4} x={x} y={64} />
          ))}
        </g>
      )}
    </svg>
  )
}
