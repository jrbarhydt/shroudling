// Dev-only interactive Style Studio for tweaking Home, Advanced header, Play/Fix, and Theme.
// Only mounted when `import.meta.env.DEV` is true.

import { useEffect, useState } from "react";
import { copyText } from "./api";
import { Icon, type IconName } from "./icons";

export type TitlePlacement = "top-left" | "top-center" | "hero-inline" | "hero-stacked" | "wordmark";
export type TitleTracking = "tight" | "normal" | "wide" | "epic";
export type SubtitlePlacement = "under-title" | "above-play";
export type SubtitleStyle = "plain" | "caps" | "italic";
export type PlayVariant = "flat" | "tactile" | "gradient" | "framed" | "gold-trim" | "dark-emblem";
export type PlayShape = "sharp" | "rounded" | "pill";
export type PlaySize = "compact" | "default" | "wide";
export type PlayLabel = "Play" | "PLAY" | "Launch Enshrouded";
export type PlayIconMode = "enshrouded" | "filled" | "outline" | "none";
export type FixTone = "gold" | "brick" | "raised" | "gold-outline" | "brick-outline";
export type SplitLayout = "even" | "weighted" | "compact-fix" | "separated" | "stacked";
export type FixLabelMode = "Fix" | "Fix All" | "Fix (N)" | "Repair";
export type FixIconId = "fixes" | "fixWrench" | "fixSpark" | "fixShield";
export type AdvHeaderLayout = "left" | "center" | "compact";
export type HeadingFontMode = "display" | "body";
export type PaletteId = "shroudling" | "deep-hollow" | "twilight" | "moss-hearth" | "ember-night";
export type SurfaceBorder = "flat" | "hairline";
export type Density = "compact" | "default" | "airy";

export interface PalettePreset {
  id: PaletteId;
  label: string;
  night: string;
  panel: string;
  raised: string;
  line: string;
}

export const PALETTES: PalettePreset[] = [
  { id: "shroudling", label: "Shroudling", night: "#112827", panel: "#1f3433", raised: "#2c4847", line: "#3a5755" },
  { id: "deep-hollow", label: "Deep Hollow", night: "#0c1d1c", panel: "#162827", raised: "#223b3a", line: "#314e4c" },
  { id: "twilight", label: "Twilight Slate", night: "#102129", panel: "#1a2f39", raised: "#26414e", line: "#355564" },
  { id: "moss-hearth", label: "Moss & Hearth", night: "#152520", panel: "#21342d", raised: "#2f473e", line: "#3f5c51" },
  { id: "ember-night", label: "Ember Night", night: "#121d1d", panel: "#1c2a2a", raised: "#283b3b", line: "#385050" },
];

export interface HomeLook {
  // Title
  titleFont: string;
  titleColor: string;
  titleSize: number;
  logoSize: number;
  titlePlacement: TitlePlacement;
  titleTracking: TitleTracking;
  titleUppercase: boolean;
  // Subtitle
  subtitleText: string;
  subtitleColor: string;
  subtitleSize: number;
  subtitleStyle: SubtitleStyle;
  subtitlePlacement: SubtitlePlacement;
  // Play / Split Fix button
  playVariant: PlayVariant;
  playShape: PlayShape;
  playSize: PlaySize;
  playLabel: PlayLabel;
  playIcon: PlayIconMode;
  splitLayout: SplitLayout;
  fixTone: FixTone;
  fixLabel: FixLabelMode;
  fixIcon: FixIconId;
  // Advanced top header band
  advLayout: AdvHeaderLayout;
  advBandHeight: number;
  advLogoSize: number;
  advTitleSize: number;
  advShowSub: boolean;
  advSubSize: number;
  // App-wide theme
  palette: PaletteId;
  accentColor: string;
  mutedColor: string;
  headingFont: HeadingFontMode;
  headingColor: string;
  cardHeadingFont: HeadingFontMode;
  cardHeadingColor: string;
  radius: number;
  surfaceBorder: SurfaceBorder;
  density: Density;
}

