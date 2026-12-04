import { roundLabel, type OfferedRound } from "@/lib/grouping";
import { groupSolvers, type Group } from "../groupingTypes";

type SlidePerson = { id: number; name: string; event?: string; didNotRun?: boolean };

export type GroupSlideContent = {
    title: string;
    number: number;
    events: string[];
    roles: { title: string; people: SlidePerson[]; allowColumns?: boolean }[];
};

export function groupSlideContent(group: Group, events: OfferedRound[], rounds: ReadonlyMap<number, OfferedRound>, names: ReadonlyMap<number, string>): GroupSlideContent {
    const person = (id: number) => names.get(id) ?? "Attendee";
    const event = (id: number) => {
        const round = rounds.get(id);
        return round ? roundLabel(round) : "Event";
    };
    const mixed = events.length > 1;

    return {
        title: mixed ? "Mixed events" : events[0] ? roundLabel(events[0]) : "Group assignments",
        number: group.number,
        events: mixed ? events.map(roundLabel) : [],
        roles: [
            {
                title: "Solvers", allowColumns: true,
                people: groupSolvers(group, person).map(item => ({
                    id: item.attendee_id, name: person(item.attendee_id),
                    event: mixed ? event(item.round_id) : undefined, didNotRun: item.did_not_run,
                })),
            },
            {
                title: "Judges",
                people: group.assignments.filter(item => item.role === "judge").map(item => ({
                    id: item.attendee_id, name: person(item.attendee_id),
                })),
            },
            {
                title: "Scramblers",
                people: group.assignments.filter(item => item.role === "scrambler").map(item => ({
                    id: item.attendee_id, name: person(item.attendee_id),
                    event: mixed ? item.round_ids.map(event).join(", ") : undefined,
                })),
            },
        ],
    };
}
