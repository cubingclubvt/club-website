function trimDiagramMargins(svg: SVGSVGElement) {
    const viewBox = svg.viewBox.baseVal;
    if (!viewBox.width || !viewBox.height) return;

    // The diagram needs to be attached to measure the painted geometry.
    const host = document.createElement("div");
    host.style.cssText = `position: fixed; visibility: hidden; left: -10000px; top: 0; width: ${viewBox.width}px; height: ${viewBox.height}px`;
    host.appendChild(svg);
    document.body.appendChild(host);
    try {
        const bounds = svg.getBBox();
        if (!bounds.width || !bounds.height) return;
        const padding = Math.max(bounds.width, bounds.height) * 0.015;
        const left = Math.max(viewBox.x, bounds.x - padding);
        const top = Math.max(viewBox.y, bounds.y - padding);
        const right = Math.min(viewBox.x + viewBox.width, bounds.x + bounds.width + padding);
        const bottom = Math.min(viewBox.y + viewBox.height, bounds.y + bounds.height + padding);
        if (right > left && bottom > top) {
            svg.setAttribute("viewBox", `${left} ${top} ${right - left} ${bottom - top}`);
        }
    } finally {
        host.remove();
    }
}

export async function scrambleDiagram(eventCode: string, moves: string) {
    const [{ ExperimentalSVGAnimator }, { eventInfo, puzzles }] = await Promise.all([
        import("cubing/twisty"),
        import("cubing/puzzles"),
    ]);
    const info = eventInfo(eventCode);
    const puzzle = info && puzzles[info.puzzleID];
    if (!puzzle) throw new Error("Unsupported puzzle");
    const [kpuzzle, svgSource] = await Promise.all([puzzle.kpuzzle(), puzzle.svg()]);
    const diagram = new ExperimentalSVGAnimator(kpuzzle, svgSource);
    diagram.drawPattern(kpuzzle.defaultPattern().applyAlg(moves));
    const svg = diagram.svgElement;
    if (!(svg instanceof SVGSVGElement)) throw new Error("Expected an SVG diagram");
    trimDiagramMargins(svg);
    return svg;
}
