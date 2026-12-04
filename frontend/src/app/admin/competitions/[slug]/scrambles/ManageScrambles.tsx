"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError, apiBodyFetch, apiFetch } from "@/lib/api";
import { roundLabel, waveLabel } from "@/lib/grouping";
import { generateGroupScrambles, scrambleGenerationWarning, type ScrambleRegenerationScope } from "@/lib/groupScrambleGeneration";
import AdminEditDialog from "../../../_components/AdminEditDialog";
import CompetitionRoundPicker from "../../_components/CompetitionRoundPicker";
import roundRequestError from "../../_lib/roundRequestError";
import type { SolveRound } from "../../_lib/solves";
import type { Group as ScheduledGroup } from "../groups/groupingTypes";
import ScrambleSheet from "./ScrambleSheet";
import type { ScrambleExport } from "./scramblePdf";

type Group = { id: number; number: number; wave_number: number; wave_name: string };
export type ScrambleGroup = Group & { waveId: number; roundIds: number[]; status: ScheduledGroup["status"] };
type ScrambleSet = {
    id: number;
    number: number;
    group_id: number | null;
    group_label: string;
    scrambles: string[];
    extra_scrambles: string[];
    version: string;
};
type ScrambleData = { groups: Group[]; sets: ScrambleSet[] };
type Action = { kind: "add" } | { kind: "edit" | "remove"; set: ScrambleSet };

const selectClass = "mt-1 w-full rounded-sm border border-slate-300 bg-white px-3 py-2.5 text-slate-900";
const secondaryButton = "min-h-10 rounded-sm border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-100";

function groupLabel(group: Group) {
    return `Wave ${group.wave_number}${group.wave_name ? ` (${group.wave_name})` : ""} · Group ${group.number}`;
}

function scrambleWaves(groups: ScrambleGroup[]) {
    return new Map(groups.map(group => [group.waveId, waveLabel({ number: group.wave_number, name: group.wave_name })]));
}

function assignmentLabel(set: ScrambleSet, groups: Group[]) {
    if (set.group_id === null) return set.group_label || "Round only";
    const group = groups.find(option => option.id === set.group_id);
    return group ? groupLabel(group) : `Group ID ${set.group_id}`;
}

function assignmentFilter(set: ScrambleSet) {
    if (set.group_id !== null) return String(set.group_id);
    return set.group_label ? `custom-${set.id}` : "round";
}

function ScrambleViewFilters({ groups, group, rounds, roundId, onGroupChange, onRoundChange }: {
    groups: ScrambleGroup[]; group?: ScrambleGroup; rounds: SolveRound[]; roundId?: number;
    onGroupChange: (id: number | null) => void; onRoundChange: (id: number | undefined) => void;
}) {
    const waves = [...new Map(groups.map(option => [option.wave_number, option.wave_name]))];
    const groupOptions = group ? groups.filter(option => option.wave_number === group.wave_number) : [];
    const filterClass = selectClass + " disabled:bg-slate-100 disabled:text-slate-500";

    return <div className="grid gap-3 sm:grid-cols-3">
        <label className="block min-w-0 text-sm font-semibold">Wave
            <select className={filterClass} value={group?.wave_number ?? ""} onChange={event => {
                onGroupChange(groups.find(option => String(option.wave_number) === event.target.value)?.id ?? null);
            }}>
                {waves.map(([number, name]) => (
                    <option key={number} value={number}>Wave {number}{name ? ` · ${name}` : ""}</option>
                ))}
                <option value="">Round-only or custom sets</option>
            </select>
        </label>
        {group && <label className="block min-w-0 text-sm font-semibold">Group
            <select className={filterClass} value={group.id}
                onChange={event => onGroupChange(Number(event.target.value))}>
                {groupOptions.map(option => <option key={option.id} value={option.id}>Group {option.number}</option>)}
            </select>
        </label>}
        {group && <label className="block min-w-0 text-sm font-semibold">Event
            <select className={filterClass} value={roundId ?? ""} disabled={!rounds.length}
                onChange={event => onRoundChange(Number(event.target.value) || undefined)}>
                {!rounds.length && <option value="">No events</option>}
                {rounds.map(round => <option key={round.id} value={round.id}>{roundLabel(round)}</option>)}
            </select>
        </label>}
    </div>;
}

