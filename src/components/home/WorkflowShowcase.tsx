"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Photo } from "@/lib/types";

type ShowcaseId = "shoot" | "call-sheets" | "locations";

interface ShowcaseItem {
    id: ShowcaseId;
    tabLabel: string;
    eyebrow: string;
    title: string;
    description: string;
    ctaLabel: string;
    ctaHref: string;
    accent: string;
    icon: "shoot" | "call-sheets" | "locations";
    badgeTone: "mint" | "sky" | "leaf";
    steps: string[];
}

const ITEMS: ShowcaseItem[] = [
    {
        id: "shoot",
        tabLabel: "Shoot",
        eyebrow: "SHOOT",
        title: "Plan your travel shoot in one calm flow",
        description:
            "Build a visual itinerary, lock your daily checkpoints, and keep your map plan synced before you hit the road.",
        ctaLabel: "Plan Shoot",
        ctaHref: "/templates",
        accent: "from-coral-400 via-coral-500 to-cocoa-600",
        icon: "shoot",
        badgeTone: "mint",
        steps: ["Pick a template", "Adjust days", "Save your route"],
    },
    {
        id: "call-sheets",
        tabLabel: "Call Sheets",
        eyebrow: "CALL SHEETS",
        title: "Share day plans with your travel crew",
        description:
            "Turn your itinerary into a clean daily brief so everyone sees meetup times, neighborhoods, and backup options.",
        ctaLabel: "Open Day Plans",
        ctaHref: "/templates",
        accent: "from-emerald-400 via-emerald-500 to-teal-600",
        icon: "call-sheets",
        badgeTone: "leaf",
        steps: ["Create day sheet", "Share details", "Track updates"],
    },
    {
        id: "locations",
        tabLabel: "Locations",
        eyebrow: "LOCATIONS",
        title: "Map out your locations",
        description:
            "Organize place details that sync with your routes, schedules, and budget notes while keeping everything easy to scan.",
        ctaLabel: "Explore Locations",
        ctaHref: "/cities",
        accent: "from-sky-400 via-cyan-500 to-blue-600",
        icon: "locations",
        badgeTone: "sky",
        steps: ["Add places", "Edit details", "Share with friends"],
    },
];

