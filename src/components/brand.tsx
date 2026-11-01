"use client";

/**
 * ShopFlow brand assets — hand-drawn-feel SVGs in the market-stall palette.
 * All inline so they stay crisp, theme-aware and transparent.
 */

// ── Logo: chat bubble shaped like a shop awning ─────────────────────────────

export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect width="48" height="48" rx="13" fill="var(--canopy)" />
      <path d="M9 17.5 L12 9 H36 L39 17.5 Z" fill="var(--marigold)" />
      <path d="M9 17.5h30v2.2a3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.2 0Z" fill="#fff" opacity="0.92" />
      <path d="M12 24v9.5A5.5 5.5 0 0 0 17.5 39h13a5.5 5.5 0 0 0 5.5-5.5V24" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M20 39v-6.4a4 4 0 0 1 8 0V39" stroke="var(--marigold)" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Wordmark({ size = 36, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className={`font-heading text-[1.35rem] font-bold tracking-tight ${dark ? "text-white" : "text-foreground"}`}>
        Shop<span className="text-marigold">Flow</span>
      </span>
    </span>
  );
}

// ── Botti, the shopkeeper-bot mascot ────────────────────────────────────────

export function BotMascot({
  size = 120,
  mood = "happy", // happy | wave | thinking | sleepy | sorry
  className = "",
}: {
  size?: number;
  mood?: "happy" | "wave" | "thinking" | "sleepy" | "sorry";
  className?: string;
}) {
  const eye = (cx: number, cy: number) =>
    mood === "sleepy" ? (
      <path d={`M${cx - 5} ${cy} q5 4 10 0`} stroke="#1c2a24" strokeWidth="3" strokeLinecap="round" fill="none" />
    ) : mood === "sorry" ? (
      <>
        <circle cx={cx} cy={cy} r="4" fill="#1c2a24" />
        <path d={`M${cx - 6} ${cy - 8} q6 -4 12 0`} stroke="#1c2a24" strokeWidth="2.6" strokeLinecap="round" fill="none" transform={`rotate(-12 ${cx} ${cy - 6})`} />
      </>
    ) : (
      <>
        <circle cx={cx} cy={cy} r="4.4" fill="#1c2a24" />
        <circle cx={cx + 1.6} cy={cy - 1.6} r="1.4" fill="#fff" />
      </>
    );

  return (
    <svg width={size} height={size * 1.08} viewBox="0 0 120 130" fill="none" className={className} aria-hidden="true">
      {/* antenna */}
      <line x1="60" y1="12" x2="60" y2="24" stroke="var(--canopy)" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="60" cy="9" r="6" fill="var(--marigold)" />
      {/* head */}
      <rect x="30" y="22" width="60" height="46" rx="16" fill="var(--canopy)" />
      <rect x="38" y="30" width="44" height="30" rx="11" fill="#f6efdf" />
      {eye(50, 44)}
      {eye(70, 44)}
      {/* mouth */}
      {mood === "happy" || mood === "wave" ? (
        <path d="M54 51 q6 5 12 0" stroke="#1c2a24" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      ) : mood === "thinking" ? (
        <circle cx="60" cy="52" r="2.6" fill="#1c2a24" />
      ) : mood === "sorry" ? (
        <path d="M54 53 q6 -4 12 0" stroke="#1c2a24" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      ) : (
        <path d="M56 52 h8" stroke="#1c2a24" strokeWidth="2.8" strokeLinecap="round" />
      )}
      {/* ears */}
      <rect x="24" y="38" width="7" height="14" rx="3.5" fill="var(--marigold)" />
      <rect x="89" y="38" width="7" height="14" rx="3.5" fill="var(--marigold)" />
      {/* body + apron */}
      <rect x="36" y="70" width="48" height="44" rx="15" fill="var(--canopy)" />
      <path d="M46 84 h28 v14 a6 6 0 0 1 -6 6 h-16 a6 6 0 0 1 -6 -6 Z" fill="#f6efdf" />
      <path d="M46 84 h28" stroke="var(--marigold)" strokeWidth="3" strokeLinecap="round" />
      <path d="M52 84 v20 M68 84 v20" stroke="#e3d9c2" strokeWidth="2" strokeLinecap="round" />
      {/* left arm */}
      <rect x="22" y="76" width="14" height="7" rx="3.5" fill="var(--marigold)" />
      {/* right arm (wave) */}
      {mood === "wave" ? (
        <>
          <rect x="84" y="66" width="7" height="20" rx="3.5" fill="var(--marigold)" transform="rotate(24 87 76)" />
          <circle cx="95" cy="64" r="5" fill="var(--marigold)" />
        </>
      ) : (
        <rect x="84" y="76" width="14" height="7" rx="3.5" fill="var(--marigold)" />
      )}
      {/* feet */}
      <rect x="44" y="114" width="12" height="7" rx="3.5" fill="#1c2a24" />
      <rect x="64" y="114" width="12" height="7" rx="3.5" fill="#1c2a24" />
      {/* thinking bubble */}
      {mood === "thinking" && (
        <g>
          <circle cx="102" cy="22" r="3" fill="var(--marigold)" />
          <circle cx="110" cy="14" r="4.5" fill="var(--marigold)" />
        </g>
      )}
    </svg>
  );
}

