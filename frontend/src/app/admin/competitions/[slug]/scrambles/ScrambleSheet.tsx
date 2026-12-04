"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { scrambleEventCode } from "@/lib/scrambleEvents";
import styles from "./ScrambleSheet.module.css";
import { scrambleDiagram } from "./scrambleDiagram";
import { scrambleNotationLines, squareOneMoves } from "./scrambleNotation";

type ScrambleSheetProps = {
    event: string;
    title: string;
    subtitle: string;
    setLabel?: string;
    scrambles: string[];
    extras: string[];
    showDiagrams: boolean;
    actions: ReactNode;
};

export default function ScrambleSheet({ event, title, subtitle, setLabel, scrambles, extras, showDiagrams, actions }: ScrambleSheetProps) {
    const sheetRef = useRef<HTMLElement>(null);
    const presentationRef = useRef<HTMLDialogElement>(null);
    const fullscreenButton = useRef<HTMLButtonElement>(null);
    const [fullscreen, setFullscreen] = useState(false);
    const [presentation, setPresentation] = useState(false);
    const eventCode = scrambleEventCode(event);
    const longNotation = eventCode === "minx" || [...scrambles, ...extras].some(moves => moves.length > 200);

    useEffect(() => {
        function updateFullscreen() {
            setFullscreen(document.fullscreenElement === sheetRef.current);
        }
        document.addEventListener("fullscreenchange", updateFullscreen);
        return () => document.removeEventListener("fullscreenchange", updateFullscreen);
    }, []);

    useEffect(() => {
        if (!presentation) return;
        const style = document.documentElement.style;
        const previous = style.overflow;
        style.overflow = "hidden";
        presentationRef.current?.showModal();
        return () => { style.overflow = previous; };
    }, [presentation]);

    async function openFullscreen() {
        try {
            if (sheetRef.current?.requestFullscreen) {
                await sheetRef.current.requestFullscreen();
                return;
            }
        } catch {
            // Some embedded browsers block native fullscreen.
        }
        setPresentation(true);
    }

    const sheetLabel = `${title} · ${subtitle} scramble sheet`;
    const surface = `${styles.sheet} rounded-sm border border-slate-200 bg-white p-3 text-slate-900 sm:p-4`;
    const splitRows = Math.max(Math.ceil(scrambles.length / 3), extras.length);

    function renderSheet(presenting: boolean, close: () => void) {
        const splitSheet = showDiagrams && extras.length > 0 && (!presenting || !longNotation || eventCode === "minx");
        return <>
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 pb-2.5">
                {presenting ? <div className="min-w-0 break-words">
                    <h2 className="text-2xl font-bold">{title}</h2>
                    <p className="text-sm text-slate-600">{subtitle}</p>
                </div> : <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                    {setLabel && <h2 className="break-words text-sm font-semibold">{setLabel}</h2>}
                    <div className="flex flex-wrap gap-2">{actions}</div>
                </div>}
                {showDiagrams && <button type="button" ref={presenting ? undefined : fullscreenButton}
                    onClick={presenting ? close : () => void openFullscreen()}
                    className="min-h-10 rounded-sm bg-orange-300 px-3 text-sm font-semibold hover:bg-admin-button-hover">
                    {presenting ? "Exit fullscreen" : "Fullscreen"}
                </button>}
            </header>
            {showDiagrams && !eventCode && <p className="mt-2 text-xs text-slate-600">Diagrams are unavailable for this event.</p>}
            <div className={`mt-4 grid gap-5 ${splitSheet ? styles.split : ""}`}
                style={splitSheet ? { "--scramble-rows": splitRows } as CSSProperties : undefined}>
                <ScrambleSection title="Main scrambles" scrambles={scrambles}
                    showDiagrams={showDiagrams} eventCode={eventCode} wideCards={longNotation} />
                {extras.length > 0 && <ScrambleSection title="Extra scrambles" scrambles={extras}
                    showDiagrams={showDiagrams} eventCode={eventCode} wideCards={longNotation} extras />}
            </div>
        </>;
    }

    return (
        <>
            <section ref={sheetRef} className={surface + " [&:fullscreen]:overflow-y-auto"}
                aria-label={sheetLabel} data-presenting={fullscreen}>
                {renderSheet(fullscreen, () => void document.exitFullscreen())}
            </section>
            {presentation && <dialog ref={presentationRef} aria-label={sheetLabel} data-presenting
                className={surface + " fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto"}
                onClose={() => {
                    setPresentation(false);
                    fullscreenButton.current?.focus();
                }}>
                {renderSheet(true, () => presentationRef.current?.close())}
            </dialog>}
        </>
    );
}

function ScrambleSection({ title, scrambles, showDiagrams, eventCode, wideCards, extras = false }: {
    title: string;
    scrambles: string[];
    showDiagrams: boolean;
    eventCode: string | undefined;
    wideCards: boolean;
    extras?: boolean;
}) {
    const listStyle = showDiagrams ? `${styles.cards} ${wideCards ? styles.wideCards : ""}` : "space-y-1";
    return <section aria-label={title} className="min-w-0">
        <h3 className={`mb-2 text-sm font-bold ${extras ? "text-orange-900" : "text-slate-700"}`}>{title}</h3>
        <ol data-event={eventCode} className={listStyle + " print:grid print:grid-cols-3 print:gap-2"}>
            {scrambles.map((moves, index) => {
                const label = `${extras ? "Extra" : "Attempt"} ${index + 1}`;
                return <li key={label} className={`min-w-0 print:break-inside-avoid ${showDiagrams
                    ? `flex flex-col rounded-sm border p-2.5 ${extras ? "border-orange-200 bg-orange-50/60" : "border-slate-200"}`
                    : "grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-2 px-1 py-1"}`}>
                    <h4 className={`text-xs font-bold ${extras ? "text-orange-900" : "text-slate-700"}`}>{label}</h4>
                    {showDiagrams && eventCode && <ScrambleDiagram key={`${eventCode}/${moves}`} eventCode={eventCode} moves={moves} label={label} />}
                    <p className={`${styles.notation} whitespace-pre-line text-slate-900`}>
                        {eventCode === "sq1" ? squareOneMoves(moves).map((move, index) => (
                            <span key={index}><span className="whitespace-nowrap">{move}</span>{" "}</span>
                        )) : scrambleNotationLines(moves).join("\n")}
                    </p>
                </li>;
            })}
        </ol>
    </section>;
}

function ScrambleDiagram({ eventCode, moves, label }: { eventCode: string; moves: string; label: string }) {
    const hostRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
        let active = true;

        async function draw() {
            try {
                const svg = await scrambleDiagram(eventCode, moves);
                if (!active) return;
                svg.style.display = "block";
                svg.style.width = "100%";
                svg.style.height = "100%";
                svg.setAttribute("aria-hidden", "true");
                root.replaceChildren(svg);
                setStatus("ready");
            } catch {
                if (active) setStatus("failed");
            }
        }

        void draw();
        return () => {
            active = false;
            root.replaceChildren();
        };
    }, [eventCode, moves]);

    return (
        <div className={`${styles.diagram} relative my-2 ${
            status === "ready" ? "print:h-24" : "print:hidden"}`}>
            <div ref={hostRef} className="h-full w-full" role={status === "ready" ? "img" : undefined}
                aria-label={status === "ready" ? `Scrambled puzzle state for ${label.toLowerCase()}` : undefined} />
            {status !== "ready" && <p className="absolute inset-0 grid place-items-center text-xs text-slate-600">
                {status === "failed" ? "Diagram unavailable" : "Drawing…"}
            </p>}
        </div>
    );
}