export default function ManageScrambles({ competitionId, rounds, groups, initialGroup }: {
    competitionId: number; rounds: SolveRound[]; groups: ScrambleGroup[]; initialGroup?: number;
}) {
    const [groupId, setGroupId] = useState<number | null>(initialGroup ?? groups[0]?.id ?? null);
    const [roundId, setRoundId] = useState<number>();
    const [downloading, setDownloading] = useState(false);
    const [confirmRegenerate, setConfirmRegenerate] = useState(false);
    const [progress, setProgress] = useState<number | null>(null);
    const [revision, setRevision] = useState(0);
    const [notice, setNotice] = useState("");
    const [generationError, setGenerationError] = useState("");
    const group = groups.find(option => option.id === groupId);
    const groupRounds = rounds.filter(round => group?.roundIds.includes(round.id));
    const round = groupRounds.find(option => option.id === roundId) ?? groupRounds[0];
    const upcomingGroups = groups.filter(option => option.status === "upcoming" && option.roundIds.length > 0);

    async function regenerate(scope: ScrambleRegenerationScope) {
        if (progress !== null) return;
        setProgress(0);
        setNotice("");
        setGenerationError("");
        try {
            const result = await generateGroupScrambles(competitionId, setProgress, scope);
            const saved = result.created + result.replaced;
            const warning = scrambleGenerationWarning(result);
            setGenerationError(warning);
            if (saved) setNotice(`${saved} scramble ${saved === 1 ? "set" : "sets"} saved for the selected upcoming groups.`);
            else if (!warning) setNotice("There are no upcoming scramble sets to regenerate for this selection.");
        } catch (failure) {
            setGenerationError(roundRequestError(failure, "Could not finish regenerating the scramble sets. Try again."));
        } finally {
            setRevision(previous => previous + 1);
            setProgress(null);
            setConfirmRegenerate(false);
        }
    }

    return (
        <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-50 text-slate-900 shadow-md shadow-black/20">
            {groups.length > 0 && <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 sm:px-6 lg:flex-row lg:items-end">
                <div className="min-w-0 flex-1">
                    <ScrambleViewFilters groups={groups} group={group} rounds={groupRounds} roundId={round?.id}
                        onGroupChange={id => { setGroupId(id); setRoundId(undefined); }}
                        onRoundChange={setRoundId} />
                </div>
                <div className="flex flex-wrap justify-end gap-2 self-end">
                    {upcomingGroups.length > 0 && <button type="button" className={secondaryButton} onClick={() => setConfirmRegenerate(true)}>
                        Regenerate scrambles
                    </button>}
                    <button type="button" className={`${secondaryButton} whitespace-nowrap`} onClick={() => setDownloading(true)}>
                        Download scrambles
                    </button>
                </div>
            </div>}
            {groups.length > 0 && groups.every(option => option.status !== "upcoming") && <p className="px-4 pt-3 text-sm text-slate-700 sm:px-6">
                All groups are in progress or finished. Their scrambles can’t be regenerated.
            </p>}
            {notice && <p role="status" className="px-4 pt-3 text-sm text-emerald-800 sm:px-6">{notice}</p>}
            {generationError && <p role="alert" className="px-4 pt-3 text-sm text-amber-900 sm:px-6">{generationError}</p>}
            {group && round && <RoundScrambles key={`${group.id}:${round.id}:${revision}`} round={round} group={group}
                path={`/competitions/admin/${competitionId}/rounds/${round.id}/scrambles`} />}
            {group && !round && <p className="px-4 py-5 text-sm text-slate-600 sm:px-6">This group has no events.</p>}
            {!group && <ManualScrambles competitionId={competitionId} rounds={rounds} />}
            {downloading && <ScrambleDownload competitionId={competitionId} groups={groups} rounds={rounds}
                onClose={() => setDownloading(false)} />}
            {confirmRegenerate && <RegenerateScramblesDialog groups={upcomingGroups} rounds={rounds} progress={progress}
                onRegenerate={regenerate} onClose={() => setConfirmRegenerate(false)} />}
        </div>
    );
}