// ── How-it-works illustrations ──────────────────────────────────────────────

export function IlloBuildShop({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 140" fill="none" className={className} aria-hidden="true">
      <rect x="30" y="34" width="140" height="88" rx="10" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3.5" />
      <path d="M26 52 L34 24 H166 L174 52 Z" fill="var(--marigold)" stroke="var(--canopy)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M30 52 v8 a8 8 0 0 0 16 0 v-8 a8 8 0 0 0 -16 0Z M62 52 v8 a8 8 0 0 0 16 0 v-8 a8 8 0 0 0 -16 0Z M94 52 v8 a8 8 0 0 0 16 0 v-8 a8 8 0 0 0 -16 0Z M126 52 v8 a8 8 0 0 0 16 0 v-8 a8 8 0 0 0 -16 0Z M158 52 v8 a8 8 0 0 0 12 -6 v-10" fill="#fff" opacity="0.85" />
      <rect x="46" y="76" width="30" height="34" rx="4" fill="var(--accent)" stroke="var(--canopy)" strokeWidth="3" />
      <rect x="86" y="86" width="26" height="24" rx="4" fill="var(--secondary)" stroke="var(--canopy)" strokeWidth="3" />
      <circle cx="142" cy="94" r="14" fill="var(--marigold)" stroke="var(--canopy)" strokeWidth="3" />
      <path d="M50 92 h22 M50 100 h22" stroke="var(--canopy)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M92 96 h14" stroke="var(--canopy)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M136 94 l4 4 8 -9" stroke="var(--canopy)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IlloConnectChat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 140" fill="none" className={className} aria-hidden="true">
      <rect x="70" y="14" width="60" height="112" rx="14" fill="var(--canopy)" />
      <rect x="76" y="22" width="48" height="96" rx="9" fill="#f6efdf" />
      <rect x="92" y="16.5" width="16" height="4" rx="2" fill="var(--marigold)" />
      <rect x="82" y="34" width="30" height="12" rx="6" fill="#dfeee4" />
      <rect x="88" y="52" width="30" height="12" rx="6" fill="var(--marigold)" />
      <rect x="82" y="70" width="30" height="12" rx="6" fill="#dfeee4" />
      <rect x="88" y="88" width="30" height="12" rx="6" fill="var(--marigold)" />
      {/* link chain */}
      <rect x="24" y="52" width="28" height="20" rx="7" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3" />
      <rect x="24" y="76" width="28" height="20" rx="7" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3" />
      <path d="M54 62 q12 -14 22 -6" stroke="var(--marigold)" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 7" fill="none" />
      <path d="M54 86 q12 14 22 6" stroke="var(--marigold)" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 7" fill="none" />
    </svg>
  );
}

