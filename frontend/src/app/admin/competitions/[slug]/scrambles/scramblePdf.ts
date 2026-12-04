import { jsPDF } from "jspdf";
import { scrambleEventCode } from "@/lib/scrambleEvents";
import { scrambleDiagram } from "./scrambleDiagram";
import { scrambleNotationLines, squareOneMoves } from "./scrambleNotation";

type ExportSet = { event: string; round: number; scrambles: string[]; extra_scrambles: string[] };
type ExportGroup = { number: number; wave_number: number; sets: ExportSet[] };
export type ScrambleExport = { competition_name: string; groups: ExportGroup[] };
type Scramble = { label: string; moves: string; extra: boolean };
type Block = Scramble & { lines: string[][]; firstLine: number };
type Notation = { fontSize: number; lineHeight: number; step: number; padding: number };
type Page = { pdf: jsPDF; width: number; bottom: number; start: () => number };

const margin = 25;
const padding = 9;
const diagramInset = 2;
const notationGray = "#e4e4e4";
const diagramGray = "#bfbfbf";
const largerNotationEvents = new Set(["444", "555", "666", "777", "minx"]);

async function loadDiagram(code: string, moves: string) {
    try {
        const svg = await scrambleDiagram(code, moves);
        const { width, height } = svg.viewBox.baseVal;
        if (width > 0 && height > 0) return svg;
    } catch {
        // An imported scramble can still be printed if the diagram cannot be drawn.
    }
}

async function diagramImage(svg: SVGSVGElement, width: number, height: number) {
    try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(width * 3);
        canvas.height = Math.ceil(height * 3);
        const viewBox = svg.viewBox.baseVal;
        const scale = Math.min(canvas.width / viewBox.width, canvas.height / viewBox.height);
        svg.setAttribute("width", String(Math.floor(viewBox.width * scale)));
        svg.setAttribute("height", String(Math.floor(viewBox.height * scale)));

        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }));
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const context = canvas.getContext("2d");
            if (!context || !image.naturalWidth || !image.naturalHeight) return;
            context.drawImage(image, (canvas.width - image.naturalWidth) / 2, (canvas.height - image.naturalHeight) / 2);
            return canvas.toDataURL("image/png");
        } finally {
            URL.revokeObjectURL(url);
        }
    } catch {
        // An imported scramble can still be printed if the diagram cannot be drawn.
        return;
    }
}

