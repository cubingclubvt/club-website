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
    return diagram.svgElement;
}
