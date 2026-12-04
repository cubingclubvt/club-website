"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { field, primary, rosterLabels, secondary, type GroupingData } from "../groupingTypes";
import { groupSlideContent, type GroupSlideContent } from "./groupSlideContent";
import styles from "./GroupSlides.module.css";

export default function GroupSlides({ competitionName, data, schedulePath, requestedGroup }: {
    competitionName: string; data: GroupingData; schedulePath: string; requestedGroup?: string;
}) {
    const router = useRouter();
    const [refreshing, startRefresh] = useTransition();
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");
    const slides = useMemo(() => {
        const rounds = new Map(data.rounds.map(round => [round.id, round]));
        const names = rosterLabels(data.attendees);
        return data.waves.flatMap(wave => wave.groups.map(group => {
            const roundIds = new Set(group.assignments.filter(item => item.role === "solver").map(item => item.round_id));
            const events = [...roundIds].flatMap(id => {
                const round = rounds.get(id);
                return round ? [round] : [];
            });
            return { group, content: groupSlideContent(group, events, rounds, names) };
        }));
    }, [data.attendees, data.rounds, data.waves]);
    const [selectedId, setSelectedId] = useState(() => slides.find(({ group }) => String(group.id) === requestedGroup)?.group.id
        ?? slides.find(({ group }) => group.status === "active")?.group.id ?? slides[0].group.id);
    const found = slides.findIndex(({ group }) => group.id === selectedId);
    const index = found === -1 ? 0 : found;
    const active = slides[index];
    const stage = useRef<HTMLElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const isPresenting = expanded || fullscreen;

    useEffect(() => {
        function handleKey(event: KeyboardEvent) {
            if (event.key === "Escape") setExpanded(false);
            if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement) return;
            const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
            const next = slides[index + step];
            if (step && next) {
                event.preventDefault();
                setSelectedId(next.group.id);
            }
        }
        function updateFullscreen() { setFullscreen(document.fullscreenElement === stage.current); }
        document.addEventListener("keydown", handleKey);
        document.addEventListener("fullscreenchange", updateFullscreen);
        return () => {
            document.removeEventListener("keydown", handleKey);
            document.removeEventListener("fullscreenchange", updateFullscreen);
        };
    }, [index, slides]);

    async function toggleFullscreen() {
        if (expanded) { setExpanded(false); return; }
        if (fullscreen) { await document.exitFullscreen(); return; }
        try {
            if (stage.current?.requestFullscreen) {
                await stage.current.requestFullscreen();
                return;
            }
        } catch {
            // Embedded browsers may block native fullscreen.
        }
        setExpanded(true);
    }

    async function exportPowerPoint() {
        setExporting(true);
        setExportError("");
        try {
            const { downloadGroupSlides } = await import("./groupSlidesPptx");
            await downloadGroupSlides(competitionName, slides.map(slide => slide.content));
        } catch {
            setExportError("Could not download the PowerPoint file. Try again.");
        } finally {
            setExporting(false);
        }
    }

    return <div className={`${styles.deck} mx-auto max-w-6xl px-4 pb-14 pt-28 text-slate-900 sm:px-8 print:max-w-none print:p-0`}
        data-competition-print>
        <section ref={stage} aria-label="Group slides" className={`rounded-md bg-slate-50 [&:fullscreen]:overflow-auto print:hidden ${expanded
            ? "fixed inset-0 z-50 overflow-auto" : ""}`}>
            <div className={`mx-auto p-4 sm:p-6 ${isPresenting ? "max-w-none" : "max-w-6xl"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <Link className={secondary} href={`${schedulePath}?group=${active.group.id}`}>← Back to grouping</Link>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={secondary} disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
                            {refreshing ? "Refreshing…" : "Refresh schedule"}
                        </button>
                        <button type="button" className={secondary} onClick={() => window.print()}>Print slides</button>
                        <button type="button" className={secondary} disabled={exporting} onClick={() => void exportPowerPoint()}>
                            {exporting ? "Preparing PowerPoint…" : "Download PowerPoint"}
                        </button>
                        <button type="button" className={primary} onClick={() => void toggleFullscreen()}>
                            {isPresenting ? "Exit fullscreen" : "Fullscreen"}
                        </button>
                    </div>
                </div>
                {exportError && <p role="alert" className="mt-3 text-sm text-red-700">{exportError}</p>}
                <div className={`${styles.frame} ${isPresenting ? styles.projected : ""} mx-auto my-4`}>
                    <GroupSlide key={active.group.id} competitionName={competitionName} content={active.content} />
                </div>
                <nav aria-label="Slide navigation" className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3">
                    <button type="button" className={secondary} disabled={index === 0} onClick={() => setSelectedId(slides[index - 1].group.id)}>← Previous</button>
                    <label className="grid w-full min-w-0 gap-1 text-sm sm:w-auto">Group slide {index + 1} of {slides.length}
                        <select className={field} value={active.group.id} onChange={event => setSelectedId(Number(event.target.value))}>
                            {slides.map(({ group, content }, slideIndex) => <option key={group.id} value={group.id}>
                                {slideIndex + 1}. Group {content.number} · {content.title}
                            </option>)}
                        </select>
                    </label>
                    <button type="button" className={secondary} disabled={index === slides.length - 1} onClick={() => setSelectedId(slides[index + 1].group.id)}>Next →</button>
                </nav>
            </div>
        </section>
        <div className={`${styles.paper} hidden print:block`}>
            {slides.map(slide => <div key={slide.group.id} className={`${styles.frame} break-after-page last:break-after-auto`}>
                <GroupSlide competitionName={competitionName} content={slide.content} />
            </div>)}
        </div>
    </div>;
}

function GroupSlide({ competitionName, content }: { competitionName: string; content: GroupSlideContent }) {
    return <article className={styles.slide}>
        <header className={styles.slideHeader}>
            <div className={styles.eventTitle}>
                <p className={styles.competitionName}>{competitionName}</p>
                <h1>{content.title}</h1>
                {content.events.length > 0 && <ul className={styles.mixedEvents}>{content.events.map(event => <li key={event}>{event}</li>)}</ul>}
            </div>
            <p className={styles.groupNumber}>Group {content.number}</p>
        </header>
        <div className={styles.roles}>
            {content.roles.map(({ title, people, allowColumns }) => (
                <SlideRole key={title} title={title} count={people.length} allowColumns={allowColumns}
                    detailCount={people.filter(person => person.event).length + people.filter(person => person.didNotRun).length}>
                    {people.map(person => <li key={person.id}>{person.name}
                        {person.event && <span className={styles.note}>{person.event}</span>}
                        {person.didNotRun && <span className={`${styles.note} ${styles.absent}`}>Did not run</span>}
                    </li>)}
                </SlideRole>
            ))}
        </div>
    </article>;
}

function SlideRole({ title, count, detailCount = 0, allowColumns = false, children }: {
    title: string; count: number; detailCount?: number; allowColumns?: boolean; children: ReactNode;
}) {
    const lines = count + detailCount * 0.65;
    const twoColumns = allowColumns && lines > 17;
    const scale = Math.max(0.52, Math.min(twoColumns ? 0.7 : 1, (twoColumns ? 24 : 12) / Math.max(1, lines)));
    const layout = { "--roster-scale": scale, "--roster-rows": Math.ceil(count / 2) } as CSSProperties;
    return <section className={styles.role} aria-label={title} style={layout}>
        <h2>{title}</h2>
        {count > 0 ? <ul className={twoColumns ? styles.twoColumns : undefined} tabIndex={0}>{children}</ul>
            : <p className={styles.empty}>None assigned</p>}
    </section>;
}
