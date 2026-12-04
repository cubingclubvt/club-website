import PptxGenJS from "pptxgenjs";
import type { GroupSlideContent } from "./groupSlideContent";

const colors = { background: "18283C", rule: "405469", text: "F8FAFC", muted: "C2CFDE", accent: "FDBA74" };
const roleBoxes = [{ x: 0.46, w: 5.1 }, { x: 5.9, w: 3.3 }, { x: 9.54, w: 3.33 }];
const rosterTop = 2.32;
const rosterHeight = 4.7;

export async function downloadGroupSlides(competitionName: string, groups: GroupSlideContent[]) {
    const deck = new PptxGenJS();
    deck.layout = "LAYOUT_WIDE";
    deck.title = `${competitionName} — Group slides`;
    deck.theme = { headFontFace: "Roboto Mono", bodyFontFace: "Roboto Mono" };

    for (const group of groups) {
        const roles = group.roles.map((role, index) => {
            const rowHeight = role.people.some(person => person.event || person.didNotRun) ? 0.42 : 0.26;
            const rows = Math.floor(rosterHeight / rowHeight);
            const columns = role.allowColumns && role.people.length > rows ? 2 : 1;
            return { ...role, ...roleBoxes[index], rowHeight, rows, columns, capacity: rows * columns };
        });
        const pages = Math.max(1, ...roles.map(role => Math.ceil(role.people.length / role.capacity)));

        for (let page = 0; page < pages; page++) {
            const slide = deck.addSlide();
            slide.background = { color: colors.background };

            function addText(text: string, options: PptxGenJS.TextPropsOptions) {
                slide.addText(text, { margin: 0, color: colors.text, fit: "shrink", ...options });
            }

            addText(competitionName, { x: 0.46, y: 0.35, w: 9.8, h: 0.3, fontSize: 13, color: colors.muted });
            addText(group.title, { x: 0.46, y: 0.72, w: 9.8, h: 0.58, fontSize: 32, bold: true });
            if (group.events.length) {
                addText(group.events.join("  ·  "), { x: 0.46, y: 1.36, w: 9.8, h: 0.39, fontSize: 13, color: colors.muted });
            }
            addText(`Group ${group.number}`, { x: 10.55, y: 0.81, w: 2.32, h: 0.36, align: "right", fontSize: 20, bold: true, color: colors.accent });
            if (pages > 1) {
                addText(`${page + 1} / ${pages}`, { x: 10.55, y: 1.24, w: 2.32, h: 0.25, align: "right", fontSize: 11, color: colors.muted });
            }
            slide.addShape(deck.ShapeType.line, { x: 0.46, y: 1.9, w: 12.41, h: 0, line: { color: colors.accent, width: 1.5 } });

            for (const role of roles) {
                addText(role.title, { x: role.x, y: 2.01, w: role.w, h: 0.25, fontSize: 15, bold: true, color: colors.accent });
                slide.addShape(deck.ShapeType.line, { x: role.x, y: 2.29, w: role.w, h: 0, line: { color: colors.rule, width: 0.65 } });
                if (!role.people.length && page === 0) {
                    addText("None assigned", { x: role.x, y: rosterTop, w: role.w, h: 0.25, fontSize: 12, color: colors.muted });
                }

                const people = role.people.slice(page * role.capacity, (page + 1) * role.capacity);
                const columnWidth = role.w / role.columns;
                const rowsPerColumn = Math.ceil(people.length / role.columns);
                people.forEach((person, index) => {
                    const x = role.x + Math.floor(index / rowsPerColumn) * columnWidth;
                    const y = rosterTop + (index % rowsPerColumn) * role.rowHeight;
                    const detail = [person.event, person.didNotRun ? "Did not run" : undefined].filter(Boolean).join(" · ");
                    addText(person.name, { x, y, w: columnWidth - 0.14, h: 0.24, fontSize: role.columns === 2 ? 13 : 15 });
                    if (detail) {
                        addText(detail, { x, y: y + 0.23, w: columnWidth - 0.14, h: 0.18, fontSize: 10, color: person.didNotRun ? colors.accent : colors.muted });
                    }
                });
            }
        }
    }

    const filename = competitionName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim().slice(0, 100) || "Competition";
    await deck.writeFile({ fileName: `${filename} - Group slides.pptx`, compression: true });
}
