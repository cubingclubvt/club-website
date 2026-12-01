import { redirect } from "next/navigation";

export default async function LegacyScramblePrintPage({ params, searchParams }: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ group?: string }>;
}) {
    const [{ slug }, { group }] = await Promise.all([params, searchParams]);
    const query = new URLSearchParams({ from: "groups" });
    if (typeof group === "string") query.set("group", group);
    redirect(`/admin/competitions/${encodeURIComponent(slug)}/scrambles?${query}`);
}