export function IlloAgentReply({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 140" fill="none" className={className} aria-hidden="true">
      <rect x="56" y="34" width="60" height="34" rx="14" fill="var(--marigold)" />
      <path d="M70 66 l-6 12 16 -12" fill="var(--marigold)" />
      <path d="M70 46 h32 M70 54 h22" stroke="#3d2a08" strokeWidth="3.4" strokeLinecap="round" />
      <rect x="112" y="56" width="34" height="30" rx="10" fill="var(--canopy)" />
      <rect x="118" y="62" width="22" height="18" rx="6" fill="#f6efdf" />
      <circle cx="125" cy="70" r="2.6" fill="#1c2a24" />
      <circle cx="133" cy="70" r="2.6" fill="#1c2a24" />
      <path d="M126 75 q4 3 8 0" stroke="#1c2a24" strokeWidth="2" strokeLinecap="round" fill="none" />
      <rect x="120" y="90" width="18" height="18" rx="6" fill="var(--canopy)" />
      <path d="M116 96 h-12" stroke="var(--marigold)" strokeWidth="4" strokeLinecap="round" />
      <rect x="128" y="108" width="8" height="6" rx="3" fill="#1c2a24" />
      <path d="M24 96 q10 22 32 24" stroke="var(--canopy)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" fill="none" />
      <circle cx="30" cy="42" r="4" fill="var(--marigold)" opacity="0.7" />
      <circle cx="44" cy="28" r="2.6" fill="var(--canopy)" opacity="0.5" />
    </svg>
  );
}

// ── Empty states ────────────────────────────────────────────────────────────

export function EmptyInbox({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 110" fill="none" className={className} aria-hidden="true">
      <BotMascotInline />
      <rect x="108" y="18" width="58" height="30" rx="12" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3" />
      <path d="M118 48 l-5 10 13 -10" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="126" cy="33" r="2.4" fill="var(--canopy)" />
      <circle cx="136" cy="33" r="2.4" fill="var(--canopy)" />
      <circle cx="146" cy="33" r="2.4" fill="var(--canopy)" />
    </svg>
  );
}
function BotMascotInline() {
  return (
    <g transform="translate(18 8) scale(0.72)">
      <line x1="42" y1="4" x2="42" y2="14" stroke="var(--canopy)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="42" cy="3" r="6" fill="var(--marigold)" />
      <rect x="18" y="14" width="48" height="36" rx="13" fill="var(--canopy)" />
      <rect x="26" y="21" width="32" height="22" rx="9" fill="#f6efdf" />
      <path d="M32 32 q5 4 10 0 M48 32 q5 4 10 0" stroke="#1c2a24" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <rect x="14" y="28" width="6" height="11" rx="3" fill="var(--marigold)" />
      <rect x="66" y="28" width="6" height="11" rx="3" fill="var(--marigold)" />
      <rect x="23" y="52" width="38" height="34" rx="12" fill="var(--canopy)" />
      <path d="M31 62 h22 v10 a5 5 0 0 1 -5 5 h-12 a5 5 0 0 1 -5 -5 Z" fill="#f6efdf" />
    </g>
  );
}

export function EmptyOrders({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 110" fill="none" className={className} aria-hidden="true">
      <path d="M30 58 h120 l-10 34 a10 10 0 0 1 -10 8 H50 a10 10 0 0 1 -10 -8 Z" fill="var(--card)" stroke="var(--canopy)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M64 58 v-6 a26 26 0 0 1 52 0 v6" stroke="var(--marigold)" strokeWidth="5" strokeLinecap="round" fill="none" />
      <circle cx="90" cy="40" r="4" fill="var(--canopy)" />
      <path d="M150 24 l4 8 8 4 -8 4 -4 8 -4 -8 -8 -4 8 -4Z" fill="var(--marigold)" opacity="0.85" />
      <circle cx="24" cy="26" r="3" fill="var(--canopy)" opacity="0.5" />
    </svg>
  );
}