function layoutNotation(pdf: jsPDF, scrambles: Scramble[], width: number, preferredWidth: number, height: number,
    extraTextWidth: number, code?: string) {
    const squareOne = code === "sq1";
    const notation = scrambles.map(scramble => squareOne
        ? [squareOneMoves(scramble.moves)]
        : scrambleNotationLines(scramble.moves).map(line => line.split(" ")));
    let widestMove = 0;
    pdf.setFont("helvetica", "normal").setFontSize(1);
    for (const lines of notation) {
        for (const moves of lines) {
            for (const move of moves) widestMove = Math.max(widestMove, pdf.getTextWidth(move));
        }
    }

    // Place each move in the same-width slot so suffixes never crowd the next move.
    function layoutAt(fontSize: number, width: number, moveSpacing = 0.58, heightLimit = height, lineSpacing = 1.15) {
        const gap = fontSize * moveSpacing;
        const step = widestMove * fontSize + gap;
        const columns = Math.max(1, Math.floor((width + gap) / step));
        pdf.setFontSize(fontSize);
        const lines = notation.map(scramble => scramble.flatMap(moves => {
            if (!squareOne && widestMove * fontSize > width) {
                const wrapped: string[] = pdf.splitTextToSize(moves.join(" "), width);
                return wrapped.map(part => [part]);
            }
            const rows: string[][] = [];
            for (let start = 0; start < moves.length; start += columns) rows.push(moves.slice(start, start + columns));
            return rows;
        }));
        const lineHeight = fontSize * lineSpacing;
        const linesPerBlock = Math.max(1, 1 + Math.floor((heightLimit - fontSize) / lineHeight));
        return { fontSize, lineHeight, step, lines, linesPerBlock };
    }

    let baseline = layoutAt(20, width);
    while (baseline.fontSize > 8 && baseline.lines.some(lines => lines.length > baseline.linesPerBlock)) {
        baseline = layoutAt(baseline.fontSize - 1, width);
    }

    // Keep the original type size and find the narrowest text column that preserves each scramble's line count.
    let fittedWidth = preferredWidth;
    let upperWidth = width;
    while (fittedWidth < upperWidth) {
        const candidateWidth = Math.floor((fittedWidth + upperWidth) / 2);
        const candidate = layoutAt(baseline.fontSize, candidateWidth);
        if (candidate.lines.every((lines, index) => lines.length <= baseline.lines[index].length)) upperWidth = candidateWidth;
        else fittedWidth = candidateWidth + 1;
    }
    const reflowed = layoutAt(baseline.fontSize, fittedWidth);
    let layout = reflowed.lines.every((lines, index) => lines.length <= baseline.lines[index].length) ? reflowed : baseline;
    let moveSpacing = 0.58;
    const compact = layoutAt(layout.fontSize, fittedWidth, 0.42);
    if (compact.lines.some((lines, index) => lines.length < layout.lines[index].length)
        && compact.lines.every((lines, index) => lines.length <= layout.lines[index].length)) {
        layout = compact;
        moveSpacing = 0.42;
    }
    while (layout.fontSize < 24) {
        const larger = layoutAt(layout.fontSize + 1, fittedWidth, moveSpacing);
        if (larger.lines.some((lines, index) => lines.length > Math.min(larger.linesPerBlock, layout.lines[index].length))) break;
        layout = larger;
    }
    const originalLines = layout.lines;
    const expandedWidth = fittedWidth + extraTextWidth;
    const expanded = layoutAt(layout.fontSize, expandedWidth, moveSpacing);
    if (expanded.lines.every((lines, index) => lines.length <= originalLines[index].length)) layout = expanded;

    let textPadding = padding;
    if (code && largerNotationEvents.has(code)) {
        const tighterPadding = 6;
        const widerText = expandedWidth + 2 * (padding - tighterPadding);
        for (let size = layout.fontSize + 0.25; size <= 24; size += 0.25) {
            const larger = layoutAt(size, widerText, Math.min(moveSpacing, 0.46), height + 4, 1.12);
            if (larger.lines.some((lines, index) => lines.length > Math.min(larger.linesPerBlock, originalLines[index].length))) break;
            layout = larger;
            textPadding = tighterPadding;
        }
    }
    const blocks: Block[] = [];
    scrambles.forEach((scramble, index) => {
        const lines = layout.lines[index];
        for (let offset = 0; offset < Math.max(1, lines.length); offset += layout.linesPerBlock) {
            blocks.push({ ...scramble, lines: lines.slice(offset, offset + layout.linesPerBlock), firstLine: offset });
        }
    });
    return { notation: { ...layout, padding: textPadding }, blocks, width: expandedWidth };
}

function drawNotation(pdf: jsPDF, notation: Notation, block: Block, x: number, width: number, centerY: number) {
    const firstY = centerY - (block.lines.length - 1) * notation.lineHeight / 2;
    pdf.setFont("helvetica", "normal").setFontSize(notation.fontSize).setTextColor(20);
    block.lines.forEach((moves, row) => {
        const y = firstY + row * notation.lineHeight;
        if ((block.firstLine + row) % 2) {
            pdf.setFillColor(notationGray).rect(x + 4, y - notation.lineHeight / 2, width - 8, notation.lineHeight, "F");
        }
        moves.forEach((move, column) => {
            pdf.text(move, x + notation.padding + column * notation.step, y, { baseline: "middle" });
        });
    });
}