function IconBadge({
    icon,
    tone,
    active,
}: {
    icon: ShowcaseItem["icon"];
    tone: ShowcaseItem["badgeTone"];
    active: boolean;
}) {
    const toneClass =
        tone === "mint"
            ? active
                ? "bg-white/20 text-white"
                : "bg-emerald-50 text-emerald-600"
            : tone === "sky"
                ? active
                    ? "bg-white/20 text-white"
                    : "bg-cyan-50 text-cyan-600"
                : active
                    ? "bg-white/20 text-white"
                    : "bg-lime-50 text-lime-600";

    return (
        <span
            className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ring-black/5 ${toneClass}`}
            aria-hidden="true"
        >
            {icon === "shoot" ? (
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 17l6-6 3 3 7-7" />
                    <path d="M14 7h6v6" />
                </svg>
            ) : icon === "call-sheets" ? (
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="4" width="14" height="14" rx="2" />
                    <path d="M7 2v4M13 2v4M6 9h8" />
                    <circle cx="18" cy="17" r="3" />
                    <path d="M18 15.5v1.6l1 0.7" />
                </svg>
            ) : (
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" />
                    <circle cx="12" cy="10" r="2.2" />
                </svg>
            )}
        </span>
    );
}

function ShootIllustration() {
    return (
        <svg viewBox="0 0 200 160" fill="none" className="h-full w-full">
            <rect x="30" y="20" width="140" height="90" rx="8" fill="white" fillOpacity="0.15" />
            <rect x="38" y="28" width="124" height="74" rx="4" fill="white" fillOpacity="0.1" />
            <circle cx="100" cy="65" r="22" stroke="white" strokeWidth="2" strokeOpacity="0.6" />
            <circle cx="100" cy="65" r="8" fill="white" fillOpacity="0.4" />
            <rect x="85" y="22" width="30" height="10" rx="2" fill="white" fillOpacity="0.3" />
            <circle cx="150" cy="34" r="4" fill="#ff7757" fillOpacity="0.8" />
            <rect x="50" y="120" width="100" height="6" rx="3" fill="white" fillOpacity="0.15" />
            <rect x="50" y="120" width="60" height="6" rx="3" fill="white" fillOpacity="0.4" />
            <rect x="50" y="132" width="40" height="4" rx="2" fill="white" fillOpacity="0.2" />
            <rect x="110" y="132" width="40" height="4" rx="2" fill="white" fillOpacity="0.2" />
        </svg>
    );
}

function CallSheetsIllustration() {
    return (
        <svg viewBox="0 0 200 160" fill="none" className="h-full w-full">
            <rect x="40" y="10" width="120" height="140" rx="10" fill="white" fillOpacity="0.15" />
            <rect x="52" y="24" width="60" height="8" rx="2" fill="white" fillOpacity="0.4" />
            <rect x="52" y="38" width="40" height="4" rx="2" fill="white" fillOpacity="0.2" />
            <line x1="40" y1="52" x2="160" y2="52" stroke="white" strokeOpacity="0.15" />
            {[0, 1, 2].map((i) => (
                <g key={i} transform={`translate(0, ${i * 30})`}>
                    <circle cx="62" cy="68" r="6" fill="white" fillOpacity={i === 0 ? "0.4" : "0.15"} />
                    <rect x="76" y="64" width="60" height="4" rx="2" fill="white" fillOpacity="0.3" />
                    <rect x="76" y="72" width="40" height="3" rx="1.5" fill="white" fillOpacity="0.15" />
                    <rect x="140" y="64" width="10" height="8" rx="2" fill={i === 0 ? "#ff7757" : "white"} fillOpacity={i === 0 ? "0.7" : "0.1"} />
                </g>
            ))}
        </svg>
    );
}

function LocationsIllustration() {
    return (
        <svg viewBox="0 0 200 160" fill="none" className="h-full w-full">
            <rect x="20" y="10" width="160" height="120" rx="10" fill="white" fillOpacity="0.1" />
            <path d="M20 60 Q60 40 100 55 Q140 70 180 50" stroke="white" strokeOpacity="0.2" strokeWidth="1" />
            <path d="M20 80 Q70 65 110 78 Q150 90 180 72" stroke="white" strokeOpacity="0.15" strokeWidth="1" />
            <g>
                <path d="M70 45 C70 35 82 35 82 45 C82 52 76 58 76 58 C76 58 70 52 70 45Z" fill="#ff7757" fillOpacity="0.8" />
                <circle cx="76" cy="44" r="3" fill="white" fillOpacity="0.6" />
            </g>
            <g>
                <path d="M120 60 C120 50 132 50 132 60 C132 67 126 73 126 73 C126 73 120 67 120 60Z" fill="white" fillOpacity="0.4" />
                <circle cx="126" cy="59" r="3" fill="white" fillOpacity="0.3" />
            </g>
            <g>
                <path d="M148 38 C148 28 160 28 160 38 C160 45 154 51 154 51 C154 51 148 45 148 38Z" fill="white" fillOpacity="0.3" />
                <circle cx="154" cy="37" r="3" fill="white" fillOpacity="0.2" />
            </g>
            <line x1="76" y1="58" x2="126" y2="73" stroke="white" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="4 3" />
            <line x1="126" y1="73" x2="154" y2="51" stroke="white" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="4 3" />
            <rect x="30" y="136" width="50" height="6" rx="3" fill="white" fillOpacity="0.15" />
            <rect x="30" y="136" width="30" height="6" rx="3" fill="white" fillOpacity="0.35" />
            <rect x="90" y="138" width="30" height="4" rx="2" fill="white" fillOpacity="0.15" />
            <rect x="130" y="138" width="30" height="4" rx="2" fill="white" fillOpacity="0.15" />
        </svg>
    );
}

const ILLUSTRATION_BY_ID: Record<ShowcaseId, React.FC> = {
    shoot: ShootIllustration,
    "call-sheets": CallSheetsIllustration,
    locations: LocationsIllustration,
};

function Illustration({
    accent,
    showcaseId,
    photo,
}: {
    accent: string;
    showcaseId: ShowcaseId;
    photo?: Photo | null;
}) {
    const [supportsHover, setSupportsHover] = useState(false);
    const [tiltState, setTiltState] = useState({ rotateX: 0, rotateY: 0, parallaxX: 0, parallaxY: 0 });

    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;

        const mediaQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
        const updateHoverSupport = (event?: MediaQueryListEvent) => {
            setSupportsHover(event ? event.matches : mediaQuery.matches);
        };

        updateHoverSupport();
        mediaQuery.addEventListener("change", updateHoverSupport);
        return () => mediaQuery.removeEventListener("change", updateHoverSupport);
    }, []);

    const handlePointerMove = (event: React.MouseEvent<HTMLDivElement>) => {
        if (!supportsHover) return;

        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;

        setTiltState({
            rotateX: -(y * 5),
            rotateY: x * 5,
            parallaxX: x * 12,
            parallaxY: y * 12,
        });
    };

    const resetTilt = () => {
        setTiltState({ rotateX: 0, rotateY: 0, parallaxX: 0, parallaxY: 0 });
    };

    const SvgIllustration = ILLUSTRATION_BY_ID[showcaseId];

    return (
        <div
            className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${accent} p-8 text-white shadow-card`}
            onMouseMove={handlePointerMove}
            onMouseLeave={resetTilt}
            onMouseEnter={resetTilt}
            style={supportsHover
                ? {
                    transform: `perspective(1100px) rotateX(${tiltState.rotateX}deg) rotateY(${tiltState.rotateY}deg)`,
                    transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    willChange: "transform",
                }
                : undefined
            }
            aria-hidden="true"
        >
            {photo ? (
                <Image
                    src={photo.url}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="absolute inset-0 object-cover opacity-40 mix-blend-luminosity"
                />
            ) : null}
            <div
                className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/20 blur-sm"
                style={supportsHover
                    ? {
                        transform: `translate3d(${tiltState.parallaxX * 0.6}px, ${tiltState.parallaxY * 0.6}px, 0)`,
                        transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }
                    : undefined
                }
            />
            <div
                className="absolute -bottom-12 -left-8 h-40 w-40 rounded-full bg-cocoa-900/15"
                style={supportsHover
                    ? {
                        transform: `translate3d(${tiltState.parallaxX * -0.45}px, ${tiltState.parallaxY * -0.45}px, 0)`,
                        transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }
                    : undefined
                }
            />

            <div className="relative grid grid-cols-2 gap-4">
                <div className="col-span-2 -mb-1 flex items-center justify-center rounded-2xl bg-white/10 p-4">
                    <SvgIllustration />
                </div>

                <div className="rounded-2xl bg-white/15 p-4 backdrop-blur-sm">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-white/80">Day 1</p>
                    <p className="mt-2 text-sm font-semibold">City center walk</p>
                    <p className="mt-1 text-xs text-white/85">08:30 - 12:00</p>
                </div>
                <div className="rounded-2xl bg-white/15 p-4 backdrop-blur-sm">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-white/80">Budget</p>
                    <p className="mt-2 text-sm font-semibold">Low-cost mode</p>
                    <p className="mt-1 text-xs text-white/85">Food + transit + tips</p>
                </div>
                <div className="col-span-2 rounded-2xl bg-white/15 p-4 backdrop-blur-sm">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-white/80">Route</p>
                    <div className="mt-2 h-2 rounded-full bg-white/25">
                        <div className="h-full w-2/3 rounded-full bg-white" />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-white/85">
                        <span>4.8 km</span>
                        <span>2h 10m walk</span>
                        <span>Easy</span>
                    </div>
                </div>
            </div>

            {photo ? (
                <p className="relative z-10 mt-3 text-right text-[10px] text-white/60">
                    Photo by {photo.credit.name} on Unsplash
                </p>
            ) : null}
        </div>
    );
}


