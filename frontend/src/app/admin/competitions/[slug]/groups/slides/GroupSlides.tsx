"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { roundLabel, type OfferedRound } from "@/lib/grouping";
import { field, primary, rosterLabels, secondary, type Group, type GroupingData } from "../groupingTypes";
import styles from "./GroupSlides.module.css";

function slideTitle(events: OfferedRound[]) {
    if (events.length > 1) return "Mixed events";
    return events[0] ? roundLabel(events[0]) : "Group assignments";
}

export default function GroupSlides({ competitionName, data, schedulePath, requestedGroup }: {
    competitionName: string; data: GroupingData; schedulePath: string; requestedGroup?: string;
}) {
    const router = useRouter();
    const [refreshing, startRefresh] = useTransition();
    const rounds = useMemo(() => new Map(data.rounds.map(round => [round.id, round])), [data.rounds]);
    const slides = useMemo(() => data.waves.flatMap(wave => wave.groups.map(group => {
        const roundIds = new Set(group.assignments.filter(item => item.role === "solver").map(item => item.round_id));
        const events = [...roundIds].flatMap(id => {
            const round = rounds.get(id);
            return round ? [round] : [];
        });
        return { group, events };
    })), [data.waves, rounds]);
    const [selectedId, setSelectedId] = useState(() => slides.find(({ group }) => String(group.id) === requestedGroup)?.group.id
        ?? slides.find(({ group }) => group.status === "active")?.group.id ?? slides[0].group.id);
    const found = slides.findIndex(({ group }) => group.id === selectedId);
    const index = found === -1 ? 0 : found;
    const active = slides[index];
    const stage = useRef<HTMLElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const names = rosterLabels(data.attendees);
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
                        <button type="button" className={primary} onClick={() => void toggleFullscreen()}>
                            {isPresenting ? "Exit fullscreen" : "Fullscreen"}
                        </button>
                    </div>
                </div>
                <div className={`${styles.frame} ${isPresenting ? styles.projected : ""} mx-auto my-4`}>
                    <GroupSlide key={active.group.id} competitionName={competitionName} {...active} rounds={rounds} names={names} />
                </div>
                <nav aria-label="Slide navigation" className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3">
                    <button type="button" className={secondary} disabled={index === 0} onClick={() => setSelectedId(slides[index - 1].group.id)}>← Previous</button>
                    <label className="grid w-full min-w-0 gap-1 text-sm sm:w-auto">Group slide {index + 1} of {slides.length}
                        <select className={field} value={active.group.id} onChange={event => setSelectedId(Number(event.target.value))}>
                            {slides.map(({ group, events }, slideIndex) => <option key={group.id} value={group.id}>
                                {slideIndex + 1}. Group {group.number} · {slideTitle(events)}
                            </option>)}
                        </select>
                    </label>
                    <button type="button" className={secondary} disabled={index === slides.length - 1} onClick={() => setSelectedId(slides[index + 1].group.id)}>Next →</button>
                </nav>
            </div>
        </section>
        <div className={`${styles.paper} hidden print:block`}>
            {slides.map(slide => <div key={slide.group.id} className={`${styles.frame} break-after-page last:break-after-auto`}>
                <GroupSlide competitionName={competitionName} {...slide} rounds={rounds} names={names} />
            </div>)}
        </div>
    </div>;
}

function GroupSlide({ competitionName, group, events, rounds, names }: {
    competitionName: string; group: Group; events: OfferedRound[];
    rounds: ReadonlyMap<number, OfferedRound>; names: ReadonlyMap<number, string>;
}) {
    const solvers = group.assignments.filter(item => item.role === "solver").sort((a, b) => (a.station ?? 0) - (b.station ?? 0));
    const judges = group.assignments.filter(item => item.role === "judge");
    const scramblers = group.assignments.filter(item => item.role === "scrambler");
    const person = (id: number) => names.get(id) ?? "Attendee";
    const event = (roundId: number) => {
        const round = rounds.get(roundId);
        return round ? roundLabel(round) : "Event";
    };
    const mixed = events.length > 1;
    return <article className={styles.slide}>
        <header className={styles.slideHeader}>
            <div className={styles.eventTitle}>
                <p className={styles.competitionName}>{competitionName}</p>
                <h1>{slideTitle(events)}</h1>
                {mixed && <ul className={styles.mixedEvents}>{events.map(round => <li key={round.id}>{roundLabel(round)}</li>)}</ul>}
            </div>
            <p className={styles.groupNumber}>Group {group.number}</p>
        </header>
        <div className={styles.roles}>
            <SlideRole title="Solvers" count={solvers.length} allowColumns
                detailCount={solvers.filter(solver => solver.did_not_run).length + (mixed ? solvers.length : 0)}>
                {solvers.map(solver => <li key={solver.attendee_id} className={styles.solver}>
                    <span className={styles.station} aria-label={`Station ${solver.station ?? "unassigned"}`}>{solver.station ? `#${solver.station}` : "–"}</span>
                    <div>{person(solver.attendee_id)}
                        {mixed && <span className={styles.note}>{event(solver.round_id)}</span>}
                        {solver.did_not_run && <span className={`${styles.note} ${styles.absent}`}>Did not run</span>}
                    </div>
                </li>)}
            </SlideRole>
            <SlideRole title="Judges" count={judges.length}>
                {judges.map(judge => <li key={judge.attendee_id}>{person(judge.attendee_id)}</li>)}
            </SlideRole>
            <SlideRole title="Scramblers" count={scramblers.length} detailCount={mixed ? scramblers.length : 0}>
                {scramblers.map(scrambler => <li key={scrambler.attendee_id}>{person(scrambler.attendee_id)}
                    {mixed && scrambler.round_ids.length > 0 && <span className={styles.note}>{scrambler.round_ids.map(event).join(", ")}</span>}
                </li>)}
            </SlideRole>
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