export const DEFAULT_LOOK: HomeLook = {
  titleFont: '"Syne Variable", "Syne", sans-serif',
  titleColor: "#ffd19a",
  titleSize: 59,
  logoSize: 76,
  titlePlacement: "hero-inline",
  titleTracking: "tight",
  titleUppercase: false,
  subtitleText: "Mods for Enshrouded, without the mess",
  subtitleColor: "#a2b29c",
  subtitleSize: 16,
  subtitleStyle: "plain",
  subtitlePlacement: "above-play",
  playVariant: "flat",
  playShape: "rounded",
  playSize: "default",
  playLabel: "Play",
  playIcon: "enshrouded",
  splitLayout: "even",
  fixTone: "gold",
  fixLabel: "Fix",
  fixIcon: "fixes",
  advLayout: "center",
  advBandHeight: 120,
  advLogoSize: 65,
  advTitleSize: 40,
  advShowSub: true,
  advSubSize: 15,
  palette: "shroudling",
  accentColor: "#ff8958",
  mutedColor: "#9eb3a8",
  headingFont: "display",
  headingColor: "#a2b29c",
  cardHeadingFont: "display",
  cardHeadingColor: "#f6ead7",
  radius: 8,
  surfaceBorder: "flat",
  density: "default",
};

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Alegreya+SC:wght@500;700&family=Bricolage+Grotesque:wght@600;700;800&family=Cinzel:wght@600;700;800&family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Outfit:wght@500;600;700&display=swap";

export const TITLE_FONTS: { label: string; vibe: string; family: string }[] = [
  { label: "Syne", vibe: "Current", family: '"Syne Variable", "Syne", sans-serif' },
  { label: "Inter", vibe: "UI Sans", family: '"Inter Variable", "Segoe UI", system-ui, sans-serif' },
  { label: "Cinzel", vibe: "Carved RPG", family: '"Cinzel", Georgia, serif' },
  { label: "Alegreya SC", vibe: "Inscribed", family: '"Alegreya SC", Georgia, serif' },
  { label: "Fraunces", vibe: "Warm Indie", family: '"Fraunces", Georgia, serif' },
  { label: "Cormorant", vibe: "High Fantasy", family: '"Cormorant Garamond", Georgia, serif' },
  { label: "Outfit", vibe: "Clean Launcher", family: '"Outfit", sans-serif' },
  { label: "Bricolage", vibe: "Expressive", family: '"Bricolage Grotesque", sans-serif' },
];

export const TITLE_COLORS: { label: string; value: string; swatch: string }[] = [
  { label: "Gold", value: "#ffd19a", swatch: "#ffd19a" },
  { label: "Text", value: "#e8efe9", swatch: "#e8efe9" },
  { label: "Ivory", value: "#f6ead7", swatch: "#f6ead7" },
  { label: "Ember", value: "#ff8958", swatch: "#ff8958" },
  { label: "Mist", value: "#82aaa4", swatch: "#82aaa4" },
  { label: "Sage", value: "#a2b29c", swatch: "#a2b29c" },
  { label: "Flame grad", value: "gradient-flame", swatch: "linear-gradient(180deg, #ffe3bc 0%, #ff8958 100%)" },
  { label: "Mist grad", value: "gradient-mist", swatch: "linear-gradient(180deg, #f2f7f4 0%, #82aaa4 100%)" },
];

export const SUBTITLE_COLORS: { label: string; value: string }[] = [
  { label: "Sage", value: "#a2b29c" },
  { label: "Warm Mist", value: "#9eb3a8" },
  { label: "Mist", value: "#82aaa4" },
  { label: "Text", value: "#e8efe9" },
  { label: "Gold", value: "#ffd19a" },
  { label: "Ember", value: "#ff8958" },
];