interface WorkflowShowcaseProps {
    images?: Partial<Record<ShowcaseId, Photo | null>>;
}

export default function WorkflowShowcase({ images }: WorkflowShowcaseProps) {
    const [activeId, setActiveId] = useState<ShowcaseId>("shoot");
    const sectionRef = useRef<HTMLElement | null>(null);
    const active = useMemo(
        () => ITEMS.find((item) => item.id === activeId) ?? ITEMS[0],
        [activeId]
    );

    const getDelay = (desktopMs: number) => `${desktopMs}ms`;

    return (
        <section ref={sectionRef} className="mx-auto mt-20 max-w-7xl px-6">
            <div className="rounded-[2rem] bg-cocoa-50/70 p-4 ring-1 ring-cocoa-100 sm:p-7">
                <div className="grid gap-4 md:grid-cols-3">
                    {ITEMS.map((item) => {
                        const isActive = item.id === active.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setActiveId(item.id)}
                                className={`group relative overflow-hidden rounded-3xl border px-5 py-6 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-300 ${isActive
                                    ? "border-emerald-500 bg-white text-white shadow-soft"
                                    : "border-cocoa-100 bg-white text-cocoa-700 hover:border-coral-200 hover:shadow-soft"
                                    }`}
                                aria-pressed={isActive}
                            >
                                <span
                                    className={`pointer-events-none absolute inset-0 rounded-3xl bg-emerald-500 transition-opacity duration-300 ${isActive ? "opacity-100" : "opacity-0"
                                        }`}
                                    aria-hidden="true"
                                />
                                <span className="relative z-10 block transition-colors duration-300">
                                    <IconBadge icon={item.icon} tone={item.badgeTone} active={isActive} />
                                    <p className="mt-3 text-2xl font-semibold">{item.tabLabel}</p>
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="mt-7 rounded-3xl bg-white p-6 shadow-soft ring-1 ring-cocoa-100 sm:p-10">
                    <div key={active.id} className="workflow-fade-up">
                        <div className="grid items-center gap-10 lg:grid-cols-2">
                            <div className="workflow-fade-up" style={{ animationDelay: getDelay(80) }}>
                                <p className="text-sm font-semibold tracking-[0.14em] text-emerald-600">
                                    {active.eyebrow}
                                </p>
                                <h3 className="mt-3 font-display text-4xl leading-tight text-cocoa-800 sm:text-5xl">
                                    {active.title}
                                </h3>
                                <p className="mt-4 max-w-xl text-lg leading-relaxed text-cocoa-600">
                                    {active.description}
                                </p>
                                <Link href={active.ctaHref} className="btn-primary mt-7 inline-flex !rounded-xl !px-6 !py-3 text-base">
                                    + {active.ctaLabel}
                                </Link>
                            </div>

                            <div className="workflow-scale-in" style={{ animationDelay: getDelay(140) }}>
                                <Illustration
                                    accent={active.accent}
                                    showcaseId={active.id}
                                    photo={images?.[active.id] ?? null}
                                />
                            </div>
                        </div>

                        <div className="mt-10 border-t border-cocoa-100 pt-8">
                            <h4 className="workflow-fade-up font-display text-3xl text-cocoa-800" style={{ animationDelay: getDelay(180) }}>
                                Here&#39;s how it works
                            </h4>
                            <div className="mt-6 grid gap-4 sm:grid-cols-3">
                                {active.steps.map((step, index) => (
                                    <article
                                        key={step}
                                        className="workflow-fade-up rounded-2xl bg-cocoa-50 px-4 py-4 ring-1 ring-cocoa-100"
                                        style={{ animationDelay: getDelay(220 + index * 70) }}
                                    >
                                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-cocoa-500">
                                            Step {index + 1}
                                        </p>
                                        <p className="mt-1 text-lg font-semibold text-cocoa-800">{step}</p>
                                    </article>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
