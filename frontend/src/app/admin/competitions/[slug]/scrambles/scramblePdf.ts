import { jsPDF } from "jspdf";
import { scrambleEventCode } from "@/lib/scrambleEvents";
import { scrambleDiagram } from "./scrambleDiagram";

type ExportSet = { event: string; round: number; scrambles: string[]; extra_scrambles: string[] };
type ExportGroup = { number: number; wave_number: number; wave_name: string; sets: ExportSet[] };
export type ScrambleExport = { competition_name: string; groups: ExportGroup[] };

type Card = { label: string; lines: string[]; diagram?: string };

const margin = 34;
const gap = 10;
const diagramHeight = 58;
const lineHeight = 12;
const maxLines = 24;

async function diagramImage(code: string | undefined, moves: string) {
    if (!code) return;
    try {
        const svg = await scrambleDiagram(code, moves);
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }));
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (!image.naturalWidth || !image.naturalHeight) return;
            const canvas = document.createElement("canvas");
            canvas.width = 480;
            canvas.height = 130;
            const context = canvas.getContext("2d");
            if (!context) return;
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
            const width = image.naturalWidth * scale;
            const height = image.naturalHeight * scale;
            context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
            return canvas.toDataURL("image/jpeg", 0.88);
        } finally {
            URL.revokeObjectURL(url);
        }
    } catch {
        // Preserve notation when a puzzle or imported algorithm cannot be drawn.
        return;
    }
}

export async function downloadScramblePdf(exported: ScrambleExport, filename: string) {
    const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter", compress: true, putOnlyUsedFonts: true });
    const width = pdf.internal.pageSize.getWidth();
    const height = pdf.internal.pageSize.getHeight();
    const cardWidth = (width - margin * 2 - gap * 2) / 3;
    const bottom = height - margin - 10;
    let firstPage = true;

    function startPage(group: ExportGroup, set: ExportSet) {
        if (!firstPage) pdf.addPage();
        firstPage = false;
        const groupName = `Wave ${group.wave_number}${group.wave_name ? ` (${group.wave_name})` : ""} - Group ${group.number}`;
        pdf.setFillColor(249, 115, 22).rect(margin, margin, width - margin * 2, 3, "F");
        pdf.setFont("helvetica", "bold").setFontSize(18).setTextColor(15, 23, 42);
        const lines: string[] = pdf.splitTextToSize(groupName, width - margin * 2);
        pdf.text(lines, margin, margin + 24);
        let next = margin + 27 + lines.length * 20;
        pdf.setFont("helvetica", "normal").setFontSize(11).setTextColor(71, 85, 105);
        const metadata: string[] = pdf.splitTextToSize(`${exported.competition_name} | ${set.event} - Round ${set.round}`, width - margin * 2);
        pdf.text(metadata, margin, next - 7);
        next += metadata.length * 13;
        return next;
    }

    for (const group of exported.groups) {
        for (const set of group.sets) {
            let y = startPage(group, set);
            const code = scrambleEventCode(set.event);
            for (const [movesList, extras] of [[set.scrambles, false], [set.extra_scrambles, true]] as const) {
                if (!movesList.length) continue;
                const cards: Card[] = [];
                for (const [index, moves] of movesList.entries()) {
                    const diagram = await diagramImage(code, moves);
                    const label = `${extras ? "Extra" : "Attempt"} ${index + 1}`;
                    const notation = moves.replace(/[′’]/g, "'").replace(/−/g, "-");
                    pdf.setFont("courier", "normal").setFontSize(9);
                    const lines: string[] = pdf.splitTextToSize(notation, cardWidth - 20);
                    cards.push({ label, diagram, lines: lines.slice(0, maxLines) });
                    for (let line = maxLines; line < lines.length; line += maxLines) {
                        cards.push({ label: `${label} (continued)`, lines: lines.slice(line, line + maxLines) });
                    }
                }

                const heading = extras ? "Extra scrambles" : "Main scrambles";
                let needsHeading = true;
                for (let offset = 0; offset < cards.length; offset += 3) {
                    const row = cards.slice(offset, offset + 3);
                    const rowHeight = Math.max(...row.map(card => 33 + (card.diagram ? diagramHeight : 0) + card.lines.length * lineHeight));
                    if (y + rowHeight + (needsHeading ? 19 : 0) > bottom) {
                        y = startPage(group, set);
                        needsHeading = true;
                    }
                    if (needsHeading) {
                        pdf.setFont("helvetica", "bold").setFontSize(12).setTextColor(51, 65, 85);
                        pdf.text(heading, margin, y + 12);
                        y += 19;
                        needsHeading = false;
                    }
                    row.forEach((card, column) => {
                        const x = margin + column * (cardWidth + gap);
                        const [red, green, blue] = extras ? [253, 186, 116] : [203, 213, 225];
                        pdf.setDrawColor(red, green, blue);
                        pdf.roundedRect(x, y, cardWidth, rowHeight, 3, 3);
                        pdf.setFont("helvetica", "bold").setFontSize(10).setTextColor(15, 23, 42);
                        pdf.text(card.label, x + 10, y + 15);
                        if (card.diagram) pdf.addImage(card.diagram, "JPEG", x + 10, y + 20, cardWidth - 20, diagramHeight);
                        pdf.setFont("courier", "normal").setFontSize(9).setTextColor(15, 23, 42);
                        pdf.text(card.lines, x + 10, y + 29 + (card.diagram ? diagramHeight : 0), { lineHeightFactor: lineHeight / 9 });
                    });
                    y += rowHeight + gap;
                }
                y += 4;
            }
        }
    }
    const count = pdf.getNumberOfPages();
    for (let page = 1; page <= count; page++) {
        pdf.setPage(page).setFont("helvetica", "normal").setFontSize(9).setTextColor(100, 116, 139);
        pdf.text(`Scrambles | ${page} of ${count}`, width - margin, height - margin + 3, { align: "right" });
    }
    pdf.save(filename);
}
