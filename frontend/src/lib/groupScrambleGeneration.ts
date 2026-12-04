import { ApiError } from "@/lib/api";

type ScrambleResult = {
    created: number;
    replaced: number;
    remaining: boolean;
    unsupported: string[];
    failed: string[];
    regenerate_before?: string;
};

export type ScrambleRegenerationScope = { waveId?: number; event?: string };

export async function generateGroupScrambles(competitionId: number, onProgress: (saved: number) => void, regenerate?: ScrambleRegenerationScope) {
    const query = new URLSearchParams();
    if (regenerate) {
        query.set("regenerate", "1");
        if (regenerate.waveId !== undefined) query.set("wave_id", String(regenerate.waveId));
        if (regenerate.event !== undefined) query.set("event", regenerate.event);
    }
    let created = 0;
    let replaced = 0;
    let result: ScrambleResult;
    do {
        const suffix = query.size ? `?${query}` : "";
        const response = await fetch(`/api/grouping/${competitionId}/scrambles${suffix}`, { method: "POST" });
        const value = await response.json();
        if (!response.ok) throw new ApiError(response.status, value);
        result = value;
        created += result.created;
        replaced += result.replaced;
        onProgress(created + replaced);
        if (result.regenerate_before) query.set("regenerate_before", result.regenerate_before);
    } while (result.remaining && result.created + result.replaced > 0 && !result.failed.length);
    return { ...result, created, replaced };
}

export function scrambleGenerationWarning(result: ScrambleResult) {
    const messages: string[] = [];
    if (result.failed.length) messages.push(`Could not generate scrambles for ${result.failed.join(", ")}.`);
    else if (result.remaining) messages.push("Some scramble sets could not be generated.");
    if (result.unsupported.length) messages.push(`Enter scramble sets for ${result.unsupported.join(", ")} in Manage scrambles.`);
    return messages.join(" ");
}