export const HEADING_COLORS: { label: string; value: string }[] = [
  { label: "Sage", value: "#a2b29c" },
  { label: "Ivory", value: "#f6ead7" },
  { label: "Text", value: "#e8efe9" },
  { label: "Gold", value: "#ffd19a" },
  { label: "Mist", value: "#82aaa4" },
  { label: "Ember", value: "#ff8958" },
];

export const ACCENT_COLORS: { label: string; value: string; down: string }[] = [
  { label: "Ember", value: "#ff8958", down: "#f07a49" },
  { label: "Flame", value: "#ff6e3b", down: "#eb5f2d" },
  { label: "Amber", value: "#f5a442", down: "#e39332" },
  { label: "Gold", value: "#ffd19a", down: "#f0c086" },
  { label: "Copper", value: "#e57a44", down: "#d46a35" },
  { label: "Sage", value: "#a2b29c", down: "#91a28b" },
];

export const MUTED_COLORS: { label: string; value: string }[] = [
  { label: "Warm Mist", value: "#9eb3a8" },
  { label: "Mist", value: "#82aaa4" },
  { label: "Sage", value: "#a2b29c" },
  { label: "Soft Text", value: "#b5c7c2" },
];

export const SUBTITLE_SAMPLES: { label: string; text: string }[] = [
  { label: "Without the mess", text: "Mods for Enshrouded, without the mess" },
  { label: "Mod Manager", text: "Enshrouded Mod Manager" },
  { label: "One launcher", text: "One launcher for Enshrouded mods" },
  { label: "Tame loaders", text: "Tame your Enshrouded mod loaders" },
  { label: "Forge your shroud", text: "Forge your shroud" },
  { label: "None", text: "" },
];

const PLACEMENTS: { id: TitlePlacement; label: string; defaults: Partial<HomeLook> }[] = [
  { id: "hero-inline", label: "Hero inline", defaults: { titleSize: 59, logoSize: 76 } },
  { id: "hero-stacked", label: "Hero stacked", defaults: { titleSize: 54, logoSize: 88 } },
  { id: "top-center", label: "Top-center", defaults: { titleSize: 44, logoSize: 52 } },
  { id: "top-left", label: "Top-left", defaults: { titleSize: 22, logoSize: 36 } },
  { id: "wordmark", label: "Wordmark hero", defaults: { titleSize: 64, logoSize: 36 } },
];

const PLAY_VARIANTS: { id: PlayVariant; label: string }[] = [
  { id: "flat", label: "Flat" },
  { id: "tactile", label: "Tactile lip" },
  { id: "gradient", label: "Warm gradient" },
  { id: "framed", label: "Framed" },
  { id: "gold-trim", label: "Gold trim" },
  { id: "dark-emblem", label: "Dark emblem" },
];

const PLAY_ICONS: { id: PlayIconMode; label: string }[] = [
  { id: "enshrouded", label: "Enshrouded" },
  { id: "filled", label: "Triangle" },
  { id: "outline", label: "Outline" },
  { id: "none", label: "None" },
];

const SPLIT_LAYOUTS: { id: SplitLayout; label: string }[] = [
  { id: "even", label: "50 / 50 split" },
  { id: "weighted", label: "65 / 35 split" },
  { id: "compact-fix", label: "72 / 28 split" },
  { id: "separated", label: "Two pills" },
  { id: "stacked", label: "Stacked" },
];

const FIX_TONES: { id: FixTone; label: string; swatch: string }[] = [
  { id: "gold", label: "Gold", swatch: "#ffd19a" },
  { id: "brick", label: "Brick", swatch: "#d9553b" },
  { id: "raised", label: "Raised", swatch: "#2c4847" },
  { id: "gold-outline", label: "Gold border", swatch: "linear-gradient(135deg, #112827 50%, #ffd19a 50%)" },
  { id: "brick-outline", label: "Brick border", swatch: "linear-gradient(135deg, #112827 50%, #d9553b 50%)" },
];

