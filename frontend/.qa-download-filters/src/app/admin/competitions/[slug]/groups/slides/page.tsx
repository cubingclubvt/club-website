import CompetitionAdminPage from "../../../_components/CompetitionAdminPage";
import { adminCompetitionFetch } from "../../../_lib/adminCompetitionFetch";
import { getCompetition } from "../../../_lib/getCompetition";
import type { GroupingData } from "../groupingTypes";
import GroupSlides from "./GroupSlides";

export default async function GroupSlidesPage({ params, searchParams }: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ group?: string }>;
}) {
    const [{ slug }, { group }] = await Promise.all([params, searchParams]);
    const competition = await getCompetition(slug);
    const schedulePath = `/admin/competitions/${encodeURIComponent(slug)}/groups`;
    const data: GroupingData | null = competition.id === null ? null : await adminCompetitionFetch(`${competition.id}/grouping`);
    if (!data || !data.waves.some(wave => wave.groups.length > 0)) {
        return <CompetitionAdminPage title="Group slides" competitionName={competition.name} slug={slug} backHref={schedulePath}
            backLabel="Back to grouping"><p>Generate groups to create the slides.</p></CompetitionAdminPage>;
    }

    return <GroupSlides competitionName={competition.name} data={data} schedulePath={schedulePath} requestedGroup={group} />;
}
