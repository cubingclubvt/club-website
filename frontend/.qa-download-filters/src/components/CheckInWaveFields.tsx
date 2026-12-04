import { useId } from "react";
import { roundLabel, waveLabel, type CheckInWave } from "@/lib/grouping";

export default function CheckInWaveFields({ waves, selections, onChange, emptyLabel = "Skip this wave" }: {
    waves: (CheckInWave & { locked?: boolean; hint?: string })[];
    selections: Record<number, string>;
    onChange: (next: Record<number, string>) => void;
    emptyLabel?: string;
}) {
    const prefix = useId();
    if (!waves.length) return null;
    const roundCounts = new Map<number, number>();
    const selectedIn = new Map<number, number>();
    for (const wave of waves) {
        const selected = Number(selections[wave.id]);
        if (wave.rounds.some(round => round.id === selected)) selectedIn.set(selected, wave.number);
        for (const round of wave.rounds) {
            roundCounts.set(round.id, (roundCounts.get(round.id) ?? 0) + 1);
        }
    }
    const sharedRound = [...roundCounts.values()].some(count => count > 1);
    return (
        <fieldset className="grid min-w-0 gap-3" aria-describedby={sharedRound ? `${prefix}-rounds` : undefined}>
            <legend className="mb-2 text-sm font-semibold">Events by wave</legend>
            {sharedRound && <p id={`${prefix}-rounds`} className="text-xs text-slate-600">Choose one wave for each scored round.</p>}
            {waves.map(wave => {
                const id = `${prefix}-${wave.id}`;
                const hint = wave.hint ?? (wave.pending ? "Late entries need admin approval." : undefined);
                return <div className="grid min-w-0 gap-1 text-sm" key={wave.id}>
                    <label htmlFor={id}>{waveLabel(wave)}</label>
                    <select id={id} disabled={wave.locked} aria-describedby={hint ? `${id}-hint` : undefined}
                        value={selections[wave.id] ?? ""} onChange={event => {
                        onChange({ ...selections, [wave.id]: event.target.value });
                    }} className="min-h-11 w-full rounded-sm border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100">
                        <option value="">{emptyLabel}</option>
                        {wave.rounds.map(round => {
                            const selectedWave = selectedIn.get(round.id);
                            const selectedElsewhere = selectedWave !== undefined && selectedWave !== wave.number;
                            const label = roundLabel(round);
                            const reason = selectedElsewhere ? `Already selected in Wave ${selectedWave}` : "";
                            return <option key={round.id} value={round.id} disabled={!!reason}>
                                {reason ? `${label} (${reason})` : label}
                            </option>;
                        })}
                    </select>
                    {hint && <span id={`${id}-hint`} className="text-xs text-slate-600">{hint}</span>}
                </div>;
            })}
        </fieldset>
    );
}