const FIX_ICONS: { id: FixIconId; label: string; icon: IconName }[] = [
  { id: "fixes", label: "Broken Heart", icon: "fixes" },
  { id: "fixWrench", label: "Wrench", icon: "fixWrench" },
  { id: "fixSpark", label: "Sparkles", icon: "fixSpark" },
  { id: "fixShield", label: "Shield", icon: "fixShield" },
];

const ADV_LAYOUTS: { id: AdvHeaderLayout; label: string; defaults: Partial<HomeLook> }[] = [
  { id: "center", label: "Centered + sub", defaults: { advLogoSize: 65, advTitleSize: 40, advShowSub: true, advBandHeight: 120, advSubSize: 15 } },
  { id: "left", label: "Left + sub", defaults: { advLogoSize: 52, advTitleSize: 32, advShowSub: true, advBandHeight: 112, advSubSize: 13.5 } },
  { id: "compact", label: "Compact bar", defaults: { advLogoSize: 34, advTitleSize: 22, advShowSub: false, advBandHeight: 74 } },
];

const RADII: { label: string; value: number }[] = [
  { label: "Sharp (4px)", value: 4 },
  { label: "Default (8px)", value: 8 },
  { label: "Soft (12px)", value: 12 },
  { label: "Plush (16px)", value: 16 },
];

