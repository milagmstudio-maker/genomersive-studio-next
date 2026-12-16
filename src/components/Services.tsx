"use client";

import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ADDONS,
  DELIVERIES,
  DISCOUNTS,
  PLANS,
  type Plan,
  type ServiceCategory,
} from "@/data/services";
import { cn } from "@/lib/cn";
import { formatJPY, saveQuote } from "@/lib/quote";
import { SectionLabel } from "./SectionLabel";

type Category = ServiceCategory;

const CATEGORY_LABELS: { key: Category; jp: string }[] = [
  { key: "VOCAL MIX", jp: "Vocal Mix" },
  { key: "PARA MIX", jp: "Para Mix" },
  { key: "OBS AUDIO", jp: "OBS Audio / 配信音響設計" },
  { key: "BINAURAL", jp: "Binaural" },
  { key: "AUDIO EDIT", jp: "Audio Edit / 整音" },
];

export function Services() {
  const router = useRouter();

  // One plan per category; null if nothing selected
  const [selectedByCategory, setSelectedByCategory] = useState<
    Record<Category, string | null>
  >({
    "VOCAL MIX": null,
    "PARA MIX": null,
    "OBS AUDIO": null,
    BINAURAL: null,
    "AUDIO EDIT": null,
  });

  const [units, setUnits] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    PLANS.forEach((p) => {
      if (p.extra) init[p.id] = p.extra.defaultUnits;
    });
    return init;
  });

  const [addons, setAddons] = useState<Record<string, boolean>>({});
  const [deliveryId, setDeliveryId] = useState(DELIVERIES[0].id);
  const [discountId, setDiscountId] = useState(DISCOUNTS[0].id);

  const calc = useMemo(() => {
    const planLines = (Object.entries(selectedByCategory) as [Category, string | null][])
      .flatMap(([, planId]) => {
        if (!planId) return [];
        const plan = PLANS.find((p) => p.id === planId);
        if (!plan) return [];
        let subtotal = plan.basePrice;
        const u = units[plan.id] ?? plan.extra?.defaultUnits ?? 0;
        if (plan.extra) {
          const extraUnits = Math.max(0, u - plan.extra.includedUnits);
          subtotal += extraUnits * plan.extra.pricePerUnit;
        }
        return [{
          id: plan.id,
          name: plan.name,
          category: plan.category,
          units: u,
          subtotal,
          recurring: plan.recurring,
        }];
      });

    const addonLines = ADDONS.filter((a) => addons[a.id]).map((a) => ({
      id: a.id,
      name: a.name,
      price: a.price,
    }));
    const discount = DISCOUNTS.find((d) => d.id === discountId)!;

    // パック系を選ぶと納期オプションは適用しない（常に通常納期扱い）
    const deliveryLocked = planLines.some(
      (l) => PLANS.find((p) => p.id === l.id)?.excludesDelivery
    );
    const delivery = deliveryLocked
      ? DELIVERIES[0]
      : DELIVERIES.find((d) => d.id === deliveryId)!;

    const planSum = planLines.reduce((s, l) => s + l.subtotal, 0);
    const addonSum = addonLines.reduce((s, l) => s + l.price, 0);
    const beforeDiscount = planSum + addonSum + delivery.surcharge;
    const afterDiscount =
      discount.type === "fixed"
        ? Math.max(0, beforeDiscount - discount.value)
        : Math.round(beforeDiscount * (1 - discount.value));

    return {
      planLines,
      addonLines,
      delivery,
      deliveryLocked,
      discount,
      total: afterDiscount,
      hasSelection: planLines.length > 0,
    };
  }, [selectedByCategory, units, addons, deliveryId, discountId]);

  // スマホでは見積もり欄が一覧のずっと下にあり、選んでも合計が見えない。
  // 見積もり欄がまだ画面より下にある間（＝項目を選んでいる最中）だけ、画面下に合計と相談ボタンの帯を出す。
  // 見積もり欄を通り過ぎた後は出さない（後続のセクションと重なり順がぶつかるため）。
  // IntersectionObserverは交差の変化しか通知しないので、欄を画面に通さず一気に飛ぶと判定が古いまま残る。
  // スクロールのたびに位置で判定する
  const summaryRef = useRef<HTMLElement>(null);
  const [summaryBelow, setSummaryBelow] = useState(true);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const el = summaryRef.current;
      if (el) setSummaryBelow(el.getBoundingClientRect().top > window.innerHeight - 80);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const totalLabel =
    calc.hasSelection && calc.total === 0 ? "個別相談" : formatJPY(calc.total);
  const showsFrom = calc.hasSelection && calc.total > 0;

  const togglePlan = (plan: Plan) => {
    setSelectedByCategory((s) => ({
      ...s,
      [plan.category]: s[plan.category] === plan.id ? null : plan.id,
    }));
  };

  const setPlanUnits = (planId: string, n: number) => {
    setUnits((s) => ({ ...s, [planId]: n }));
  };

  const goToContact = () => {
    saveQuote({
      plans: calc.planLines,
      addons: calc.addonLines,
      delivery: { id: calc.delivery.id, name: calc.delivery.name, surcharge: calc.delivery.surcharge },
      discount: {
        id: calc.discount.id,
        name: calc.discount.name,
        description: calc.discount.description,
      },
      total: calc.total,
    });
    router.push("/contact");
  };

  // Build section list (numbered)
  const sections = CATEGORY_LABELS.map((c) => ({
    kind: "plans" as const,
    key: c.key,
    enLabel: c.key,
    jpLabel: c.jp,
    plans: PLANS.filter((p) => p.category === c.key),
  }));

  let stepIdx = 0;
  const stepNo = () => String(++stepIdx).padStart(2, "0");

  return (
    <section
      id="services"
      className="relative z-10 px-6 md:px-12 lg:px-20 pt-16 md:pt-20 pb-32 md:pb-40"
    >
      <div className="mx-auto max-w-7xl">
        <SectionLabel
          index="003"
          kicker="PRICING SIMULATOR"
          title="Services."
          lead="音響制作の5つの入口。内容と素材を確認したうえで、対応可否・金額・納期をご案内します。"
        />

        <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
          {/* Selection panel */}
          <div className="space-y-20">
            {sections.map((s) => (
              <Step key={s.key} no={stepNo()} en={s.enLabel} jp={s.jpLabel}>
                <TileGrid>
                  {s.plans.map((p) => {
                    const selected = selectedByCategory[s.key] === p.id;
                    return (
                      <PlanTile
                        key={p.id}
                        plan={p}
                        selected={selected}
                        units={units[p.id] ?? p.extra?.defaultUnits ?? 0}
                        onToggle={() => togglePlan(p)}
                        onUnits={(n) => setPlanUnits(p.id, n)}
                      />
                    );
                  })}
                </TileGrid>
              </Step>
            ))}

            <Step no={stepNo()} en="ADD-ONS" jp="オプション">
              <TileGrid>
                {ADDONS.map((a) => {
                  const checked = !!addons[a.id];
                  return (
                    <Tile
                      key={a.id}
                      selected={checked}
                      onClick={() =>
                        setAddons((s) => ({ ...s, [a.id]: !s[a.id] }))
                      }
                      title={a.name}
                      priceLabel={`+${formatJPY(a.price)}`}
                      description={a.description}
                    />
                  );
                })}
              </TileGrid>
            </Step>

            <Step no={stepNo()} en="DELIVERY" jp="納期">
              {calc.deliveryLocked && (
                <p className="mb-4 border border-white/25 bg-black/30 px-4 py-3 font-mono text-[11px] leading-relaxed tracking-[0.15em] text-foreground/85">
                  パックプランをお選びの場合、納期オプションは適用されません。
                </p>
              )}
              <TileGrid cols={4}>
                {DELIVERIES.map((d) => (
                  <Tile
                    key={d.id}
                    selected={!calc.deliveryLocked && deliveryId === d.id}
                    disabled={calc.deliveryLocked}
                    onClick={() => setDeliveryId(d.id)}
                    title={d.name}
                    priceLabel={d.surcharge > 0 ? `+${formatJPY(d.surcharge)}` : "—"}
                    description={d.description}
                  />
                ))}
              </TileGrid>
            </Step>
          </div>

          {/* Sticky summary */}
          <aside ref={summaryRef} className="lg:sticky lg:top-24 lg:self-start">
            <motion.div
              layout
              className="border border-white/35 bg-black/60 backdrop-blur-md"
            >
              <div className="flex items-center justify-between border-b border-white/30 px-4 py-2 font-mono text-[11px] tracking-[0.25em] text-foreground/90">
                <span>QUOTE / SUMMARY</span>
                <span>EST.</span>
              </div>

              <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
                {!calc.hasSelection ? (
                  <p className="font-mono text-[13px] tracking-[0.2em] text-foreground/85 text-center py-8">
                    プランを選択してください
                  </p>
                ) : (
                  <>
                    {calc.planLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-3 text-[15px]">
                        <div className="min-w-0">
                          <p className="truncate">{l.name}</p>
                          <p className="font-mono text-[11px] tracking-[0.15em] text-foreground/85">
                            {l.category}
                            {l.recurring === "monthly" ? " / monthly" : ""}
                          </p>
                        </div>
                        <p className="shrink-0 font-mono text-foreground/95">
                          {l.subtotal === 0 ? "個別相談" : formatJPY(l.subtotal)}
                        </p>
                      </div>
                    ))}

                    {calc.addonLines.length > 0 && (
                      <div className="border-t border-white/30 pt-4 space-y-2">
                        {calc.addonLines.map((a) => (
                          <div key={a.id} className="flex justify-between text-[15px]">
                            <span className="text-foreground">+ {a.name}</span>
                            <span className="font-mono text-foreground">
                              {formatJPY(a.price)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="border-t border-white/30 pt-4 space-y-2 text-[15px]">
                      <div className="flex justify-between">
                        <span className="text-foreground/90">納期</span>
                        <span className="font-mono">
                          {calc.deliveryLocked
                            ? "対象外"
                            : calc.delivery.surcharge > 0
                            ? `+${formatJPY(calc.delivery.surcharge)}`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="border-t border-white/35 p-5 bg-black/40">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-[11px] tracking-[0.3em] text-foreground/85">
                    TOTAL
                  </span>
                  <span className="font-sans text-3xl font-bold tabular-nums">
                    {totalLabel}
                    {showsFrom && (
                      <span className="ml-1 text-base font-normal text-foreground/90">〜</span>
                    )}
                  </span>
                </div>
                <p className="mt-2 font-mono text-[11px] tracking-[0.2em] text-foreground/85">
                  ※ 表示価格は概算です。実額はヒアリング後にご提案します。
                </p>

                <button
                  onClick={goToContact}
                  disabled={!calc.hasSelection}
                  className={cn(
                    "mt-5 group flex w-full items-center justify-center gap-3 border px-5 py-3 font-mono text-[12px] tracking-[0.3em] transition-all",
                    calc.hasSelection
                      ? "border-accent bg-accent/10 text-foreground hover:bg-accent/20 hover:shadow-[0_0_24px_rgba(176,38,255,0.4)]"
                      : "border-white/30 text-foreground/85 cursor-not-allowed"
                  )}
                >
                  GET A QUOTE
                  <span className="transition-transform group-hover:translate-x-1">
                    →
                  </span>
                </button>
              </div>
            </motion.div>
          </aside>
        </div>
      </div>

      {/* スマホ用：画面下の合計バー（lg以上は見積もり欄が横に固定されるので不要） */}
      <div
        className={cn(
          "lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/35 bg-black/85 backdrop-blur-md px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-300",
          calc.hasSelection && summaryBelow ? "translate-y-0" : "translate-y-full"
        )}
        aria-hidden={!calc.hasSelection || !summaryBelow}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] tracking-[0.25em] text-foreground/85">
              EST. {calc.planLines.length}件
            </p>
            <p className="font-sans text-xl font-bold tabular-nums">
              {totalLabel}
              {showsFrom && <span className="ml-1 text-[15px] font-normal text-foreground/90">〜</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={goToContact}
            tabIndex={calc.hasSelection && summaryBelow ? 0 : -1}
            className="group flex shrink-0 items-center gap-2 border border-accent bg-accent/10 px-4 py-3 font-mono text-[12px] tracking-[0.2em] text-foreground"
          >
            この内容で相談する
            <span className="transition-transform group-hover:translate-x-1">→</span>
          </button>
        </div>
      </div>
    </section>
  );
}

function Step({
  no,
  en,
  jp,
  children,
}: {
  no: string;
  en: string;
  jp: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <header className="flex items-end justify-between border-b border-white/30 pb-4 mb-8">
        <div className="flex items-baseline gap-5">
          <span
            className="font-serif italic text-3xl md:text-4xl tracking-tight"
            style={{ color: "var(--accent-cyan)" }}
          >
            {no}
          </span>
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[12px] tracking-[0.3em] text-foreground/95">
              {en}
            </span>
            <span className="font-sans text-[12px] text-foreground/85">{jp}</span>
          </div>
        </div>
        <span
          aria-hidden
          className="inline-block h-3 w-3"
          style={{
            background: "var(--accent-cyan)",
            boxShadow: "0 0 10px rgba(46,255,213,0.7)",
          }}
        />
      </header>
      {children}
    </div>
  );
}

function TileGrid({
  children,
  cols = 4,
}: {
  children: React.ReactNode;
  cols?: 2 | 3 | 4;
}) {
  const colsCls =
    cols === 2
      ? "sm:grid-cols-2"
      : cols === 3
      ? "sm:grid-cols-2 lg:grid-cols-3"
      : "sm:grid-cols-2 lg:grid-cols-4";
  return <div className={cn("grid gap-4", colsCls)}>{children}</div>;
}

function Tile({
  selected,
  onClick,
  title,
  priceLabel,
  description,
  disabled = false,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  priceLabel: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group relative text-left border p-5 transition-all",
        disabled
          ? "border-white/15 bg-black/20 opacity-40 cursor-not-allowed"
          : selected
          ? "border-accent bg-accent/[0.07] shadow-[0_0_20px_rgba(176,38,255,0.25)]"
          : "border-white/30 hover:border-white/60 bg-black/20"
      )}
    >
      {/* Selected indicator */}
      <span
        aria-hidden
        className={cn(
          "absolute top-3 right-3 inline-block h-[6px] w-[6px] transition-opacity",
          selected
            ? "bg-accent shadow-[0_0_8px_rgba(176,38,255,0.9)] opacity-100"
            : "bg-foreground/25 opacity-50 group-hover:opacity-100"
        )}
      />

      <div className="font-sans font-bold leading-tight">{title}</div>
      <div className="mt-1 font-mono text-[11px] tracking-[0.18em] text-accent-text">
        {priceLabel}
      </div>
      {description && (
        <p className="mt-3 text-[13px] leading-relaxed text-foreground/90">
          {description}
        </p>
      )}
    </button>
  );
}

function PlanTile({
  plan,
  selected,
  units,
  onToggle,
  onUnits,
}: {
  plan: Plan;
  selected: boolean;
  units: number;
  onToggle: () => void;
  onUnits: (n: number) => void;
}) {
  const priceLabel = plan.basePrice === 0
    ? "個別相談"
    : `${formatJPY(plan.basePrice)}${plan.startsFrom ? "〜" : ""}${plan.recurring === "monthly" ? " / 月" : ""}`;

  return (
    <div
      className={cn(
        "relative border p-5 transition-all",
        selected
          ? "border-accent bg-accent/[0.07] shadow-[0_0_20px_rgba(176,38,255,0.25)]"
          : "border-white/30 hover:border-white/60 bg-black/20"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        className="group block w-full text-left"
      >
        <span
          aria-hidden
          className={cn(
            "absolute top-3 right-3 inline-block h-[6px] w-[6px] transition-opacity",
            selected
              ? "bg-accent shadow-[0_0_8px_rgba(176,38,255,0.9)] opacity-100"
              : "bg-foreground/25 opacity-50 group-hover:opacity-100"
          )}
        />
        <div className="font-sans font-bold leading-tight">{plan.name}</div>
        <div className="mt-1 font-mono text-[11px] tracking-[0.18em] text-accent-text">
          {priceLabel}
        </div>
        {plan.priceNote && (
          <p className="mt-2 text-[13px] leading-relaxed text-foreground/95">
            {plan.priceNote}
          </p>
        )}
        <p className="mt-3 text-[13px] leading-relaxed text-foreground/90">
          {plan.description}
        </p>
      </button>

      {selected && plan.extra && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/30 pt-3">
          <span className="font-mono text-[11px] tracking-[0.2em] text-foreground/85">
            {plan.extra.label}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onUnits(Math.max(plan.extra!.min, units - 1))}
              className="h-7 w-7 border border-white/35 hover:border-accent hover:text-accent-text transition-colors font-mono"
              aria-label="decrease"
            >
              −
            </button>
            <span className="min-w-[2.5ch] text-center font-mono tabular-nums">
              {units}
            </span>
            <button
              onClick={() => onUnits(Math.min(plan.extra!.max, units + 1))}
              className="h-7 w-7 border border-white/35 hover:border-accent hover:text-accent-text transition-colors font-mono"
              aria-label="increase"
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