async function drawPortrait({ pdf, width, bottom, start }: Page, code: string | undefined, scrambles: Scramble[], top: number) {
    const numberWidth = 22;
    const originalNumberWidth = 27;
    const extrasHeading = 18;
    const main = scrambles.filter(item => !item.extra).length;
    const extras = scrambles.length - main;
    const firstPageRows = Math.min(main, 5) + Math.min(extras, 2);
    const rowHeight = Math.min(140, Math.floor((bottom - top - (extras ? extrasHeading : 0)) / Math.max(1, firstPageRows)));
    const squareOne = code === "sq1";
    const originalDiagramWidth = code ? (squareOne ? Math.ceil(rowHeight * 0.68) + 8
        : Math.min(Math.round(rowHeight * 1.65), Math.floor(width * 0.36))) : 0;
    const diagramHeight = rowHeight - 2 * diagramInset;
    const checkedDiagrams = new Map<string, SVGSVGElement | undefined>();
    let preferredDiagramWidth = 0;
    if (code) {
        for (const { label, moves } of scrambles) {
            const svg = await loadDiagram(code, moves);
            checkedDiagrams.set(label, svg);
            if (svg) {
                const box = svg.viewBox.baseVal;
                preferredDiagramWidth = Math.ceil(diagramHeight * box.width / box.height) + 2 * diagramInset;
                break;
            }
        }
    }

    const availableWidth = width - numberWidth - 2 * padding;
    const extraTextWidth = originalNumberWidth - numberWidth;
    const originalAvailableWidth = availableWidth - extraTextWidth;
    const { notation, blocks, width: textWidth } = layoutNotation(pdf, scrambles,
        originalAvailableWidth - originalDiagramWidth, Math.max(1, originalAvailableWidth - preferredDiagramWidth),
        rowHeight - 10, extraTextWidth, code);
    const diagramWidth = availableWidth - textWidth;
    const diagramX = margin + width - diagramWidth;
    const notationWidth = textWidth + 2 * padding;
    let y = top;
    let previousExtra = false;

    for (const block of blocks) {
        let showExtrasHeading = block.extra && !previousExtra;
        if (y + rowHeight + (showExtrasHeading ? extrasHeading : 0) > bottom) {
            y = start();
            showExtrasHeading = block.extra;
        }
        if (showExtrasHeading) {
            pdf.setFont("helvetica", "bold").setFontSize(11).setTextColor(20);
            pdf.text("Extra scrambles", margin + width / 2, y + 13, { align: "center" });
            y += extrasHeading;
        }
        previousExtra = block.extra;
        pdf.setDrawColor(92).setLineWidth(0.45);
        if (diagramWidth) pdf.setFillColor(diagramGray).rect(diagramX, y, diagramWidth, rowHeight, "F");
        pdf.rect(margin, y, width, rowHeight);
        pdf.line(margin + numberWidth, y, margin + numberWidth, y + rowHeight);
        if (code && diagramWidth) {
            pdf.line(diagramX, y, diagramX, y + rowHeight);
            if (block.firstLine === 0) {
                const svg = checkedDiagrams.has(block.label) ? checkedDiagrams.get(block.label) : await loadDiagram(code, block.moves);
                const imageWidth = diagramWidth - 2 * diagramInset;
                const image = svg && await diagramImage(svg, imageWidth, diagramHeight);
                if (image) pdf.addImage(image, "PNG", diagramX + diagramInset, y + diagramInset, imageWidth, diagramHeight);
            }
        }
        const centerY = y + rowHeight / 2;
        pdf.setFont("helvetica", "normal").setFontSize(11).setTextColor(20);
        pdf.text(block.label, margin + numberWidth / 2, centerY, { align: "center", baseline: "middle" });
        if (block.firstLine > 0) pdf.setFontSize(7).text("cont.", margin + numberWidth / 2, centerY + 10, { align: "center" });
        drawNotation(pdf, notation, block, margin + numberWidth, notationWidth, centerY);
        y += rowHeight;
    }
}

function drawHeading(pdf: jsPDF, width: number, name: string, details: string) {
    const baseline = margin + 14;
    pdf.setFont("helvetica", "normal").setFontSize(15).setTextColor(20);
    pdf.setFontSize(15 * Math.min(1, width * 0.65 / pdf.getTextWidth(details)));
    const nameWidth = width - pdf.getTextWidth(details) - 16;
    pdf.text(details, margin + width, baseline, { align: "right" });

    pdf.setFont("helvetica", "bold").setFontSize(15);
    let title = name;
    if (pdf.getTextWidth(title) > nameWidth) {
        pdf.setFontSize(Math.max(9, 15 * nameWidth / pdf.getTextWidth(title)));
        if (pdf.getTextWidth(title) > nameWidth) {
            const [firstLine] = pdf.splitTextToSize(title, nameWidth - pdf.getTextWidth("…"));
            title = `${firstLine}…`;
        }
    }
    pdf.text(title, margin, baseline);
}

export async function downloadScramblePdf(exported: ScrambleExport, filename: string) {
    const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter", compress: true, putOnlyUsedFonts: true });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const width = pageWidth - 2 * margin;
    const bottom = pageHeight - margin;
    let firstPage = true;

    for (const group of exported.groups) {
        for (const set of group.sets) {
            const heading = `${set.event} · Round ${set.round} · Wave ${group.wave_number} · Group ${group.number}`;
            function start() {
                if (!firstPage) pdf.addPage();
                firstPage = false;
                drawHeading(pdf, width, exported.competition_name, heading);
                return margin + 26;
            }
            const scrambles = [
                ...set.scrambles.map((moves, index) => ({ label: String(index + 1), moves, extra: false })),
                ...set.extra_scrambles.map((moves, index) => ({ label: `E${index + 1}`, moves, extra: true })),
            ];
            await drawPortrait({ pdf, width, bottom, start }, scrambleEventCode(set.event), scrambles, start());
        }
    }
    const count = pdf.getNumberOfPages();
    for (let page = 1; page <= count; page++) {
        pdf.setPage(page).setFont("helvetica", "normal").setFontSize(9).setTextColor(100);
        pdf.text(`${page} / ${count}`, pageWidth - margin, pageHeight - 14, { align: "right" });
    }
    pdf.save(filename);
}
