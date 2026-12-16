interface MazeLabelSource {
  id: string;
  order: number;
  isProcedural?: boolean;
}

export function isDailyMaze(maze: { id: string }): boolean {
  return maze.id.startsWith('daily_');
}

export function isWeeklyMaze(maze: { id: string }): boolean {
  return maze.id.startsWith('weekly_');
}

/** Short label used where a level number is shown: `#07`, `Daily`, `Weekly` or `Endless`. */
export function mazeOrderLabel(maze: MazeLabelSource): string {
  if (isDailyMaze(maze)) return 'Daily';
  if (isWeeklyMaze(maze)) return 'Weekly';
  if (maze.isProcedural || maze.id.startsWith('proc_')) return 'Endless';
  return `#${String(maze.order).padStart(2, '0')}`;
}

/** Longer label for result headings: `Level 07`, `Daily Challenge`, etc. */
export function mazeRunLabel(maze: MazeLabelSource): string {
  if (isDailyMaze(maze)) return 'Daily Challenge';
  if (isWeeklyMaze(maze)) return 'Weekly Challenge';
  if (maze.isProcedural || maze.id.startsWith('proc_')) return 'Endless Run';
  return `Level ${String(maze.order).padStart(2, '0')}`;
}