export function getPalette(id: PaletteId): PalettePreset {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export function getAccentDown(accent: string): string {
  return ACCENT_COLORS.find((a) => a.value === accent)?.down ?? "#f07a49";
}

type Tab = "title" | "sub" | "play" | "adv" | "theme";

export function StyleStudio(props: {
  open: boolean;
  look: HomeLook;
  onChange: (next: HomeLook) => void;
  onClose: () => void;
}) {
  const { open, look, onChange, onClose } = props;
  const [tab, setTab] = useState<Tab>("play");
  const [copied, setCopied] = useState(false);

  // Load extra preview fonts only while exploring in dev mode.
  useEffect(() => {
    if (!open) return;
    if (document.getElementById("shroudling-dev-fonts")) return;
    const link = document.createElement("link");
    link.id = "shroudling-dev-fonts";
    link.rel = "stylesheet";
    link.href = GOOGLE_FONTS_URL;
    document.head.appendChild(link);
  }, [open]);

  if (!open) return null;

  const set = <K extends keyof HomeLook>(key: K, value: HomeLook[K]) => {
    onChange({ ...look, [key]: value });
  };

  const pickPlacement = (p: (typeof PLACEMENTS)[number]) => {
    onChange({ ...look, titlePlacement: p.id, ...p.defaults });
  };

  const pickAdvLayout = (a: (typeof ADV_LAYOUTS)[number]) => {
    onChange({ ...look, advLayout: a.id, ...a.defaults });
  };

  const copySummary = async () => {
    const fontName = TITLE_FONTS.find((f) => f.family === look.titleFont)?.label ?? look.titleFont;
    const colorName = TITLE_COLORS.find((c) => c.value === look.titleColor)?.label ?? look.titleColor;
    const subColor = SUBTITLE_COLORS.find((c) => c.value === look.subtitleColor)?.label ?? look.subtitleColor;
    const headColor = HEADING_COLORS.find((c) => c.value === look.headingColor)?.label ?? look.headingColor;
    const cardHeadColor = HEADING_COLORS.find((c) => c.value === look.cardHeadingColor)?.label ?? look.cardHeadingColor;
    const paletteName = getPalette(look.palette).label;
    const accentName = ACCENT_COLORS.find((a) => a.value === look.accentColor)?.label ?? look.accentColor;
    const mutedName = MUTED_COLORS.find((m) => m.value === look.mutedColor)?.label ?? look.mutedColor;
    const fixIconName = FIX_ICONS.find((i) => i.id === look.fixIcon)?.label ?? look.fixIcon;
    const summary = [
      "Shroudling Style Studio picks:",
      `- Title: font=${fontName}, color=${colorName} (${look.titleColor}), size=${look.titleSize}px, logo=${look.logoSize}px, placement=${look.titlePlacement}, tracking=${look.titleTracking}, uppercase=${look.titleUppercase}`,
      `- Subtitle: text="${look.subtitleText}", color=${subColor} (${look.subtitleColor}), size=${look.subtitleSize}px, style=${look.subtitleStyle}, placement=${look.subtitlePlacement}`,
      `- Play/Fix: variant=${look.playVariant}, shape=${look.playShape}, size=${look.playSize}, label="${look.playLabel}", playIcon=${look.playIcon}, split=${look.splitLayout}, fixTone=${look.fixTone}, fixLabel="${look.fixLabel}", fixIcon=${fixIconName}`,
      `- Advanced header: layout=${look.advLayout}, height=${look.advBandHeight}px, logo=${look.advLogoSize}px, title=${look.advTitleSize}px, showSub=${look.advShowSub}, subSize=${look.advSubSize}px`,
      `- Theme palette: ${paletteName}, accent=${accentName} (${look.accentColor}), muted=${mutedName} (${look.mutedColor})`,
      `- Theme headings: page=${look.headingFont}/${headColor} (${look.headingColor}), cards=${look.cardHeadingFont}/${cardHeadColor} (${look.cardHeadingColor})`,
      `- Theme surfaces: radius=${look.radius}px, border=${look.surfaceBorder}, density=${look.density}`,
    ].join("\n");
    const ok = await copyText(summary);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <aside className="lab-panel" role="region" aria-label="Style Studio">
      <div className="dev-head">
        <span>Style Studio</span>
        <div className="lab-head-actions">
          <button className="lab-mini" onClick={() => onChange(DEFAULT_LOOK)} title="Reset to current look">
            Reset
          </button>
          <button className="icon-button" onClick={onClose} aria-label="Close Style Studio">
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className="lab-tabs five">
        {(
          [
            ["title", "Title"],
            ["sub", "Sub"],
            ["play", "Play"],
            ["adv", "Adv"],
            ["theme", "Theme"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button key={t} className={"lab-tab" + (tab === t ? " on" : "")} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>

      <div className="lab-body">
        {tab === "title" && (
          <>
            <div className="lab-group">
              <div className="lab-label">Placement</div>
              <div className="lab-chips">
                {PLACEMENTS.map((p) => (
                  <button
                    key={p.id}
                    className={"lab-chip" + (look.titlePlacement === p.id ? " on" : "")}
                    onClick={() => pickPlacement(p)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Font</div>
              <div className="lab-fonts">
                {TITLE_FONTS.map((f) => (
                  <button
                    key={f.label}
                    className={"lab-font" + (look.titleFont === f.family ? " on" : "")}
                    onClick={() => set("titleFont", f.family)}
                  >
                    <span className="lab-font-preview" style={{ fontFamily: f.family }}>Shroudling</span>
                    <span className="lab-font-meta">{f.label} · {f.vibe}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Color</div>
              <div className="lab-swatches">
                {TITLE_COLORS.map((c) => (
                  <button
                    key={c.label}
                    className={"lab-swatch" + (look.titleColor === c.value ? " on" : "")}
                    onClick={() => set("titleColor", c.value)}
                    title={c.label}
                  >
                    <span className="lab-dot" style={{ background: c.swatch }} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-row-label">
                <span className="lab-label">Title size</span>
                <span className="mono muted">{look.titleSize}px</span>
              </div>
              <input
                type="range"
                min={18}
                max={84}
                value={look.titleSize}
                onChange={(e) => set("titleSize", Number(e.target.value))}
              />
              <div className="lab-row-label">
                <span className="lab-label">Mascot size</span>
                <span className="mono muted">{look.logoSize}px</span>
              </div>
              <input
                type="range"
                min={28}
                max={120}
                value={look.logoSize}
                onChange={(e) => set("logoSize", Number(e.target.value))}
              />
            </div>

            <div className="lab-group">
              <div className="lab-label">Spacing & case</div>
              <div className="lab-chips">
                {(["tight", "normal", "wide", "epic"] as TitleTracking[]).map((tr) => (
                  <button
                    key={tr}
                    className={"lab-chip" + (look.titleTracking === tr ? " on" : "")}
                    onClick={() => set("titleTracking", tr)}
                  >
                    {tr}
                  </button>
                ))}
                <button
                  className={"lab-chip" + (look.titleUppercase ? " on" : "")}
                  onClick={() => set("titleUppercase", !look.titleUppercase)}
                >
                  UPPER
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "sub" && (
          <>
            <div className="lab-group">
              <div className="lab-label">Sample copy</div>
              <div className="lab-chips">
                {SUBTITLE_SAMPLES.map((s) => (
                  <button
                    key={s.label}
                    className={"lab-chip" + (look.subtitleText === s.text ? " on" : "")}
                    onClick={() => set("subtitleText", s.text)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <input
                className="lab-input"
                type="text"
                placeholder="Type custom subtitle…"
                value={look.subtitleText}
                onChange={(e) => set("subtitleText", e.target.value)}
              />
            </div>

            <div className="lab-group">
              <div className="lab-label">Color</div>
              <div className="lab-swatches">
                {SUBTITLE_COLORS.map((c) => (
                  <button
                    key={c.label}
                    className={"lab-swatch" + (look.subtitleColor === c.value ? " on" : "")}
                    onClick={() => set("subtitleColor", c.value)}
                  >
                    <span className="lab-dot" style={{ background: c.value }} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-row-label">
                <span className="lab-label">Size</span>
                <span className="mono muted">{look.subtitleSize}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={26}
                value={look.subtitleSize}
                onChange={(e) => set("subtitleSize", Number(e.target.value))}
              />
            </div>

            <div className="lab-group">
              <div className="lab-label">Style</div>
              <div className="lab-chips">
                {(["plain", "caps", "italic"] as SubtitleStyle[]).map((st) => (
                  <button
                    key={st}
                    className={"lab-chip" + (look.subtitleStyle === st ? " on" : "")}
                    onClick={() => set("subtitleStyle", st)}
                  >
                    {st === "plain" ? "Regular" : st === "caps" ? "Small caps / wide" : "Italic"}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Home placement</div>
              <div className="lab-chips">
                <button
                  className={"lab-chip" + (look.subtitlePlacement === "under-title" ? " on" : "")}
                  onClick={() => set("subtitlePlacement", "under-title")}
                >
                  Under title
                </button>
                <button
                  className={"lab-chip" + (look.subtitlePlacement === "above-play" ? " on" : "")}
                  onClick={() => set("subtitlePlacement", "above-play")}
                >
                  Above Play
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "play" && (
          <>
            <div className="lab-group">
              <div className="lab-label">Play icon</div>
              <div className="lab-chips">
                {PLAY_ICONS.map((ic) => (
                  <button
                    key={ic.id}
                    className={"lab-chip" + (look.playIcon === ic.id ? " on" : "")}
                    onClick={() => set("playIcon", ic.id)}
                  >
                    {ic.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Split layout (when fixes needed)</div>
              <div className="lab-chips">
                {SPLIT_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    className={"lab-chip" + (look.splitLayout === l.id ? " on" : "")}
                    onClick={() => set("splitLayout", l.id)}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Fix icon</div>
              <div className="lab-swatches">
                {FIX_ICONS.map((fi) => (
                  <button
                    key={fi.id}
                    className={"lab-swatch" + (look.fixIcon === fi.id ? " on" : "")}
                    onClick={() => set("fixIcon", fi.id)}
                  >
                    <Icon name={fi.icon} />
                    <span>{fi.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Fix button color</div>
              <div className="lab-swatches">
                {FIX_TONES.map((t) => (
                  <button
                    key={t.id}
                    className={"lab-swatch" + (look.fixTone === t.id ? " on" : "")}
                    onClick={() => set("fixTone", t.id)}
                  >
                    <span className="lab-dot" style={{ background: t.swatch }} />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Fix button label</div>
              <div className="lab-chips">
                {(["Fix", "Fix All", "Fix (N)", "Repair"] as FixLabelMode[]).map((lb) => (
                  <button
                    key={lb}
                    className={"lab-chip" + (look.fixLabel === lb ? " on" : "")}
                    onClick={() => set("fixLabel", lb)}
                  >
                    {lb}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Play style & shape</div>
              <div className="lab-chips">
                {PLAY_VARIANTS.map((v) => (
                  <button
                    key={v.id}
                    className={"lab-chip" + (look.playVariant === v.id ? " on" : "")}
                    onClick={() => set("playVariant", v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div className="lab-chips">
                {(["sharp", "rounded", "pill"] as PlayShape[]).map((sh) => (
                  <button
                    key={sh}
                    className={"lab-chip" + (look.playShape === sh ? " on" : "")}
                    onClick={() => set("playShape", sh)}
                  >
                    {sh}
                  </button>
                ))}
                {(["compact", "default", "wide"] as PlaySize[]).map((sz) => (
                  <button
                    key={sz}
                    className={"lab-chip" + (look.playSize === sz ? " on" : "")}
                    onClick={() => set("playSize", sz)}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Play label</div>
              <div className="lab-chips">
                {(["Play", "PLAY", "Launch Enshrouded"] as PlayLabel[]).map((lb) => (
                  <button
                    key={lb}
                    className={"lab-chip" + (look.playLabel === lb ? " on" : "")}
                    onClick={() => set("playLabel", lb)}
                  >
                    {lb}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "adv" && (
          <>
            <div className="lab-group">
              <div className="lab-label">Advanced header layout</div>
              <div className="lab-chips">
                {ADV_LAYOUTS.map((a) => (
                  <button
                    key={a.id}
                    className={"lab-chip" + (look.advLayout === a.id ? " on" : "")}
                    onClick={() => pickAdvLayout(a)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-row-label">
                <span className="lab-label">Banner height</span>
                <span className="mono muted">{look.advBandHeight}px</span>
              </div>
              <input
                type="range"
                min={64}
                max={156}
                value={look.advBandHeight}
                onChange={(e) => set("advBandHeight", Number(e.target.value))}
              />
              <div className="lab-row-label">
                <span className="lab-label">Mascot size</span>
                <span className="mono muted">{look.advLogoSize}px</span>
              </div>
              <input
                type="range"
                min={28}
                max={80}
                value={look.advLogoSize}
                onChange={(e) => set("advLogoSize", Number(e.target.value))}
              />
              <div className="lab-row-label">
                <span className="lab-label">Title size</span>
                <span className="mono muted">{look.advTitleSize}px</span>
              </div>
              <input
                type="range"
                min={18}
                max={52}
                value={look.advTitleSize}
                onChange={(e) => set("advTitleSize", Number(e.target.value))}
              />
            </div>

            <div className="lab-group">
              <div className="lab-label">Subtitle in Advanced</div>
              <div className="lab-chips">
                <button
                  className={"lab-chip" + (look.advShowSub ? " on" : "")}
                  onClick={() => set("advShowSub", true)}
                >
                  Show subtitle
                </button>
                <button
                  className={"lab-chip" + (!look.advShowSub ? " on" : "")}
                  onClick={() => set("advShowSub", false)}
                >
                  Hide subtitle
                </button>
              </div>
              {look.advShowSub && (
                <>
                  <div className="lab-row-label">
                    <span className="lab-label">Subtitle size</span>
                    <span className="mono muted">{look.advSubSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={20}
                    step={0.5}
                    value={look.advSubSize}
                    onChange={(e) => set("advSubSize", Number(e.target.value))}
                  />
                </>
              )}
            </div>
          </>
        )}

        {tab === "theme" && (
          <>
            <div className="lab-group">
              <div className="lab-label">Surface palette</div>
              <div className="lab-palettes">
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    className={"lab-palette" + (look.palette === p.id ? " on" : "")}
                    onClick={() => set("palette", p.id)}
                  >
                    <span className="lab-bars">
                      <span style={{ background: p.night }} />
                      <span style={{ background: p.panel }} />
                      <span style={{ background: p.raised }} />
                    </span>
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Primary accent</div>
              <div className="lab-swatches">
                {ACCENT_COLORS.map((a) => (
                  <button
                    key={a.label}
                    className={"lab-swatch" + (look.accentColor === a.value ? " on" : "")}
                    onClick={() => set("accentColor", a.value)}
                  >
                    <span className="lab-dot" style={{ background: a.value }} />
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Page & dialog headings</div>
              <div className="lab-chips">
                <button
                  className={"lab-chip" + (look.headingFont === "display" ? " on" : "")}
                  onClick={() => set("headingFont", "display")}
                >
                  Syne
                </button>
                <button
                  className={"lab-chip" + (look.headingFont === "body" ? " on" : "")}
                  onClick={() => set("headingFont", "body")}
                >
                  Inter
                </button>
              </div>
              <div className="lab-swatches">
                {HEADING_COLORS.map((c) => (
                  <button
                    key={c.label}
                    className={"lab-swatch" + (look.headingColor === c.value ? " on" : "")}
                    onClick={() => set("headingColor", c.value)}
                  >
                    <span className="lab-dot" style={{ background: c.value }} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Section & card titles</div>
              <div className="lab-chips">
                <button
                  className={"lab-chip" + (look.cardHeadingFont === "display" ? " on" : "")}
                  onClick={() => set("cardHeadingFont", "display")}
                >
                  Syne
                </button>
                <button
                  className={"lab-chip" + (look.cardHeadingFont === "body" ? " on" : "")}
                  onClick={() => set("cardHeadingFont", "body")}
                >
                  Inter
                </button>
              </div>
              <div className="lab-swatches">
                {HEADING_COLORS.slice(0, 4).map((c) => (
                  <button
                    key={c.label}
                    className={"lab-swatch" + (look.cardHeadingColor === c.value ? " on" : "")}
                    onClick={() => set("cardHeadingColor", c.value)}
                  >
                    <span className="lab-dot" style={{ background: c.value }} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Secondary text tone</div>
              <div className="lab-swatches">
                {MUTED_COLORS.map((m) => (
                  <button
                    key={m.label}
                    className={"lab-swatch" + (look.mutedColor === m.value ? " on" : "")}
                    onClick={() => set("mutedColor", m.value)}
                  >
                    <span className="lab-dot" style={{ background: m.value }} />
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Corners & borders</div>
              <div className="lab-chips">
                {RADII.map((r) => (
                  <button
                    key={r.value}
                    className={"lab-chip" + (look.radius === r.value ? " on" : "")}
                    onClick={() => set("radius", r.value)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="lab-chips">
                <button
                  className={"lab-chip" + (look.surfaceBorder === "flat" ? " on" : "")}
                  onClick={() => set("surfaceBorder", "flat")}
                >
                  Flat surfaces
                </button>
                <button
                  className={"lab-chip" + (look.surfaceBorder === "hairline" ? " on" : "")}
                  onClick={() => set("surfaceBorder", "hairline")}
                >
                  Hairline borders
                </button>
              </div>
            </div>

            <div className="lab-group">
              <div className="lab-label">Density</div>
              <div className="lab-chips">
                {(["compact", "default", "airy"] as Density[]).map((d) => (
                  <button
                    key={d}
                    className={"lab-chip" + (look.density === d ? " on" : "")}
                    onClick={() => set("density", d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="lab-footer">
        <button className="primary small" onClick={copySummary}>
          <Icon name={copied ? "check" : "copy"} />
          {copied ? "Copied picks!" : "Copy picks to share"}
        </button>
      </div>
    </aside>
  );
}
