export function scrambleNotationLines(moves: string) {
    return moves.replace(/[′’]/g, "'").replace(/−/g, "-")
        .trim().split(/\r\n?|\n/).map(line => line.trim().replace(/\s+/g, " ")).filter(Boolean);
}

export function squareOneMoves(moves: string) {
    const notation = scrambleNotationLines(moves).join(" ").replace(/\(\s*([+-]?\d+)\s*,\s*([+-]?\d+)\s*\)/g, "($1,$2)");
    const movesWithSlices = notation.match(/\([^()]*\)(?:\s*\/)?|\/|[^\s/]+/g) ?? [];
    return movesWithSlices.map(move => move.replace(/\)\s*\//, ") /"));
}