function RegenerateScramblesDialog({ groups, rounds, progress, onRegenerate, onClose }: {
    groups: ScrambleGroup[]; rounds: SolveRound[]; progress: number | null;
    onRegenerate: (scope: ScrambleRegenerationScope) => void; onClose: () => void;
}) {
    const [waveId, setWaveId] = useState<number>();
    const [event, setEvent] = useState("");
    const waves = scrambleWaves(groups);
    const upcomingRoundIds = new Set(groups.flatMap(group => group.roundIds));
    const events = [...new Set(rounds.filter(round => upcomingRoundIds.has(round.id)).map(round => round.event))];
    const selectedRoundIds = new Set(rounds.filter(round => !event || round.event === event).map(round => round.id));
    const matches = groups.some(group => (waveId === undefined || group.waveId === waveId)
        && group.roundIds.some(id => selectedRoundIds.has(id)));

    return <AdminEditDialog title="Regenerate upcoming scrambles" onClose={onClose} saving={progress !== null}
        disabled={!matches} destructive size="medium" submitLabel="Regenerate scrambles" savingLabel="Regenerating…"
        onSubmit={submit => { submit.preventDefault(); if (matches && progress === null) onRegenerate({ waveId, event: event || undefined }); }}>
        <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm font-semibold">Wave
                <select className={selectClass} value={waveId ?? ""} onChange={change => setWaveId(Number(change.target.value) || undefined)}>
                    <option value="">All waves</option>
                    {[...waves].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
            </label>
            <label className="min-w-0 text-sm font-semibold">Event
                <select className={selectClass} value={event} onChange={change => setEvent(change.target.value)}>
                    <option value="">All events</option>
                    {events.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
            </label>
        </div>
        <p className="mt-4 text-sm font-semibold">You can’t regenerate scrambles for groups in progress or already finished.</p>
        <p className="mt-2 text-sm">This replaces generated sets and fills missing sets for the selected upcoming groups.
            PDFs or printouts of the replaced sets will be out of date.</p>
        {!matches && <p role="status" className="mt-3 text-sm text-amber-900">No upcoming groups match the selected wave and event.</p>}
        {progress !== null && <p role="status" className="mt-3 text-sm font-semibold">
            {progress > 0 ? `${progress} ${progress === 1 ? "set" : "sets"} saved so far.` : "Generating new scrambles…"}
        </p>}
    </AdminEditDialog>;
}

function filenamePart(value: string) {
    return value.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 90);
}

function ScrambleDownload({ competitionId, groups, rounds, onClose }: {
    competitionId: number; groups: ScrambleGroup[]; rounds: SolveRound[]; onClose: () => void;
}) {
    const [waveId, setWaveId] = useState<number>();
    const [groupId, setGroupId] = useState<number>();
    const [eventName, setEventName] = useState("");
    const [roundId, setRoundId] = useState<number>();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const group = groups.find(option => option.id === groupId);
    const scopedGroups = group ? [group] : groups.filter(option => waveId === undefined || option.waveId === waveId);
    const availableRoundIds = new Set(scopedGroups.flatMap(option => option.roundIds));
    const availableRounds = rounds.filter(round => availableRoundIds.has(round.id));
    const events = [...new Set(availableRounds.map(round => round.event))];
    const eventRounds = availableRounds.filter(round => round.event === eventName);
    const round = eventRounds.find(option => option.id === roundId);
    const selectedRoundIds = new Set(rounds.filter(option => option.event === eventName && (roundId === undefined || option.id === roundId))
        .map(option => option.id));
    const matchingGroups = eventName ? groups.filter(option => option.roundIds.some(id => selectedRoundIds.has(id))) : groups;
    const waves = scrambleWaves(matchingGroups);
    const groupOptions = matchingGroups.filter(option => waveId === undefined || option.waveId === waveId);

    async function download(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError("");
        const query = new URLSearchParams();
        if (group) query.set("group", String(group.id));
        if (waveId !== undefined) query.set("wave_id", String(waveId));
        if (eventName) query.set("event", eventName);
        if (round) query.set("round_id", String(round.id));
        const suffix = query.size ? `?${query}` : "";
        try {
            const [data, { downloadScramblePdf }] = await Promise.all([
                apiFetch(`/competitions/admin/${competitionId}/grouping/scrambles/export${suffix}`, { cache: "no-store" }) as Promise<ScrambleExport>,
                import("./scramblePdf"),
            ]);
            if (!data.groups.length) {
                setError("There are no saved scramble sets for this selection.");
                return;
            }
            const name = filenamePart(data.competition_name) || "competition";
            const waveNumber = data.groups[0].wave_number;
            const scope = group ? `wave-${waveNumber}-group-${data.groups[0].number}`
                : waveId !== undefined ? `wave-${waveNumber}-all-groups` : "all-groups";
            const eventScope = eventName ? `-${filenamePart(eventName)}${round ? `-round-${round.number}` : ""}` : "";
            await downloadScramblePdf(data, `${name}-${scope}${eventScope}-scrambles.pdf`);
            onClose();
        } catch (failure) {
            setError(roundRequestError(failure, "Could not download the scramble PDF."));
        } finally {
            setSaving(false);
        }
    }

    return <AdminEditDialog title="Download scrambles" size="wide" onClose={onClose} onSubmit={download} saving={saving} error={error}
        submitLabel="Download PDF" savingLabel="Preparing PDF…">
        <div className={`grid gap-3 ${eventRounds.length > 1 ? "sm:grid-cols-2 md:grid-cols-4" : "sm:grid-cols-3"}`}>
            <label className="min-w-0 text-sm font-semibold">Event
                <select className={selectClass} value={eventName} onChange={change => {
                    setEventName(change.target.value);
                    setRoundId(undefined);
                    setError("");
                }}>
                    <option value="">All events</option>
                    {events.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
            </label>
            {eventRounds.length > 1 && <label className="min-w-0 text-sm font-semibold">Round
                <select className={selectClass} value={roundId ?? ""} onChange={change => {
                    setRoundId(Number(change.target.value) || undefined);
                    setError("");
                }}>
                    <option value="">All rounds</option>
                    {eventRounds.map(option => <option key={option.id} value={option.id}>Round {option.number}</option>)}
                </select>
            </label>}
            <label className="min-w-0 text-sm font-semibold">Wave
                <select className={selectClass} value={waveId ?? ""} onChange={change => {
                    const nextWave = Number(change.target.value) || undefined;
                    setWaveId(nextWave);
                    if (nextWave !== undefined && group?.waveId !== nextWave) setGroupId(undefined);
                    setError("");
                }}>
                    <option value="">All waves</option>
                    {[...waves].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
            </label>
            <label className="min-w-0 text-sm font-semibold">Group
                <select className={selectClass} value={groupId ?? ""} onChange={change => {
                    setGroupId(Number(change.target.value) || undefined);
                    setError("");
                }}>
                    <option value="">All groups</option>
                    {groupOptions.map(option => <option key={option.id} value={option.id}>
                        {waveId === undefined ? groupLabel(option) : `Group ${option.number}`}
                    </option>)}
                </select>
            </label>
        </div>
    </AdminEditDialog>;
}

function ManualScrambles({ competitionId, rounds }: { competitionId: number; rounds: SolveRound[] }) {
    const [event, setEvent] = useState(rounds[0].event);
    const [roundId, setRoundId] = useState<number | null>(rounds[0].id);
    const round = rounds.find(option => option.id === roundId);
    return (
        <>
            <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
                <CompetitionRoundPicker rounds={rounds} event={event} roundId={roundId}
                    onEventChange={name => {
                        setEvent(name);
                        setRoundId(rounds.find(option => option.event === name)?.id ?? null);
                    }} onRoundChange={setRoundId} />
            </div>
            {round && (
                <RoundScrambles key={round.id} round={round}
                    path={`/competitions/admin/${competitionId}/rounds/${round.id}/scrambles`} />
            )}
        </>
    );
}

function RoundScrambles({ path, round, group }: { path: string; round: SolveRound; group?: Group }) {
    const [data, setData] = useState<ScrambleData | null>(null);
    const [filter, setFilter] = useState("all");
    const [action, setAction] = useState<Action | null>(null);
    const [revision, setRevision] = useState(0);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    useEffect(() => {
        let active = true;
        apiFetch(path, { cache: "no-store" }).then((value: ScrambleData) => {
            if (active) setData(value);
        }).catch((failure: unknown) => {
            if (active) setError(roundRequestError(failure, "Could not load scramble sets."));
        });
        return () => { active = false; };
    }, [path, revision]);

    function refresh() {
        setAction(null);
        setError("");
        setNotice("");
        setData(null);
        setRevision(previous => previous + 1);
    }

    const manualSets = data?.sets.filter(set => set.group_id === null) ?? [];
    const customSets = manualSets.filter(set => set.group_label);
    const selectedCustom = customSets.some(set => assignmentFilter(set) === filter);
    const activeFilter = filter === "round" || selectedCustom ? filter : "all";
    const visible = group ? data?.sets.filter(set => set.group_id === group.id)
        : manualSets.filter(set => activeFilter === "all" || assignmentFilter(set) === activeFilter);
    const groupHasSet = !!group && !!visible?.length;

    function finish(saved?: ScrambleSet) {
        const previousSet = action && action.kind !== "add" ? action.set : undefined;
        setData(previous => {
            if (!previous) return previous;
            const sets = previous.sets.filter(set => set.id !== previousSet?.id);
            if (saved) sets.push(saved);
            return { ...previous, sets: sets.sort((a, b) => a.number - b.number) };
        });
        if (!group && saved && activeFilter !== "all") setFilter(assignmentFilter(saved));
        setNotice(saved ? "Scramble set saved." : "Scramble set removed.");
        setAction(null);
    }

    return (
        <div className="space-y-3 px-4 py-4 sm:px-6">
            {(!group || (data && !groupHasSet) || error) && <div className="flex flex-wrap items-end gap-3">
                {!group && customSets.length > 0 && (
                    <label className="min-w-0 flex-1 text-sm font-semibold">
                        Show sets for
                        <select className={selectClass} value={activeFilter}
                            onChange={event => { setFilter(event.target.value); setNotice(""); }}>
                            <option value="all">All sets</option>
                            <option value="round">Round only (no group)</option>
                            {customSets.map(set => <option key={set.id} value={assignmentFilter(set)}>{set.group_label}</option>)}
                        </select>
                    </label>
                )}
                <div className="ml-auto flex flex-wrap gap-2">
                    {error && <button type="button" onClick={refresh} className={secondaryButton}>Retry</button>}
                    <button type="button" onClick={() => setAction({ kind: "add" })} disabled={!data || !!groupHasSet}
                        className="min-h-10 rounded-sm bg-orange-300 px-4 text-sm font-semibold enabled:hover:bg-admin-button-hover disabled:opacity-50">
                        Add scramble set
                    </button>
                </div>
            </div>}
            {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {!data && !error && <p role="status" className="text-sm text-slate-600">Loading scramble sets…</p>}
            {data && visible?.length === 0 && <p className="text-sm text-slate-600">
                {group ? `No ${round.event} scramble set for this group yet.` : "No scramble sets in this view."}
            </p>}
            {data && (
                <div className="space-y-4">
                    {visible?.map(set => (
                        <ScrambleSheet key={set.id} event={round.event}
                            title={roundLabel(round)}
                            subtitle={group ? groupLabel(group) : `${assignmentLabel(set, data.groups)} · Set ${set.number}`}
                            setLabel={!group ? `${assignmentLabel(set, data.groups)} · Set ${set.number}` : undefined}
                            scrambles={set.scrambles} extras={set.extra_scrambles} showDiagrams={!!group || visible.length === 1}
                            actions={<>
                                    <button type="button" className={secondaryButton} aria-label={`Edit set ${set.number}`}
                                        onClick={() => setAction({ kind: "edit", set })}>Edit</button>
                                    <button type="button" className="min-h-10 rounded-sm px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                                        aria-label={`Remove set ${set.number}`} onClick={() => setAction({ kind: "remove", set })}>Remove set</button>
                            </>} />
                    ))}
                </div>
            )}
            {action && data && (
                <ScrambleDialog action={action} path={path} data={data} round={round}
                    initialGroup={group?.id ?? null} onClose={() => setAction(null)} onSaved={finish} onRefresh={refresh} />
            )}
        </div>
    );
}

function ScrambleDialog({ action, path, data, round, initialGroup, onClose, onSaved, onRefresh }: {
    action: Action;
    path: string;
    data: ScrambleData;
    round: SolveRound;
    initialGroup: number | null;
    onClose: () => void;
    onSaved: (saved?: ScrambleSet) => void;
    onRefresh: () => void;
}) {
    const set = action.kind === "add" ? undefined : action.set;
    const removing = action.kind === "remove";
    const savedGroup = set ? set.group_id : initialGroup;
    const [assignment, setAssignment] = useState(
        savedGroup !== null ? String(savedGroup) : set?.group_label ? "custom" : "",
    );
    const [customLabel, setCustomLabel] = useState(set?.group_label ?? "");
    const groupId = assignment && assignment !== "custom" ? Number(assignment) : null;
    const [scrambles, setScrambles] = useState(() => set?.scrambles ?? [""]);
    const [extras, setExtras] = useState(() => set?.extra_scrambles ?? []);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const unavailableGroups = new Set(data.sets.filter(item => item.id !== set?.id).map(item => item.group_id));

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving || stale) return;
        setSaving(true);
        setError("");
        const endpoint = set ? `${path}/${set.id}` : path;
        try {
            if (removing && set) {
                await apiBodyFetch(endpoint, "DELETE", { version: set.version });
                onSaved();
            } else {
                const saved: ScrambleSet = await apiBodyFetch(endpoint, set ? "PATCH" : "POST", {
                    group_id: groupId,
                    group_label: assignment === "custom" ? customLabel.trim() : "",
                    scrambles: scrambles.map(line => line.trim()),
                    extra_scrambles: extras.map(line => line.trim()),
                    ...(set ? { version: set.version } : {}),
                });
                onSaved(saved);
            }
        } catch (failure) {
            if (failure instanceof ApiError && (failure.status === 409 || (set && failure.status === 404))) {
                setStale(true);
                setError("The saved scramble sets changed. Refresh the list before trying again.");
            } else {
                setError(roundRequestError(failure, "Could not save this change. Try again."));
            }
        } finally {
            setSaving(false);
        }
    }

    return (
        <AdminEditDialog title={removing ? "Remove scramble set?" : set ? `Edit set ${set.number}` : "Add scramble set"}
            description={`${round.event} · Round ${round.number}${set ? ` · ${assignmentLabel(set, data.groups)}` : ""}`}
            onClose={onClose} onSubmit={submit} saving={saving} error={stale ? undefined : error}
            disabled={stale || (!removing && (
                !scrambles.length || [...scrambles, ...extras].some(line => !line.trim()) ||
                (assignment === "custom" && !customLabel.trim())
            ))}
            size={removing ? "compact" : "wide"} destructive={removing}
            submitLabel={removing ? "Remove set" : set ? "Save changes" : "Add set"} savingLabel={removing ? "Removing…" : undefined}>
            {stale ? (
                <div className="space-y-3">
                    <p role="alert" className="text-sm text-red-700">{error}</p>
                    <button type="button" className={secondaryButton} onClick={onRefresh}>Refresh scramble sets</button>
                </div>
            ) : removing ? (
                <p className="text-sm">This removes all scrambles and extra scrambles in Set {set?.number}.</p>
            ) : (
                <div className="max-h-[55dvh] space-y-5 overflow-y-auto pr-2">
                    <label className="block text-sm font-semibold">
                        Group assignment
                        <select className={selectClass} value={assignment} onChange={event => {
                            setAssignment(event.target.value);
                            setError("");
                        }}>
                            <option value="">Round only (no group)</option>
                            <option value="custom">Custom group label</option>
                            {groupId !== null && !data.groups.some(group => group.id === groupId) && (
                                <option value={groupId}>Group ID {groupId}</option>
                            )}
                            {data.groups.map(group => (
                                <option key={group.id} value={group.id} disabled={unavailableGroups.has(group.id)}>
                                    {groupLabel(group)}{unavailableGroups.has(group.id) ? " (set assigned)" : ""}
                                </option>
                            ))}
                        </select>
                    </label>
                    {assignment === "custom" && (
                        <label className="block text-sm font-semibold">
                            Group label
                            <input type="text" className={selectClass} value={customLabel} maxLength={100}
                                placeholder="Group A" required onChange={event => {
                                    setCustomLabel(event.target.value);
                                    setError("");
                                }} />
                        </label>
                    )}
                    <ScrambleFields label="Scrambles" singular="scramble" lines={scrambles}
                        onChange={lines => { setScrambles(lines); setError(""); }} />
                    <ScrambleFields label="Extra scrambles" singular="extra scramble" lines={extras}
                        onChange={lines => { setExtras(lines); setError(""); }} />
                </div>
            )}
        </AdminEditDialog>
    );
}

function ScrambleFields({ label, singular, lines, onChange }: {
    label: string;
    singular: string;
    lines: string[];
    onChange: (lines: string[]) => void;
}) {
    return (
        <fieldset className="space-y-3 border-t border-slate-200 pt-3">
            <legend className="pr-2 text-sm font-bold">{label}</legend>
            {lines.map((line, index) => (
                <div key={index} className="flex items-end gap-2">
                    <label className="min-w-0 flex-1 text-sm font-semibold">
                        {singular[0].toUpperCase() + singular.slice(1)} {index + 1}
                        <textarea value={line} rows={2} maxLength={4096} required
                            className="mt-1 block w-full rounded-sm border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                            onChange={event => onChange(lines.map((item, position) => position === index ? event.target.value : item))} />
                    </label>
                    <button type="button" onClick={() => onChange(lines.filter((_, position) => position !== index))}
                        aria-label={`Remove ${singular} ${index + 1}`}
                        className="min-h-10 rounded-sm px-2 text-sm font-semibold text-red-700 hover:bg-red-50">Remove</button>
                </div>
            ))}
            <button type="button" className={secondaryButton} onClick={() => onChange([...lines, ""])}>Add {singular}</button>
        </fieldset>
    );
}
