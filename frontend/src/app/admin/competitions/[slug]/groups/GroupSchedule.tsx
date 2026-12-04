"use client";

import Link from "next/link";
import { useState } from "react";
import { roundLabel, waveLabel, type OfferedRound } from "@/lib/grouping";
import { groupSolvers, panel, primary, secondary, type Attendee, type Entry, type GenerationReport, type Group, type ProgressAction, type Wave } from "./groupingTypes";

const statusLabel = { upcoming: "Upcoming", active: "Running", finished: "Finished" };
const quietAction = "min-h-9 text-sm font-semibold text-slate-700 underline underline-offset-4 hover:text-slate-950 disabled:opacity-50";
const scheduleAction = "inline-flex min-h-10 items-center justify-center rounded-sm px-2 py-2 text-xs font-semibold shadow-sm disabled:opacity-60";
const schedulePrimary = `${scheduleAction} bg-orange-300 hover:bg-admin-button-hover`;
const scheduleSecondary = `${scheduleAction} border border-slate-300 bg-white hover:bg-slate-100`;

export default function GroupSchedule({ wave, waves, group, rounds, people, personLabel, running, saving, scrambleProgress, missingSets,
    onWave, onGroup, onGenerate, onPrepare, onReview, onRemoveEntry, onStatus, onJudge, slug, generation }: {
    wave: Wave; waves: Wave[]; group: Group | undefined; rounds: Map<number, OfferedRound>; people: Map<number, Attendee>;
    personLabel: (id: number) => string; running: boolean; saving: boolean; scrambleProgress: number | null; missingSets: boolean;
    onWave: (id: number) => void; onGroup: (id: number) => void; onGenerate: () => void; onPrepare: () => void;
    onReview: (entry: Entry) => void; onRemoveEntry: (entry: Entry) => void;
    onStatus: (action: ProgressAction) => void; onJudge: (id: number) => void;
    slug: string;
    generation?: GenerationReport;
}) {
    const [removeEntryId, setRemoveEntryId] = useState<number | null>(null);
    const pending = wave.entries.filter(entry => entry.pending);
    const assignedSolvers = new Set(wave.groups.flatMap(item => item.assignments
        .filter(assignment => assignment.role === "solver" && !assignment.did_not_run).map(assignment => assignment.attendee_id)));
    const readyToSchedule = wave.entries.filter(entry =>
        !entry.pending && !assignedSolvers.has(entry.attendee_id) && people.get(entry.attendee_id)?.is_present).length;
    const canGenerate = wave.groups.some(item => item.status === "upcoming") || readyToSchedule > 0;
    const next = wave.groups.find(item => item.status !== "finished");
    const finishedCount = wave.groups.filter(item => item.status === "finished").length;
    const nextWave = !next && waves.find(item => item.number > wave.number
        && (!item.groups.length || item.groups.some(candidate => candidate.status !== "finished")));
    const judges = group?.assignments.filter(item => item.role === "judge") ?? [];
    const scramblers = group?.assignments.filter(item => item.role === "scrambler") ?? [];
    const extraScramblers = scramblers.length - (wave.scramblers_per_group ?? 0);
    const solvers = groupSolvers(group, personLabel);
    const eventIds = [...new Set(solvers.map(solver => solver.round_id))];
    const missingEvents = eventIds.filter(id => !group?.scramble_round_ids.includes(id)).map(id => rounds.get(id)?.event ?? "Event");
    const showEvent = eventIds.length > 1;
    const onlyRound = eventIds.length === 1 ? rounds.get(eventIds[0]) : undefined;
    const hasGroups = waves.some(item => item.groups.length > 0);
    const competitionPath = `/admin/competitions/${encodeURIComponent(slug)}`;

    return (
        <section className={panel} aria-label="Group schedule">
            <div className="flex flex-wrap items-center gap-2">
                <label className="flex w-full min-w-0 items-center gap-2 text-sm font-semibold sm:w-56">
                    Wave
                    <select className="min-h-11 min-w-0 flex-1 rounded-sm border border-slate-300 bg-white px-3 py-2 text-sm"
                        value={wave.id} onChange={event => onWave(Number(event.target.value))}>
                        {waves.map(item => <option key={item.id} value={item.id}>{waveLabel(item)}</option>)}
                    </select>
                </label>
                <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1" role="group" aria-label="Schedule actions">
                    <button type="button" className={schedulePrimary} disabled={saving || !canGenerate} onClick={onGenerate}>
                        {wave.groups.length ? "Regenerate upcoming groups" : "Generate groups"}
                    </button>
                    {missingSets && scrambleProgress === null && <button type="button" className={scheduleSecondary}
                        disabled={saving} onClick={onPrepare}>
                        Generate missing scrambles
                    </button>}
                    {hasGroups && <Link className={scheduleSecondary}
                        href={`${competitionPath}/groups/slides${group ? `?group=${group.id}` : ""}`}>Group slides</Link>}
                    {group?.status === "upcoming" && next?.id === group.id && solvers.length > 0 &&
                        <button type="button" className={scheduleSecondary} disabled={saving || running} onClick={() => onStatus("record_finished")}>
                            Record as finished
                        </button>}
                </div>
            </div>

            {scrambleProgress !== null && <p role="status" className="mt-3 flex items-center gap-3 rounded-sm border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-900">
                <span aria-hidden="true" className="size-4 shrink-0 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin" />
                <span><strong>Generating scrambles…</strong>
                    {scrambleProgress > 0 && ` ${scrambleProgress} ${scrambleProgress === 1 ? "set" : "sets"} saved so far.`}
                </span>
            </p>}

            {wave.groups.length > 0 && readyToSchedule > 0 && <p className="mt-3 text-sm text-amber-900">
                {readyToSchedule} {readyToSchedule === 1 ? "solver is" : "solvers are"} ready to schedule. Regenerate upcoming groups to place them.
            </p>}

            {generation && <section aria-label="Grouping bottleneck" className="mt-4 rounded-sm border border-slate-200 bg-white px-3 py-2.5 text-sm">
                <h2 className="font-bold">{generation.bottleneck === "No bottleneck" ? generation.bottleneck : `Bottleneck · ${generation.bottleneck}`}</h2>
                <p className="mt-1 text-slate-700">{generation.detail}</p>
                {generation.suggestion && <p className="mt-1 font-medium text-slate-800">{generation.suggestion}</p>}
                {generation.judge_suggestion && <p className="mt-1 font-medium text-slate-800">{generation.judge_suggestion}</p>}
            </section>}

            {pending.length > 0 && <section aria-label="Late entries" className="mt-5 overflow-hidden rounded-sm border border-slate-200 bg-white text-sm">
                <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-3 py-2.5">
                    <h2 className="font-bold">Late entries</h2>
                    <span className="text-xs font-semibold text-amber-900">{pending.length} pending</span>
                </header>
                <ul className="max-h-64 divide-y divide-slate-200 overflow-y-auto px-3">
                    {pending.map(entry => {
                        const round = rounds.get(entry.round_id);
                        const name = personLabel(entry.attendee_id);
                        return <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                            <div className="min-w-0 break-words">
                                <p className="font-semibold">{name}</p>
                                {round && <p className="text-xs text-slate-600">{roundLabel(round)}</p>}
                            </div>
                            {removeEntryId === entry.id ? <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs text-slate-700">Remove this entry?</span>
                                <button type="button" className={scheduleSecondary} disabled={saving} onClick={() => setRemoveEntryId(null)}>Cancel</button>
                                <button type="button" className={`${scheduleAction} bg-red-700 text-white hover:bg-red-800`} disabled={saving}
                                    onClick={() => { setRemoveEntryId(null); onRemoveEntry(entry); }}>Confirm removal</button>
                            </div> : <div className="flex flex-wrap items-center gap-2">
                                <button type="button" className={scheduleSecondary} disabled={saving} aria-label={`Review entry for ${name}`}
                                    onClick={() => onReview(entry)}>Review entry</button>
                                <button type="button" className="min-h-9 px-2 text-xs font-semibold text-red-700 underline underline-offset-4 disabled:opacity-60"
                                    disabled={saving} aria-label={`Remove entry for ${name}`} onClick={() => setRemoveEntryId(entry.id)}>Remove</button>
                            </div>}
                        </li>;
                    })}
                </ul>
            </section>}

            {!group && <p className="mt-5 border-t border-slate-200 pt-4 text-sm text-slate-700">
                {canGenerate ? "This wave is ready to group." : "Check in competitors for this wave to generate groups."}
            </p>}

            {group && <>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-700">
                        {finishedCount === wave.groups.length ? "Wave finished" : `${finishedCount} of ${wave.groups.length} groups finished`}
                    </p>
                    {nextWave && <button type="button" className={quietAction} onClick={() => onWave(nextWave.id)}>
                        Go to wave {nextWave.number}
                    </button>}
                </div>
                <nav aria-label="Groups in this wave" className="mt-2 flex flex-wrap gap-2 border-b border-slate-200 pb-4">
                    {wave.groups.map(item => <button type="button" key={item.id} aria-pressed={item.id === group.id}
                        aria-label={`Group ${item.number}, ${item.problem ? "needs attention" : statusLabel[item.status]}`}
                        className={`${item.id === group.id ? primary : secondary} gap-2`} onClick={() => onGroup(item.id)}>
                        Group {item.number}
                        {item.status === "active" && <span className="text-xs text-emerald-800">Running</span>}
                        {item.status === "finished" && <span className="text-xs text-slate-600" aria-hidden="true">✓</span>}
                        {item.problem && <span className="text-xs text-red-800" aria-hidden="true">!</span>}
                    </button>)}
                </nav>

                <header className="flex flex-wrap items-center justify-between gap-3 pt-4">
                    <div>
                        <h2 className="text-xl font-bold">Group {group.number}</h2>
                        <p className="mt-0.5 text-sm text-slate-600">
                            {statusLabel[group.status]}
                            {onlyRound && ` · ${roundLabel(onlyRound)}`}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        {eventIds.length > 0 && <Link className={quietAction + " inline-flex items-center"}
                            href={`${competitionPath}/scrambles?from=groups&group=${group.id}`}>View scrambles</Link>}
                        {group.status === "upcoming" && <button type="button" className={next?.id === group.id ? primary : secondary}
                            disabled={saving || running || !!group.problem} onClick={() => onStatus("active")}>
                            {next?.id === group.id ? "Start group" : "Start out of order"}
                        </button>}
                        {group.status === "active" && <button type="button" className={primary} disabled={saving}
                            onClick={() => onStatus("finished")}>Finish group</button>}
                    </div>
                </header>

                {group.problem && <p className="mt-3 rounded-sm bg-red-50 px-3 py-2 text-sm text-red-800">{group.problem}</p>}
                {scrambleProgress === null && !group.problem && missingEvents.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-amber-900">
                    <span>Missing scrambles for {missingEvents.join(", ")}.</span>
                </p>}

                <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                    <section className="min-w-0">
                        <h3 className="font-bold">Solvers <span className="text-sm font-normal text-slate-600">({solvers.length})</span></h3>
                        {solvers.length ? <table className="mt-2 w-full text-left text-sm">
                            <thead><tr className="border-b border-slate-200 text-xs text-slate-600">
                                <th scope="col" className="pb-2 pr-3">Name</th>
                                {showEvent && <th scope="col" className="pb-2">Event</th>}
                            </tr></thead>
                            <tbody className="divide-y divide-slate-200">
                                {solvers.map(solver => <tr key={solver.attendee_id}>
                                    <td className="break-words py-2 pr-3 font-medium">{personLabel(solver.attendee_id)}
                                        {solver.did_not_run && <span className="ml-2 text-xs text-amber-800">Did not run</span>}
                                    </td>
                                    {showEvent && <td className="break-words py-2 text-slate-700">{rounds.get(solver.round_id)?.event}</td>}
                                </tr>)}
                            </tbody>
                        </table> : <p className="mt-2 text-sm text-slate-600">No solvers assigned.</p>}
                    </section>
                    <div className="grid min-w-0 content-start gap-5 border-t border-slate-200 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                        <section>
                            <h3 className="font-bold">Judges <span className="text-sm font-normal text-slate-600">({judges.length})</span></h3>
                            {judges.length ? <ul className="mt-1 divide-y divide-slate-200 text-sm">
                                {judges.map(judge => <li key={judge.attendee_id} className="flex items-center justify-between gap-3 py-1">
                                    <span className="min-w-0 break-words">{personLabel(judge.attendee_id)}</span>
                                    {group.status === "upcoming" && <button type="button" className="min-h-7 text-xs font-semibold text-slate-700 underline"
                                        aria-label={`Change judge ${personLabel(judge.attendee_id)}`} onClick={() => onJudge(judge.attendee_id)}>Change</button>}
                                </li>)}
                            </ul> : <p className="mt-1 text-sm text-slate-600">No judges assigned.</p>}
                        </section>
                        <section>
                            <h3 className="font-bold">Scramblers <span className="text-sm font-normal text-slate-600">({scramblers.length})</span></h3>
                            {extraScramblers > 0 && <p className="mt-1 text-xs text-slate-600">
                                {extraScramblers} {extraScramblers === 1 ? "extra scrambler" : "extra scramblers"} for event coverage
                            </p>}
                            {scramblers.length ? <ul className="mt-1 space-y-1 text-sm">
                                {scramblers.map(item => <li key={item.attendee_id} className="break-words">
                                    {personLabel(item.attendee_id)}{showEvent && <span className="text-slate-600">
                                        {" · "}{item.round_ids.map(id => rounds.get(id)?.event).filter(Boolean).join(", ")}
                                    </span>}
                                </li>)}
                            </ul> : <p className="mt-1 text-sm text-slate-600">No scramblers assigned.</p>}
                        </section>
                    </div>
                </div>
            </>}
        </section>
    );
}
